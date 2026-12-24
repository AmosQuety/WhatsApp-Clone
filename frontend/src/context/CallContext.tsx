/**
 * Calls: watches for incoming calls and shows the ringing screen over the app.
 *
 * This is the signalling part of calling (ring, answer, decline, end, history).
 * Live audio and video need WebRTC, which isn't wired up yet (see README).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { db } from '../config/firebase';
import { useAuth } from './AuthContext';
import { api, CallRecord } from '../api';
import { Theme } from '../constants/Theme';
import { Avatar } from '../components/Avatar';
import { errorMessage } from '../utils/apiClient';
import { notify } from '../lib/confirm';
import { toMillis } from '../lib/time';

const RING_TIMEOUT_MS = 45000;

function fromDoc(id: string, data: any, myUid: string): CallRecord {
  const outgoing = data.callerId === myUid;
  return {
    id,
    type: data.type,
    status: data.status,
    direction: outgoing ? 'outgoing' : 'incoming',
    callerId: data.callerId,
    callerName: data.callerName,
    recipientId: data.recipientId,
    recipientName: data.recipientName,
    otherUid: outgoing ? data.recipientId : data.callerId,
    otherName: outgoing ? data.recipientName : data.callerName,
    durationSeconds: data.durationSeconds ?? null,
    createdAt: data.createdAt,
    answeredAt: data.answeredAt,
    endedAt: data.endedAt,
  };
}

const CallContext = createContext<{ startCall: (uid: string, type: 'voice' | 'video') => Promise<void> }>({
  startCall: async () => {},
});

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, firebaseReady } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [incoming, setIncoming] = useState<CallRecord | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !firebaseReady) return;
    const q = query(
      collection(db, 'calls'),
      where('participants', 'array-contains', user.id),
      where('status', '==', 'ringing')
    );
    return onSnapshot(
      q,
      (snap) => {
        const ringing = snap.docs
          .map((d) => fromDoc(d.id, d.data(), user.id))
          .filter((c) => c.direction === 'incoming' && Date.now() - toMillis(c.createdAt) < RING_TIMEOUT_MS);
        setIncoming(ringing[0] || null);
        if (ringing[0]) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      },
      (error) => console.log('Incoming calls subscription error:', error.message)
    );
  }, [user, firebaseReady]);

  const startCall = useCallback(
    async (uid: string, type: 'voice' | 'video') => {
      try {
        const call = await api.startCall(uid, type);
        queryClient.invalidateQueries({ queryKey: ['calls'] });
        router.push({ pathname: '/call/[id]', params: { id: call.id } });
      } catch (e) {
        notify("Couldn't start the call", errorMessage(e));
      }
    },
    [router, queryClient]
  );

  const answer = async (accept: boolean) => {
    if (!incoming) return;
    setBusy(true);
    try {
      await api.callAction(incoming.id, accept ? 'accept' : 'decline');
      if (accept) router.push({ pathname: '/call/[id]', params: { id: incoming.id } });
    } catch (e) {
      notify('Call ended', errorMessage(e, 'This call is no longer ringing.'));
    } finally {
      setIncoming(null);
      setBusy(false);
      queryClient.invalidateQueries({ queryKey: ['calls'] });
    }
  };

  const value = useMemo(() => ({ startCall }), [startCall]);

  return (
    <CallContext.Provider value={value}>
      {children}
      <Modal visible={!!incoming} transparent animationType="fade" onRequestClose={() => answer(false)}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.kind}>Incoming {incoming?.type === 'video' ? 'video' : 'voice'} call</Text>
            <Avatar name={incoming?.otherName} size={96} />
            <Text style={styles.name}>{incoming?.otherName}</Text>
            <View style={styles.actions}>
              <TouchableOpacity
                style={[styles.round, { backgroundColor: Theme.colors.status.busy }]}
                onPress={() => answer(false)}
                disabled={busy}
                accessibilityLabel="Decline call"
              >
                <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.round, { backgroundColor: Theme.colors.status.online }]}
                onPress={() => answer(true)}
                disabled={busy}
                accessibilityLabel="Answer call"
              >
                <Ionicons name={incoming?.type === 'video' ? 'videocam' : 'call'} size={28} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </CallContext.Provider>
  );
};

export const useStartCall = () => useContext(CallContext).startCall;

/** One call, kept live (or polled without a live connection). */
export function useCall(callId: string | undefined) {
  const { user, firebaseReady } = useAuth();
  const [call, setCall] = useState<CallRecord | null>(null);

  useEffect(() => {
    if (!callId || !user) return;
    if (firebaseReady) {
      return onSnapshot(
        doc(db, 'calls', callId),
        (snap) => snap.exists() && setCall(fromDoc(snap.id, snap.data(), user.id)),
        (error) => console.log('Call subscription error:', error.message)
      );
    }
    const load = async () => {
      const list = await api.calls().catch(() => []);
      const found = list.find((c) => c.id === callId);
      if (found) setCall(found);
    };
    void load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [callId, user, firebaseReady]);

  return call;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(2,6,23,0.92)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { alignItems: 'center', gap: 16, width: '100%', maxWidth: 360 },
  kind: { color: Theme.colors.text.secondary, fontSize: 15, letterSpacing: 0.5 },
  name: { color: Theme.colors.text.primary, fontSize: 26, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 70, marginTop: 40 },
  round: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
});
