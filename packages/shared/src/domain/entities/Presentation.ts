/**
 * Presentation Entity
 * Represents a complete presentation with metadata.
 *
 * "Kidase" is the user-facing term for a Presentation. All liturgical content
 * (Kidase, Mahlet, Seatat, etc.) is stored as a Presentation entity with a
 * `type` field indicating its specific liturgical category.
 */

/** Ordered array of all language slots. Every per-language list in the app derives from this. */
export const LANG_SLOTS = [
  'Lang1', 'Lang2', 'Lang3', 'Lang4', 'Lang5', 'Lang6', 'Lang7', 'Lang8',
  'Lang9', 'Lang10', 'Lang11', 'Lang12', 'Lang13', 'Lang14', 'Lang15', 'Lang16',
  'Lang17', 'Lang18', 'Lang19', 'Lang20', 'Lang21', 'Lang22', 'Lang23', 'Lang24',
] as const;

/** Language slot identifiers used across the app */
export type LangSlot = (typeof LANG_SLOTS)[number];

/** Each slot's color when neither the language nor the template sets one. Bright enough for a black slide. */
export const DEFAULT_LANG_COLORS: Record<LangSlot, string> = {
  Lang1: '#FFFFFF',
  Lang2: '#FFFF00',
  Lang3: '#00FF00',
  Lang4: '#00BFFF',
  Lang5: '#FFA500',
  Lang6: '#7FFFD4',
  Lang7: '#F0E68C',
  Lang8: '#FFFFFF', // Geez Transliteration, same as Geez (Lang1)
  Lang9: '#FF69B4',
  Lang10: '#ADFF2F',
  Lang11: '#87CEFA',
  Lang12: '#FFD700',
  Lang13: '#DDA0DD',
  Lang14: '#40E0D0',
  Lang15: '#FFA07A',
  Lang16: '#B0E0E6',
  Lang17: '#F5DEB3',
  Lang18: '#98FB98',
  Lang19: '#FFB6C1',
  Lang20: '#E6E6FA',
  Lang21: '#00FA9A',
  Lang22: '#FFDAB9',
  Lang23: '#AFEEEE',
  Lang24: '#EEE8AA',
};

/** Any per-slot record of text: slide title/blocks/footer, language names, etc. */
export type LangText = Partial<Record<LangSlot, string>>;

/** First non-empty value in slot order, e.g. for previews and character-count estimates. */
export function firstText(rec: LangText | null | undefined): string | undefined {
  if (!rec) return undefined;
  for (const slot of LANG_SLOTS) {
    if (rec[slot]) return rec[slot];
  }
  return undefined;
}

// Simple language map for backward compatibility (name only), e.g. Lang1 = "Ge'ez"
export type LanguageMap = LangText;

// Enhanced language configuration with order and enabled status
export interface LanguageConfig {
  name: string;
  enabled: boolean;
  order: number;
  /** Text color for this language; unset keeps the template's color for the slot. */
  color?: string;
}

/** An enabled language in display order. */
export interface OrderedLanguage {
  slot: LangSlot;
  name: string;
  color?: string;
}

export type LanguageSettings = Partial<Record<LangSlot, LanguageConfig>>;

/** Flat per-slot fields on an entity, e.g. LangFields<'value'> = { valueLang1?: string, ... }. */
export type LangFields<P extends string> = { [S in LangSlot as `${P}${S}`]?: string };

/** Field name for a slot, e.g. langField('value', 'Lang3') -> 'valueLang3'. */
export const langField = <P extends string>(prefix: P, slot: LangSlot) => `${prefix}${slot}` as `${P}${LangSlot}`;

/** SQLite column for a slot, e.g. langColumn('value', 'Lang3') -> 'value_lang3'. */
export const langColumn = (prefix: string, slot: LangSlot) => `${prefix}_${slot.toLowerCase()}`;

/** Copies flat per-slot fields into a slot-keyed record, e.g. a verse's textLangN into a slide block. */
export function langFieldsToText<P extends string>(prefix: P, fields: LangFields<P>): LangText {
  const rec: LangText = {};
  for (const slot of LANG_SLOTS) {
    rec[slot] = (fields as Record<string, string | undefined>)[langField(prefix, slot)];
  }
  return rec;
}

/** Maps LangSlot to the corresponding Variable value field name */
export const LANG_VALUE_FIELD_MAP = Object.fromEntries(
  LANG_SLOTS.map(slot => [slot, langField('value', slot)]),
) as { [S in LangSlot]: `value${S}` };

