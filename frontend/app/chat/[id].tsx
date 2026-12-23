import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { Theme } from '../../src/constants/Theme';
import { useAuth } from '../../src/context/AuthContext';
import { useChat } from '../../src/context/ChatContext';
import { useStartCall } from '../../src/context/CallContext';
import { useChatRoom } from '../../src/hooks/useChatRoom';
import { api } from '../../src/api';
import { ScreenHeader, HeaderButton } from '../../src/components/ScreenHeader';
import { Avatar } from '../../src/components/Avatar';
import { MessageBubble } from '../../src/components/MessageBubble';
import { ChatRow, Message, QUICK_REACTIONS, buildChatRows, receiptFor, typingLabel } from '../../src/lib/chat';
import { formatDayLabel, formatLastSeen } from '../../src/lib/time';
import { pickImage } from '../../src/lib/pickImage';
import { confirm, notify } from '../../src/lib/confirm';
import { errorMessage } from '../../src/utils/apiClient';

export default function ChatRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const myUid = user?.id || '';
  const { chatById } = useChat();
  const startCall = useStartCall();
  const chat = chatById(id);
  const room = useChatRoom(id);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [ghostOn, setGhostOn] = useState(false);
  const [ghostPicker, setGhostPicker] = useState(false);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [actionsFor, setActionsFor] = useState<Message | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const inputRef = useRef<TextInput>(null);

  // Names (and roles) of everyone in the chat.
  const { data: memberProfiles = [] } = useQuery({
    queryKey: ['members', id],
    queryFn: () => api.members(id),
    enabled: !!id,
    refetchInterval: 60000,
  });
  const names = useMemo(() => Object.fromEntries(memberProfiles.map((m) => [m.uid, m.name])), [memberProfiles]);

  // The other person, for "last seen".
  const otherUid = chat?.otherUid;
  const { data: other } = useQuery({
    queryKey: ['user', otherUid],
    queryFn: () => api.user(otherUid!),
    enabled: !!otherUid,
    refetchInterval: 60000,
  });

  const isGroup = chat?.type === 'group';
  const typing = typingLabel(room.typing, myUid, isGroup);
  const subtitle =
    typing ||
    (isGroup
      ? memberProfiles
          .map((m) => (m.uid === myUid ? 'You' : m.name.split(' ')[0]))
          .sort((a, b) => (a === 'You' ? 1 : b === 'You' ? -1 : a.localeCompare(b)))
          .join(', ')
      : other
        ? formatLastSeen(other.lastSeen)
        : null);

  // Mark as read when opened and whenever someone else's message arrives.
  const lastOtherId = [...room.messages].reverse().find((m) => m.senderId !== myUid && !m.pending)?.id;
  useEffect(() => {
    if (!id || !myUid) return;
    const timer = setTimeout(() => api.markRead(id).catch(() => {}), 400);
    return () => clearTimeout(timer);
  }, [id, myUid, lastOtherId]);

  // Rows for an inverted list: newest at the bottom, separators above each day.
  const rows = useMemo(() => buildChatRows(room.messages).reverse(), [room.messages]);

  const visibleTo = ghostOn && recipients.length ? recipients : undefined;

  const handleSend = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    const reply = replyTo;
    setReplyTo(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await room.send({ text: body, visibleTo, replyTo: reply });
  };

  const handlePhoto = async () => {
    const picked = await pickImage();
    if (!picked || !id) return;
    const caption = text.trim();
    setText('');
    const reply = replyTo;
    setReplyTo(null);
    await room.send({
      type: 'image',
      text: caption,
      localUri: picked.uri,
      upload: () => api.upload(picked.uri, { purpose: 'chat', groupId: id, mimeType: picked.mimeType, fileName: picked.fileName }),
      visibleTo,
      replyTo: reply,
    });
  };

  const toggleGhost = (on: boolean) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setGhostOn(on);
    if (on) setGhostPicker(true);
    else setRecipients([]);
  };

  const react = async (m: Message, emoji: string) => {
    setActionsFor(null);
    const current = m.reactions?.[myUid];
    try {
      await api.react(id, m.id, current === emoji ? null : emoji);
    } catch (e) {
      notify("Couldn't react", errorMessage(e));
    }
  };

  const remove = async (m: Message) => {
    setActionsFor(null);
    if (!(await confirm('Delete for everyone?', 'Everyone in this chat will see "This message was deleted".', 'Delete', true))) return;
    try {
      await api.deleteMessage(id, m.id);
    } catch (e) {
      notify("Couldn't delete", errorMessage(e));
    }
  };

  const onFailed = async (m: Message) => {
    if (await confirm('Message not sent', 'Try sending it again?', 'Retry')) room.retry(m.id);
    else room.discard(m.id);
  };

  const renderRow = ({ item }: { item: ChatRow }) => {
    if (item.kind === 'day') {
      return (
        <View style={styles.day}>
          <Text style={styles.dayText}>{formatDayLabel(item.at)}</Text>
        </View>
      );
    }
    const m = item.message;
    const mine = m.senderId === myUid;
    return (
      <MessageBubble
        message={m}
        mine={mine}
        showName={item.showName}
        isGroup={isGroup}
        myUid={myUid}
        receipt={mine ? receiptFor(m, room.members, myUid) : 'sent'}
        names={names}
        onLongPress={setActionsFor}
        onPressImage={setViewer}
        onPressReaction={react}
        onPressFailed={onFailed}
      />
    );
  };

  if (!chat && room.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  const title = chat?.name || 'Chat';

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        onPressTitle={() => router.push({ pathname: '/group-info/[id]', params: { id } })}
        left={
          <Avatar
            name={title}
            uri={chat?.avatarUrl || other?.avatarUrl}
            size={38}
            icon={isGroup && !chat?.avatarUrl ? <Ionicons name="people" size={18} color={Theme.colors.primary} /> : undefined}
          />
        }
        right={
          !isGroup && otherUid ? (
            <>
              <HeaderButton icon="videocam" label="Video call" onPress={() => startCall(otherUid, 'video')} />
              <HeaderButton icon="call" label="Voice call" onPress={() => startCall(otherUid, 'voice')} />
            </>
          ) : (
            <HeaderButton icon="information-circle-outline" label="Group info" onPress={() => router.push({ pathname: '/group-info/[id]', params: { id } })} />
          )
        }
      />

      <FlatList
        inverted
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        contentContainerStyle={styles.list}
        onEndReached={room.loadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          room.hasMore && room.messages.length >= 50 ? <ActivityIndicator color={Theme.colors.text.muted} style={{ margin: 12 }} /> : null
        }
        ListEmptyComponent={
          room.loading ? (
            <ActivityIndicator color={Theme.colors.primary} style={{ marginTop: 40 }} />
          ) : (
            <Text style={styles.empty}>No messages yet. Say hi 👋</Text>
          )
        }
      />

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.ghostRow}>
          <Pressable onPress={() => ghostOn && setGhostPicker(true)} style={styles.ghostInfo} accessibilityLabel="Ghost Mode recipients">
            <Ionicons name={ghostOn ? 'eye-off' : 'eye-outline'} size={15} color={ghostOn ? Theme.colors.secondary : Theme.colors.text.muted} />
            <Text style={[styles.ghostLabel, ghostOn && { color: Theme.colors.secondary }]} numberOfLines={1}>
              {ghostOn
                ? recipients.length
                  ? `Ghost Mode: only ${recipients.map((u) => names[u]?.split(' ')[0] || 'someone').join(', ')}`
                  : 'Ghost Mode: pick who sees it'
                : 'Ghost Mode'}
            </Text>
          </Pressable>
          <Switch
            value={ghostOn}
            onValueChange={toggleGhost}
            trackColor={{ false: Theme.colors.border, true: 'rgba(251,191,36,0.35)' }}
            thumbColor={ghostOn ? Theme.colors.secondary : Theme.colors.text.muted}
            accessibilityLabel="Ghost Mode"
          />
        </View>

        {replyTo && (
          <View style={styles.replyBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.replyName}>Replying to {replyTo.senderId === myUid ? 'yourself' : replyTo.senderName}</Text>
              <Text style={styles.replyText} numberOfLines={1}>
                {replyTo.type === 'image' ? '📷 Photo' : replyTo.text}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={10} accessibilityLabel="Cancel reply">
              <Ionicons name="close" size={20} color={Theme.colors.text.secondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.inputRow}>
          <TouchableOpacity style={styles.attach} onPress={handlePhoto} accessibilityLabel="Send a photo">
            <Ionicons name="image-outline" size={24} color={Theme.colors.primary} />
          </TouchableOpacity>
          <TextInput
            ref={inputRef}
            style={styles.input}
            placeholder={ghostOn ? 'Ghost message…' : 'Message'}
            placeholderTextColor={Theme.colors.text.muted}
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (t) room.notifyTyping();
              else room.stopTyping();
            }}
            multiline
            maxLength={4096}
            accessibilityLabel="Message"
            onKeyPress={(e: any) => {
              // On web, Enter sends and Shift+Enter makes a new line.
              if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                e.preventDefault?.();
                void handleSend();
              }
            }}
          />
          <TouchableOpacity
            style={[styles.send, !text.trim() && { opacity: 0.5 }]}
            onPress={handleSend}
            disabled={!text.trim()}
            accessibilityLabel="Send"
          >
            <Ionicons name="send" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Long-press menu */}
      <Modal visible={!!actionsFor} transparent animationType="fade" onRequestClose={() => setActionsFor(null)}>
        <Pressable style={styles.overlay} onPress={() => setActionsFor(null)}>
          <View style={styles.sheet}>
            <View style={styles.quick}>
              {QUICK_REACTIONS.map((e) => (
                <TouchableOpacity
                  key={e}
                  onPress={() => actionsFor && react(actionsFor, e)}
                  style={[styles.quickBtn, actionsFor?.reactions?.[myUid] === e && styles.quickOn]}
                  accessibilityLabel={`React ${e}`}
                >
                  <Text style={{ fontSize: 26 }}>{e}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <SheetItem
              icon="arrow-undo-outline"
              label="Reply"
              onPress={() => {
                setReplyTo(actionsFor);
                setActionsFor(null);
                inputRef.current?.focus();
              }}
            />
            {!!actionsFor?.text && (
              <SheetItem
                icon="copy-outline"
                label="Copy"
                onPress={async () => {
                  await Clipboard.setStringAsync(actionsFor.text);
                  setActionsFor(null);
                }}
              />
            )}
            {actionsFor?.senderId === myUid && (
              <SheetItem icon="trash-outline" label="Delete for everyone" danger onPress={() => actionsFor && remove(actionsFor)} />
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Ghost Mode recipients */}
      <Modal visible={ghostPicker} transparent animationType="slide" onRequestClose={() => setGhostPicker(false)}>
        <Pressable style={[styles.overlay, { justifyContent: 'flex-end' }]} onPress={() => setGhostPicker(false)}>
          <Pressable style={[styles.picker, { paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
            <Text style={styles.pickerTitle}>Who should see your ghost messages?</Text>
            <Text style={styles.pickerSub}>Everyone else in this chat won’t see them, or know they were sent.</Text>
            <FlatList
              data={memberProfiles.filter((m) => m.uid !== myUid)}
              keyExtractor={(m) => m.uid}
              style={{ maxHeight: 320 }}
              renderItem={({ item }) => {
                const on = recipients.includes(item.uid);
                return (
                  <TouchableOpacity
                    style={styles.pickRow}
                    onPress={() => setRecipients((r) => (on ? r.filter((u) => u !== item.uid) : [...r, item.uid]))}
                    accessibilityLabel={`${on ? 'Unselect' : 'Select'} ${item.name}`}
                  >
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={Theme.colors.secondary} />
                    <Avatar name={item.name} uri={item.avatarUrl} size={36} />
                    <Text style={styles.pickName}>{item.name}</Text>
                  </TouchableOpacity>
                );
              }}
            />
            <TouchableOpacity
              style={styles.pickDone}
              onPress={() => {
                setGhostPicker(false);
                if (!recipients.length) setGhostOn(false);
              }}
            >
              <Text style={styles.pickDoneText}>{recipients.length ? `Done (${recipients.length})` : 'Cancel'}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Full-screen photo */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewer(null)} accessibilityLabel="Close photo">
          {viewer && <Image source={{ uri: viewer }} style={{ width: '100%', height: '80%' }} contentFit="contain" />}
          <Ionicons name="close" size={28} color="#fff" style={[styles.viewerClose, { top: insets.top + 12 }]} />
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function SheetItem({ icon, label, onPress, danger }: { icon: any; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <TouchableOpacity style={styles.sheetItem} onPress={onPress} accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={danger ? Theme.colors.status.busy : Theme.colors.text.primary} />
      <Text style={[styles.sheetLabel, danger && { color: Theme.colors.status.busy }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.colors.background },
  list: { paddingHorizontal: 10, paddingVertical: 12 },
  empty: { color: Theme.colors.text.secondary, textAlign: 'center', marginTop: 40, transform: [{ scaleY: -1 }] },
  day: { alignSelf: 'center', backgroundColor: '#1e293b', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 4, marginVertical: 10 },
  dayText: { color: Theme.colors.text.secondary, fontSize: 12, fontWeight: '600' },
  composer: { backgroundColor: '#0b1222', borderTopWidth: 1, borderTopColor: Theme.colors.border, paddingHorizontal: 10, paddingTop: 6 },
  ghostRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  ghostInfo: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  ghostLabel: { color: Theme.colors.text.muted, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Theme.colors.surface,
    borderLeftWidth: 3,
    borderLeftColor: Theme.colors.secondary,
    borderRadius: 8,
    padding: 8,
    marginTop: 4,
  },
  replyName: { color: Theme.colors.secondary, fontSize: 12, fontWeight: '700' },
  replyText: { color: Theme.colors.text.secondary, fontSize: 13 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 6 },
  attach: { padding: 8 },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    backgroundColor: Theme.colors.background,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    color: Theme.colors.text.primary,
    fontSize: 16,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: Theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(2,6,23,0.7)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: '#111a2e', borderRadius: 18, padding: 10, borderWidth: 1, borderColor: Theme.colors.border, alignSelf: 'center', width: '100%', maxWidth: 380 },
  quick: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: Theme.colors.border, marginBottom: 4 },
  quickBtn: { padding: 6, borderRadius: 20 },
  quickOn: { backgroundColor: 'rgba(56,189,248,0.2)' },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  sheetLabel: { color: Theme.colors.text.primary, fontSize: 16 },
  picker: { backgroundColor: '#111a2e', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 8 },
  pickerTitle: { color: Theme.colors.text.primary, fontSize: 18, fontWeight: '700' },
  pickerSub: { color: Theme.colors.text.secondary, fontSize: 13, marginBottom: 8 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  pickName: { color: Theme.colors.text.primary, fontSize: 16 },
  pickDone: { backgroundColor: Theme.colors.secondary, borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 8 },
  pickDoneText: { color: '#0f172a', fontWeight: '800', fontSize: 16 },
  viewer: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  viewerClose: { position: 'absolute', right: 20 },
});
