import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useChat } from '../../src/context/ChatContext';
import { useStartCall } from '../../src/context/CallContext';
import { Theme } from '../../src/constants/Theme';
import { api } from '../../src/api';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { SearchBar } from '../../src/components/SearchBar';
import { Avatar } from '../../src/components/Avatar';
import { EmptyState } from '../../src/components/EmptyState';
import { useUserSearch } from '../../src/hooks/useUserSearch';
import { errorMessage } from '../../src/utils/apiClient';
import { notify } from '../../src/lib/confirm';

interface Person {
  uid: string;
  name: string;
  about?: string;
  email?: string;
  avatarUrl?: string | null;
}

export default function Contacts() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const callMode = mode === 'call';
  const { chats } = useChat();
  const startCall = useStartCall();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const { results, loading } = useUserSearch(query);

  // With no search typed, show the people you already have direct chats with.
  const recent: Person[] = useMemo(
    () =>
      chats
        .filter((c) => c.type === 'direct' && c.otherUid)
        .map((c) => ({ uid: c.otherUid!, name: c.name, avatarUrl: c.avatarUrl })),
    [chats]
  );
  const people: Person[] = query.trim().length >= 2 ? results : recent;

  const openChat = async (person: Person) => {
    setOpening(person.uid);
    try {
      const id = await api.startDirect(person.uid);
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      notify("Couldn't open the chat", errorMessage(e));
    } finally {
      setOpening(null);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={callMode ? 'New call' : 'New chat'} subtitle={callMode ? 'Choose someone to call' : null} />
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search by name or email" autoFocus />

      <FlatList
        data={people}
        keyExtractor={(p) => p.uid}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={people.length ? undefined : { flexGrow: 1 }}
        ListHeaderComponent={
          <View>
            {!callMode && !query && (
              <TouchableOpacity style={styles.row} onPress={() => router.push('/new-group')} accessibilityLabel="New group">
                <Avatar size={46} icon={<Ionicons name="people" size={22} color={Theme.colors.primary} />} />
                <Text style={[styles.name, { color: Theme.colors.primary }]}>New group</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.section}>
              {query.trim().length >= 2 ? 'PEOPLE ON PRISM' : recent.length ? 'YOUR CHATS' : ''}
            </Text>
            {loading && <ActivityIndicator color={Theme.colors.primary} style={{ marginTop: 16 }} />}
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.row}
            onPress={() => (callMode ? startCall(item.uid, 'voice') : openChat(item))}
            disabled={opening === item.uid}
            accessibilityLabel={callMode ? `Call ${item.name}` : `Chat with ${item.name}`}
          >
            <Avatar name={item.name} uri={item.avatarUrl} size={46} />
            <View style={styles.body}>
              <Text style={styles.name}>{item.name}</Text>
              {!!(item.about || item.email) && (
                <Text style={styles.sub} numberOfLines={1}>
                  {item.about || item.email}
                </Text>
              )}
            </View>
            {opening === item.uid ? (
              <ActivityIndicator color={Theme.colors.primary} />
            ) : callMode ? (
              <View style={styles.callIcons}>
                <TouchableOpacity hitSlop={8} onPress={() => startCall(item.uid, 'voice')} accessibilityLabel={`Voice call ${item.name}`}>
                  <Ionicons name="call" size={22} color={Theme.colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity hitSlop={8} onPress={() => startCall(item.uid, 'video')} accessibilityLabel={`Video call ${item.name}`}>
                  <Ionicons name="videocam" size={22} color={Theme.colors.primary} />
                </TouchableOpacity>
              </View>
            ) : (
              <Ionicons name="chatbubble-outline" size={20} color={Theme.colors.text.muted} />
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          loading ? null : query.trim().length >= 2 ? (
            <EmptyState icon="person-outline" title="Nobody found" body={`No one on Prism matches "${query.trim()}".`} />
          ) : (
            <EmptyState icon="search" title="Find people" body="Type at least two letters of a name, or a full email address." />
          )
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 10 },
  body: { flex: 1, gap: 2 },
  name: { color: Theme.colors.text.primary, fontSize: 16, fontWeight: '600' },
  sub: { color: Theme.colors.text.secondary, fontSize: 13 },
  section: { color: Theme.colors.text.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  callIcons: { flexDirection: 'row', gap: 18 },
});
