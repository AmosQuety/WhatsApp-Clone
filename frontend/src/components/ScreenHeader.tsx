import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../constants/Theme';

interface Props {
  title: string;
  subtitle?: string | null;
  onBack?: () => void;
  right?: React.ReactNode;
  left?: React.ReactNode;
  onPressTitle?: () => void;
}

/** The app's top bar: back arrow, title (+ optional subtitle), actions on the right. */
export function ScreenHeader({ title, subtitle, onBack, right, left, onPressTitle }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const back = onBack || (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity onPress={back} hitSlop={12} accessibilityLabel="Back">
        <Ionicons name="arrow-back" size={24} color={Theme.colors.primary} />
      </TouchableOpacity>
      {left}
      <TouchableOpacity style={styles.titleBox} onPress={onPressTitle} disabled={!onPressTitle} activeOpacity={0.7}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </TouchableOpacity>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

export function HeaderButton({ icon, onPress, label, color }: { icon: any; onPress: () => void; label: string; color?: string }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityLabel={label} style={styles.button}>
      <Ionicons name={icon} size={22} color={color || Theme.colors.primary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: '#0b1222',
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    gap: 12,
  },
  titleBox: { flex: 1 },
  title: { color: Theme.colors.text.primary, fontSize: 18, fontWeight: '700' },
  subtitle: { color: Theme.colors.text.secondary, fontSize: 12, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: { padding: 6 },
});
