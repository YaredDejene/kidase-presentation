import type { Country, Service } from '@kidase/shared';

export type UiLang = 'en' | 'am' | 'ti';

export interface Strings {
  settings: string; serviceDate: string; 
  langSub: (n: number) => string; mehella: string; mehellaSub: string; readingsSub: string; lineTitle: string; lineShort: string; lineSub: string; slideLangs: string;
  context: string; uiLang: string; done: string; sections: string; date: string; feast: string;
  readings: string; shortcuts: string; loadingSlide: string; errTitle: string; errSub: string; retry: string;
  project: string; toggleThumbs: string; prevSlide: string; nextSlide: string;
  exportTip: string; settingsTip: string; themeLight: string; themeDark: string; admin: string; church: string; signIn: string; signOut: string; service: string; more: string; exit: string;
  nextMahlet: string; laterMahlets: string;
  noSlidesTitle: string; noSlidesSub: string; changeDate: string; copyLink: string; linkCopied: string; manual: string;
  pdfSub: (n: number) => string; cancel: string; download: string; rendering: string;
  allSlides: string; readingsOnly: string;
  exportReady: string; exportAgain: string; exportFailed: string; slide: string;
  country: string; countrySub: string; countryNames: Record<Country, string>;
  /** One label per entry of SHORTCUTS, same order. */
  shortcutLabels: string[];
}

