import type { Express } from 'express';
import request from 'supertest';
import { clearFirestore, describeIfEmulator, setupApp, teardown, tokenFor } from './helpers';

describeIfEmulator('migration of chats made by the old version', () => {
  let app: Express;
  let db: FirebaseFirestore.Firestore;

  beforeAll(async () => {
    app = await setupApp();
    await clearFirestore();
    db = (await import('../../src/config/firebase')).db;

    // Shapes the old backend wrote.
    await db.doc('users/ann').set({ name: 'Ann' });
    await db.doc('users/ben').set({ name: 'Ben' });
    await db.doc('groups/oldgroup').set({ name: 'Old group', type: 'group', ownerId: 'ann', members: ['ann', 'ben'] });
    await db.doc('groups/oldgroup/members/ann').set({ uid: 'ann' });
    await db.doc('groups/oldgroup/members/ben').set({ uid: 'ben' });
    await db.doc('groups/oldgroup/messages/m1').set({ text: 'secret', senderId: 'ann', visibleTo: ['ben'], createdAt: new Date() });
    await db.doc('groups/olddm').set({ name: 'Chat with Ben', type: 'direct', participantUids: ['ann', 'ben'] });
    await db.doc('groups/olddm/members/ann').set({ uid: 'ann' });
    await db.doc('groups/olddm/members/ben').set({ uid: 'ben' });
  });

  afterAll(teardown);

  it('does nothing on a dry run, then fixes everything with apply, and is safe to repeat', async () => {
    const { migrate } = await import('../../src/migrate');
    const dry = await migrate(false);
    expect(dry.chatsUpdated).toBe(2);
    expect((await db.doc('groups/oldgroup').get()).data()!.memberUids).toBeUndefined();

    await migrate(true);
    const group = (await db.doc('groups/oldgroup').get()).data()!;
    expect(group.memberUids.sort()).toEqual(['ann', 'ben']);
    expect(group.admins).toEqual(['ann']);
    const dm = (await db.doc('groups/olddm').get()).data()!;
    expect(dm.participantNames).toEqual({ ann: 'Ann', ben: 'Ben' });
    expect((await db.doc('groups/oldgroup/messages/m1').get()).data()!.visibleTo).toEqual(['ann', 'ben']);

    const again = await migrate(true);
    expect(again.chatsUpdated).toBe(0);
    expect(again.messagesUpdated).toBe(0);

    // The old chats now work through the API.
    const ann = await tokenFor('ann', 'Ann');
    const list = await request(app).get('/groups/my').set('Authorization', `Bearer ${ann}`);
    expect(list.body.map((c: any) => c.name).sort()).toEqual(['Ben', 'Old group']);
    const msgs = await request(app).get('/groups/oldgroup/messages').set('Authorization', `Bearer ${ann}`);
    expect(msgs.body.map((m: any) => m.text)).toContain('secret');
  });
});
