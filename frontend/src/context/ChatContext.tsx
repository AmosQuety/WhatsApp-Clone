/**
 * The chat list, kept live from Firestore.
 *
 * Firestore only allows this query shape (see backend/firebase.rules):
 *   groups where memberUids array-contains <me>
 * If the Firebase sign-in failed, it falls back to asking the backend every few seconds.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from './AuthContext';
import { api, ChatSummary } from '../api';
import { toMillis } from '../lib/time';

interface ChatContextType {
  chats: ChatSummary[];
  loadingChats: boolean;
  totalUnread: number;
  chatById: (id: string) => ChatSummary | undefined;
  refreshChats: () => Promise<void>;
}

const ChatContext = createContext<ChatContextType>({
  chats: [],
  loadingChats: true,
  totalUnread: 0,
  chatById: () => undefined,
  refreshChats: async () => {},
});

/** Same shape the backend's /groups/my returns, built from a Firestore group doc. */
export function toChatSummary(id: string, data: any, myUid: string): ChatSummary {
  const otherUid = data.type === 'direct' ? (data.memberUids || []).find((u: string) => u !== myUid) : null;
  return {
    id,
    name: data.type === 'direct' ? data.participantNames?.[otherUid] || data.name : data.name,
    type: data.type,
    description: data.description || '',
    avatarUrl: data.avatarUrl || null,
    memberUids: data.memberUids || [],
    admins: data.admins || [],
    ownerId: data.ownerId || null,
    otherUid,
    participantNames: data.participantNames || {},
    lastMessage: data.lastMessage || null,
    unreadCount: data.unreadCounts?.[myUid] || 0,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || data.createdAt || null,
  };
}

export const sortChats = (list: ChatSummary[]) =>
  [...list].sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, firebaseReady, loading } = useAuth();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);

  const refreshChats = async () => {
    try {
      setChats(sortChats(await api.myChats()));
    } catch (e) {
      console.log('Could not load chats:', (e as Error).message);
    } finally {
      setLoadingChats(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setChats([]);
      setLoadingChats(!loading ? false : true);
      return;
    }

    if (firebaseReady) {
      const q = query(collection(db, 'groups'), where('memberUids', 'array-contains', user.id));
      return onSnapshot(
        q,
        (snap) => {
          setChats(sortChats(snap.docs.map((d) => toChatSummary(d.id, d.data(), user.id))));
          setLoadingChats(false);
        },
        (error) => {
          console.error('Chat list subscription error:', error);
          void refreshChats();
        }
      );
    }

    // No live connection: poll the backend instead.
    void refreshChats();
    const timer = setInterval(refreshChats, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, firebaseReady, loading]);

  const value = useMemo(
    () => ({
      chats,
      loadingChats,
      totalUnread: chats.reduce((n, c) => n + (c.unreadCount || 0), 0),
      chatById: (id: string) => chats.find((c) => c.id === id),
      refreshChats,
    }),
    [chats, loadingChats]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};

export const useChat = () => useContext(ChatContext);
