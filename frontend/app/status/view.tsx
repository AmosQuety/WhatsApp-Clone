import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { api, Profile, StatusItem } from '../../src/api';
import { useAuth } from '../../src/context/AuthContext';
import { STATUS_FEED_KEY, useStatusFeed } from '../../screens/home/Status';
import { Avatar } from '../../src/components/Avatar';
import { formatRelative } from '../../src/lib/time';
import { confirm, notify } from '../../src/lib/confirm';
import { errorMessage } from '../../src/utils/apiClient';
import { Theme } from '../../src/constants/Theme';

const SHOW_MS = 5000;

/** Full-screen status viewer: tap right for next, left for previous; it moves on by itself. */
export default function StatusViewer() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const { data } = useStatusFeed();
  const isMine = uid === 'me';

  // Keep the list fixed while viewing, even if the feed refreshes.
  const [snapshot, setSnapshot] = useState<{ owner: Profile | null; items: StatusItem[] } | null>(null);
  useEffect(() => {
    if (snapshot || !data) return;
    if (isMine) setSnapshot({ owner: profile, items: data.mine });
    else {
      const person = data.people.find((p) => p.user.uid === uid);
      setSnapshot({ owner: person?.user || null, items: person?.statuses || [] });
    }
  }, [data, snapshot, isMine, uid, profile]);

  const items = useMemo(() => snapshot?.items || [], [snapshot]);
  const firstUnseen = Math.max(0, items.findIndex((s) => !s.viewed));
  const [index, setIndex] = useState<number | null>(null);
  const current = index === null ? null : items[index];
  const [paused, setPaused] = useState(false);
  const [viewers, setViewers] = useState<Profile[] | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (index === null && items.length) setIndex(firstUnseen);
  }, [items, index, firstUnseen]);

  const close = () => {
    void queryClient.invalidateQueries({ queryKey: STATUS_FEED_KEY });
    router.back();
  };

  const go = (delta: number) => {
    if (index === null) return;
    const next = index + delta;
    if (next < 0) return setIndex(0);
    if (next >= items.length) return close();
    setIndex(next);
  };

  // Mark as seen.
  useEffect(() => {
    if (current && !isMine && !current.viewed) api.viewStatus(current.id).catch(() => {});
  }, [current, isMine]);

  // Progress bar and auto-advance.
  useEffect(() => {
    if (!current || paused || viewers) return;
    progress.setValue(0);
    const anim = Animated.timing(progress, { toValue: 1, duration: SHOW_MS, easing: Easing.linear, useNativeDriver: false });
    anim.start(({ finished }) => finished && go(1));
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, paused, viewers]);

  if (!snapshot) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  if (!items.length || !current) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.gone}>This status is no longer available.</Text>
        <TouchableOpacity onPress={close}>
          <Text style={styles.link}>Close</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const owner = snapshot.owner;

  const remove = async () => {
    setPaused(true);
    if (await confirm('Delete this status?', 'It will disappear for everyone.', 'Delete', true)) {
      try {
        await api.deleteStatus(current.id);
        await queryClient.invalidateQueries({ queryKey: STATUS_FEED_KEY });
        router.back();
        return;
      } catch (e) {
        notify("Couldn't delete", errorMessage(e));
      }
    }
    setPaused(false);
  };

  const showViewers = async () => {
    setPaused(true);
    try {
      setViewers(await api.statusViewers(current.id));
    } catch (e) {
      notify("Couldn't load viewers", errorMessage(e));
      setPaused(false);
    }
  };

  return (
    <View style={[styles.container, current.type === 'text' && { backgroundColor: current.backgroundColor }]}>
      {current.type === 'image' && current.mediaUrl ? (
        <Image source={{ uri: current.mediaUrl }} style={StyleSheet.absoluteFill} contentFit="contain" />
      ) : (
        <View style={[styles.center, { flex: 1, padding: 28 }]}>
          <Text style={styles.text}>{current.text}</Text>
        </View>
      )}
      {current.type === 'image' && !!current.text && <Text style={styles.caption}>{current.text}</Text>}

      {/* Tap zones */}
      <View style={styles.zones}>
        <Pressable style={{ flex: 1 }} onPress={() => go(-1)} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} accessibilityLabel="Previous status" />
        <Pressable style={{ flex: 2 }} onPress={() => go(1)} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} accessibilityLabel="Next status" />
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.bars}>
          {items.map((s, i) => (
            <View key={s.id} style={styles.barTrack}>
              <Animated.View
                style={[
                  styles.barFill,
                  {
                    width:
                      i < (index ?? 0)
                        ? '100%'
                        : i === index
                          ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })
                          : '0%',
                  },
                ]}
              />
            </View>
          ))}
        </View>
        <View style={styles.header}>
          <TouchableOpacity onPress={close} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Avatar name={isMine ? 'You' : owner?.name} uri={owner?.avatarUrl} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={styles.owner}>{isMine ? 'My status' : owner?.name}</Text>
            <Text style={styles.when}>{formatRelative(current.createdAt)}</Text>
          </View>
          {isMine && (
            <TouchableOpacity onPress={remove} hitSlop={12} accessibilityLabel="Delete status">
              <Ionicons name="trash-outline" size={22} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isMine && (
        <TouchableOpacity style={[styles.views, { bottom: insets.bottom + 20 }]} onPress={showViewers} accessibilityLabel="Who viewed this">
          <Ionicons name="eye" size={18} color="#fff" />
          <Text style={styles.viewsText}>{current.viewCount ?? 0}</Text>
        </TouchableOpacity>
      )}

      <Modal visible={!!viewers} transparent animationType="slide" onRequestClose={() => { setViewers(null); setPaused(false); }}>
        <Pressable style={styles.overlay} onPress={() => { setViewers(null); setPaused(false); }}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.sheetTitle}>Viewed by {viewers?.length ?? 0}</Text>
            <FlatList
              data={viewers || []}
              keyExtractor={(v) => v.uid}
              renderItem={({ item }) => (
                <View style={styles.viewerRow}>
                  <Avatar name={item.name} uri={item.avatarUrl} size={36} />
                  <Text style={styles.viewerName}>{item.name}</Text>
                </View>
              )}
              ListEmptyComponent={<Text style={styles.noViews}>No views yet</Text>}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  text: { color: '#fff', fontSize: 30, fontWeight: '600', textAlign: 'center' },
  caption: { position: 'absolute', bottom: 90, left: 20, right: 20, color: '#fff', fontSize: 16, textAlign: 'center' },
  zones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 10, gap: 10 },
  bars: { flexDirection: 'row', gap: 4 },
  barTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  owner: { color: '#fff', fontSize: 16, fontWeight: '700' },
  when: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  views: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 },
  viewsText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  gone: { color: '#fff', fontSize: 16, marginBottom: 12 },
  link: { color: Theme.colors.primary, fontSize: 16, fontWeight: '700' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#111a2e', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '60%' },
  sheetTitle: { color: Theme.colors.text.primary, fontSize: 16, fontWeight: '700', marginBottom: 10 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  viewerName: { color: Theme.colors.text.primary, fontSize: 15 },
  noViews: { color: Theme.colors.text.secondary, paddingVertical: 12 },
});