export const T: Record<UiLang, Strings> = {
  en: {
    settings: 'Settings', serviceDate: 'Service date', langSub: n => `Up to ${n} on a slide.`, mehella: 'Mehella', mehellaSub: 'Readings and anaphora for a day of supplication.', slideLangs: 'Slide languages', lineTitle: 'Gitsawe for this date', lineShort: 'Option', lineSub: 'More than one matches. Pick one.', readingsSub: 'This day has more than one choice.', context: 'About this service', uiLang: 'Interface language', done: 'Done', sections: 'Sections', date: 'Date', feast: 'Feast', readings: 'Gitsawe readings', shortcuts: 'Keyboard shortcuts', loadingSlide: 'Loading liturgy…', errTitle: "Couldn't load slides", errSub: 'The server did not respond. Check your connection.', retry: 'Retry',
    project: 'Project', toggleThumbs: 'Toggle thumbnails', prevSlide: 'Previous', nextSlide: 'Next',
    exportTip: 'Download PDF', settingsTip: 'Settings (date & languages)', themeLight: 'Light theme', themeDark: 'Dark theme', admin: 'Admin', church: 'Church profile', signIn: 'Sign in', signOut: 'Sign out', service: 'Service', more: 'More', exit: 'Exit',
    nextMahlet: 'Next Mahlet', laterMahlets: 'Later',
    noSlidesTitle: 'No slides for this date', noSlidesSub: 'Try another date.', changeDate: 'Change date', copyLink: 'Copy share link', linkCopied: 'Link copied', manual: 'User manual',
    pdfSub: n => `${n} slides`, cancel: 'Cancel', download: 'Download', rendering: 'Making the PDF…',
    allSlides: 'All slides', readingsOnly: 'Readings only',
    exportReady: 'PDF ready', exportAgain: 'Download again', exportFailed: 'Could not make the PDF', slide: 'Slide',
    country: 'Country', countrySub: 'Sets the patriarch and country named in the prayers.', countryNames: { et: 'Ethiopia', er: 'Eritrea', both: 'Ethiopia and Eritrea' },
    shortcutLabels: ['Previous / next slide', 'Next slide', 'Project fullscreen', 'About this service', 'Exit fullscreen / close', 'Keyboard shortcuts'],
  },
  am: {
    settings: 'ቅንብሮች', serviceDate: 'የቅዳሴ ቀን', langSub: n => `በአንድ ስላይድ እስከ ${n}።`, mehella: 'ምህላ', mehellaSub: 'የዕለተ ምህላ ምንባባትና ቅዳሴ።', slideLangs: 'የስላይድ ቋንቋዎች', lineTitle: 'የዚህ ቀን ግጻዌ', lineShort: 'አማራጭ', lineSub: 'ከአንድ በላይ ይስማማል። አንዱን ይምረጡ።', readingsSub: 'ለዚህ ቀን ከአንድ በላይ ምርጫ አለ።', context: 'የቅዳሴ መረጃ', uiLang: 'የመተግበሪያ ቋንቋ', done: 'ተከናውኗል', sections: 'ክፍሎች', date: 'ቀን', feast: 'በዓል', readings: 'የግፃዌ ምንባባት', shortcuts: 'የቁልፍ አቋራጮች', loadingSlide: 'ቅዳሴ በመጫን ላይ…', errTitle: 'ስላይዶችን መጫን አልተቻለም', errSub: 'አገልጋዩ ምላሽ አልሰጠም። ግንኙነትዎን ያረጋግጡ።', retry: 'እንደገና ሞክር',
    project: 'አሳይ', toggleThumbs: 'ትንንሽ ምስሎችን አሳይ / ደብቅ', prevSlide: 'ቀዳሚ', nextSlide: 'ቀጣይ',
    exportTip: 'PDF አውርድ', settingsTip: 'ቅንብሮች (ቀንና ቋንቋዎች)', themeLight: 'ብሩህ ገጽታ', themeDark: 'ጨለማ ገጽታ', admin: 'አስተዳዳሪ', church: 'የቤተ ክርስቲያን መገለጫ', signIn: 'ግባ', signOut: 'ውጣ', service: 'አገልግሎት', more: 'ተጨማሪ', exit: 'ውጣ',
    nextMahlet: 'ቀጣዩ ማኅሌት', laterMahlets: 'ከዚያ በኋላ',
    noSlidesTitle: 'ለዚህ ቀን ስላይድ የለም', noSlidesSub: 'ሌላ ቀን ይሞክሩ።', changeDate: 'ቀን ቀይር', copyLink: 'የማጋሪያ አገናኝ ቅዳ', linkCopied: 'አገናኙ ተቀድቷል', manual: 'የተጠቃሚ መመሪያ',
    pdfSub: n => `${n} ስላይዶች`, cancel: 'ሰርዝ', download: 'አውርድ', rendering: 'PDF በመዘጋጀት ላይ…',
    allSlides: 'ሁሉም ስላይዶች', readingsOnly: 'ምንባባት ብቻ',
    exportReady: 'ፋይሉ ዝግጁ ነው', exportAgain: 'እንደገና አውርድ', exportFailed: 'ማውረድ አልተሳካም', slide: 'ስላይድ',
    country: 'ሀገር', countrySub: 'በጸሎቱ የሚጠሩትን ፓትርያርክና ሀገር ይወስናል።', countryNames: { et: 'ኢትዮጵያ', er: 'ኤርትራ', both: 'ኢትዮጵያና ኤርትራ' },
    shortcutLabels: ['ቀዳሚ / ቀጣይ ስላይድ', 'ቀጣይ ስላይድ', 'በሙሉ ስክሪን አሳይ', 'የቅዳሴ መረጃ', 'ከሙሉ ስክሪን ውጣ / ዝጋ', 'የቁልፍ አቋራጮች'],
  },
  ti: {
    settings: 'ቅጥዕታት', serviceDate: 'ዕለት ኣገልግሎት', langSub: n => `ኣብ ሓደ ስላይድ ክሳብ ${n}።`, mehella: 'ምህላ', mehellaSub: 'ንባባትን ቅዳሴን ዕለተ ምህላ።', slideLangs: 'ቋንቋታት ስላይድ', lineTitle: 'ግጻዌ ናይዛ ዕለት', lineShort: 'ኣማራጺ', lineSub: 'ካብ ሓደ ንላዕሊ ይሰማማዕ። ሓደ ምረጹ።', readingsSub: 'ነዛ ዕለት ካብ ሓደ ንላዕሊ ምርጫ ኣሎ።', context: 'ሓበሬታ ቅዳሴ', uiLang: 'ቋንቋ መተግበሪ', done: 'ተወዲኡ', sections: 'ክፋላት', date: 'ዕለት', feast: 'በዓል', readings: 'ንባባት ግጻዌ', shortcuts: 'ሓጸርቲ መንገድታት ቁልፊ', loadingSlide: 'ቅዳሴ ኣብ ምጽዓን…', errTitle: 'ስላይዳት ክጽዕን ኣይከኣለን', errSub: 'ኣገልጋሊ ኣይመለሰን። ርክብኩም ኣረጋግጹ።', retry: 'መሊስካ ፈትን',
    project: 'ኣርኢ', toggleThumbs: 'ንኣሽቱ ስእልታት ኣርኢ / ሕባእ', prevSlide: 'ዝሓለፈ', nextSlide: 'ዝቕጽል',
    exportTip: 'PDF ኣውርድ', settingsTip: 'ቅጥዕታት (ዕለትን ቋንቋታትን)', themeLight: 'ብሩህ ገጽታ', themeDark: 'ጸልማት ገጽታ', admin: 'ኣመሓዳሪ', church: 'መግለጺ ቤተ ክርስቲያን', signIn: 'እቶ', signOut: 'ውጻእ', service: 'ኣገልግሎት', more: 'ተወሳኺ', exit: 'ውጻእ',
    nextMahlet: 'ዝቕጽል ማኅሌት', laterMahlets: 'ድሕሪኡ',
    noSlidesTitle: 'ነዛ ዕለት ስላይድ የለን', noSlidesSub: 'ካልእ ዕለት ፈትኑ።', changeDate: 'ዕለት ቀይር', copyLink: 'መካፈሊ ሊንክ ቅዳሕ', linkCopied: 'ሊንክ ተቐዲሑ', manual: 'መምርሒ ተጠቃሚ',
    pdfSub: n => `${n} ስላይዳት`, cancel: 'ሰርዝ', download: 'ኣውርድ', rendering: 'PDF ይዳሎ ኣሎ…',
    allSlides: 'ኩሎም ስላይዳት', readingsOnly: 'ንባባት ጥራይ',
    exportReady: 'ፋይል ድሉው እዩ', exportAgain: 'መሊስካ ኣውርድ', exportFailed: 'ምውራድ ኣይተዓወተን', slide: 'ስላይድ',
    country: 'ሃገር', countrySub: 'ኣብ ጸሎት ዝጥቀሱ ፓትርያርክን ሃገርን ይውስን።', countryNames: { et: 'ኢትዮጵያ', er: 'ኤርትራ', both: 'ኢትዮጵያን ኤርትራን' },
    shortcutLabels: ['ዝሓለፈ / ዝቕጽል ስላይድ', 'ዝቕጽል ስላይድ', 'ብምሉእ ስክሪን ኣርኢ', 'ሓበሬታ ቅዳሴ', 'ካብ ምሉእ ስክሪን ውጻእ / ዕጾ', 'ሓጸርቲ መንገድታት ቁልፊ'],
  },
};

