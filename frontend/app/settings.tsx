import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../src/constants/Theme';
import { useAuth } from '../src/context/AuthContext';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Avatar } from '../src/components/Avatar';
import { confirm, notify } from '../src/lib/confirm';
import { isPushEnabled, pushSupportedHere, registerForPush, unregisterPush } from '../src/lib/push';

export default function Settings() {
  const router = useRouter();
  const { profile, user, logout } = useAuth();
  const [push, setPush] = useState(true);

  useEffect(() => {
    isPushEnabled().then(setPush);
  }, []);

  const togglePush = async (on: boolean) => {
    setPush(on);
    if (on) {
      const ok = await registerForPush();
      if (!ok && pushSupportedHere()) notify('Notifications are off', 'Allow notifications for Prism in your phone settings.');
    } else {
      await unregisterPush({ remember: true });
    }
  };

  const signOut = async () => {
    if (await confirm('Log out?', "You'll need to sign in again to see your chats.", 'Log out', true)) {
      await logout();
      router.replace('/login');
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Settings" />
      <ScrollView>
        <TouchableOpacity style={styles.profile} onPress={() => router.push('/profile')} accessibilityLabel="Edit profile">
          <Avatar name={profile?.name || user?.name} uri={profile?.avatarUrl} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile?.name || user?.name || 'Your profile'}</Text>
            <Text style={styles.about} numberOfLines={1}>
              {profile?.about || 'Add an about line'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Theme.colors.text.muted} />
        </TouchableOpacity>

        <Section title="Account">
          <Row icon="mail-outline" label="Email" value={user?.email || profile?.email || ''} />
        </Section>

        <Section title="Notifications">
          <View style={styles.row}>
            <Ionicons name="notifications-outline" size={22} color={Theme.colors.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Message notifications</Text>
              {!pushSupportedHere() && (
                <Text style={styles.hint}>Works in the Android app build. Not available on the web or in Expo Go.</Text>
              )}
            </View>
            <Switch
              value={push}
              onValueChange={togglePush}
              trackColor={{ false: Theme.colors.border, true: 'rgba(56,189,248,0.4)' }}
              thumbColor={push ? Theme.colors.primary : Theme.colors.text.muted}
              accessibilityLabel="Message notifications"
            />
          </View>
        </Section>

        <Section title="About">
          <Row icon="information-circle-outline" label="Prism" value={`Version ${Constants.expoConfig?.version || '1.0.0'}`} />
          <Row icon="eye-off-outline" label="Ghost Mode" value="Send a message only some people in a chat can see" />
        </Section>

        <TouchableOpacity style={styles.logout} onPress={signOut} accessibilityLabel="Log out">
          <Ionicons name="log-out-outline" size={22} color={Theme.colors.status.busy} />
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={22} color={Theme.colors.text.secondary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        {!!value && <Text style={styles.hint}>{value}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderBottomWidth: 1, borderBottomColor: Theme.colors.border },
  name: { color: Theme.colors.text.primary, fontSize: 19, fontWeight: '700' },
  about: { color: Theme.colors.text.secondary, fontSize: 14, marginTop: 2 },
  section: { paddingHorizontal: 14, paddingTop: 18 },
  sectionTitle: { color: Theme.colors.text.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8, textTransform: 'uppercase' },
  card: { backgroundColor: '#111a2e', borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  label: { color: Theme.colors.text.primary, fontSize: 16 },
  hint: { color: Theme.colors.text.secondary, fontSize: 13, marginTop: 2 },
  logout: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 14, marginTop: 24, padding: 16, backgroundColor: '#111a2e', borderRadius: 14 },
  logoutText: { color: Theme.colors.status.busy, fontSize: 16, fontWeight: '600' },
});
