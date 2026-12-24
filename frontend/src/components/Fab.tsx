import { StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../constants/Theme';

export function Fab({ icon, onPress, label, small, style }: { icon: any; onPress: () => void; label: string; small?: boolean; style?: ViewStyle }) {
  const size = small ? 44 : 58;
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.fab, { width: size, height: size, borderRadius: size / 2 }, small && styles.small, style]}
    >
      <Ionicons name={icon} size={small ? 20 : 26} color={small ? Theme.colors.primary : '#fff'} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 22,
    bottom: 26,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadows.md,
  },
  small: { backgroundColor: '#1e293b', borderWidth: 1, borderColor: Theme.colors.border, bottom: 96, right: 29 },
});
