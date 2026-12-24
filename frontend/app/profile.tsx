import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../src/constants/Theme';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/api';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Avatar } from '../src/components/Avatar';
import { pickImage } from '../src/lib/pickImage';
import { notify } from '../src/lib/confirm';
import { errorMessage } from '../src/utils/apiClient';

export default function ProfileScreen() {
  const router = useRouter();
  const { profile, setProfile, user } = useAuth();
  const [name, setName] = useState(profile?.name || user?.name || '');
  const [about, setAbout] = useState(profile?.about || '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const changed = name.trim() !== (profile?.name || '') || about.trim() !== (profile?.about || '');

  const changePhoto = async () => {
    const picked = await pickImage({ square: true });
    if (!picked) return;
    setUploading(true);
    try {
      const url = await api.upload(picked.uri, { purpose: 'avatar', mimeType: picked.mimeType, fileName: picked.fileName });
      setProfile(await api.updateMe({ avatarUrl: url }));
    } catch (e) {
      notify("Couldn't change your photo", errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async () => {
    try {
      setProfile(await api.updateMe({ avatarUrl: null }));
    } catch (e) {
      notify("Couldn't remove your photo", errorMessage(e));
    }
  };

  const save = async () => {
    if (!name.trim()) return notify('Name needed', 'Your name can’t be empty.');
    setSaving(true);
    try {
      setProfile(await api.updateMe({ name: name.trim(), about: about.trim() }));
      router.back();
    } catch (e) {
      notify("Couldn't save", errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title="Profile"
        right={
          <TouchableOpacity onPress={save} disabled={!changed || saving} hitSlop={10} accessibilityLabel="Save profile">
            {saving ? <ActivityIndicator color={Theme.colors.primary} /> : <Text style={[styles.save, !changed && { opacity: 0.4 }]}>Save</Text>}
          </TouchableOpacity>
        }
      />
      <ScrollView contentContainerStyle={styles.body}>
        <TouchableOpacity onPress={changePhoto} style={styles.photo} accessibilityLabel="Change profile photo">
          <Avatar name={name} uri={profile?.avatarUrl} size={130} />
          <View style={styles.camera}>
            {uploading ? <ActivityIndicator size="small" color="#0f172a" /> : <Ionicons name="camera" size={18} color="#0f172a" />}
          </View>
        </TouchableOpacity>
        {!!profile?.avatarUrl && (
          <TouchableOpacity onPress={removePhoto}>
            <Text style={styles.remove}>Remove photo</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.label}>Name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={50} accessibilityLabel="Name" placeholderTextColor={Theme.colors.text.muted} />
        <Text style={styles.hint}>This is the name people see in chats and groups.</Text>

        <Text style={styles.label}>About</Text>
        <TextInput style={styles.input} value={about} onChangeText={setAbout} maxLength={140} accessibilityLabel="About" placeholder="Hey there! I am using Prism." placeholderTextColor={Theme.colors.text.muted} />

        <Text style={styles.label}>Email</Text>
        <Text style={styles.readonly}>{profile?.email || user?.email}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  body: { padding: 20, gap: 6 },
  save: { color: Theme.colors.primary, fontWeight: '700', fontSize: 16 },
  photo: { alignSelf: 'center', marginVertical: 10 },
  camera: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remove: { color: Theme.colors.status.busy, textAlign: 'center', marginBottom: 10 },
  label: { color: Theme.colors.text.muted, fontSize: 13, fontWeight: '700', marginTop: 16 },
  input: {
    backgroundColor: Theme.colors.surface,
    color: Theme.colors.text.primary,
    borderRadius: Theme.borderRadius.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    fontSize: 16,
  },
  hint: { color: Theme.colors.text.secondary, fontSize: 12 },
  readonly: { color: Theme.colors.text.secondary, fontSize: 16, paddingVertical: 8 },
});
