import type { Church } from '../church/churchApi';

const BASE = import.meta.env.VITE_API_BASE ?? '';

export interface RestoreResult { counts: Record<string, number>; contentVersion: number; }

export async function adminLogin(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/api/v1/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status === 401) throw new Error('Invalid email or password.');
  if (!res.ok) throw new Error(`Login failed (${res.status})`);
  return (await res.json()).token as string;
}

export async function downloadBackup(token: string): Promise<void> {
  const res = await fetch(`${BASE}/api/v1/admin/backup`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new Error('Session expired — sign in again.');
  if (!res.ok) throw new Error(`Backup failed (${res.status})`);
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : 'kidase-backup.kidase';
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function restoreBackup(token: string, data: unknown): Promise<RestoreResult> {
  const res = await fetch(`${BASE}/api/v1/admin/restore`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  if (res.status === 401) throw new Error('Session expired — sign in again.');
  if (!res.ok) throw new Error(`Restore failed (${res.status})`);
  return res.json();
}

export interface LineOverlap { date: string; lines: { lineId: string; name?: string; additionalInfo?: string; kidaseType?: string }[] }

export async function fetchLineOverlaps(token: string, from: string, to: string): Promise<LineOverlap[]> {
  const res = await fetch(`${BASE}/api/v1/admin/line-overlaps?from=${from}&to=${to}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new Error('Session expired — sign in again.');
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Check failed (${res.status})`);
  return (await res.json()).days;
}

export interface AdminChurch extends Church { disabled: boolean; createdAt: string; lastSeenAt?: string; days30: number; minutes30: number }

async function churchCall<T>(token: string, method: string, path = '', body?: object): Promise<T> {
  const res = await fetch(`${BASE}/api/v1/admin/churches${path}`, {
    method, headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('Session expired, sign in again.');
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}
export const listChurches = async (token: string) => (await churchCall<{ churches: AdminChurch[] }>(token, 'GET')).churches;
export const setChurchDisabled = (token: string, id: string, disabled: boolean) => churchCall(token, 'PUT', `/${id}/disabled`, { disabled });
export const makeResetLink = async (token: string, id: string) => (await churchCall<{ link: string }>(token, 'POST', `/${id}/reset-link`)).link;
export const removeChurch = (token: string, id: string) => churchCall(token, 'DELETE', `/${id}`);
