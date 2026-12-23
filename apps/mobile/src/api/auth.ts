import type { AuthTokensT } from '@workspace/shared/schema';

import { ApiError, request } from './client';

const askForCode = (path: 'register' | 'login', email: string) =>
  request<{ message: string }>(`/api/auth/${path}`, { method: 'POST', body: JSON.stringify({ email }) });

export const authApi = {
  // Hits /register from both screens: the server's verify-email logic is
  // idempotent on an existing email (logs the account in) regardless of
  // which endpoint requested the code, so typing a new address on "Log in"
  // still works. Only while the owner has closed sign-ups does logging in
  // need /login, which never creates an account.
  requestCode: async (email: string, signingUp: boolean) => {
    try {
      return await askForCode('register', email);
    } catch (e) {
      if (signingUp || !(e instanceof ApiError) || e.code !== 'SIGNUPS_CLOSED') throw e;
      return askForCode('login', email);
    }
  },

  verifyCode: (email: string, code: string) =>
    request<AuthTokensT>('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ email, code }) }),

  logout: (refreshToken: string) =>
    request<{ message: string }>('/api/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }),
};
