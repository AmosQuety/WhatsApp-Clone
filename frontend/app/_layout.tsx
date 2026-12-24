import { useEffect } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ChatProvider } from '../src/context/ChatContext';
import { CallProvider } from '../src/context/CallContext';
import { Theme } from '../src/constants/Theme';
import { api } from '../src/api';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000 } },
});

const PUBLIC_ROUTES = ['login', 'register'];

/** Sends signed-out people to the sign-in screen and signed-in people away from it. */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const onPublic = PUBLIC_ROUTES.includes(segments[0] as string);

  useEffect(() => {
    if (loading) return;
    if (!user && !onPublic) router.replace('/login');
    else if (user && onPublic) router.replace('/');
  }, [user, loading, onPublic, router]);

  // "Last seen": tell the server we're here while the app is open.
  useEffect(() => {
    if (!user) return;
    const ping = () => AppState.currentState === 'active' && api.presence().catch(() => {});
    ping();
    const timer = setInterval(ping, 60000);
    const sub = AppState.addEventListener('change', ping);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [user]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.colors.background }}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }
  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ChatProvider>
            <CallProvider>
              <StatusBar style="light" />
              <View style={styles.frame}>
                <AuthGate>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: Theme.colors.background },
                      animation: 'slide_from_right',
                    }}
                  >
                    <Stack.Screen name="status/view" options={{ animation: 'fade', presentation: 'fullScreenModal' }} />
                    <Stack.Screen name="status/new" options={{ animation: 'slide_from_bottom' }} />
                    <Stack.Screen name="call/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
                  </Stack>
                </AuthGate>
              </View>
            </CallProvider>
          </ChatProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // In a wide browser window, keep the app phone-to-tablet width and centred.
  frame:
    Platform.OS === 'web'
      ? {
          flex: 1,
          width: '100%',
          maxWidth: 820,
          alignSelf: 'center',
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: Theme.colors.border,
        }
      : { flex: 1 },
});
