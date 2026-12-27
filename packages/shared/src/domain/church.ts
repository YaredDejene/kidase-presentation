import type { Country } from './country';
import type { LangSlot } from './entities/Presentation';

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
