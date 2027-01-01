import { prayerCountryName } from '@kidase/shared';
import type { UiLang } from '../i18n';

const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

export function countries(ui: UiLang): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([ui, 'en'], { type: 'region' });
  return CODES.map(code => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, ui));
}

/** Countries a church can add to the prayers, under the name the prayers use. */
export const prayerCountries = (ui: UiLang) => CODES.filter(c => c !== 'ET' && c !== 'ER')
  .map(code => ({ code, name: prayerCountryName(code, ui) })).sort((a, b) => a.name.localeCompare(b.name, ui));

// Suggestions only, from the church's draft list; any other name can be typed. Not yet checked by a church office.
const DIOCESES: Record<string, string> = {
  ET: 'አዲስ አበባ,ሰሜን አዲስ አበባ,ደቡብ አዲስ አበባ,ምሥራቅ አዲስ አበባ,ምዕራብ አዲስ አበባ,ሰሜን ሸዋ,ደቡብ ሸዋ,ምዕራብ ሸዋ,ደቡብ ምዕራብ ሸዋ,ሸገር,ሰሜን ሸዋ (አማራ),ደቡብ ወሎ,ሰሜን ወሎ,ደቡብ ጎንደር,ሰሜን ጎንደር,ምዕራብ ጎጃም,ምሥራቅ ጎጃም,ባሕር ዳር,አዊ,ወላይታ,ኮንታ,ዳውሮ,ሐድያ,ስልጤ,ከንባታ,ጉራጌ,ሲዳማ,ጌዴኦ,አርሲ,ባሌ,ሐረር,ድሬዳዋ,ጅማ,ኢሉባቦር,ወለጋ,ጋምቤላ,ቤንሻንጉል ጉሙዝ,አፋር,ድሬዳዋና ሐረር አካባቢ',
  US: 'ዋሽንግተን ዲሲና አካባቢው,ሚኒሶታና አካባቢው,ደቡብ ካሊፎርኒያ,ሰሜን ካሊፎርኒያ,ቴክሳስና አካባቢው,ዋሽንግተን ስቴት,ኦሃዮና አካባቢው,ጆርጂያና አካባቢው,ኒውዮርክና አካባቢው,ኮሎራዶና አካባቢው,ፔንስልቬንያና አካባቢው',
  CA: 'ምዕራብ ካናዳ,ምሥራቅ ካናዳ',
  AU: 'ምሥራቅ አውስትራሊያ,ምዕራብ አውስትራሊያ',
};
const ELSEWHERE = 'የምሥራቅ አፍሪካ,የደቡብና ምዕራብ አፍሪካ,የሰሜን አፍሪካ,የጅቡቲ,የደቡብ ሱዳን,እንግሊዝና አካባቢው (UK),ጀርመንና አካባቢው,ጣሊያንና አካባቢው,ኖርዲክና ግሪክ,የካሪቢያን ደሴቶችና ላቲን አሜሪካ,ቅድስት ሀገር ኢየሩሳሌም,ሊባኖስ፣ UAEና አካባቢው,ሩቅ ምሥራቅና አካባቢው';
export const dioceses = (country: string): string[] => (country ? DIOCESES[country] ?? ELSEWHERE : '').split(',').filter(Boolean);