/** Wording that names the service, where it differs from the Kidase viewer. */
export const T_SERVICE: Record<Service, Record<UiLang, Partial<Strings>>> = {
  kidase: { en: {}, am: {}, ti: {} },
  kidan: {
    en: { loadingSlide: 'Loading Kidan…' },
    am: { serviceDate: 'የኪዳን ቀን', loadingSlide: 'ኪዳን በመጫን ላይ…' },
    ti: { loadingSlide: 'ኪዳን ኣብ ምጽዓን…' },
  },
  mahlet: {
    en: { loadingSlide: 'Loading Mahlet…', noSlidesTitle: 'No Mahlet on this date', lineTitle: 'Mahlet for this date', lineSub: 'This day has more than one. Pick one.' },
    am: { serviceDate: 'የማኅሌት ቀን', loadingSlide: 'ማኅሌት በመጫን ላይ…', noSlidesTitle: 'በዚህ ቀን ማኅሌት የለም', lineTitle: 'የዚህ ቀን ማኅሌት', lineSub: 'በዚህ ቀን ከአንድ በላይ አለ። አንዱን ይምረጡ።' },
    ti: { loadingSlide: 'ማኅሌት ኣብ ምጽዓን…', noSlidesTitle: 'ኣብዛ ዕለት ማኅሌት የለን', lineTitle: 'ማኅሌት ናይዛ ዕለት', lineSub: 'ኣብዛ ዕለት ካብ ሓደ ንላዕሊ ኣሎ። ሓደ ምረጹ።' },
  },
};

