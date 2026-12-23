import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Theme } from '../constants/Theme';
import { initials } from '../lib/chat';

interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
  online?: boolean;
  /** Draws a ring, e.g. for unseen status updates. */
  ring?: 'unseen' | 'seen' | null;
  icon?: React.ReactNode;
}

export function Avatar({ name, uri, size = 50, online, ring, icon }: AvatarProps) {
  const inner = size - (ring ? 8 : 0);
  return (
    <View
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring ? 2.5 : 0,
          borderColor: ring === 'unseen' ? Theme.colors.primary : Theme.colors.text.muted,
        },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: inner, height: inner, borderRadius: inner / 2 }} contentFit="cover" />
      ) : (
        <View style={[styles.placeholder, { width: inner, height: inner, borderRadius: inner / 2 }]}>
          {icon || <Text style={[styles.initials, { fontSize: inner * 0.38 }]}>{initials(name)}</Text>}
        </View>
      )}
      {online && <View style={[styles.online, { right: ring ? 2 : 0, bottom: ring ? 2 : 0 }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  placeholder: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: Theme.colors.primary, fontWeight: '700' },
  online: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: Theme.colors.status.online,
    borderWidth: 2,
    borderColor: Theme.colors.background,
  },
});
