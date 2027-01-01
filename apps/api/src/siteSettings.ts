import type { Db } from 'mongodb';
import { LANG_SLOTS, MAHLET_HEADING_TEMPLATE, MAHLET_RECITED_TEMPLATE, serviceOf, type LangSlot, type RenderResult, type Template } from '@kidase/shared';

export interface ServiceSettings {
  /** Slide background, "#RRGGBB"; null keeps the template's own. */
  background: string | null;
  /** Languages shown until a visitor picks; empty keeps the presentation's own selection. */
  languages: LangSlot[];
}
/** A Mahlet has a color per part; `background` is the one of the sung parts. */
export interface MahletSettings extends ServiceSettings { heading: string | null; recited: string | null }
export interface SiteSettings { kidase: ServiceSettings; kidan: ServiceSettings; mahlet: MahletSettings; showKidan: boolean; showMahlet: boolean }
/** Only what changed, so a page opened earlier cannot put back old values. */
export interface SiteSettingsChange { kidase?: Partial<ServiceSettings>; kidan?: Partial<ServiceSettings>; mahlet?: Partial<MahletSettings>; showKidan?: boolean; showMahlet?: boolean }

const COLLECTION = 'site_settings';
const ID = 'site' as never;
const unset = (): ServiceSettings => ({ background: null, languages: [] });

const color = { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$' } as const;
const serviceSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: {
    background: color,
    languages: { type: 'array', uniqueItems: true, items: { type: 'string', enum: [...LANG_SLOTS] } },
  },
} as const;
const mahletSchema = { ...serviceSchema, properties: { ...serviceSchema.properties, heading: color, recited: color } } as const;
export const siteSettingsChangeSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: { kidase: serviceSchema, kidan: serviceSchema, mahlet: mahletSchema, showKidan: { type: 'boolean' }, showMahlet: { type: 'boolean' } },
} as const;

/** Kept outside the content collections, so a publish or a restore leaves these choices alone. */
export async function getSiteSettings(db: Db): Promise<SiteSettings> {
  const doc = await db.collection(COLLECTION).findOne({ _id: ID }) as SiteSettingsChange | null;
  return {
    kidase: { ...unset(), ...doc?.kidase }, kidan: { ...unset(), ...doc?.kidan },
    mahlet: { ...unset(), heading: null, recited: null, ...doc?.mahlet },
    showKidan: doc?.showKidan ?? true, showMahlet: doc?.showMahlet ?? true,
  };
}

/** The caller bumps the content version afterwards, which is what makes cached slides refresh. */
export async function saveSiteSettings(db: Db, { showKidan, showMahlet, ...services }: SiteSettingsChange): Promise<void> {
  const fields = Object.entries(services).flatMap(([service, values]) => Object.entries(values).map(([key, value]) => [`${service}.${key}`, value]));
  await db.collection(COLLECTION).updateOne({ _id: ID }, { $set: { ...Object.fromEntries(fields), ...(showKidan !== undefined && { showKidan }), ...(showMahlet !== undefined && { showMahlet }) } }, { upsert: true });
}

/** Puts the website's colour and starting languages on a render. Works on copies: the templates are shared with the repository cache. */
export function applySiteSettings(result: RenderResult, settings: SiteSettings, allTemplates: Template[]): RenderResult {
  const service = serviceOf(result.presentation.type);
  const { background, languages } = settings[service];
  const idOf = (name: string) => allTemplates.find(t => t.name === name)?.id;
  const parts = service === 'mahlet'
    ? new Map([[idOf(MAHLET_HEADING_TEMPLATE), settings.mahlet.heading], [idOf(MAHLET_RECITED_TEMPLATE), settings.mahlet.recited]])
    : new Map<string | undefined, string | null>();
  // Chosen languages that a new publish no longer has must not leave the slides empty.
  const known = result.languages.some(l => languages.includes(l.slot));
  return {
    ...result,
    languages: known ? result.languages.map(l => ({ ...l, enabled: languages.includes(l.slot) })) : result.languages,
    templates: Object.fromEntries(Object.entries(result.templates).map(([id, def]) => {
      const color = parts.has(id) ? parts.get(id) : background;
      return [id, color ? { ...def, background: { ...def.background, color } } : def];
    })),
  };
}
