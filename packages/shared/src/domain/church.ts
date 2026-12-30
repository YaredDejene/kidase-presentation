import { applyCountry, countryNamesWith, type Country } from './country';
import { LANG_SLOTS, LANG_VALUE_FIELD_MAP, type LangSlot } from './entities/Presentation';
import type { SlideBlock, SlideTitle } from './entities/Slide';
import type { Variable } from './entities/Variable';
import { placeholderService, usesEnglish } from '../services/PlaceholderService';

/** What a church sets for itself on the web app. Names are in Amharic script, the `En` ones for the other languages. */
export interface ChurchProfile {
  churchName: string;
  churchNameEn?: string;
  archbishop?: string;
  archbishopEn?: string;
  /** Overrides the patriarch that comes with `prayerCountry`. */
  patriarch?: string;
  patriarchEn?: string;
  /** The head of the church, or the abbot of a monastery. Fills @PRIEST_NAME. */
  priest?: string;
  priestEn?: string;
  /** Where the church is, as an ISO 3166 code. Not the country named in the prayers. */
  country: string;
  city: string;
  diocese?: string;
  /** Patriarch and country named in the prayers. */
  prayerCountry: Country;
  /** One more country named in the prayers, as an ISO 3166 code. */
  extraCountry?: string;
  /** Languages shown on the slides, in order; empty means the presentation's own selection. */
  languages: LangSlot[];
}

/** Placeholders a church fills with its own names. */
export const NAME_PLACEHOLDERS = ['@CHURCH_NAME', '@ARCHBISHOP_NAME', '@PATRIARCH_NAME'];
const COUNTRY = '@COUNTRY_NAME';
/** Filled by newer viewers only, so tabs still open on an older version never get them raw. */
export const EXTRA_PLACEHOLDERS = [COUNTRY, '@PRIEST_NAME'];

interface NamedSlide {
  block: SlideBlock;
  title: SlideTitle | null;
  footer: { title: SlideTitle | null; text: SlideBlock | null } | null;
}

/**
 * Fills the name placeholders of slides rendered with `keepNames`. Without a profile, or for names it
 * leaves out, the result is what the server would have written: the country's patriarch and a visible gap.
 */
export function fillChurchNames<S extends NamedSlide>(slides: S[], country: Country, profile?: ChurchProfile): S[] {
  const own: Record<string, [string?, string?]> = profile ? {
    '@CHURCH_NAME': [profile.churchName, profile.churchNameEn],
    '@ARCHBISHOP_NAME': [profile.archbishop, profile.archbishopEn],
    '@PATRIARCH_NAME': [profile.patriarch, profile.patriarchEn],
    '@PRIEST_NAME': [profile.priest, profile.priestEn],
  } : {};
  const blank: Variable[] = [...NAME_PLACEHOLDERS, ...EXTRA_PLACEHOLDERS].map(name => ({ id: name, presentationId: '', name, value: '' }));
  const variables = applyCountry(blank, country).map((v): Variable => {
    if (v.name === COUNTRY) {
      const names = profile?.extraCountry ? countryNamesWith(country, profile.extraCountry) : {};
      return { ...v, ...Object.fromEntries(Object.entries(names).map(([slot, value]) => [LANG_VALUE_FIELD_MAP[slot as LangSlot], value])) };
    }
    const [name, english] = own[v.name] ?? [];
    // The patriarch has a name in every language already; the others would leave a gap, so one name serves both.
    const other = v.name === '@PATRIARCH_NAME' ? undefined : name || english;
    const values = LANG_SLOTS.map(slot => [LANG_VALUE_FIELD_MAP[slot], (usesEnglish(slot) ? english : name) || other] as const);
    return { ...v, ...Object.fromEntries(values.filter(([, value]) => value)) };
  });
  return slides.map(s => ({
    ...s,
    block: placeholderService.replaceInBlock(s.block, variables),
    title: s.title && placeholderService.replaceInTitle(s.title, variables),
    footer: s.footer && {
      title: s.footer.title && placeholderService.replaceInTitle(s.footer.title, variables),
      text: s.footer.text && placeholderService.replaceInBlock(s.footer.text, variables),
    },
  }));
}
