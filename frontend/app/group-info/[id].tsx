import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../../src/constants/Theme';
import { api, GroupMember, Profile } from '../../src/api';
import { useAuth } from '../../src/context/AuthContext';
import { useChat } from '../../src/context/ChatContext';
import { useStartCall } from '../../src/context/CallContext';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Avatar } from '../../src/components/Avatar';
import { SearchBar } from '../../src/components/SearchBar';
import { useUserSearch } from '../../src/hooks/useUserSearch';
import { confirm, notify } from '../../src/lib/confirm';
import { formatLastSeen } from '../../src/lib/time';
import { pickImage } from '../../src/lib/pickImage';
import { errorMessage } from '../../src/utils/apiClient';

export default function ChatInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const myUid = user?.id || '';
  const { chatById } = useChat();
  const startCall = useStartCall();
  const chat = chatById(id);
  const isGroup = chat?.type === 'group';
  const amAdmin = !!chat?.admins?.includes(myUid);

  const { data: members = [], isLoading } = useQuery({ queryKey: ['members', id], queryFn: () => api.members(id), enabled: !!id });
  const { data: other } = useQuery({
    queryKey: ['user', chat?.otherUid],
    queryFn: () => api.user(chat!.otherUid!),
    enabled: !!chat?.otherUid,
  });

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<GroupMember | null>(null);
  const { results } = useUserSearch(query);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['members', id] });
  const run = async (fn: () => Promise<unknown>, failTitle: string) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      notify(failTitle, errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!chat) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  const changePhoto = async () => {
    const picked = await pickImage({ square: true });
    if (!picked) return;
    await run(async () => {
      const url = await api.upload(picked.uri, { purpose: 'group-avatar', groupId: id, mimeType: picked.mimeType, fileName: picked.fileName });
      await api.updateGroup(id, { avatarUrl: url });
    }, "Couldn't change the photo");
  };

  const saveDetails = () =>
    run(async () => {
      await api.updateGroup(id, { name: name.trim() || chat.name, description: description.trim() });
      setEditing(false);
    }, "Couldn't save");

  const leave = async () => {
    if (!(await confirm(`Leave "${chat.name}"?`, "You won't get messages from this group any more.", 'Leave', true))) return;
    await run(async () => {
      await api.removeMember(id, myUid);
      router.replace('/');
    }, "Couldn't leave the group");
  };

  const add = (p: Profile) =>
    run(async () => {
      await api.addMembers(id, [p.uid]);
      setQuery('');
      setAdding(false);
    }, "Couldn't add them");

  return (
    <View style={styles.container}>
      <ScreenHeader title={isGroup ? 'Group info' : 'Contact info'} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.hero}>
          <TouchableOpacity disabled={!isGroup || !amAdmin} onPress={changePhoto} accessibilityLabel="Change group photo">
            <Avatar
              name={chat.name}
              uri={isGroup ? chat.avatarUrl : other?.avatarUrl}
              size={110}
              icon={isGroup && !chat.avatarUrl ? <Ionicons name="people" size={48} color={Theme.colors.primary} /> : undefined}
            />
            {isGroup && amAdmin && (
              <View style={styles.camera}>
                <Ionicons name="camera" size={16} color="#0f172a" />
              </View>
            )}
          </TouchableOpacity>

          {editing ? (
            <View style={styles.editBox}>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Group name" placeholderTextColor={Theme.colors.text.muted} maxLength={60} />
              <TextInput
                style={[styles.input, { minHeight: 70 }]}
                value={description}
                onChangeText={setDescription}
                placeholder="Group description"
                placeholderTextColor={Theme.colors.text.muted}
                multiline
                maxLength={500}
              />
              <View style={styles.editActions}>
                <TouchableOpacity onPress={() => setEditing(false)}>
                  <Text style={styles.link}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={saveDetails} disabled={busy}>
                  <Text style={[styles.link, { fontWeight: '800' }]}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              <Text style={styles.title}>{chat.name}</Text>
              <Text style={styles.sub}>
                {isGroup ? `Group · ${chat.memberUids.length} members` : other ? formatLastSeen(other.lastSeen) : ''}
              </Text>
              {isGroup && amAdmin && (
                <TouchableOpacity
                  onPress={() => {
                    setName(chat.name);
                    setDescription(chat.description || '');
                    setEditing(true);
                  }}
                >
                  <Text style={styles.link}>Edit name and description</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        {!isGroup && chat.otherUid && (
          <View style={styles.actions}>
            <Action icon="chatbubble" label="Message" onPress={() => router.back()} />
            <Action icon="call" label="Voice" onPress={() => startCall(chat.otherUid!, 'voice')} />
            <Action icon="videocam" label="Video" onPress={() => startCall(chat.otherUid!, 'video')} />
          </View>
        )}

        {(isGroup ? !!chat.description : !!other?.about) && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>{isGroup ? 'Description' : 'About'}</Text>
            <Text style={styles.cardText}>{isGroup ? chat.description : other?.about}</Text>
          </View>
        )}

        {isGroup && (
          <View style={styles.card}>
            <View style={styles.membersHead}>
              <Text style={styles.cardLabel}>{members.length} members</Text>
              {busy && <ActivityIndicator size="small" color={Theme.colors.primary} />}
            </View>
            {amAdmin && (
              <TouchableOpacity style={styles.memberRow} onPress={() => setAdding(true)} accessibilityLabel="Add members">
                <Avatar size={40} icon={<Ionicons name="person-add" size={18} color={Theme.colors.primary} />} />
                <Text style={[styles.memberName, { color: Theme.colors.primary }]}>Add members</Text>
              </TouchableOpacity>
            )}
            {isLoading && <ActivityIndicator color={Theme.colors.primary} />}
            {[...members].sort(byMemberOrder(myUid)).map((m) => (
              <TouchableOpacity
                key={m.uid}
                style={styles.memberRow}
                disabled={m.uid === myUid || !amAdmin}
                onPress={() => setMenuFor(m)}
                accessibilityLabel={m.name}
              >
                <Avatar name={m.name} uri={m.avatarUrl} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>{m.uid === myUid ? 'You' : m.name}</Text>
                  {!!m.about && (
                    <Text style={styles.memberAbout} numberOfLines={1}>
                      {m.about}
                    </Text>
                  )}
                </View>
                {m.role === 'admin' && <Text style={styles.adminTag}>Admin</Text>}
              </TouchableOpacity>
            ))}
          </View>
        )}

        {isGroup && (
          <TouchableOpacity style={styles.danger} onPress={leave} accessibilityLabel="Leave group">
            <Ionicons name="exit-outline" size={20} color={Theme.colors.status.busy} />
            <Text style={styles.dangerText}>Leave group</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Admin actions on a member */}
      <Modal visible={!!menuFor} transparent animationType="fade" onRequestClose={() => setMenuFor(null)}>
        <Pressable style={styles.overlay} onPress={() => setMenuFor(null)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{menuFor?.name}</Text>
            <SheetButton
              label="Message"
              onPress={async () => {
                const m = menuFor!;
                setMenuFor(null);
                const chatId = await api.startDirect(m.uid);
                router.push({ pathname: '/chat/[id]', params: { id: chatId } });
              }}
            />
            <SheetButton
              label={menuFor?.role === 'admin' ? 'Remove as admin' : 'Make group admin'}
              onPress={() => {
                const m = menuFor!;
                setMenuFor(null);
                void run(() => api.setAdmin(id, m.uid, m.role !== 'admin'), "Couldn't change their role");
              }}
            />
            <SheetButton
              label={`Remove ${menuFor?.name.split(' ')[0]}`}
              danger
              onPress={async () => {
                const m = menuFor!;
                setMenuFor(null);
                if (await confirm(`Remove ${m.name}?`, 'They will stop getting messages from this group.', 'Remove', true)) {
                  void run(() => api.removeMember(id, m.uid), "Couldn't remove them");
                }
              }}
            />
          </View>
        </Pressable>
      </Modal>

      {/* Add members */}
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <View style={styles.container}>
          <ScreenHeader title="Add members" onBack={() => setAdding(false)} />
          <SearchBar value={query} onChangeText={setQuery} placeholder="Search by name or email" autoFocus />
          <FlatList
            data={results.filter((r) => !chat.memberUids.includes(r.uid))}
            keyExtractor={(p) => p.uid}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity style={[styles.memberRow, { paddingHorizontal: 14 }]} onPress={() => add(item)} disabled={busy}>
                <Avatar name={item.name} uri={item.avatarUrl} size={40} />
                <Text style={styles.memberName}>{item.name}</Text>
                <Ionicons name="add-circle" size={24} color={Theme.colors.primary} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.emptySearch}>Type at least two letters to find people.</Text>}
          />
        </View>
      </Modal>
    </View>
  );
}

/** You first, then admins, then everyone else by name. */
function byMemberOrder(myUid: string) {
  return (a: GroupMember, b: GroupMember) => {
    if (a.uid === myUid) return -1;
    if (b.uid === myUid) return 1;
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.name.localeCompare(b.name);
  };
}

function Action({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.action} onPress={onPress} accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={Theme.colors.primary} />
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

function SheetButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <TouchableOpacity style={styles.sheetButton} onPress={onPress} accessibilityLabel={label}>
      <Text style={[styles.sheetButtonText, danger && { color: Theme.colors.status.busy }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.colors.background },
  hero: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  camera: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: Theme.colors.text.primary, fontSize: 24, fontWeight: '700', textAlign: 'center', paddingHorizontal: 20 },
  sub: { color: Theme.colors.text.secondary, fontSize: 14 },
  link: { color: Theme.colors.primary, fontSize: 14, fontWeight: '600', marginTop: 4 },
  editBox: { width: '100%', paddingHorizontal: 20, gap: 10 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 24 },
  input: {
    backgroundColor: Theme.colors.surface,
    color: Theme.colors.text.primary,
    borderRadius: Theme.borderRadius.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 12,
    fontSize: 16,
  },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 14, paddingBottom: 12 },
  action: {
    alignItems: 'center',
    gap: 6,
    width: 92,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  actionText: { color: Theme.colors.text.primary, fontSize: 13 },
  card: { backgroundColor: '#111a2e', marginHorizontal: 14, marginTop: 12, borderRadius: 14, padding: 14, gap: 4 },
  cardLabel: { color: Theme.colors.text.muted, fontSize: 13, fontWeight: '700' },
  cardText: { color: Theme.colors.text.primary, fontSize: 15, lineHeight: 21 },
  membersHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  memberName: { flex: 1, color: Theme.colors.text.primary, fontSize: 16 },
  memberAbout: { color: Theme.colors.text.secondary, fontSize: 12 },
  adminTag: {
    color: Theme.colors.status.online,
    fontSize: 11,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: Theme.colors.status.online,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  danger: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 14, marginTop: 12, padding: 16, backgroundColor: '#111a2e', borderRadius: 14 },
  dangerText: { color: Theme.colors.status.busy, fontSize: 16, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(2,6,23,0.7)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: '#111a2e', borderRadius: 16, padding: 8, borderWidth: 1, borderColor: Theme.colors.border, width: '100%', maxWidth: 360, alignSelf: 'center' },
  sheetTitle: { color: Theme.colors.text.muted, fontSize: 13, fontWeight: '700', padding: 12 },
  sheetButton: { padding: 14 },
  sheetButtonText: { color: Theme.colors.text.primary, fontSize: 16 },
  emptySearch: { color: Theme.colors.text.secondary, textAlign: 'center', padding: 30 },
});
