import type { ChurchProfile } from '@kidase/shared';

const BASE = import.meta.env.VITE_API_BASE ?? '';
export const STORE = 'kidase_church';
const UNFINISHED = 'kidase_signout';

export interface Church { id: string; email?: string; phone?: string; username?: string; profile: ChurchProfile }
export interface ChurchSession { token: string; church: Church }
export interface LoginNames { email: string; phone: string; username: string }

/** `message` is the API's error code, e.g. "email_taken"; "failed" for anything else. */
export class ChurchError extends Error {
  constructor(code: string, readonly status: number) { super(code); }
}

async function call<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
  const res = await fetch(`${BASE}/api/v1/church/${path}`, {
    method, cache: 'no-store',
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new ChurchError('offline', 0); });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ChurchError(res.status === 429 ? 'too_many' : data?.error ?? 'failed', res.status);
  return data as T;
}

export const signUp = (body: LoginNames & { password: string; profile: ChurchProfile }) => call<ChurchSession>('POST', 'signup', body);
/** A church session, or the admin's token: both sign in with the same form. */
export const signIn = (login: string, password: string) => call<ChurchSession | { admin: string }>('POST', 'login', { login, password });
/** Renews the session and brings the latest profile. Without a token the browser's cookie counts; null when that is gone too. */
export const renewSession = (token?: string) => call<ChurchSession | null>('POST', 'session', undefined, token);
/** Clears the cookie after signing out. Noted until the server has answered, so a sign-out made offline is finished later. */
export function forgetSession(): void {
  try { localStorage.setItem(UNFINISHED, '1'); } catch { /* ignore */ }
  call('DELETE', 'session').then(() => localStorage.removeItem(UNFINISHED)).catch(() => {});
}
export function finishSignOut(): void {
  try { if (localStorage.getItem(UNFINISHED)) forgetSession(); } catch { /* ignore */ }
}
export const saveProfile = (token: string, profile: ChurchProfile) => call<Church>('PUT', 'profile', profile, token);
export const saveAccount = (token: string, body: LoginNames & { currentPassword: string; newPassword?: string }) => call<ChurchSession>('PUT', 'account', body, token);
export const deleteChurch = (token: string, password: string) => call<unknown>('POST', 'delete', { password }, token);
export const forgotPassword = (email: string) => call<unknown>('POST', 'forgot', { email });
export const resetPassword = (token: string, password: string) => call<ChurchSession>('POST', 'reset', { token, password });

/** Reports how long the app was on screen since the last report. `keepalive` lets the last one out while the tab closes. */
export const ping = (token: string, seconds: number) =>
  fetch(`${BASE}/api/v1/church/ping`, { method: 'POST', keepalive: true, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ seconds }) });

/** Kept with its profile, so the church's names and languages are there from the first slide and offline. */
export function loadSession(): ChurchSession | null {
  try { return JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { return null; }
}
/** Signed out is stored too, as "null", which tells it apart from storage the browser has cleared. */
export function storeSession(s: ChurchSession | null): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
    // The cookie belongs to the new session now.
    if (s) localStorage.removeItem(UNFINISHED);
  } catch { /* ignore */ }
}
export function storageCleared(): boolean {
  try { return localStorage.getItem(STORE) === null; } catch { return false; }
}