export interface Presentation {
  id: string;
  name: string;
  type: string; // e.g., "Kidase", "Mahlet", "Seatat"
  templateId: string;
  languageMap: LanguageMap; // For backward compatibility
  languageSettings?: LanguageSettings; // Enhanced settings with order/enabled
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
  /** Last change to its slides, variables or settings, kept by the desktop database; missing until the first one. */
  updatedAt?: string;
}

// Helper to convert LanguageMap to LanguageSettings
export function languageMapToSettings(map: LanguageMap): LanguageSettings {
  const settings: LanguageSettings = {};

  LANG_SLOTS.forEach((slot, index) => {
    if (map[slot]) {
      settings[slot] = {
        name: map[slot]!,
        enabled: true,
        order: index + 1,
      };
    }
  });

  return settings;
}

/** A configured language, whether or not it is enabled. */
export interface PresentationLanguage extends OrderedLanguage {
  enabled: boolean;
}

/** Languages that come first, in this order, when a presentation still has its imported (slot) order. */
const PREFERRED_ORDER = [
  ['geez', "ge'ez", 'ግዕዝ'],
  ['geez transliteration', "ge'ez transliteration", 'transliteration'],
  ['amharic', 'አማርኛ'],
  ['tigrigna', 'tigrinya', 'ትግርኛ'],
  ['afaan oromoo', 'afan oromo', 'oromo', 'oromiffa'],
  ['english'],
];
const preferredRank = (name: string) => {
  const i = PREFERRED_ORDER.findIndex(names => names.includes(name.trim().toLowerCase()));
  return i < 0 ? PREFERRED_ORDER.length : i;
};

// Helper to get every configured language in display order, enabled or not
export function getAllLanguages(settings: LanguageSettings | undefined, map: LanguageMap): PresentationLanguage[] {
  const langs: PresentationLanguage[] = LANG_SLOTS
    .filter(slot => (settings ? settings[slot] : map[slot]))
    .map(slot => {
      if (!settings) return { slot, name: map[slot]!, enabled: true }; // older presentations have only languageMap
      const { name, enabled, color } = settings[slot]!;
      return color ? { slot, name, enabled, color } : { slot, name, enabled };
    });
  const order = (l: PresentationLanguage) => settings?.[l.slot]?.order ?? 0;
  // An order that still follows the slots was never changed by hand, so the preferred order applies.
  // The sort is stable, so languages outside the list keep their slot order.
  const reordered = langs.some((l, i) => i > 0 && order(l) < order(langs[i - 1]));
  return reordered
    ? langs.sort((a, b) => order(a) - order(b))
    : langs.sort((a, b) => preferredRank(a.name) - preferredRank(b.name));
}

// Helper to get enabled languages in order
export function getOrderedLanguages(settings: LanguageSettings | undefined, map: LanguageMap): OrderedLanguage[] {
  return getAllLanguages(settings, map)
    .filter(lang => lang.enabled)
    .map(({ enabled: _enabled, ...lang }) => lang);
}

export type PresentationType =
  | 'Kidase'
  | 'Mahlet'
  | 'Seatat'
  | 'Tselot'
  | 'Mezmur'
  | 'Kidan'
  | 'Custom';

export type Service = 'kidase' | 'kidan' | 'mahlet';

/**
 * The service a presentation belongs to. Anything that is not a Kidan or a Mahlet counts as
 * a Kidase, since existing rows carry free-text types such as "Divine Liturgy".
 */
export function serviceOf(type: string | undefined): Service {
  const t = type?.trim().toLowerCase();
  return t === 'kidan' || t === 'mahlet' ? t : 'kidase';
}

/** A standalone service renders on its own: no Gitsawe, so no anaphora merge and no readings. */
export const isStandaloneService = (type: string | undefined) => serviceOf(type) !== 'kidase';

/** Templates that color the parts of a Mahlet; the sung parts use the presentation's own template. */
export const MAHLET_HEADING_TEMPLATE = 'Mahlet Heading';
export const MAHLET_RECITED_TEMPLATE = 'Mahlet Recited';

export const PRESENTATION_TYPES: { value: PresentationType; label: string }[] = [
  { value: 'Kidase', label: 'Kidase (Divine Liturgy)' },
  { value: 'Kidan', label: 'Kidan (Covenant Prayer)' },
  { value: 'Mahlet', label: 'Mahlet (Hymns)' },
  { value: 'Seatat', label: 'Seatat (Hours)' },
  { value: 'Tselot', label: 'Tselot (Prayers)' },
  { value: 'Mezmur', label: 'Mezmur (Psalms)' },
  { value: 'Custom', label: 'Custom' },
];
