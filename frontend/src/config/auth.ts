/**
 * Where the app finds AuthHub and the Prism backend.
 *
 * Set these in frontend/.env (see .env.example) instead of editing this file:
 *   EXPO_PUBLIC_AUTH_HUB_URL, EXPO_PUBLIC_AUTH_HUB_CLIENT_ID, EXPO_PUBLIC_BACKEND_URL
 * The defaults are the LAN addresses this project was developed against.
 */
const AUTH_HUB_URL = process.env.EXPO_PUBLIC_AUTH_HUB_URL || 'http://10.197.2.213:3000';
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://10.197.2.213:5000';

export const AUTH_HUB_CONFIG = {
  BASE_URL: AUTH_HUB_URL,
  API_PREFIX: '/api/v1',

  // Tenant isolation: the client id "WhatsApp Copy" got in AuthHub's Developer Portal.
  // Sending it on login/register keeps these users in their own tenant.
  CLIENT_ID: process.env.EXPO_PUBLIC_AUTH_HUB_CLIENT_ID || 'whatsapp-copy_RFKanw6n',

  get LOGIN_URL() {
    return `${this.BASE_URL}${this.API_PREFIX}/auth/login`;
  },
  get REGISTER_URL() {
    return `${this.BASE_URL}${this.API_PREFIX}/auth/register`;
  },
  get REFRESH_URL() {
    return `${this.BASE_URL}${this.API_PREFIX}/auth/refresh`;
  },
  get ME_URL() {
    return `${this.BASE_URL}${this.API_PREFIX}/auth/me`;
  },
  WHATSAPP_BACKEND_URL: BACKEND_URL,
};
