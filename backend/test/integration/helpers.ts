/**
 * Shared setup for tests that run against the Firebase emulators
 * (`npm run test:emulator`). They are skipped when the emulators aren't running.
 */
import http from 'http';
import { AddressInfo } from 'net';
import * as jose from 'jose';
import type { Express } from 'express';

export const emulatorsRunning = !!process.env.FIRESTORE_EMULATOR_HOST;
export const describeIfEmulator = emulatorsRunning ? describe : describe.skip;

const ISSUER = 'http://authhub.test';
let privateKey: jose.KeyLike;
let jwksServer: http.Server;

/** Starts a fake AuthHub JWKS endpoint and builds the Express app pointed at it. */
export async function setupApp(): Promise<Express> {
  const { publicKey, privateKey: pk } = await jose.generateKeyPair('RS256');
  privateKey = pk;
  const jwk = { ...(await jose.exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };

  jwksServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  const { port } = jwksServer.address() as AddressInfo;

  process.env.AUTH_HUB_JWKS_URL = `http://127.0.0.1:${port}/jwks.json`;
  process.env.AUTH_HUB_URL = ISSUER;
  process.env.FIREBASE_PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-prism';
  // Photos go to the in-memory store in tests; Cloudinary itself is covered by unit tests.
  process.env.MEDIA_STORE = 'local';
  process.env.NODE_ENV = 'test';

  // Imported after the env is set, so Firebase Admin picks up the emulator.
  const { createApp } = await import('../../src/app');
  return createApp();
}

export async function teardown() {
  await new Promise<void>((resolve) => jwksServer?.close(() => resolve()));
  const admin = await import('firebase-admin');
  await Promise.all(admin.apps.map((a) => a?.delete()));
}

/** An AuthHub-style access token for a test user. */
export async function tokenFor(uid: string, name: string, opts: { issuer?: string; expired?: boolean } = {}) {
  const jwt = new jose.SignJWT({ email: `${uid}@example.com`, name })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(uid)
    .setIssuer(opts.issuer || ISSUER)
    .setIssuedAt();
  jwt.setExpirationTime(opts.expired ? Math.floor(Date.now() / 1000) - 60 : '1h');
  return jwt.sign(privateKey);
}

export async function clearFirestore() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const project = process.env.FIREBASE_PROJECT_ID || 'demo-prism';
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, {
    method: 'DELETE',
  });
}
