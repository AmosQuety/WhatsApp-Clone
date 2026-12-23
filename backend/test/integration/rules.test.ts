/**
 * Firestore security rules, checked against the emulator with the client SDK.
 * Each query here is the same shape the app uses.
 */
import fs from 'fs';
import path from 'path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  where,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { describeIfEmulator } from './helpers';

describeIfEmulator('Firestore security rules', () => {
  let env: RulesTestEnvironment;
  const G = 'g1';

  beforeAll(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    env = await initializeTestEnvironment({
      projectId: 'demo-prism-rules',
      firestore: {
        host,
        port: Number(port),
        rules: fs.readFileSync(path.join(__dirname, '../../firebase.rules'), 'utf8'),
      },
    });
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/alice'), { name: 'Alice' });
      await setDoc(doc(db, `groups/${G}`), { name: 'Trip', type: 'group', memberUids: ['alice', 'bob'] });
      await setDoc(doc(db, `groups/${G}/members/alice`), { uid: 'alice' });
      await setDoc(doc(db, `groups/${G}/members/bob`), { uid: 'bob' });
      await setDoc(doc(db, `groups/${G}/messages/public`), {
        text: 'hi all', visibleTo: ['ALL'], createdAt: Timestamp.fromMillis(1000),
      });
      await setDoc(doc(db, `groups/${G}/messages/ghost`), {
        text: 'just alice', visibleTo: ['alice'], createdAt: Timestamp.fromMillis(2000),
      });
      await setDoc(doc(db, 'calls/c1'), { participants: ['alice', 'bob'], status: 'ringing' });
      await setDoc(doc(db, 'statuses/s1'), { userId: 'alice' });
    });
  });

  afterAll(async () => {
    await env?.cleanup();
  });

  const dbFor = (uid?: string) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

  it('lets signed-in people read profiles but nobody write them', async () => {
    await assertSucceeds(getDoc(doc(dbFor('bob'), 'users/alice')));
    await assertFails(getDoc(doc(dbFor(), 'users/alice')));
    await assertFails(setDoc(doc(dbFor('alice'), 'users/alice'), { name: 'x' }));
  });

  it('allows the chat list query for members only', async () => {
    const q = (uid: string) => query(collection(dbFor(uid), 'groups'), where('memberUids', 'array-contains', uid));
    const snap = await assertSucceeds(getDocs(q('alice')));
    expect(snap.docs.map((d) => d.id)).toEqual([G]);
    await assertFails(getDoc(doc(dbFor('carol'), `groups/${G}`)));
    await assertFails(getDocs(query(collection(dbFor('carol'), 'groups'))));
  });

  it('filters messages by Ghost Mode visibility', async () => {
    const messagesQuery = (uid: string) =>
      query(
        collection(dbFor(uid), `groups/${G}/messages`),
        where('visibleTo', 'array-contains-any', ['ALL', uid]),
        orderBy('createdAt', 'asc')
      );
    const alice = await assertSucceeds(getDocs(messagesQuery('alice')));
    expect(alice.docs.map((d) => d.id)).toEqual(['public', 'ghost']);
    const bob = await assertSucceeds(getDocs(messagesQuery('bob')));
    expect(bob.docs.map((d) => d.id)).toEqual(['public']);

    await assertFails(getDoc(doc(dbFor('bob'), `groups/${G}/messages/ghost`)));
    // An unfiltered query could return hidden messages, so it is refused.
    await assertFails(getDocs(collection(dbFor('bob'), `groups/${G}/messages`)));
    // Outsiders get nothing, even public messages.
    await assertFails(getDocs(messagesQuery('carol')));
    // Messages are only written by the backend.
    await assertFails(setDoc(doc(dbFor('alice'), `groups/${G}/messages/x`), { text: 'x', visibleTo: ['ALL'] }));
  });

  it('lets members read the member list (read receipts)', async () => {
    await assertSucceeds(getDocs(collection(dbFor('bob'), `groups/${G}/members`)));
    await assertFails(getDocs(collection(dbFor('carol'), `groups/${G}/members`)));
  });

  it('lets members set only their own typing indicator', async () => {
    await assertSucceeds(
      setDoc(doc(dbFor('alice'), `groups/${G}/typing/alice`), { typing: true, updatedAt: serverTimestamp(), name: 'Alice' })
    );
    await assertFails(setDoc(doc(dbFor('alice'), `groups/${G}/typing/bob`), { typing: true }));
    await assertFails(setDoc(doc(dbFor('carol'), `groups/${G}/typing/carol`), { typing: true }));
    await assertFails(setDoc(doc(dbFor('alice'), `groups/${G}/typing/alice`), { typing: 'yes' }));
    await assertFails(setDoc(doc(dbFor('alice'), `groups/${G}/typing/alice`), { typing: true, extra: 1 }));
    await assertSucceeds(getDocs(collection(dbFor('bob'), `groups/${G}/typing`)));
  });

  it('shows calls only to the two people on them', async () => {
    const q = (uid: string) =>
      query(collection(dbFor(uid), 'calls'), where('participants', 'array-contains', uid), where('status', '==', 'ringing'));
    const snap = await assertSucceeds(getDocs(q('bob')));
    expect(snap.size).toBe(1);
    await assertFails(getDoc(doc(dbFor('carol'), 'calls/c1')));
    await assertFails(setDoc(doc(dbFor('alice'), 'calls/c2'), { participants: ['alice'] }));
  });

  it('keeps statuses server-only', async () => {
    await assertFails(getDoc(doc(dbFor('alice'), 'statuses/s1')));
  });
});
