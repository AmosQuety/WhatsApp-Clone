/**
 * One place for every backend call, so screens never build URLs themselves.
 */
import { Platform } from 'react-native';
import apiClient from '../utils/apiClient';
import type { CallRecord, ChatSummary, GroupMember, Profile, StatusFeed, StatusItem } from './types';
import type { Message } from '../lib/chat';

export * from './types';

export const api = {
  // Profile
  me: () => apiClient.get<Profile>('/users/me').then((r) => r.data),
  updateMe: (body: Partial<Pick<Profile, 'name' | 'about' | 'avatarUrl'>>) =>
    apiClient.patch<Profile>('/users/me', body).then((r) => r.data),
  user: (uid: string) => apiClient.get<Profile>(`/users/${uid}`).then((r) => r.data),
  searchUsers: (query: string) =>
    apiClient.get<Profile[]>('/users/search', { params: { query } }).then((r) => r.data),
  savePushToken: (token: string) => apiClient.post('/users/me/fcm-token', { token }),
  removePushToken: (token: string) => apiClient.delete('/users/me/fcm-token', { data: { token } }),
  presence: () => apiClient.post('/users/me/presence'),

  // Chats
  myChats: () => apiClient.get<ChatSummary[]>('/groups/my').then((r) => r.data),
  chat: (id: string) => apiClient.get<ChatSummary>(`/groups/${id}`).then((r) => r.data),
  startDirect: (recipientUid: string) =>
    apiClient.post<{ id: string }>('/chats/direct', { recipientUid }).then((r) => r.data.id),
  createGroup: (name: string, members: string[], description?: string) =>
    apiClient.post<{ id: string }>('/groups', { name, members, description }).then((r) => r.data.id),
  updateGroup: (id: string, body: { name?: string; description?: string; avatarUrl?: string | null }) =>
    apiClient.patch<ChatSummary>(`/groups/${id}`, body).then((r) => r.data),
  members: (id: string) => apiClient.get<GroupMember[]>(`/groups/${id}/members`).then((r) => r.data),
  addMembers: (id: string, uids: string[]) => apiClient.post(`/groups/${id}/members`, { uids }),
  removeMember: (id: string, uid: string) => apiClient.delete(`/groups/${id}/members/${uid}`),
  setAdmin: (id: string, uid: string, admin: boolean) =>
    apiClient.post(`/groups/${id}/members/${uid}/admin`, { admin }),

  // Messages
  sendMessage: (
    groupId: string,
    body: { text?: string; type?: 'text' | 'image'; mediaUrl?: string | null; visibleTo?: string[]; replyToId?: string | null }
  ) => apiClient.post<Message>(`/groups/${groupId}/messages`, body).then((r) => r.data),
  olderMessages: (groupId: string, before: string, limit = 50) =>
    apiClient.get<Message[]>(`/groups/${groupId}/messages`, { params: { before, limit } }).then((r) => r.data),
  markRead: (groupId: string) => apiClient.post(`/groups/${groupId}/read`),
  react: (groupId: string, messageId: string, emoji: string | null) =>
    apiClient.post(`/groups/${groupId}/messages/${messageId}/react`, { emoji }),
  deleteMessage: (groupId: string, messageId: string) =>
    apiClient.delete(`/groups/${groupId}/messages/${messageId}`),

  // Status
  statusFeed: () => apiClient.get<StatusFeed>('/status/feed').then((r) => r.data),
  postStatus: (body: { type: 'text' | 'image'; text?: string; backgroundColor?: string; mediaUrl?: string }) =>
    apiClient.post<StatusItem>('/status', body).then((r) => r.data),
  viewStatus: (id: string) => apiClient.post(`/status/${id}/view`),
  statusViewers: (id: string) => apiClient.get<Profile[]>(`/status/${id}/viewers`).then((r) => r.data),
  deleteStatus: (id: string) => apiClient.delete(`/status/${id}`),

  // Calls
  calls: () => apiClient.get<CallRecord[]>('/calls').then((r) => r.data),
  startCall: (recipientUid: string, type: 'voice' | 'video') =>
    apiClient.post<CallRecord>('/calls', { recipientUid, type }).then((r) => r.data),
  callAction: (id: string, action: 'accept' | 'decline' | 'cancel' | 'timeout' | 'end') =>
    apiClient.patch<CallRecord>(`/calls/${id}`, { action }).then((r) => r.data),

  /** Uploads a picked image and returns its URL. */
  upload: async (uri: string, opts: { purpose: 'chat' | 'avatar' | 'status' | 'group-avatar'; groupId?: string; mimeType?: string | null; fileName?: string | null }) => {
    const form = new FormData();
    const fallbackName = uri.split('/').pop()?.split('?')[0] || 'photo.jpg';
    const name = opts.fileName || (/\.\w+$/.test(fallbackName) ? fallbackName : `${fallbackName}.jpg`);
    const ext = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() || 'jpg';
    const type = opts.mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`;

    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, name);
    } else {
      // React Native's FormData takes this { uri, name, type } shape for files.
      form.append('file', { uri, name, type } as any);
    }
    form.append('purpose', opts.purpose);
    if (opts.groupId) form.append('groupId', opts.groupId);

    const res = await apiClient.post<{ url: string }>('/media/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return res.data.url;
  },
};
