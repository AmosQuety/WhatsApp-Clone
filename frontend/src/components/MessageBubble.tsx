import React, { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../constants/Theme';
import { Message, Receipt, isGhost, summarizeReactions } from '../lib/chat';
import { formatClock } from '../lib/time';
import { Ticks } from './Ticks';

interface Props {
  message: Message;
  mine: boolean;
  showName: boolean;
  isGroup: boolean;
  myUid: string;
  receipt: Receipt;
  /** Names for Ghost Mode recipients, by uid. */
  names: Record<string, string>;
  onLongPress: (m: Message) => void;
  onPressImage: (uri: string) => void;
  onPressReaction: (m: Message, emoji: string) => void;
  onPressFailed: (m: Message) => void;
}

function MessageBubbleBase({
  message: m,
  mine,
  showName,
  isGroup,
  myUid,
  receipt,
  names,
  onLongPress,
  onPressImage,
  onPressReaction,
  onPressFailed,
}: Props) {
  if (m.type === 'system') {
    return (
      <View style={styles.system}>
        <Text style={styles.systemText}>{m.text}</Text>
      </View>
    );
  }

  const ghost = isGhost(m);
  const reactions = summarizeReactions(m.reactions, myUid);
  const ghostNames = ghost
    ? m.visibleTo.filter((u) => u !== m.senderId).map((u) => (u === myUid ? 'you' : names[u]?.split(' ')[0] || 'someone'))
    : [];

  return (
    <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapTheirs, reactions.length > 0 && { marginBottom: 18 }]}>
      <Pressable
        onLongPress={() => !m.pending && !m.failed && !m.deleted && onLongPress(m)}
        onPress={() => m.failed && onPressFailed(m)}
        delayLongPress={300}
        style={[
          styles.bubble,
          mine ? styles.mine : styles.theirs,
          ghost && styles.ghost,
          m.type === 'image' && !m.deleted && styles.imageBubble,
        ]}
        accessibilityLabel={`${mine ? 'You' : m.senderName || 'Message'}: ${m.deleted ? 'deleted message' : m.text || 'photo'}`}
      >
        {isGroup && !mine && showName && <Text style={styles.sender}>{m.senderName}</Text>}

        {ghost && (
          <View style={styles.ghostTag}>
            <Ionicons name="eye-off" size={11} color={Theme.colors.secondary} />
            <Text style={styles.ghostText} numberOfLines={1}>
              {mine ? `Only ${ghostNames.join(', ') || 'you'}` : 'Ghost message for you'}
            </Text>
          </View>
        )}

        {m.replyTo && !m.deleted && (
          <View style={styles.reply}>
            <Text style={styles.replyName}>{m.replyTo.senderId === myUid ? 'You' : m.replyTo.senderName || 'Message'}</Text>
            <Text style={styles.replyText} numberOfLines={2}>
              {m.replyTo.text}
            </Text>
          </View>
        )}

        {m.deleted ? (
          <View style={styles.deletedRow}>
            <Ionicons name="ban-outline" size={14} color={Theme.colors.text.muted} />
            <Text style={styles.deleted}>{mine ? 'You deleted this message' : 'This message was deleted'}</Text>
          </View>
        ) : m.type === 'image' && m.mediaUrl ? (
          <Pressable onPress={() => onPressImage(m.mediaUrl!)} onLongPress={() => !m.pending && onLongPress(m)} accessibilityLabel="Open photo">
            <Image source={{ uri: m.mediaUrl }} style={styles.image} contentFit="cover" transition={150} />
            {m.pending && (
              <View style={styles.uploading}>
                <ActivityIndicator color="#fff" />
              </View>
            )}
          </Pressable>
        ) : null}

        {!m.deleted && !!m.text && <Text style={[styles.text, m.type === 'image' && styles.caption]}>{m.text}</Text>}

        <View style={styles.footer}>
          <Text style={styles.time}>{formatClock(m.createdAt)}</Text>
          {mine && !m.deleted && <Ticks state={receipt} size={14} />}
        </View>
        {m.failed && <Text style={styles.failed}>Not sent. Tap to retry.</Text>}
      </Pressable>

      {reactions.length > 0 && (
        <View style={[styles.reactions, mine ? { right: 8 } : { left: 8 }]}>
          {reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onPressReaction(m, r.emoji)}
              style={[styles.reaction, r.mine && styles.reactionMine]}
              accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? ', yours' : ''}`}
            >
              <Text style={styles.reactionText}>
                {r.emoji}
                {r.count > 1 ? ` ${r.count}` : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleBase);

const styles = StyleSheet.create({
  wrap: { marginVertical: 2, maxWidth: '85%' },
  wrapMine: { alignSelf: 'flex-end' },
  wrapTheirs: { alignSelf: 'flex-start' },
  bubble: { paddingHorizontal: 11, paddingTop: 7, paddingBottom: 5, borderRadius: 16, ...Theme.shadows.sm },
  mine: { backgroundColor: Theme.colors.bubbles.my.bg, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: '#1e293b', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: Theme.colors.border },
  ghost: { borderWidth: 1, borderColor: Theme.colors.bubbles.ghost.border, borderStyle: 'dashed' },
  imageBubble: { padding: 4, width: 250 },
  sender: { color: Theme.colors.text.accent, fontSize: 12, fontWeight: '700', marginBottom: 2 },
  ghostTag: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  ghostText: { color: Theme.colors.secondary, fontSize: 11, fontWeight: '600' },
  reply: {
    backgroundColor: 'rgba(2,6,23,0.35)',
    borderLeftWidth: 3,
    borderLeftColor: Theme.colors.secondary,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 4,
  },
  replyName: { color: Theme.colors.secondary, fontSize: 12, fontWeight: '700' },
  replyText: { color: Theme.colors.text.secondary, fontSize: 13 },
  text: { color: Theme.colors.text.primary, fontSize: 16, lineHeight: 22 },
  caption: { paddingHorizontal: 6, paddingTop: 4 },
  deletedRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  deleted: { color: Theme.colors.text.muted, fontStyle: 'italic', fontSize: 15 },
  image: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#0b1222' },
  uploading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12 },
  footer: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 4, marginTop: 2, paddingHorizontal: 2 },
  time: { color: 'rgba(248,250,252,0.6)', fontSize: 11 },
  failed: { color: '#fecaca', fontSize: 12, marginTop: 2 },
  system: {
    alignSelf: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    maxWidth: '85%',
  },
  systemText: { color: Theme.colors.text.secondary, fontSize: 12, fontWeight: '500', textAlign: 'center' },
  reactions: { position: 'absolute', bottom: -16, flexDirection: 'row', gap: 4 },
  reaction: {
    backgroundColor: '#0b1222',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  reactionMine: { borderColor: Theme.colors.primary },
  reactionText: { fontSize: 13, color: Theme.colors.text.primary },
});
