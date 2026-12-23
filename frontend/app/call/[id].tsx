import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/api';
import { useCall } from '../../src/context/CallContext';
import { Avatar } from '../../src/components/Avatar';
import { Theme } from '../../src/constants/Theme';
import { formatDuration, toMillis } from '../../src/lib/time';

const RING_TIMEOUT_MS = 45000;

const ENDED_TEXT: Record<string, string> = {
  declined: 'Call declined',
  missed: 'No answer',
  ended: 'Call ended',
};

/** The in-call screen for both sides: ringing, connected (with a timer), then ended. */
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const call = useCall(id);
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const closing = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // The caller gives up after 45 seconds of ringing.
  useEffect(() => {
    if (!call || call.status !== 'ringing' || call.direction !== 'outgoing') return;
    const left = RING_TIMEOUT_MS - (Date.now() - toMillis(call.createdAt));
    const t = setTimeout(() => api.callAction(call.id, 'timeout').catch(() => {}), Math.max(0, left));
    return () => clearTimeout(t);
  }, [call]);

  // Leave the screen a moment after the call is over.
  useEffect(() => {
    if (!call || closing.current) return;
    if (['declined', 'missed', 'ended'].includes(call.status)) {
      closing.current = true;
      void queryClient.invalidateQueries({ queryKey: ['calls'] });
      const t = setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/')), 1500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [call, router, queryClient]);

  const hangUp = async () => {
    if (!call) return router.back();
    const action = call.status === 'ringing' ? (call.direction === 'outgoing' ? 'cancel' : 'decline') : 'end';
    try {
      await api.callAction(call.id, action);
    } catch {
      router.back();
    }
  };

  const video = call?.type === 'video';
  let line = 'Connecting…';
  if (call?.status === 'ringing') line = call.direction === 'outgoing' ? 'Ringing…' : 'Incoming call';
  if (call?.status === 'accepted') line = formatDuration((now - toMillis(call.answeredAt)) / 1000);
  if (call && ENDED_TEXT[call.status]) {
    line = ENDED_TEXT[call.status];
    if (call.status === 'ended' && call.durationSeconds) line += ` · ${formatDuration(call.durationSeconds)}`;
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40 }]}>
      <View style={styles.top}>
        <Text style={styles.kind}>
          <Ionicons name={video ? 'videocam' : 'call'} size={14} /> {video ? 'Video call' : 'Voice call'}
        </Text>
        <Avatar name={call?.otherName} size={120} />
        <Text style={styles.name}>{call?.otherName || ' '}</Text>
        <Text style={styles.line} accessibilityLiveRegion="polite">
          {line}
        </Text>
        {call?.status === 'accepted' && (
          <Text style={styles.note}>Audio and video aren’t connected in this version yet. Answering, ending and call history work.</Text>
        )}
      </View>

      <View style={styles.controls}>
        <Control icon={muted ? 'mic-off' : 'mic'} label={muted ? 'Unmute' : 'Mute'} active={muted} onPress={() => setMuted((m) => !m)} />
        <Control icon={speaker ? 'volume-high' : 'volume-medium'} label="Speaker" active={speaker} onPress={() => setSpeaker((s) => !s)} />
        <TouchableOpacity style={styles.hangup} onPress={hangUp} accessibilityLabel="End call">
          <Ionicons name="call" size={30} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Control({ icon, label, active, onPress }: { icon: any; label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.control, active && styles.controlOn]} onPress={onPress} accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={active ? '#0f172a' : '#fff'} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b1222', justifyContent: 'space-between', alignItems: 'center' },
  top: { alignItems: 'center', gap: 14, paddingHorizontal: 30 },
  kind: { color: Theme.colors.text.secondary, fontSize: 14 },
  name: { color: Theme.colors.text.primary, fontSize: 28, fontWeight: '700', textAlign: 'center' },
  line: { color: Theme.colors.text.secondary, fontSize: 16 },
  note: { color: Theme.colors.text.muted, fontSize: 12, textAlign: 'center', marginTop: 10, lineHeight: 18 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 28 },
  control: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  controlOn: { backgroundColor: '#f8fafc' },
  hangup: { width: 72, height: 72, borderRadius: 36, backgroundColor: Theme.colors.status.busy, alignItems: 'center', justifyContent: 'center' },
});
