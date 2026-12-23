import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../constants/Theme';

export function EmptyState({ icon, title, body }: { icon: any; title: string; body?: string }) {
  return (
    <View style={styles.box}>
      <Ionicons name={icon} size={46} color={Theme.colors.text.muted} />
      <Text style={styles.title}>{title}</Text>
      {!!body && <Text style={styles.body}>{body}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', padding: 40, gap: 10, flexGrow: 1 },
  title: { color: Theme.colors.text.primary, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  body: { color: Theme.colors.text.secondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
