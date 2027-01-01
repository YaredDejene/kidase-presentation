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

async function call<T>(method: string, path: string, body?: object, token?: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE}/api/v1/church/${path}`, {
    method, signal, cache: 'no-store',
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new ChurchError('offline', 0); });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ChurchError(res.status === 429 ? 'too_many' : data?.error ?? 'failed', res.status);
  return data as T;
}

const LOCK_WAIT = 10_000;
/** Runs the calls that set or clear the cookie one after another, in all tabs, so the last one asked for has the last word. */
function inOrder<T>(run: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return run();
  // A suspended tab can hold the lock; go ahead without it then.
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), LOCK_WAIT);
  let started = false;
  return (navigator.locks.request('kidase_session', { signal: wait.signal }, () => { started = true; clearTimeout(timer); return run(); }) as Promise<T>)
    .catch(e => { if (started) throw e; return run(); });
}
/** For calls nobody waits for, so a stalled one does not hold up signing in. */
function background<T>(method: string, token?: string): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LOCK_WAIT);
  return call<T>(method, 'session', undefined, token, stop.signal).finally(() => clearTimeout(timer));
}
/** A call that answers with a new session, stored before the next one in line looks. */
const starting = <T extends object>(method: string, path: string, body: object, token?: string) => inOrder(async () => {
  const s = await call<T>(method, path, body, token);
  if ('church' in s) storeSession(s as unknown as ChurchSession);
  return s;
});

export const signUp = (body: LoginNames & { password: string; profile: ChurchProfile }) => starting<ChurchSession>('POST', 'signup', body);
/** A church session, or the admin's token: both sign in with the same form. */
export const signIn = (login: string, password: string) => starting<ChurchSession | { admin: string }>('POST', 'login', { login, password });
/** Renews the session and brings the latest profile. Without a token the browser's cookie counts; null when that is gone too. */
export const renewSession = (token?: string) => inOrder(async () => {
  const stored = loadSession();
  // Signed out, or in again, while this waited its turn.
  if (stored ? stored.token !== token : !storageCleared()) throw new ChurchError('outdated', 0);
  return background<ChurchSession | null>('POST', token);
});
/** Clears the cookie after signing out. Noted until the server has answered, so a sign-out made offline is finished later. */
export function forgetSession(): void {
  try { localStorage.setItem(UNFINISHED, '1'); } catch { /* ignore */ }
  finishSignOut();
}
export function finishSignOut(): void {
  const unfinished = () => { try { return !!localStorage.getItem(UNFINISHED); } catch { return false; } };
  if (!unfinished()) return;
  inOrder(async () => {
    // Signing in again settles it too.
    if (!unfinished()) return;
    await background('DELETE');
    localStorage.removeItem(UNFINISHED);
  }).catch(() => {});
}
export const saveProfile = (token: string, profile: ChurchProfile) => call<Church>('PUT', 'profile', profile, token);
export const saveAccount = (token: string, body: LoginNames & { currentPassword: string; newPassword?: string }) => starting<ChurchSession>('PUT', 'account', body, token);
export const deleteChurch = (token: string, password: string) => call<unknown>('POST', 'delete', { password }, token);
export const forgotPassword = (email: string) => call<unknown>('POST', 'forgot', { email });
export const resetPassword = (token: string, password: string) => starting<ChurchSession>('POST', 'reset', { token, password });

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
