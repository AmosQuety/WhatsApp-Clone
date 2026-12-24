import React, { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../src/constants/Theme';
import { api, Profile } from '../src/api';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { SearchBar } from '../src/components/SearchBar';
import { Avatar } from '../src/components/Avatar';
import { useUserSearch } from '../src/hooks/useUserSearch';
import { useChat } from '../src/context/ChatContext';
import { errorMessage } from '../src/utils/apiClient';
import { notify } from '../src/lib/confirm';

/** Two steps: pick members, then name the group. */
export default function NewGroup() {
  const router = useRouter();
  const { chats } = useChat();
  const [step, setStep] = useState<'members' | 'name'>('members');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Profile[]>([]);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const { results, loading } = useUserSearch(query);

  const recent: Profile[] = chats
    .filter((c) => c.type === 'direct' && c.otherUid)
    .map((c) => ({ uid: c.otherUid!, name: c.name, about: '', avatarUrl: c.avatarUrl || null }));
  const people = query.trim().length >= 2 ? results : recent;

  const toggle = (p: Profile) =>
    setSelected((list) => (list.some((s) => s.uid === p.uid) ? list.filter((s) => s.uid !== p.uid) : [...list, p]));

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const id = await api.createGroup(name.trim(), selected.map((s) => s.uid));
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      notify("Couldn't create the group", errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  if (step === 'name') {
    return (
      <View style={styles.container}>
        <ScreenHeader title="New group" subtitle={`${selected.length} member${selected.length === 1 ? '' : 's'} plus you`} onBack={() => setStep('members')} />
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Group name"
            placeholderTextColor={Theme.colors.text.muted}
            maxLength={60}
            autoFocus
            accessibilityLabel="Group name"
            onSubmitEditing={create}
          />
          <Text style={styles.hint}>You’ll be the group admin. You can add a description and more people later.</Text>
          <TouchableOpacity
            style={[styles.primary, (!name.trim() || creating) && { opacity: 0.5 }]}
            onPress={create}
            disabled={!name.trim() || creating}
            accessibilityLabel="Create group"
          >
            {creating ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Create group</Text>}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Add members"
        subtitle={selected.length ? `${selected.length} selected` : 'Search for people to add'}
        right={
          <TouchableOpacity onPress={() => setStep('name')} accessibilityLabel="Next" hitSlop={10}>
            <Text style={styles.next}>Next</Text>
          </TouchableOpacity>
        }
      />
      {selected.length > 0 && (
        <ScrollView horizontal style={styles.chips} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
          {selected.map((p) => (
            <TouchableOpacity key={p.uid} style={styles.chip} onPress={() => toggle(p)} accessibilityLabel={`Remove ${p.name}`}>
              <Text style={styles.chipText}>{p.name}</Text>
              <Ionicons name="close" size={14} color={Theme.colors.text.secondary} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search by name or email" />
      {loading && <ActivityIndicator color={Theme.colors.primary} />}
      <FlatList
        data={people}
        keyExtractor={(p) => p.uid}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const on = selected.some((s) => s.uid === item.uid);
          return (
            <TouchableOpacity style={styles.row} onPress={() => toggle(item)} accessibilityLabel={`${on ? 'Unselect' : 'Select'} ${item.name}`}>
              <Avatar name={item.name} uri={item.avatarUrl} size={44} />
              <Text style={styles.name}>{item.name}</Text>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? Theme.colors.primary : Theme.colors.text.muted} />
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.empty}>{query.trim().length >= 2 && !loading ? 'Nobody found.' : 'Type a name or email to find people.'}</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  next: { color: Theme.colors.primary, fontWeight: '700', fontSize: 16 },
  chips: { flexGrow: 0, paddingTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Theme.colors.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: Theme.colors.text.primary, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 10 },
  name: { flex: 1, color: Theme.colors.text.primary, fontSize: 16 },
  empty: { color: Theme.colors.text.secondary, textAlign: 'center', padding: 30 },
  form: { padding: 20, gap: 14 },
  input: {
    backgroundColor: Theme.colors.surface,
    color: Theme.colors.text.primary,
    borderRadius: Theme.borderRadius.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    fontSize: 16,
  },
  hint: { color: Theme.colors.text.secondary, fontSize: 13, lineHeight: 19 },
  primary: { backgroundColor: Theme.colors.primary, borderRadius: Theme.borderRadius.md, padding: 15, alignItems: 'center', marginTop: 8 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
