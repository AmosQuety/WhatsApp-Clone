import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/api';
import { STATUS_FEED_KEY } from '../../screens/home/Status';
import { errorMessage } from '../../src/utils/apiClient';
import { notify } from '../../src/lib/confirm';

export const STATUS_COLORS = ['#0369a1', '#7c3aed', '#be123c', '#0f766e', '#b45309', '#1e293b', '#15803d', '#a21caf'];

/** A text status on a coloured background, like WhatsApp's pencil button. */
export default function NewTextStatus() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [color, setColor] = useState(STATUS_COLORS[0]);
  const [posting, setPosting] = useState(false);

  const post = async () => {
    if (!text.trim()) return;
    setPosting(true);
    try {
      await api.postStatus({ type: 'text', text: text.trim(), backgroundColor: color });
      await queryClient.invalidateQueries({ queryKey: STATUS_FEED_KEY });
      router.back();
    } catch (e) {
      notify("Couldn't post your status", errorMessage(e));
    } finally {
      setPosting(false);
    }
  };

  const nextColor = () => setColor((c) => STATUS_COLORS[(STATUS_COLORS.indexOf(c) + 1) % STATUS_COLORS.length]);

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: color }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityLabel="Close">
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity onPress={nextColor} hitSlop={12} accessibilityLabel="Change colour">
          <Ionicons name="color-palette" size={26} color="#fff" />
        </TouchableOpacity>
      </View>
      <View style={styles.center}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Type a status"
          placeholderTextColor="rgba(255,255,255,0.6)"
          multiline
          autoFocus
          maxLength={700}
          accessibilityLabel="Status text"
        />
      </View>
      <TouchableOpacity
        style={[styles.send, { bottom: insets.bottom + 24 }, !text.trim() && { opacity: 0.5 }]}
        onPress={post}
        disabled={!text.trim() || posting}
        accessibilityLabel="Post status"
      >
        {posting ? <ActivityIndicator color="#0f172a" /> : <Ionicons name="send" size={22} color="#0f172a" />}
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18 },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  input: { color: '#fff', fontSize: 30, fontWeight: '600', textAlign: 'center' },
  send: {
    position: 'absolute',
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
