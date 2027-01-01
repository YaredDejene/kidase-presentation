import type { Db } from 'mongodb';
import { LANG_SLOTS, isStandaloneService, type LangSlot, type RenderResult } from '@kidase/shared';

export interface ServiceSettings {
  /** Slide background, "#RRGGBB"; null keeps the template's own. */
  background: string | null;
  /** Languages shown until a visitor picks; empty keeps the presentation's own selection. */
  languages: LangSlot[];
}
export interface SiteSettings { kidase: ServiceSettings; kidan: ServiceSettings; showKidan: boolean }

const COLLECTION = 'site_settings';
const ID = 'site' as never;
const unset = (): ServiceSettings => ({ background: null, languages: [] });

const serviceSchema = {
  type: 'object', additionalProperties: false, required: ['background', 'languages'],
  properties: {
    background: { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$' },
    languages: { type: 'array', uniqueItems: true, items: { type: 'string', enum: [...LANG_SLOTS] } },
  },
} as const;
export const siteSettingsSchema = {
  type: 'object', additionalProperties: false, required: ['kidase', 'kidan', 'showKidan'],
  properties: { kidase: serviceSchema, kidan: serviceSchema, showKidan: { type: 'boolean' } },
} as const;

/** Kept outside the content collections, so a publish or a restore leaves these choices alone. */
export async function getSiteSettings(db: Db): Promise<SiteSettings> {
  const doc = await db.collection(COLLECTION).findOne({ _id: ID }) as Partial<SiteSettings> | null;
  return { kidase: doc?.kidase ?? unset(), kidan: doc?.kidan ?? unset(), showKidan: doc?.showKidan ?? true };
}

/** The caller bumps the content version afterwards, which is what makes cached slides refresh. */
export async function saveSiteSettings(db: Db, { kidase, kidan, showKidan }: SiteSettings): Promise<void> {
  await db.collection(COLLECTION).replaceOne({ _id: ID }, { kidase, kidan, showKidan }, { upsert: true });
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
