import React, { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, StatusFeed } from '../../src/api';
import { useAuth } from '../../src/context/AuthContext';
import { Theme } from '../../src/constants/Theme';
import { Avatar } from '../../src/components/Avatar';
import { Fab } from '../../src/components/Fab';
import { EmptyState } from '../../src/components/EmptyState';
import { formatRelative } from '../../src/lib/time';
import { pickImage } from '../../src/lib/pickImage';
import { errorMessage } from '../../src/utils/apiClient';
import { notify } from '../../src/lib/confirm';

export const STATUS_FEED_KEY = ['status-feed'];

export function useStatusFeed() {
  return useQuery<StatusFeed>({ queryKey: STATUS_FEED_KEY, queryFn: api.statusFeed, refetchInterval: 60000 });
}

export default function Status({ search = '' }: { search?: string }) {
  const router = useRouter();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading, refetch, isRefetching, error } = useStatusFeed();
  const [uploading, setUploading] = useState(false);

  const photoStatus = useMutation({
    mutationFn: async () => {
      const picked = await pickImage();
      if (!picked) return null;
      setUploading(true);
      const url = await api.upload(picked.uri, { purpose: 'status', mimeType: picked.mimeType, fileName: picked.fileName });
      return api.postStatus({ type: 'image', mediaUrl: url });
    },
    onSettled: () => setUploading(false),
    onSuccess: (created) => created && queryClient.invalidateQueries({ queryKey: STATUS_FEED_KEY }),
    onError: (e) => notify("Couldn't post your status", errorMessage(e)),
  });

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  const q = search.trim().toLowerCase();
  const people = (data?.people || []).filter((p) => !q || p.user.name.toLowerCase().includes(q));
  const recent = people.filter((p) => !p.allViewed);
  const viewed = people.filter((p) => p.allViewed);
  const mine = data?.mine || [];

  const open = (uid: string) => router.push({ pathname: '/status/view', params: { uid } });

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 170, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={Theme.colors.primary} />}
      >
        <TouchableOpacity
          style={styles.row}
          onPress={() => (mine.length ? open('me') : router.push('/status/new'))}
          accessibilityLabel="My status"
        >
          <View>
            <Avatar name={profile?.name} uri={profile?.avatarUrl} size={56} ring={mine.length ? 'seen' : null} />
            {!mine.length && (
              <View style={styles.plus}>
                <Ionicons name="add" size={14} color="#0f172a" />
              </View>
            )}
          </View>
          <View style={styles.body}>
            <Text style={styles.name}>My status</Text>
            <Text style={styles.sub}>
              {uploading
                ? 'Posting…'
                : mine.length
                  ? `${mine.length} update${mine.length === 1 ? '' : 's'} · ${formatRelative(mine[mine.length - 1].createdAt)}`
                  : 'Tap to add a status update'}
            </Text>
          </View>
        </TouchableOpacity>

        {!!error && <Text style={styles.error}>{errorMessage(error, "Couldn't load status updates.")}</Text>}

        {recent.length > 0 && <Text style={styles.section}>RECENT UPDATES</Text>}
        {recent.map((p) => (
          <TouchableOpacity key={p.user.uid} style={styles.row} onPress={() => open(p.user.uid)}>
            <Avatar name={p.user.name} uri={p.user.avatarUrl} size={56} ring="unseen" />
            <View style={styles.body}>
              <Text style={styles.name}>{p.user.name}</Text>
              <Text style={styles.sub}>{formatRelative(p.latestAt)}</Text>
            </View>
          </TouchableOpacity>
        ))}

        {viewed.length > 0 && <Text style={styles.section}>VIEWED UPDATES</Text>}
        {viewed.map((p) => (
          <TouchableOpacity key={p.user.uid} style={styles.row} onPress={() => open(p.user.uid)}>
            <Avatar name={p.user.name} uri={p.user.avatarUrl} size={56} ring="seen" />
            <View style={styles.body}>
              <Text style={styles.name}>{p.user.name}</Text>
              <Text style={styles.sub}>{formatRelative(p.latestAt)}</Text>
            </View>
          </TouchableOpacity>
        ))}

        {!people.length && !q && (
          <EmptyState
            icon="aperture-outline"
            title="No updates from your contacts"
            body="Status updates from people you chat with show here for 24 hours."
          />
        )}
      </ScrollView>
      <Fab small icon="pencil" label="New text status" onPress={() => router.push('/status/new')} />
      <Fab icon="camera" label="New photo status" onPress={() => photoStatus.mutate()} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 14 },
  body: { flex: 1, gap: 3 },
  name: { color: Theme.colors.text.primary, fontSize: 16, fontWeight: '600' },
  sub: { color: Theme.colors.text.secondary, fontSize: 13 },
  section: {
    color: Theme.colors.text.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 6,
  },
  plus: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Theme.colors.background,
  },
  error: { color: Theme.colors.status.busy, paddingHorizontal: 14, paddingTop: 8 },
});
