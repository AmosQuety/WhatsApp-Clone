/**
 * Everything one open chat needs: its messages, members (for read receipts),
 * who is typing, and sending with an instant "pending" bubble.
 *
 * The messages query matches the security rules exactly:
 *   messages where visibleTo array-contains-any ['ALL', <me>] orderBy createdAt
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit as limitTo,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import apiClient from '../utils/apiClient';
import { ALL, Member, Message, TypingDoc, mergePending } from '../lib/chat';

const PAGE = 50;

type Pending = Message & { serverId?: string; send: () => Promise<void> };

export function useChatRoom(chatId: string | undefined) {
  const { user, profile, firebaseReady } = useAuth();
  const myUid = user?.id || '';
  const [serverMessages, setServerMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [typing, setTyping] = useState<TypingDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [hasMore, setHasMore] = useState(true);

  // Messages
  useEffect(() => {
    if (!chatId || !myUid) return;
    if (!firebaseReady) {
      // Fallback without a live connection: ask the backend every few seconds.
      let stopped = false;
      const load = async () => {
        try {
          const res = await apiClient.get<Message[]>(`/groups/${chatId}/messages`, {
            params: { limit: Math.min(limit, 100) },
          });
          if (!stopped) {
            setServerMessages(res.data);
            setHasMore(res.data.length >= Math.min(limit, 100));
          }
        } catch (e) {
          console.log('Could not load messages:', (e as Error).message);
        } finally {
          if (!stopped) setLoading(false);
        }
      };
      void load();
      const timer = setInterval(load, 4000);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    }

    const q = query(
      collection(db, 'groups', chatId, 'messages'),
      where('visibleTo', 'array-contains-any', [ALL, myUid]),
      orderBy('createdAt', 'desc'),
      limitTo(limit)
    );
    return onSnapshot(
      q,
      (snap) => {
        const msgs = snap.docs.map((d) => ({ id: d.id, reactions: {}, ...d.data() }) as Message).reverse();
        setServerMessages(msgs);
        setHasMore(snap.size >= limit);
        setLoading(false);
      },
      (error) => {
        console.error('Messages subscription error:', error);
        setLoading(false);
      }
    );
  }, [chatId, myUid, firebaseReady, limit]);

  // Members (lastReadAt powers the blue ticks)
  useEffect(() => {
    if (!chatId || !myUid) return;
    if (!firebaseReady) {
      api.members(chatId).then(setMembers).catch(() => {});
      return;
    }
    return onSnapshot(
      collection(db, 'groups', chatId, 'members'),
      (snap) => setMembers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as any) }))),
      (error) => console.log('Members subscription error:', error.message)
    );
  }, [chatId, myUid, firebaseReady]);

  // Typing indicators
  useEffect(() => {
    if (!chatId || !myUid || !firebaseReady) return;
    return onSnapshot(
      collection(db, 'groups', chatId, 'typing'),
      (snap) => setTyping(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as any) }))),
      () => {}
    );
  }, [chatId, myUid, firebaseReady]);

  // Re-render every few seconds so stale "typing…" labels disappear.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!typing.some((t) => t.typing)) return;
    const timer = setInterval(() => setTick((n) => n + 1), 3000);
    return () => clearInterval(timer);
  }, [typing]);

  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTyping = useRef(false);

  const writeTyping = useCallback(
    async (value: boolean) => {
      if (!chatId || !myUid || !firebaseReady) return;
      isTyping.current = value;
      const ref = doc(db, 'groups', chatId, 'typing', myUid);
      try {
        await setDoc(ref, { typing: value, updatedAt: serverTimestamp(), name: profile?.name || user?.name || '' });
      } catch {
        // Typing is a nice-to-have; ignore failures.
      }
    },
    [chatId, myUid, firebaseReady, profile?.name, user?.name]
  );

  /** Call on every keystroke; it sends "typing" once and clears it after 4 quiet seconds. */
  const notifyTyping = useCallback(() => {
    if (!isTyping.current) void writeTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => void writeTyping(false), 4000);
  }, [writeTyping]);

  const stopTyping = useCallback(() => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (isTyping.current) void writeTyping(false);
  }, [writeTyping]);

  useEffect(() => () => stopTyping(), [stopTyping]);

  /** Sends a message. It shows straight away with a clock, then ticks when the server has it. */
  const send = useCallback(
    async (input: {
      text?: string;
      type?: 'text' | 'image';
      mediaUrl?: string | null;
      localUri?: string;
      upload?: () => Promise<string>;
      visibleTo?: string[];
      replyTo?: Message | null;
    }) => {
      if (!chatId || !myUid) return;
      stopTyping();
      const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const visibleTo = input.visibleTo && !input.visibleTo.includes(ALL) ? Array.from(new Set([myUid, ...input.visibleTo])) : [ALL];
      const base: Message = {
        id: localId,
        text: input.text || '',
        type: input.type || 'text',
        mediaUrl: input.localUri || input.mediaUrl || null,
        replyTo: input.replyTo
          ? {
              id: input.replyTo.id,
              senderId: input.replyTo.senderId,
              senderName: input.replyTo.senderName || null,
              type: input.replyTo.type,
              text: input.replyTo.type === 'image' ? '📷 Photo' : input.replyTo.text,
            }
          : null,
        senderId: myUid,
        senderName: profile?.name || user?.name || '',
        visibleTo,
        reactions: {},
        createdAt: new Date(),
        pending: true,
      };

      const attempt = async () => {
        setPending((list) => list.map((p) => (p.id === localId ? { ...p, failed: false, pending: true } : p)));
        try {
          const mediaUrl = input.upload ? await input.upload() : input.mediaUrl || null;
          const saved = await api.sendMessage(chatId, {
            text: input.text || '',
            type: input.type || 'text',
            mediaUrl,
            visibleTo: input.visibleTo,
            replyToId: input.replyTo?.id || null,
          });
          setPending((list) => list.map((p) => (p.id === localId ? { ...p, serverId: saved.id } : p)));
          // Without a live connection, drop it once the next poll has it; with one, the listener does.
          setTimeout(() => setPending((list) => list.filter((p) => p.id !== localId)), firebaseReady ? 15000 : 6000);
        } catch (e) {
          console.error('Failed to send message:', e);
          setPending((list) => list.map((p) => (p.id === localId ? { ...p, pending: false, failed: true } : p)));
        }
      };

      setPending((list) => [...list, { ...base, send: attempt }]);
      await attempt();
    },
    [chatId, myUid, profile?.name, user?.name, firebaseReady, stopTyping]
  );

  const retry = useCallback(
    (localId: string) => {
      const item = pending.find((p) => p.id === localId);
      if (item) void item.send();
    },
    [pending]
  );

  const discard = useCallback((localId: string) => {
    setPending((list) => list.filter((p) => p.id !== localId));
  }, []);

  const loadOlder = useCallback(() => {
    if (hasMore && !loading) setLimit((n) => n + PAGE);
  }, [hasMore, loading]);

  return {
    messages: mergePending(serverMessages, pending),
    members,
    typing,
    loading,
    hasMore,
    loadOlder,
    send,
    retry,
    discard,
    notifyTyping,
    stopTyping,
  };
}
