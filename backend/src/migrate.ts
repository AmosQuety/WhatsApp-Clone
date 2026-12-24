/**
 * One-off migration for chats created before this version.
 *
 * Older chats kept members only in the members subcollection (plus `members` or
 * `participantUids` arrays). The app and rules now need, on each chat doc:
 *   memberUids, admins, ownerId, unreadCounts, updatedAt, and for direct chats participantNames.
 * Older Ghost Mode messages also didn't include the sender in visibleTo.
 *
 * Safe to run more than once. Dry run by default:
 *   npm run migrate            # shows what would change
 *   npm run migrate -- --apply # writes the changes
 */
import { db, isFirebaseReady } from './config/firebase';

const APPLY = process.argv.includes('--apply');

export async function migrate(apply = APPLY) {
  if (!isFirebaseReady()) throw new Error('Firebase is not configured (service account missing?)');
  const report = { chats: 0, chatsUpdated: 0, messagesUpdated: 0 };
  const groups = await db.collection('groups').get();

  for (const g of groups.docs) {
    report.chats++;
    const data = g.data();
    const membersSnap = await g.ref.collection('members').get();
    const fromSub = membersSnap.docs.map((d) => d.id);
    const memberUids: string[] = Array.from(
      new Set([...(data.memberUids || []), ...fromSub, ...(data.members || []), ...(data.participantUids || [])])
    ).filter(Boolean);

    const update: Record<string, any> = {};
    if (!sameSet(data.memberUids, memberUids)) update.memberUids = memberUids;
    if (data.type !== 'direct' && !data.admins) {
      const owner = data.ownerId && memberUids.includes(data.ownerId) ? data.ownerId : memberUids[0];
      update.admins = owner ? [owner] : [];
      if (!data.ownerId && owner) update.ownerId = owner;
    }
    if (!data.unreadCounts) update.unreadCounts = Object.fromEntries(memberUids.map((u) => [u, 0]));
    if (!data.updatedAt) update.updatedAt = data.lastMessage?.createdAt || data.createdAt || new Date();
    if (data.type === 'direct' && !data.participantNames) {
      const users = await db.getAll(...memberUids.map((u) => db.collection('users').doc(u)));
      update.participantNames = Object.fromEntries(users.map((u) => [u.id, u.data()?.name || 'Prism user']));
    }

    // Members subcollection must match memberUids (the rules check it).
    const missingSub = memberUids.filter((u) => !fromSub.includes(u));

    if (Object.keys(update).length || missingSub.length) {
      report.chatsUpdated++;
      console.log(`${apply ? 'Updating' : 'Would update'} chat ${g.id}:`, Object.keys(update).join(', ') || '', missingSub.length ? `+${missingSub.length} member docs` : '');
      if (apply) {
        const batch = db.batch();
        if (Object.keys(update).length) batch.update(g.ref, update);
        for (const uid of missingSub) batch.set(g.ref.collection('members').doc(uid), { uid, role: 'member', joinedAt: new Date() }, { merge: true });
        await batch.commit();
      }
    }

    const messages = await g.ref.collection('messages').get();
    let batch = db.batch();
    let pending = 0;
    for (const m of messages.docs) {
      const md = m.data();
      const visibleTo: string[] = md.visibleTo || ['ALL'];
      const fix: Record<string, any> = {};
      if (!md.visibleTo) fix.visibleTo = ['ALL'];
      else if (!visibleTo.includes('ALL') && md.senderId && md.senderId !== 'system' && !visibleTo.includes(md.senderId)) {
        fix.visibleTo = [md.senderId, ...visibleTo];
      }
      if (!Object.keys(fix).length) continue;
      report.messagesUpdated++;
      if (apply) {
        batch.update(m.ref, fix);
        if (++pending === 400) {
          await batch.commit();
          batch = db.batch();
          pending = 0;
        }
      }
    }
    if (apply && pending) await batch.commit();
  }

  console.log(`${apply ? 'Done' : 'Dry run'}: ${report.chats} chats checked, ${report.chatsUpdated} chats and ${report.messagesUpdated} messages ${apply ? 'updated' : 'need updating'}.`);
  if (!apply) console.log('Run again with --apply to write these changes.');
  return report;
}

function sameSet(a: string[] | undefined, b: string[]) {
  return !!a && a.length === b.length && b.every((x) => a.includes(x));
}

if (require.main === module) {
  migrate().then(
    () => process.exit(0),
    (e) => {
      console.error(e);
      process.exit(1);
    }
  );
}
