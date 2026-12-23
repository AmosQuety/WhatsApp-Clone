/**
 * A tiny stand-in for AuthHub, for local end-to-end tests only.
 * Same endpoints and token format the app and backend use:
 *   POST /api/v1/auth/register, /login, /refresh   GET /api/v1/auth/me
 *   GET  /api/v1/oidc/.well-known/jwks.json
 * Users live in memory and vanish when it stops. Never deploy this.
 */
const http = require('http');
const crypto = require('crypto');
const jose = require('jose');

const PORT = Number(process.env.MOCK_AUTHHUB_PORT || 3000);
const ISSUER = process.env.AUTH_HUB_URL || `http://localhost:${PORT}`;

// A fresh key id each run, so a backend that cached an older key fetches the new one.
const KID = 'mock-' + crypto.randomBytes(4).toString('hex');
const users = new Map(); // email -> { id, name, email, password }
const refreshTokens = new Map(); // token -> email

async function main() {
  const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
  const jwk = { ...(await jose.exportJWK(publicKey)), kid: KID, alg: 'RS256', use: 'sig' };

  const sign = (u) =>
    new jose.SignJWT({ email: u.email, name: u.name })
      .setProtectedHeader({ alg: 'RS256', kid: KID })
      .setSubject(u.id)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(privateKey);

  const issue = async (u) => {
    const refreshToken = crypto.randomBytes(24).toString('hex');
    refreshTokens.set(refreshToken, u.email);
    return { accessToken: await sign(u), refreshToken, user: { id: u.id, email: u.email, name: u.name } };
  };

  const send = (res, status, body) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end(JSON.stringify(body));
  };

  const readBody = (req) =>
    new Promise((resolve) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        try {
          resolve(JSON.parse(data || '{}'));
        } catch {
          resolve({});
        }
      });
    });

  http
    .createServer(async (req, res) => {
      try {
        if (req.method === 'OPTIONS') return send(res, 204, {});
        const url = new URL(req.url, ISSUER);
        const path = url.pathname;

        if (path === '/api/v1/oidc/.well-known/jwks.json') return send(res, 200, { keys: [jwk] });

        if (req.method === 'POST' && path === '/api/v1/auth/register') {
          const { name, email, password } = await readBody(req);
          if (!name || !email || !password) return send(res, 400, { error: 'name, email and password are required' });
          const key = String(email).toLowerCase();
          if (users.has(key)) return send(res, 409, { error: 'Email already registered' });
          const id = 'user_' + crypto.randomBytes(6).toString('hex');
          users.set(key, { id, name, email: key, password });
          return send(res, 201, { message: 'Registered', userId: id });
        }

        if (req.method === 'POST' && path === '/api/v1/auth/login') {
          const { email, password } = await readBody(req);
          const u = users.get(String(email || '').toLowerCase());
          if (!u || u.password !== password) return send(res, 401, { error: 'Invalid email or password' });
          return send(res, 200, await issue(u));
        }

        if (req.method === 'POST' && path === '/api/v1/auth/refresh') {
          const body = await readBody(req);
          const token = body.refreshToken || body.refresh_token;
          const email = refreshTokens.get(token);
          if (!email) return send(res, 401, { error: 'Invalid refresh token' });
          refreshTokens.delete(token);
          return send(res, 200, await issue(users.get(email)));
        }

        if (req.method === 'GET' && path === '/api/v1/auth/me') {
          const auth = req.headers.authorization || '';
          try {
            const { payload } = await jose.jwtVerify(auth.replace('Bearer ', ''), publicKey, { issuer: ISSUER });
            const u = users.get(String(payload.email));
            return u ? send(res, 200, { user: { id: u.id, email: u.email, name: u.name } }) : send(res, 401, { error: 'Unknown user' });
          } catch {
            return send(res, 401, { error: 'Invalid token' });
          }
        }

        send(res, 404, { error: 'Not found' });
      } catch (e) {
        send(res, 500, { error: e.message });
      }
    })
    .listen(PORT, () => console.log(`Mock AuthHub on ${ISSUER}`));
}

main();
