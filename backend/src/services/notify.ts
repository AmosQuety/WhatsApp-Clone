import * as admin from 'firebase-admin';
import { db, FieldValue } from '../config/firebase';

const pushDisabled = () =>
  process.env.PUSH_DISABLED === 'true' ||
  process.env.NODE_ENV === 'test' ||
  !!process.env.FIRESTORE_EMULATOR_HOST;

/**
 * Sends a push notification to every FCM token saved for the given users.
 * Never throws: push is best effort and must not fail the request that caused it.
 * Tokens that FCM reports as dead are removed from the user's profile.
 */
export async function notifyUsers(
  uids: string[],
  notification: { title: string; body: string },
  data: Record<string, string> = {}
) {
  if (pushDisabled() || !uids.length) return;
  try {
    const snaps = await db.getAll(...uids.map((uid) => db.collection('users').doc(uid)));
    await Promise.all(
      snaps.map(async (snap) => {
        const tokens: string[] = (snap.exists && snap.data()?.fcmTokens) || [];
        if (!tokens.length) return;
        const res = await admin.messaging().sendEachForMulticast({ tokens, notification, data });
        const dead = res.responses
          .map((r, i) => (!r.success && isDeadTokenError(r.error?.code) ? tokens[i] : null))
          .filter((t): t is string => !!t);
        if (dead.length) {
          await snap.ref.update({ fcmTokens: FieldValue.arrayRemove(...dead) });
        }
      })
    );
  } catch (err: any) {
    console.error('Push notification error:', err?.message || err);
  }
}

function isDeadTokenError(code?: string) {
  return (
    code === 'messaging/registration-token-not-registered' ||
    code === 'messaging/invalid-registration-token'
  );
}
