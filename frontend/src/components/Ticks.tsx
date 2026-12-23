import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../constants/Theme';
import type { Receipt } from '../lib/chat';

/** Clock while sending, grey double tick once sent, blue once everyone has read it. */
export function Ticks({ state, size = 15 }: { state: Receipt; size?: number }) {
  if (state === 'pending') return <Ionicons name="time-outline" size={size - 2} color="rgba(248,250,252,0.7)" accessibilityLabel="Sending" />;
  if (state === 'failed') return <Ionicons name="alert-circle" size={size} color={Theme.colors.status.busy} accessibilityLabel="Not sent" />;
  return (
    <Ionicons
      name="checkmark-done"
      size={size}
      color={state === 'read' ? '#67e8f9' : 'rgba(248,250,252,0.6)'}
      accessibilityLabel={state === 'read' ? 'Read' : 'Sent'}
    />
  );
}
