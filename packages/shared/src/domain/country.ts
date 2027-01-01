import { LANG_SLOTS, type LangSlot, type LangText } from './entities/Presentation';
import type { Variable } from './entities/Variable';

/** Public viewer countries; each swaps the patriarch and country placeholders. */
export type Country = 'et' | 'er' | 'both';
export const COUNTRIES: Country[] = ['et', 'er', 'both'];

/**
 * Per-language values: Lang1 Geez, Lang2 Amharic, Lang3 Tigrinya, Lang4 English, Lang5 Afaan Oromoo, Lang6 Kinyarwanda,
 * Lang7 Swedish, Lang8 Geez Transliteration, Lang9 Kiswahili, Lang10 French, Lang11 Arabic, Lang12 German, Lang13 Italian,
 * Lang14 Norwegian, Lang15 Spanish, Lang16 Dutch, Lang17 Finnish, Lang18 Danish.
 */
export const COUNTRY_VARIABLES: Record<Country, Record<'@PATRIARCH_NAME' | '@COUNTRY_NAME', LangText>> = {
  et: {
    '@PATRIARCH_NAME': {
      Lang1: 'አባ ማትያስ', Lang2: 'አባ ማትያስ', Lang3: 'ኣባ ማትያስ', Lang4: 'Abba Matthias', Lang5: 'Abbaa Maatiyaas', Lang6: 'Abba Matiyasi',
      Lang7: 'Abba Matthias', Lang8: 'Aba Matyas', Lang9: 'Abba Mathias', Lang10: 'Abba Mathias', Lang11: 'الأنبا متياس', Lang12: 'Abba Matthias', Lang13: 'Abba Mathias', Lang14: 'Abba Mathias', Lang15: 'Abba Matías', Lang16: 'Abba Mathias', Lang17: 'Abba Mathias', Lang18: 'Abba Mathias',
    },
    '@COUNTRY_NAME': {
      Lang1: 'ኢትዮጵያ', Lang2: 'ኢትዮጵያ', Lang3: 'ኢትዮጵያ', Lang4: 'Ethiopia', Lang5: 'Itoophiyaa', Lang6: 'Etiyopiya',
      Lang7: 'Etiopien', Lang8: "Ityop'iya", Lang9: 'Ethiopia', Lang10: "l'Éthiopie", Lang11: 'إثيوبيا', Lang12: 'Äthiopien', Lang13: 'Etiopia', Lang14: 'Etiopia', Lang15: 'Etiopía', Lang16: 'Ethiopië', Lang17: 'Etiopia', Lang18: 'Etiopien',
    },
  },
  er: {
    '@PATRIARCH_NAME': {
      Lang1: 'አባ ባስልዮስ', Lang2: 'አባ ባስልዮስ', Lang3: 'ኣባ ባስልዮስ', Lang4: 'Abba Basileios', Lang5: 'Abbaa Baasiliyoos', Lang6: 'Abba Basili',
      Lang7: 'Abba Basilios', Lang8: 'Aba Basilyos', Lang9: 'Abba Basilios', Lang10: 'Abba Basileios', Lang11: 'الأنبا باسيليوس', Lang12: 'Abba Basileios', Lang13: 'Abba Basilios', Lang14: 'Abba Basilios', Lang15: 'Abba Basilios', Lang16: 'Abba Basilios', Lang17: 'Abba Basilios', Lang18: 'Abba Basilios',
    },
    '@COUNTRY_NAME': {
      Lang1: 'ኤርትራ', Lang2: 'ኤርትራ', Lang3: 'ኤርትራ', Lang4: 'Eritrea', Lang5: 'Eertiraa', Lang6: 'Eritereya',
      Lang7: 'Eritrea', Lang8: 'Ēritra', Lang9: 'Eritrea', Lang10: "l'Érythrée", Lang11: 'إريتريا', Lang12: 'Eritrea', Lang13: 'Eritrea', Lang14: 'Eritrea', Lang15: 'Eritrea', Lang16: 'Eritrea', Lang17: 'Eritrea', Lang18: 'Eritrea',
    },
  },
  both: {
    '@PATRIARCH_NAME': {
      Lang1: 'አባ ማትያስ ወአባ ባስልዮስ', Lang2: 'አባ ማትያስና አባ ባስልዮስ', Lang3: 'ኣባ ማትያስን ኣባ ባስልዮስን', Lang4: 'Abba Matthias and Abba Basileios', Lang5: 'Abbaa Maatiyaas fi Abbaa Baasiliyoos', Lang6: 'Abba Matiyasi na Abba Basili',
      Lang7: 'Abba Matthias och Abba Basilios', Lang8: "Aba Matyas we'Aba Basilyos", Lang9: 'Abba Mathias na Abba Basilios', Lang10: 'Abba Mathias et Abba Basileios', Lang11: 'الأنبا متياس والأنبا باسيليوس', Lang12: 'Abba Matthias und Abba Basileios', Lang13: 'Abba Mathias e Abba Basilios', Lang14: 'Abba Mathias og Abba Basilios', Lang15: 'Abba Matías y Abba Basilios', Lang16: 'Abba Mathias en Abba Basilios', Lang17: 'Abba Mathias ja Abba Basilios', Lang18: 'Abba Mathias og Abba Basilios',
    },
    '@COUNTRY_NAME': {
      Lang1: 'ኢትዮጵያ ወኤርትራ', Lang2: 'ኢትዮጵያና ኤርትራ', Lang3: 'ኢትዮጵያን ኤርትራን', Lang4: 'Ethiopia and Eritrea', Lang5: 'Itoophiyaa fi Eertiraa', Lang6: 'Etiyopiya na Eritereya',
      Lang7: 'Etiopien och Eritrea', Lang8: "Ityop'iya we'Ēritra", Lang9: 'Ethiopia na Eritrea', Lang10: "l'Éthiopie et l'Érythrée", Lang11: 'إثيوبيا وإريتريا', Lang12: 'Äthiopien und Eritrea', Lang13: 'Etiopia ed Eritrea', Lang14: 'Etiopia og Eritrea', Lang15: 'Etiopía y Eritrea', Lang16: 'Ethiopië en Eritrea', Lang17: 'Etiopia ja Eritrea', Lang18: 'Etiopien og Eritrea',
    },
  },
};

