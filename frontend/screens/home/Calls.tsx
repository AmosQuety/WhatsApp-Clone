import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, CallRecord } from '../../src/api';
import { Theme } from '../../src/constants/Theme';
import { Avatar } from '../../src/components/Avatar';
import { Fab } from '../../src/components/Fab';
import { EmptyState } from '../../src/components/EmptyState';
import { formatDuration, formatRelative } from '../../src/lib/time';
import { useStartCall } from '../../src/context/CallContext';

export const CALLS_KEY = ['calls'];

function callLine(call: CallRecord) {
  const when = formatRelative(call.createdAt);
  if (call.status === 'ended' && call.durationSeconds) return `${when} · ${formatDuration(call.durationSeconds)}`;
  if (call.status === 'declined') return `${when} · ${call.direction === 'incoming' ? 'Declined' : 'Not answered'}`;
  if (call.status === 'missed') return `${when} · ${call.direction === 'incoming' ? 'Missed' : 'No answer'}`;
  return when;
}

export default function Calls({ search = '' }: { search?: string }) {
  const router = useRouter();
  const startCall = useStartCall();
  const { data, isLoading, refetch, isRefetching } = useQuery({ queryKey: CALLS_KEY, queryFn: api.calls });

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  const q = search.trim().toLowerCase();
  const calls = (data || []).filter((c) => !q || c.otherName.toLowerCase().includes(q));

  return (
    <View style={styles.container}>
      <FlatList
        data={calls}
        keyExtractor={(c) => c.id}
        contentContainerStyle={calls.length ? { paddingBottom: 100 } : { flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={Theme.colors.primary} />}
        renderItem={({ item }) => {
          const missed = item.direction === 'incoming' && (item.status === 'missed' || item.status === 'declined');
          return (
            <View style={styles.row}>
              <Avatar name={item.otherName} size={50} />
              <View style={styles.body}>
                <Text style={[styles.name, missed && styles.missed]}>{item.otherName}</Text>
                <View style={styles.meta}>
                  <Ionicons
                    name={item.direction === 'incoming' ? 'arrow-down' : 'arrow-up'}
                    size={14}
                    color={missed ? Theme.colors.status.busy : Theme.colors.status.online}
                    style={{ transform: [{ rotate: '45deg' }] }}
                  />
                  <Text style={styles.sub}>{callLine(item)}</Text>
                </View>
              </View>
              <TouchableOpacity
                hitSlop={10}
                accessibilityLabel={`Call ${item.otherName} again`}
                onPress={() => startCall(item.otherUid, item.type)}
              >
                <Ionicons name={item.type === 'video' ? 'videocam' : 'call'} size={22} color={Theme.colors.primary} />
              </TouchableOpacity>
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState icon="call-outline" title="No calls yet" body="Start a voice or video call from any chat." />
        }
      />
      <Fab icon="call" label="New call" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'call' } })} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 14 },
  body: { flex: 1, gap: 3 },
  name: { color: Theme.colors.text.primary, fontSize: 16, fontWeight: '600' },
  missed: { color: Theme.colors.status.busy },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sub: { color: Theme.colors.text.secondary, fontSize: 13 },
});
