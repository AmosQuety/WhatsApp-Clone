import React, { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useChat } from '../../src/context/ChatContext';
import { useAuth } from '../../src/context/AuthContext';
import { Theme } from '../../src/constants/Theme';
import { Avatar } from '../../src/components/Avatar';
import { Fab } from '../../src/components/Fab';
import { EmptyState } from '../../src/components/EmptyState';
import { formatChatTime } from '../../src/lib/time';
import type { ChatSummary } from '../../src/api';

function preview(chat: ChatSummary, myUid: string) {
  const last = chat.lastMessage;
  if (!last?.text) return chat.type === 'direct' ? 'Say hi 👋' : 'No messages yet';
  if (last.type === 'system' || last.type === 'deleted') return last.text;
  if (last.senderId === myUid) return `You: ${last.text}`;
  if (chat.type === 'group' && last.senderName) return `${last.senderName.split(' ')[0]}: ${last.text}`;
  return last.text;
}

export default function Chats({ search = '' }: { search?: string }) {
  const { chats, loadingChats } = useChat();
  const { user } = useAuth();
  const router = useRouter();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? chats.filter((c) => c.name.toLowerCase().includes(q)) : chats;
  }, [chats, search]);

  if (loadingChats) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={filtered.length ? { paddingBottom: 100 } : { flexGrow: 1 }}
        renderItem={({ item }) => {
          const unread = item.unreadCount > 0;
          return (
            <TouchableOpacity
              style={styles.row}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
              accessibilityLabel={`Chat with ${item.name}`}
            >
              <Avatar
                name={item.name}
                uri={item.avatarUrl}
                size={52}
                icon={item.type === 'group' && !item.avatarUrl ? <Ionicons name="people" size={24} color={Theme.colors.primary} /> : undefined}
              />
              <View style={styles.body}>
                <View style={styles.line}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[styles.time, unread && styles.timeUnread]}>
                    {formatChatTime(item.lastMessage?.createdAt || item.updatedAt)}
                  </Text>
                </View>
                <View style={styles.line}>
                  <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
                    {preview(item, user?.id || '')}
                  </Text>
                  {unread && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          search ? (
            <EmptyState icon="search" title="No chats match" body={`Nothing called "${search}".`} />
          ) : (
            <EmptyState
              icon="chatbubbles-outline"
              title="No chats yet"
              body="Tap the button below to find someone or start a group."
            />
          )
        }
      />
      <Fab icon="chatbubble-ellipses" label="New chat" onPress={() => router.push('/contacts')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 14 },
  body: {
    flex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
    paddingBottom: 11,
    gap: 4,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, color: Theme.colors.text.primary, fontSize: 16, fontWeight: '600' },
  time: { color: Theme.colors.text.muted, fontSize: 12 },
  timeUnread: { color: Theme.colors.primary, fontWeight: '700' },
  preview: { flex: 1, color: Theme.colors.text.secondary, fontSize: 14 },
  previewUnread: { color: Theme.colors.text.primary },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#0f172a', fontSize: 12, fontWeight: '800' },
});