/** Languages country names are looked up in. Browsers lack them in the languages left out, which take the Amharic or English name. */
const NAME_LOCALES: Partial<Record<LangSlot, string>> = {
  Lang1: 'am', Lang2: 'am', Lang3: 'am', Lang7: 'sv', Lang9: 'sw', Lang10: 'fr', Lang11: 'ar', Lang12: 'de', Lang13: 'it',
  Lang14: 'no', Lang15: 'es', Lang16: 'nl', Lang17: 'fi', Lang18: 'da',
};
/** Countries churches know by a shorter name than the official one. */
const COMMON_NAMES: Record<string, Record<string, string>> = { US: { en: 'America', am: 'አሜሪካ', ti: 'ኣሜሪካ' } };
/** A country's name as the prayers say it, from its ISO 3166 code. */
export const prayerCountryName = (code: string, locale: string): string =>
  COMMON_NAMES[code]?.[locale] ?? new Intl.DisplayNames([locale, 'en'], { type: 'region' }).of(code) ?? code;
const COMMAS: Record<string, string> = { am: '፣ ', ar: '، ' };

/** The countries named in the prayers followed by one more (an ISO 3166 code), e.g. "Ethiopia, Eritrea, Rwanda". */
export function countryNamesWith(country: Country, extra: string): LangText {
  const own = (country === 'both' ? ['et', 'er'] as const : [country]).map(c => COUNTRY_VARIABLES[c]['@COUNTRY_NAME']);
  return Object.fromEntries(LANG_SLOTS.filter(slot => own[0][slot]).map(slot => {
    const locale = NAME_LOCALES[slot] ?? 'en';
    return [slot, [...own.map(o => o[slot]), prayerCountryName(extra, locale)].join(COMMAS[locale] ?? ', ')];
  }));
}

/** Placeholders the public viewer leaves blank: it serves no single parish. */
export const BLANK_FOR_COUNTRY = ['@CHURCH_NAME', '@ARCHBISHOP_NAME', '@HEAD_NAME'];
/** Shown in their place, so the gap is visible and the reader fills it in. */
export const BLANK_VALUE = '_____';

/** Country-specific copies of the placeholder variables, parish ones blanked; the stored values stay untouched. */
export function applyCountry(variables: Variable[], country: Country): Variable[] {
  const values = COUNTRY_VARIABLES[country];
  // A presentation without one of these variables shows the gap too, not the raw placeholder.
  const missing = BLANK_FOR_COUNTRY.filter(name => !variables.some(v => v.name === name))
    .map((name): Variable => ({ id: name, presentationId: '', name, value: '' }));
  return [...variables, ...missing].map(v => {
    const langValues = values[v.name as keyof typeof values];
    if (langValues) {
      const fields = Object.fromEntries(LANG_SLOTS.map(slot => [`value${slot}`, langValues[slot] ?? '']));
      return { ...v, ...fields, value: langValues.Lang2 ?? langValues.Lang1 ?? '' };
    }
    if (BLANK_FOR_COUNTRY.includes(v.name)) {
      const fields = Object.fromEntries(LANG_SLOTS.map(slot => [`value${slot}`, BLANK_VALUE]));
      return { ...v, ...fields, value: BLANK_VALUE };
    }
    return v;
  });
}
