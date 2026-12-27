import { applyCountry, type Country } from './country';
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
  /** Where the church is, as an ISO 3166 code. Not the country named in the prayers. */
  country: string;
  city: string;
  diocese?: string;
  /** Patriarch and country named in the prayers. */
  prayerCountry: Country;
  /** Languages shown on the slides, in order; empty means the presentation's own selection. */
  languages: LangSlot[];
}

/** Placeholders a church fills with its own names. */
export const NAME_PLACEHOLDERS = ['@CHURCH_NAME', '@ARCHBISHOP_NAME', '@PATRIARCH_NAME'];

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
  } : {};
  const blank: Variable[] = NAME_PLACEHOLDERS.map(name => ({ id: name, presentationId: '', name, value: '' }));
  const variables = applyCountry(blank, country).map((v): Variable => {
    const [name, english] = own[v.name] ?? [];
    // The patriarch has a name in every language already; the other two would leave a gap, so one name serves both.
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
