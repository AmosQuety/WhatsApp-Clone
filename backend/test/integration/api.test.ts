import request from 'supertest';
import type { Express } from 'express';
import { clearFirestore, describeIfEmulator, setupApp, teardown, tokenFor } from './helpers';

describeIfEmulator('API against the Firebase emulators', () => {
  let app: Express;
  const tokens: Record<string, string> = {};

  const as = (uid: string) => ({
    get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${tokens[uid]}`),
    post: (url: string) => request(app).post(url).set('Authorization', `Bearer ${tokens[uid]}`),
    patch: (url: string) => request(app).patch(url).set('Authorization', `Bearer ${tokens[uid]}`),
    del: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${tokens[uid]}`),
  });

  beforeAll(async () => {
    app = await setupApp();
    await clearFirestore();
    for (const [uid, name] of [
      ['alice', 'Alice Smith'],
      ['bob', 'Bob Johnson'],
      ['carol', 'Carol Brown'],
      ['dave', 'Dave Prince'],
    ]) {
      tokens[uid] = await tokenFor(uid, name);
      // Signing in creates the profile and returns a Firebase custom token.
      const res = await as(uid).get('/auth/firebase-token');
      expect(res.status).toBe(200);
      expect(typeof res.body.customToken).toBe('string');
    }
  });

  afterAll(teardown);

  describe('auth', () => {
    it('serves /health without a token', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.firebase).toBe('connected');
    });

    it('rejects missing, wrong-issuer and expired tokens', async () => {
      expect((await request(app).get('/users/me')).status).toBe(401);
      const wrongIssuer = await tokenFor('alice', 'Alice', { issuer: 'http://evil.test' });
      expect((await request(app).get('/users/me').set('Authorization', `Bearer ${wrongIssuer}`)).status).toBe(401);
      const expired = await tokenFor('alice', 'Alice', { expired: true });
      expect((await request(app).get('/users/me').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
    });
  });

  describe('profiles and search', () => {
    it('returns and updates my profile', async () => {
      const me = await as('alice').get('/users/me');
      expect(me.body).toMatchObject({ uid: 'alice', name: 'Alice Smith', email: 'alice@example.com' });

      const updated = await as('alice').patch('/users/me').send({ about: 'Busy building Prism' });
      expect(updated.status).toBe(200);
      expect(updated.body.about).toBe('Busy building Prism');

      expect((await as('alice').patch('/users/me').send({})).status).toBe(400);
      expect((await as('alice').patch('/users/me').send({ name: '' })).status).toBe(400);
    });

    it('keeps a name chosen in the app when signing in again', async () => {
      await as('dave').patch('/users/me').send({ name: 'Dave P.' });
      await as('dave').get('/auth/firebase-token');
      const me = await as('dave').get('/users/me');
      expect(me.body.name).toBe('Dave P.');
    });

    it('finds people by name, case-insensitively, and by email, but not myself', async () => {
      const byName = await as('alice').get('/users/search?query=bo');
      expect(byName.body.map((u: any) => u.uid)).toEqual(['bob']);
      const byEmail = await as('alice').get('/users/search?query=CAROL@example.com');
      expect(byEmail.body.map((u: any) => u.uid)).toEqual(['carol']);
      const self = await as('alice').get('/users/search?query=alice');
      expect(self.body).toEqual([]);
      expect((await as('alice').get('/users/search?query=a')).status).toBe(400);
    });
  });

  describe('direct chats', () => {
    let chatId: string;

    it('creates one chat per pair, whoever starts it', async () => {
      const first = await as('alice').post('/chats/direct').send({ recipientUid: 'bob' });
      expect(first.status).toBe(201);
      chatId = first.body.id;
      const again = await as('bob').post('/chats/direct').send({ recipientUid: 'alice' });
      expect(again.status).toBe(200);
      expect(again.body.id).toBe(chatId);
    });

    it("shows each person the other person's name", async () => {
      const aliceView = (await as('alice').get('/groups/my')).body.find((c: any) => c.id === chatId);
      const bobView = (await as('bob').get('/groups/my')).body.find((c: any) => c.id === chatId);
      expect(aliceView.name).toBe('Bob Johnson');
      expect(bobView.name).toBe('Alice Smith');
    });

    it('refuses chats with yourself or unknown people', async () => {
      expect((await as('alice').post('/chats/direct').send({ recipientUid: 'alice' })).status).toBe(400);
      expect((await as('alice').post('/chats/direct').send({ recipientUid: 'ghost' })).status).toBe(404);
    });

    it('sends, counts unread, and clears unread on read', async () => {
      const sent = await as('alice').post(`/groups/${chatId}/messages`).send({ text: 'Hi Bob' });
      expect(sent.status).toBe(201);
      expect(sent.body.visibleTo).toEqual(['ALL']);

      let bobChat = (await as('bob').get(`/groups/${chatId}`)).body;
      expect(bobChat.unreadCount).toBe(1);
      expect(bobChat.lastMessage.text).toBe('Hi Bob');

      expect((await as('bob').post(`/groups/${chatId}/read`)).status).toBe(200);
      bobChat = (await as('bob').get(`/groups/${chatId}`)).body;
      expect(bobChat.unreadCount).toBe(0);

      const members = (await as('alice').get(`/groups/${chatId}/members`)).body;
      expect(members.find((m: any) => m.uid === 'bob').lastReadAt).toBeTruthy();
    });

    it('keeps outsiders out', async () => {
      expect((await as('carol').get(`/groups/${chatId}/messages`)).status).toBe(403);
      expect((await as('carol').post(`/groups/${chatId}/messages`).send({ text: 'hi' })).status).toBe(403);
    });

    it('updates the name in the chat list when someone renames themselves', async () => {
      await as('bob').patch('/users/me').send({ name: 'Bobby' });
      const aliceView = (await as('alice').get('/groups/my')).body.find((c: any) => c.id === chatId);
      expect(aliceView.name).toBe('Bobby');
      await as('bob').patch('/users/me').send({ name: 'Bob Johnson' });
    });
  });

  describe('groups, Ghost Mode, replies, reactions and deletes', () => {
    let groupId: string;

    it('creates a group with an admin and a system message', async () => {
      const res = await as('alice').post('/groups').send({ name: 'Weekend trip', members: ['bob', 'carol'] });
      expect(res.status).toBe(201);
      groupId = res.body.id;

      const group = (await as('bob').get(`/groups/${groupId}`)).body;
      expect(group.memberUids.sort()).toEqual(['alice', 'bob', 'carol']);
      expect(group.admins).toEqual(['alice']);

      const msgs = (await as('carol').get(`/groups/${groupId}/messages`)).body;
      expect(msgs[0].type).toBe('system');
      expect((await as('alice').post('/groups').send({ name: 'x', members: ['nobody'] })).status).toBe(400);
    });

    it('shows Ghost Mode messages only to the chosen people and the sender', async () => {
      const ghost = await as('alice')
        .post(`/groups/${groupId}/messages`)
        .send({ text: 'Surprise for Carol', visibleTo: ['bob'] });
      expect(ghost.status).toBe(201);
      expect(ghost.body.visibleTo.sort()).toEqual(['alice', 'bob']);

      const texts = async (uid: string) =>
        (await as(uid).get(`/groups/${groupId}/messages`)).body.map((m: any) => m.text);
      expect(await texts('alice')).toContain('Surprise for Carol');
      expect(await texts('bob')).toContain('Surprise for Carol');
      expect(await texts('carol')).not.toContain('Surprise for Carol');

      // The chat list preview and Carol's unread badge give nothing away.
      const carolView = (await as('carol').get(`/groups/${groupId}`)).body;
      expect(carolView.lastMessage.text).not.toContain('Surprise');
      expect(carolView.unreadCount).toBe(0);
      const bobView = (await as('bob').get(`/groups/${groupId}`)).body;
      expect(bobView.unreadCount).toBe(1);

      // Carol can't react to or reply to what she can't see.
      expect((await as('carol').post(`/groups/${groupId}/messages/${ghost.body.id}/react`).send({ emoji: '😂' })).status).toBe(404);
      expect((await as('carol').post(`/groups/${groupId}/messages`).send({ text: 'what?', replyToId: ghost.body.id })).status).toBe(404);
      expect((await as('alice').post(`/groups/${groupId}/messages`).send({ text: 'x', visibleTo: ['dave'] })).status).toBe(400);
    });

    it('replies quote the original message', async () => {
      const original = await as('bob').post(`/groups/${groupId}/messages`).send({ text: 'Who is driving?' });
      const reply = await as('carol')
        .post(`/groups/${groupId}/messages`)
        .send({ text: 'Me!', replyToId: original.body.id });
      expect(reply.status).toBe(201);
      expect(reply.body.replyTo).toMatchObject({ id: original.body.id, senderName: 'Bob Johnson', text: 'Who is driving?' });
    });

    it('reactions can be set, changed and removed', async () => {
      const msg = await as('bob').post(`/groups/${groupId}/messages`).send({ text: 'Leaving at 8' });
      const url = `/groups/${groupId}/messages/${msg.body.id}/react`;
      await as('alice').post(url).send({ emoji: '👍' });
      await as('carol').post(url).send({ emoji: '❤️' });
      await as('carol').post(url).send({ emoji: '😮' });
      let found = (await as('bob').get(`/groups/${groupId}/messages`)).body.find((m: any) => m.id === msg.body.id);
      expect(found.reactions).toEqual({ alice: '👍', carol: '😮' });
      await as('alice').post(url).send({ emoji: null });
      found = (await as('alice').get(`/groups/${groupId}/messages`)).body.find((m: any) => m.id === msg.body.id);
      expect(found.reactions).toEqual({ carol: '😮' });
      expect(found.myReaction).toBeNull();
    });

    it('only the sender can delete a message for everyone', async () => {
      const msg = await as('bob').post(`/groups/${groupId}/messages`).send({ text: 'oops wrong chat' });
      const url = `/groups/${groupId}/messages/${msg.body.id}`;
      expect((await as('alice').del(url)).status).toBe(403);
      expect((await as('bob').del(url)).status).toBe(200);
      const found = (await as('carol').get(`/groups/${groupId}/messages`)).body.find((m: any) => m.id === msg.body.id);
      expect(found).toMatchObject({ deleted: true, text: '' });
      const group = (await as('carol').get(`/groups/${groupId}`)).body;
      expect(group.lastMessage.text).toBe('This message was deleted');
    });

    it('validates messages', async () => {
      expect((await as('alice').post(`/groups/${groupId}/messages`).send({ text: '   ' })).status).toBe(400);
      expect((await as('alice').post(`/groups/${groupId}/messages`).send({ type: 'image' })).status).toBe(400);
      expect((await as('alice').post(`/groups/nope/messages`).send({ text: 'hi' })).status).toBe(404);
    });

    it('paginates older messages with `before`', async () => {
      const all = (await as('alice').get(`/groups/${groupId}/messages?limit=100`)).body;
      const last2 = (await as('alice').get(`/groups/${groupId}/messages?limit=2`)).body;
      expect(last2.map((m: any) => m.id)).toEqual(all.slice(-2).map((m: any) => m.id));
      const older = (await as('alice').get(`/groups/${groupId}/messages?limit=2&before=${last2[0].createdAt}`)).body;
      expect(older.map((m: any) => m.id)).toEqual(all.slice(-4, -2).map((m: any) => m.id));
    });

    it('lets admins rename, add, remove and promote; others cannot', async () => {
      expect((await as('bob').patch(`/groups/${groupId}`).send({ name: 'Hijacked' })).status).toBe(403);
      const renamed = await as('alice').patch(`/groups/${groupId}`).send({ name: 'Weekend trip 2027' });
      expect(renamed.body.name).toBe('Weekend trip 2027');

      expect((await as('bob').post(`/groups/${groupId}/members`).send({ uids: ['dave'] })).status).toBe(403);
      expect((await as('alice').post(`/groups/${groupId}/members`).send({ uids: ['dave'] })).status).toBe(201);
      expect((await as('dave').get(`/groups/${groupId}`)).status).toBe(200);

      expect((await as('bob').del(`/groups/${groupId}/members/dave`)).status).toBe(403);
      expect((await as('alice').del(`/groups/${groupId}/members/dave`)).status).toBe(200);
      expect((await as('dave').get(`/groups/${groupId}`)).status).toBe(403);

      const promoted = await as('alice').post(`/groups/${groupId}/members/bob/admin`).send({ admin: true });
      expect(promoted.body.admins.sort()).toEqual(['alice', 'bob']);
    });

    it('hands the group to someone else when the last admin leaves', async () => {
      await as('alice').post(`/groups/${groupId}/members/bob/admin`).send({ admin: false });
      expect((await as('alice').del(`/groups/${groupId}/members/alice`)).status).toBe(200);
      const group = (await as('bob').get(`/groups/${groupId}`)).body;
      expect(group.memberUids.sort()).toEqual(['bob', 'carol']);
      expect(group.admins).toHaveLength(1);
      expect((await as('alice').get(`/groups/${groupId}/messages`)).status).toBe(403);
    });
  });

  describe('status updates', () => {
    let statusId: string;

    it('posts a status that contacts see and strangers do not', async () => {
      const res = await as('bob').post('/status').send({ type: 'text', text: 'At the beach 🌊', backgroundColor: '#0f766e' });
      expect(res.status).toBe(201);
      statusId = res.body.id;

      const mine = (await as('bob').get('/status/feed')).body;
      expect(mine.mine.map((s: any) => s.id)).toEqual([statusId]);

      const aliceFeed = (await as('alice').get('/status/feed')).body;
      const bobEntry = aliceFeed.people.find((p: any) => p.user.uid === 'bob');
      expect(bobEntry.statuses[0]).toMatchObject({ text: 'At the beach 🌊', viewed: false });
      expect(bobEntry.statuses[0].viewCount).toBeUndefined();

      const daveFeed = (await as('dave').get('/status/feed')).body;
      expect(daveFeed.people.find((p: any) => p.user.uid === 'bob')).toBeUndefined();
      expect((await as('dave').post(`/status/${statusId}/view`)).status).toBe(404);
    });

    it('records views, which only the owner can list', async () => {
      expect((await as('alice').post(`/status/${statusId}/view`)).status).toBe(200);
      const aliceFeed = (await as('alice').get('/status/feed')).body;
      expect(aliceFeed.people.find((p: any) => p.user.uid === 'bob').allViewed).toBe(true);

      const viewers = await as('bob').get(`/status/${statusId}/viewers`);
      expect(viewers.body.map((v: any) => v.uid)).toEqual(['alice']);
      expect((await as('alice').get(`/status/${statusId}/viewers`)).status).toBe(403);
    });

    it('validates and deletes', async () => {
      expect((await as('bob').post('/status').send({ type: 'text', text: '' })).status).toBe(400);
      expect((await as('bob').post('/status').send({ type: 'image' })).status).toBe(400);
      expect((await as('alice').del(`/status/${statusId}`)).status).toBe(403);
      expect((await as('bob').del(`/status/${statusId}`)).status).toBe(200);
      expect((await as('bob').get('/status/feed')).body.mine).toEqual([]);
    });
  });

  describe('calls', () => {
    it('rings, gets answered and ends with a duration', async () => {
      const call = await as('alice').post('/calls').send({ recipientUid: 'bob', type: 'video' });
      expect(call.status).toBe(201);
      expect(call.body).toMatchObject({ status: 'ringing', direction: 'outgoing', otherName: 'Bob Johnson' });

      expect((await as('alice').patch(`/calls/${call.body.id}`).send({ action: 'accept' })).status).toBe(409);
      const accepted = await as('bob').patch(`/calls/${call.body.id}`).send({ action: 'accept' });
      expect(accepted.body.status).toBe('accepted');
      const ended = await as('alice').patch(`/calls/${call.body.id}`).send({ action: 'end' });
      expect(ended.body.status).toBe('ended');
      expect(ended.body.durationSeconds).toBeGreaterThanOrEqual(0);

      expect((await as('carol').patch(`/calls/${call.body.id}`).send({ action: 'end' })).status).toBe(404);
    });

    it('records declined and missed calls in both histories', async () => {
      const declined = await as('carol').post('/calls').send({ recipientUid: 'bob', type: 'voice' });
      await as('bob').patch(`/calls/${declined.body.id}`).send({ action: 'decline' });
      const missed = await as('carol').post('/calls').send({ recipientUid: 'bob', type: 'voice' });
      await as('carol').patch(`/calls/${missed.body.id}`).send({ action: 'cancel' });

      const bobHistory = (await as('bob').get('/calls')).body;
      expect(bobHistory[0]).toMatchObject({ id: missed.body.id, status: 'missed', direction: 'incoming', otherName: 'Carol Brown' });
      expect(bobHistory[1]).toMatchObject({ id: declined.body.id, status: 'declined' });
      const carolHistory = (await as('carol').get('/calls')).body;
      expect(carolHistory.map((c: any) => c.direction)).toEqual(['outgoing', 'outgoing']);
    });

    it('refuses calling yourself or nobody', async () => {
      expect((await as('alice').post('/calls').send({ recipientUid: 'alice', type: 'voice' })).status).toBe(400);
      expect((await as('alice').post('/calls').send({ recipientUid: 'bob', type: 'fax' })).status).toBe(400);
    });
  });

  describe('media uploads', () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );

    it('uploads a chat photo for members only, and only images', async () => {
      const chat = await as('alice').post('/chats/direct').send({ recipientUid: 'carol' });
      const ok = await as('alice')
        .post('/media/upload')
        .field('groupId', chat.body.id)
        .attach('file', png, { filename: 'dot.png', contentType: 'image/png' });
      expect(ok.status).toBe(200);
      // Filed by chat, under a long random name (the original file name is not used).
      expect(ok.body.path).toMatch(new RegExp(`^groups/${chat.body.id}/[0-9a-f]{32}$`));

      // The returned address serves the same bytes.
      const served = await request(app).get(new URL(ok.body.url).pathname);
      expect(served.status).toBe(200);
      expect(served.headers['content-type']).toBe('image/png');
      expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(Buffer.compare(served.body, png)).toBe(0);

      const outsider = await as('bob')
        .post('/media/upload')
        .field('groupId', chat.body.id)
        .attach('file', png, { filename: 'dot.png', contentType: 'image/png' });
      expect(outsider.status).toBe(403);

      const notImage = await as('alice')
        .post('/media/upload')
        .field('purpose', 'avatar')
        .attach('file', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
      expect(notImage.status).toBe(400);

      const avatar = await as('alice')
        .post('/media/upload')
        .field('purpose', 'avatar')
        .attach('file', png, { filename: 'me.png', contentType: 'image/png' });
      expect(avatar.status).toBe(200);
      expect(avatar.body.path).toMatch(/^users\/alice\/avatar\//);
    });

    it('answers 400 for a fake image and 502 when the photo service fails', async () => {
      const { InvalidImageError, setImageStore } = await import('../../src/services/images');
      const uploadWhenStoreFailsWith = (error: Error) => {
        setImageStore({ name: 'cloudinary', save: () => Promise.reject(error) });
        return as('alice')
          .post('/media/upload')
          .field('purpose', 'avatar')
          .attach('file', Buffer.from('hello'), { filename: 'fake.png', contentType: 'image/png' });
      };
      try {
        const fake = await uploadWhenStoreFailsWith(new InvalidImageError());
        expect(fake.status).toBe(400);
        expect(fake.body.message).toBe("This file isn't a valid image.");

        const outage = await uploadWhenStoreFailsWith(new Error('service down'));
        expect(outage.status).toBe(502);
      } finally {
        setImageStore(null);
      }
    });

    it('needs a sign-in to upload', async () => {
      const res = await request(app).post('/media/upload').attach('file', png, { filename: 'dot.png', contentType: 'image/png' });
      expect(res.status).toBe(401);
    });

    it('says plainly when photo uploads are not set up', async () => {
      const saved = process.env.MEDIA_STORE;
      delete process.env.MEDIA_STORE;
      try {
        const res = await as('alice')
          .post('/media/upload')
          .field('purpose', 'avatar')
          .attach('file', png, { filename: 'me.png', contentType: 'image/png' });
        expect(res.status).toBe(503);
        expect(res.body.message).toMatch(/Cloudinary/);
        const health = await request(app).get('/health');
        expect(health.body.photos).toBe('not configured');
      } finally {
        process.env.MEDIA_STORE = saved;
      }
    });
  });
});
