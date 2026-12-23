import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { onAuthStateChanged, signInWithCustomToken, signOut } from 'firebase/auth';
import { AuthStorage } from '../utils/storage';
import { AUTH_HUB_CONFIG } from '../config/auth';
import { getFirebaseAuth } from '../config/firebase';
import apiClient, { readTokens, refreshAccessToken, setSessionExpiredHandler } from '../utils/apiClient';
import { api, Profile } from '../api';
import { isPushEnabled, registerForPush, unregisterPush } from '../lib/push';

interface User {
  id: string;
  email: string;
  name?: string;
}

interface AuthContextType {
  user: User | null;
  /** The editable profile kept by the Prism backend (name, about, photo). */
  profile: Profile | null;
  loading: boolean;
  /** True once Firestore live updates are signed in for this user. */
  firebaseReady: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: (p: Profile) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  firebaseReady: false,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  refreshProfile: async () => {},
  setProfile: () => {},
});

function normalizeUser(data: any, fallbackEmail = ''): User | null {
  const u = data?.user || data?.userData || data;
  const id = u?.id || u?.sub || u?.userId || u?.uid;
  if (!id) return null;
  return { id: String(id), email: u.email || fallbackEmail, name: u.name };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Firestore listeners only work once Firebase Auth is signed in as the same person.
  useEffect(() => onAuthStateChanged(getFirebaseAuth(), (fbUser: any) => setFirebaseUid(fbUser?.uid ?? null)), []);

  const clearLocal = useCallback(async () => {
    await AuthStorage.deleteItem('accessToken');
    await AuthStorage.deleteItem('refreshToken');
    try {
      await signOut(getFirebaseAuth());
    } catch {
      // already signed out
    }
    setUser(null);
    setProfile(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (userRef.current) void clearLocal();
    });
    return () => setSessionExpiredHandler(null);
  }, [clearLocal]);

  const refreshProfile = useCallback(async () => {
    try {
      setProfile(await api.me());
    } catch (e) {
      console.log('Could not load profile:', (e as Error).message);
    }
  }, []);

  /** After AuthHub sign-in: Firebase custom token, profile, push. */
  const afterSignIn = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/auth/firebase-token');
      await signInWithCustomToken(getFirebaseAuth(), data.customToken);
    } catch (error) {
      console.error('Failed to sync Firebase:', error);
    }
    await refreshProfile();
    if (await isPushEnabled()) void registerForPush();
  }, [refreshProfile]);

  const fetchMe = async (token: string) =>
    axios.get(AUTH_HUB_CONFIG.ME_URL, { headers: { Authorization: `Bearer ${token}` } });

  useEffect(() => {
    (async () => {
      try {
        let token = await AuthStorage.getItem('accessToken');
        if (!token) return;
        let res;
        try {
          res = await fetchMe(token);
        } catch (error: any) {
          if (error?.response?.status !== 401) throw error;
          token = await refreshAccessToken();
          if (!token) {
            await clearLocal();
            return;
          }
          res = await fetchMe(token);
        }
        const u = normalizeUser(res.data);
        if (!u) throw new Error('AuthHub /me returned no user id');
        setUser(u);
        await afterSignIn();
      } catch (error) {
        console.error('Failed to restore session:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, [afterSignIn, clearLocal]);

  const login = async (email: string, password: string) => {
    const response = await axios.post(AUTH_HUB_CONFIG.LOGIN_URL, {
      email,
      password,
      client_id: AUTH_HUB_CONFIG.CLIENT_ID, // keeps users in WhatsApp Copy's tenant
    });
    const { accessToken, refreshToken } = readTokens(response.data);
    if (!accessToken) throw new Error('No access token in login response');

    await AuthStorage.setItem('accessToken', String(accessToken));
    if (refreshToken) await AuthStorage.setItem('refreshToken', String(refreshToken));

    let u = normalizeUser(response.data, email);
    if (!u) u = normalizeUser((await fetchMe(String(accessToken))).data, email);
    if (!u) throw new Error('AuthHub did not return a user');
    setUser(u);
    await afterSignIn();
  };

  const register = async (name: string, email: string, password: string) => {
    // Register returns { message, userId } only, so sign in straight after.
    await axios.post(AUTH_HUB_CONFIG.REGISTER_URL, {
      name,
      email,
      password,
      client_id: AUTH_HUB_CONFIG.CLIENT_ID,
    });
    await login(email, password);
  };

  const logout = async () => {
    await unregisterPush();
    await clearLocal();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        firebaseReady: !!user && firebaseUid === user.id,
        login,
        register,
        logout,
        refreshProfile,
        setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