export const UI_LANGS: { key: UiLang; label: string }[] = [
  { key: 'en', label: 'English' }, { key: 'am', label: 'አማርኛ' }, { key: 'ti', label: 'ትግርኛ' },
];

/** Ethiopian month names in each interface language. */
export const ETH_MONTHS: Record<UiLang, string[]> = {
  en: ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'],
  am: ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜን'],
  ti: ['መስከረም', 'ጥቅምቲ', 'ሕዳር', 'ታሕሳስ', 'ጥሪ', 'ለካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰነ', 'ሓምለ', 'ነሓሰ', 'ጳጉሜን'],
};

/** Tigrinya weekday names, Sunday first; the calendar library only has Amharic ones. */
export const TI_WEEKDAYS = ['ሰንበት', 'ሰኑይ', 'ሰሉስ', 'ረቡዕ', 'ሓሙስ', 'ዓርቢ', 'ቀዳም'];

/** An Ethiopian date in the interface language, e.g. "Tikimt 29, 2019" or "ጥቅምት 29, 2019". */
export const ethDateText = (ui: UiLang, ec: { year: number; month: number; day: number }) =>
  `${ETH_MONTHS[ui][ec.month - 1]} ${ec.day}, ${ec.year}`;

/** Liturgy language names for the interface, keyed by the stored English name; `en` only where the stored name reads poorly. */
const LANG_NAMES: Record<string, { en?: string; am: string; ti: string }> = {
  "Ge'ez": { am: 'ግዕዝ', ti: 'ግዕዝ' }, Geez: { am: 'ግዕዝ', ti: 'ግዕዝ' },
  'Geez Transliteration': { en: 'Geez in English Alphabet', am: 'ግዕዝ በእንግሊዝኛ ፊደል', ti: 'ግዕዝ ብእንግሊዝኛ ፊደል' },
  Amharic: { am: 'አማርኛ', ti: 'ኣምሓርኛ' },
  Tigrinya: { am: 'ትግርኛ', ti: 'ትግርኛ' }, Tigrigna: { am: 'ትግርኛ', ti: 'ትግርኛ' },
  English: { am: 'እንግሊዝኛ', ti: 'እንግሊዝኛ' },
  'Afaan Oromoo': { am: 'ኦሮምኛ', ti: 'ኦሮምኛ' },
  Kinyarwanda: { am: 'ኪንያርዋንዳ', ti: 'ኪንያርዋንዳ' },
  Swedish: { am: 'ስዊድንኛ', ti: 'ሽወደንኛ' },
};
/** A liturgy language's name in the interface language; unknown names stay as given. */
export const langName = (ui: UiLang, name: string) => LANG_NAMES[name]?.[ui] ?? name;

/** Short chip label per language slot. */
export const LANG_BY_SLOT: Record<string, { short: string }> = {
  Lang1: { short: 'ግ' },
  Lang2: { short: 'አ' },
  Lang3: { short: 'ት' },
  Lang4: { short: 'En' },
};

/** Keys per shortcut; labels come from Strings.shortcutLabels in the same order. */
export const SHORTCUTS: string[][] = [['←', '→'], ['Space'], ['F'], ['I'], ['Esc'], ['?']];
