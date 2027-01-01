import type { Db } from 'mongodb';
import { LANG_SLOTS, isStandaloneService, type LangSlot, type RenderResult } from '@kidase/shared';

export interface ServiceSettings {
  /** Slide background, "#RRGGBB"; null keeps the template's own. */
  background: string | null;
  /** Languages shown until a visitor picks; empty keeps the presentation's own selection. */
  languages: LangSlot[];
}
export interface SiteSettings { kidase: ServiceSettings; kidan: ServiceSettings; showKidan: boolean }
/** Only what changed, so a page opened earlier cannot put back old values. */
export interface SiteSettingsChange { kidase?: Partial<ServiceSettings>; kidan?: Partial<ServiceSettings>; showKidan?: boolean }

const COLLECTION = 'site_settings';
const ID = 'site' as never;
const unset = (): ServiceSettings => ({ background: null, languages: [] });

const serviceSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: {
    background: { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$' },
    languages: { type: 'array', uniqueItems: true, items: { type: 'string', enum: [...LANG_SLOTS] } },
  },
} as const;
export const siteSettingsChangeSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: { kidase: serviceSchema, kidan: serviceSchema, showKidan: { type: 'boolean' } },
} as const;

/** Kept outside the content collections, so a publish or a restore leaves these choices alone. */
export async function getSiteSettings(db: Db): Promise<SiteSettings> {
  const doc = await db.collection(COLLECTION).findOne({ _id: ID }) as SiteSettingsChange | null;
  return { kidase: { ...unset(), ...doc?.kidase }, kidan: { ...unset(), ...doc?.kidan }, showKidan: doc?.showKidan ?? true };
}

/** The caller bumps the content version afterwards, which is what makes cached slides refresh. */
export async function saveSiteSettings(db: Db, { showKidan, ...services }: SiteSettingsChange): Promise<void> {
  const fields = Object.entries(services).flatMap(([service, values]) => Object.entries(values).map(([key, value]) => [`${service}.${key}`, value]));
  await db.collection(COLLECTION).updateOne({ _id: ID }, { $set: { ...Object.fromEntries(fields), ...(showKidan !== undefined && { showKidan }) } }, { upsert: true });
}

/** Puts the website's colour and starting languages on a render. Works on copies: the templates are shared with the repository cache. */
export function applySiteSettings(result: RenderResult, settings: SiteSettings): RenderResult {
  const { background, languages } = isStandaloneService(result.presentation.type) ? settings.kidan : settings.kidase;
  // Chosen languages that a new publish no longer has must not leave the slides empty.
  const known = result.languages.some(l => languages.includes(l.slot));
  return {
    ...result,
    languages: known ? result.languages.map(l => ({ ...l, enabled: languages.includes(l.slot) })) : result.languages,
    templates: background
      ? Object.fromEntries(Object.entries(result.templates).map(([id, def]) => [id, { ...def, background: { ...def.background, color: background } }]))
      : result.templates,
  };
}
