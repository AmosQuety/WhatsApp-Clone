import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../src/constants/Theme';
import { SearchBar } from '../src/components/SearchBar';
import { useChat } from '../src/context/ChatContext';
import Chats from '../screens/home/Chats';
import Status from '../screens/home/Status';
import Calls from '../screens/home/Calls';

type Tab = 'chats' | 'status' | 'calls';
const TABS: { key: Tab; label: string }[] = [
  { key: 'chats', label: 'Chats' },
  { key: 'status', label: 'Status' },
  { key: 'calls', label: 'Calls' },
];

export default function HomeScreen() {
  const [tab, setTab] = useState<Tab>('chats');
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  const { totalUnread } = useChat();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.container}>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Text style={styles.brand}>Prism</Text>
        <View style={styles.icons}>
          <TouchableOpacity
            hitSlop={10}
            accessibilityLabel="Search"
            onPress={() => {
              setSearching((s) => !s);
              setSearch('');
            }}
          >
            <Ionicons name={searching ? 'close' : 'search'} size={22} color={Theme.colors.text.primary} />
          </TouchableOpacity>
          <TouchableOpacity hitSlop={10} accessibilityLabel="Settings" onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={22} color={Theme.colors.text.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tab, tab === t.key && styles.activeTab]}
            onPress={() => setTab(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
          >
            <Text style={[styles.tabText, tab === t.key && styles.activeTabText]}>{t.label}</Text>
            {t.key === 'chats' && totalUnread > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{totalUnread > 99 ? '99+' : totalUnread}</Text>
              </View>
            )}
          </TouchableOpacity>
        ))}
      </View>

      {searching && <SearchBar value={search} onChangeText={setSearch} placeholder={`Search ${tab}`} autoFocus />}

      <View style={{ flex: 1 }}>
        {tab === 'chats' && <Chats search={search} />}
        {tab === 'status' && <Status search={search} />}
        {tab === 'calls' && <Calls search={search} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
    backgroundColor: '#0b1222',
  },
  brand: { color: Theme.colors.primary, fontSize: 24, fontWeight: '800', letterSpacing: 0.5 },
  icons: { flexDirection: 'row', gap: 22 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#0b1222',
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  activeTab: { borderBottomColor: Theme.colors.primary },
  tabText: { color: Theme.colors.text.secondary, fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
  activeTabText: { color: Theme.colors.text.primary },
  tabBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: { color: '#0f172a', fontSize: 11, fontWeight: '800' },
});
