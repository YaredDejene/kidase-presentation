import type { LangSlot, PresentationLanguage, SlideBlock, TemplateDefinition } from '@kidase/shared';
import type { Church } from '../church/churchApi';
import { contentChanged } from '../api/client';

const BASE = import.meta.env.VITE_API_BASE ?? '';

export interface RestoreResult { counts: Record<string, number>; contentVersion: number; }

export async function downloadBackup(token: string): Promise<void> {
  const res = await fetch(`${BASE}/api/v1/admin/backup`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new Error('Session expired, sign in again.');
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
  if (res.status === 401) throw new Error('Session expired, sign in again.');
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Restore failed (${res.status})`);
  const result: RestoreResult = await res.json();
  contentChanged(result.contentVersion);
  return result;
}

export interface LineOverlap { date: string; lines: { lineId: string; name?: string; additionalInfo?: string; kidaseType?: string }[] }

export async function fetchLineOverlaps(token: string, from: string, to: string): Promise<LineOverlap[]> {
  const res = await fetch(`${BASE}/api/v1/admin/line-overlaps?from=${from}&to=${to}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new Error('Session expired, sign in again.');
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Check failed (${res.status})`);
  return (await res.json()).days;
}

export interface AdminChurch extends Church { disabled: boolean; createdAt: string; lastSeenAt?: string; days30: number; minutes30: number }

async function churchCall<T>(token: string, method: string, path = '', body?: object): Promise<T> {
  const res = await fetch(`${BASE}/api/v1/admin/churches${path}`, {
    method, headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('Session expired, sign in again.');
  if (res.status === 404) throw new Error(CHURCH_GONE);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}
export const CHURCH_GONE = 'This church no longer exists.';
export const listChurches = async (token: string) => (await churchCall<{ churches: AdminChurch[] }>(token, 'GET')).churches;
export const setChurchDisabled = (token: string, id: string, disabled: boolean) => churchCall(token, 'PUT', `/${id}/disabled`, { disabled });
export const makeResetLink = async (token: string, id: string) => (await churchCall<{ link: string }>(token, 'POST', `/${id}/reset-link`)).link;
export const removeChurch = (token: string, id: string) => churchCall(token, 'DELETE', `/${id}`);

export interface ServiceSettings { background: string | null; languages: LangSlot[] }
/** A Mahlet has a color per part; `background` is the one of the sung parts. */
export interface MahletSettings extends ServiceSettings { heading: string | null; recited: string | null }
/** Only what changed, so a page opened earlier cannot put back old values. */
export interface SiteSettingsChange { kidase?: Partial<ServiceSettings>; kidan?: Partial<ServiceSettings>; mahlet?: Partial<MahletSettings>; showKidan?: boolean; showMahlet?: boolean }
export interface SiteSettings { kidase: ServiceSettings; kidan: ServiceSettings; mahlet: MahletSettings; showKidan: boolean; showMahlet: boolean }
/** One service as the templates and the presentation define it, before any setting. */
export interface ServiceSample { languages: PresentationLanguage[]; capacity: number; template: TemplateDefinition | null; block: SlideBlock | null; parts?: { heading: PartSample | null; recited: PartSample | null } }
export interface PartSample { template: TemplateDefinition; block: SlideBlock }
export interface SiteSettingsPage { settings: SiteSettings; samples: { kidase: ServiceSample | null; kidan: ServiceSample | null; mahlet: ServiceSample | null } }

async function settingsCall<T>(token: string, body?: SiteSettingsChange): Promise<T> {
  const res = await fetch(`${BASE}/api/v1/admin/site-settings`, {
    method: body ? 'PATCH' : 'GET', headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('Session expired, sign in again.');
  if (!res.ok) throw new Error(body ? `Could not save (${res.status}). Try again.` : `Could not load the settings (${res.status}).`);
  return res.json();
}
export const fetchSiteSettings = (token: string) => settingsCall<SiteSettingsPage>(token);
export async function saveSiteSettings(token: string, change: SiteSettingsChange): Promise<SiteSettings> {
  const { settings, contentVersion } = await settingsCall<{ settings: SiteSettings; contentVersion: number }>(token, change);
  contentChanged(contentVersion);
  return settings;
}
