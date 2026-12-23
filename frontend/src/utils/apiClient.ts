/**
 * Shared Axios instance for the Prism backend.
 * - Adds the stored AuthHub access token to every request.
 * - On a 401 it tries the refresh token once, then retries the request.
 *   If that fails too, the session-expired handler (set by AuthContext) signs the user out.
 */
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { AuthStorage } from './storage';
import { AUTH_HUB_CONFIG } from '../config/auth';

const apiClient = axios.create({
  baseURL: AUTH_HUB_CONFIG.WHATSAPP_BACKEND_URL,
  timeout: 20000,
});

let onSessionExpired: (() => void) | null = null;
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

/** Reads tokens out of an AuthHub response, whichever naming it uses. */
export function readTokens(data: any): { accessToken?: string; refreshToken?: string } {
  return {
    accessToken: data?.accessToken || data?.access_token || data?.token,
    refreshToken: data?.refreshToken || data?.refresh_token,
  };
}

let refreshing: Promise<string | null> | null = null;

/** Gets a new access token with the refresh token. Concurrent callers share one request. */
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = await AuthStorage.getItem('refreshToken');
      if (!refreshToken) return null;
      try {
        const res = await axios.post(AUTH_HUB_CONFIG.REFRESH_URL, {
          refreshToken,
          refresh_token: refreshToken,
          client_id: AUTH_HUB_CONFIG.CLIENT_ID,
        });
        const tokens = readTokens(res.data);
        if (!tokens.accessToken) return null;
        await AuthStorage.setItem('accessToken', String(tokens.accessToken));
        if (tokens.refreshToken) await AuthStorage.setItem('refreshToken', String(tokens.refreshToken));
        return String(tokens.accessToken);
      } catch {
        return null;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

apiClient.interceptors.request.use(async (config) => {
  const token = await AuthStorage.getItem('accessToken');
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retried) {
      original._retried = true;
      const token = await refreshAccessToken();
      if (token) {
        original.headers.set('Authorization', `Bearer ${token}`);
        return apiClient(original);
      }
      await AuthStorage.deleteItem('accessToken');
      await AuthStorage.deleteItem('refreshToken');
      onSessionExpired?.();
    }
    return Promise.reject(error);
  }
);

/** A readable message from an API error, for alerts. */
export function errorMessage(error: any, fallback = 'Something went wrong. Please try again.'): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.details)) return data.details.map((d: any) => d.message).join(', ');
  if (typeof data?.message === 'string' && data.message !== 'Internal Server Error') return data.message;
  if (typeof data?.error === 'string') return data.error;
  if (error?.code === 'ECONNABORTED' || error?.message === 'Network Error') {
    return "Can't reach the server. Check your connection and the backend address.";
  }
  return fallback;
}

export default apiClient;
