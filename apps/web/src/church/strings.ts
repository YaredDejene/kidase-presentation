import type { UiLang } from '../i18n';

const en = {
  back: 'Back to viewer', title: 'Church profile',
  signIn: 'Sign in', signUp: 'Create profile', signOut: 'Sign out', newHere: 'Create a church profile', haveOne: 'Already have a profile? Sign in',
  step: (n: number) => `Step ${n} of 2`, next: 'Continue', previous: 'Back to step 1',
  login: 'Email, phone or username', password: 'Password', newPassword: 'New password', currentPassword: 'Current password', passwordHint: 'At least 8 characters.',
  forgot: 'Forgot password?', forgotTitle: 'Reset your password', forgotSub: 'We will email you a link to set a new one.', sendLink: 'Send link',
  linkSent: 'If that email has a profile, we sent it a link. Open it within 1 hour.', forgotPhone: 'No email on your profile? Ask the Kidase administrator for a link.',
  resetTitle: 'Choose a new password', savePassword: 'Save password',
  churchName: 'Church name (Amharic)', churchNameEn: 'Church name (English)', enHint: 'Shown on slides that are not in Amharic, Geez or Tigrinya.',
  country: 'Country', choose: 'Choose…', city: 'City or town', diocese: 'Diocese',
  slides: 'On the slides', archbishop: 'Archbishop (Amharic)', archbishopEn: 'Archbishop (English)',
  prayerCountry: 'Country named in the prayers', patriarch: 'Patriarch (Amharic)', patriarchEn: 'Patriarch (English)', patriarchHint: 'Leave empty for the patriarch of the country above.',
  languages: 'Languages, in order', languagesHint: (n: number) => `Up to ${n}. The first one goes at the top of the slide. Pick none to keep the standard languages.`, up: 'Move up', down: 'Move down', remove: 'Remove', addLanguage: 'Add a language…',
  account: 'Login', email: 'Email', phone: 'Phone', phoneHint: 'You can use this instead of an email, but we send password resets by email only.', username: 'Username', optional: 'optional',
  usageNotice: 'While you are signed in, we record the days and minutes you use the app.',
  save: 'Save', saved: 'Saved', saving: 'Saving…', saveAccount: 'Save login', newPasswordHint: 'Leave empty to keep your password. A new one signs out your other devices.',
  deleteTitle: 'Delete profile', deleteSub: 'This deletes your profile, login and usage records. You cannot undo it.', deleteBtn: 'Delete profile',
  errors: {
    offline: 'No connection to the server. Try again.', failed: 'That did not work. Check the fields and try again.', too_many: 'Too many attempts. Try again later.',
    bad_credentials: 'Wrong login or password.', wrong_password: 'The current password is wrong.', disabled: 'The Kidase administrator has disabled this profile.', unauthorized: 'Your session ended. Sign in again.',
    contact_required: 'Enter an email or a phone number.', invalid_email: 'Check the email address.', invalid_phone: 'Start the phone number with its country code, for example +251 911 234567.', invalid_username: 'Use 3 to 30 characters: a to z, digits, dots, dashes or underscores. Start with a letter.',
    email_taken: 'Another profile uses that email.', phone_taken: 'Another profile uses that phone number.', username_taken: 'That username is taken.',
    invalid_link: 'This link has expired or you already used it. Ask for a new one.', email_unavailable: 'We cannot send email right now. Ask the Kidase administrator for a link.',
  } as Record<string, string>,
};
export type ChurchStrings = typeof en;

const am: ChurchStrings = {
  back: 'ወደ ስላይዶች ተመለስ', title: 'የቤተ ክርስቲያን መገለጫ',
  signIn: 'ግባ', signUp: 'መገለጫ ፍጠር', signOut: 'ውጣ', newHere: 'የቤተ ክርስቲያን መገለጫ ይፍጠሩ', haveOne: 'መገለጫ አለዎት? ይግቡ',
  step: n => `ደረጃ ${n} ከ2`, next: 'ቀጥል', previous: 'ወደ ደረጃ 1 ተመለስ',
  login: 'ኢሜይል፣ ስልክ ወይም የተጠቃሚ ስም', password: 'የይለፍ ቃል', newPassword: 'አዲስ የይለፍ ቃል', currentPassword: 'የአሁኑ የይለፍ ቃል', passwordHint: 'ቢያንስ 8 ፊደላት።',
  forgot: 'የይለፍ ቃል ረሱ?', forgotTitle: 'የይለፍ ቃልዎን ይቀይሩ', forgotSub: 'የመገለጫዎን ኢሜይል ያስገቡ፤ አገናኝ እንልክልዎታለን።', sendLink: 'አገናኝ ላክ',
  linkSent: 'በዚህ ኢሜይል የተመዘገበ መገለጫ ካለ አገናኙ ተልኳል። ለ1 ሰዓት ይሠራል።', forgotPhone: 'በስልክ ቁጥር ብቻ ተመዝግበዋል? ለአዲስ አገናኝ የቅዳሴ አስተዳዳሪን ያነጋግሩ።',
  resetTitle: 'አዲስ የይለፍ ቃል ይምረጡ', savePassword: 'የይለፍ ቃል አስቀምጥ',
  churchName: 'የቤተ ክርስቲያኑ ስም (በአማርኛ)', churchNameEn: 'የቤተ ክርስቲያኑ ስም (በእንግሊዝኛ)', enHint: 'በእንግሊዝኛና በሌሎች ቋንቋዎች ስላይዶች ላይ ይታያል።',
  country: 'ቤተ ክርስቲያኑ ያለበት ሀገር', choose: 'ይምረጡ…', city: 'ከተማ', diocese: 'ሀገረ ስብከት',
  slides: 'በስላይዶቹ ላይ', archbishop: 'ሊቀ ጳጳስ (በአማርኛ)', archbishopEn: 'ሊቀ ጳጳስ (በእንግሊዝኛ)',
  prayerCountry: 'በጸሎቱ የሚጠራው ሀገር', patriarch: 'ፓትርያርክ (በአማርኛ)', patriarchEn: 'ፓትርያርክ (በእንግሊዝኛ)', patriarchHint: 'ከላይ ካለው ሀገር ጋር የሚመጣውን ስም ለመጠቀም ባዶ ይተዉት።',
  languages: 'ቋንቋዎችና ቅደም ተከተላቸው', languagesHint: n => `እስከ ${n} ይምረጡ። የመጀመሪያው ከላይ ይታያል። ካልመረጡ የተለመደው ምርጫ ይታያል።`, up: 'ወደ ላይ', down: 'ወደ ታች', remove: 'አስወግድ', addLanguage: 'ቋንቋ ጨምር…',
  account: 'መግቢያ', email: 'ኢሜይል', phone: 'ስልክ', phoneHint: 'ስልክ ብቻውን ይበቃል፤ የይለፍ ቃል መቀየሪያ ግን የምንልከው በኢሜይል ብቻ ነው።', username: 'የተጠቃሚ ስም', optional: 'አማራጭ',
  usageNotice: 'ገብተው ሳሉ ቤተ ክርስቲያንዎ መተግበሪያውን የተጠቀመባቸውን ቀናትና ደቂቃዎች እንመዘግባለን።',
  save: 'አስቀምጥ', saved: 'ተቀምጧል', saving: 'በማስቀመጥ ላይ…', saveAccount: 'መግቢያውን አስቀምጥ', newPasswordHint: 'የአሁኑን ለማቆየት ባዶ ይተዉት። አዲስ ካስገቡ ሌሎች መሣሪያዎችዎ ይወጣሉ።',
  deleteTitle: 'መገለጫውን ሰርዝ', deleteSub: 'መገለጫውን፣ መግቢያውንና የተመዘገበውን አጠቃቀም ያጠፋል። መመለስ አይቻልም።', deleteBtn: 'መገለጫውን ሰርዝ',
  errors: {
    offline: 'ከአገልጋዩ ጋር ግንኙነት የለም። እንደገና ይሞክሩ።', failed: 'ችግር ተፈጥሯል። መስኮቹን ያረጋግጡና እንደገና ይሞክሩ።', too_many: 'ብዙ ሙከራዎች ተደርገዋል። ጥቂት ቆይተው ይሞክሩ።',
    bad_credentials: 'መግቢያው ወይም የይለፍ ቃሉ ትክክል አይደለም።', wrong_password: 'የአሁኑ የይለፍ ቃል ትክክል አይደለም።', disabled: 'ይህ መገለጫ ታግዷል። የቅዳሴ አስተዳዳሪን ያነጋግሩ።', unauthorized: 'ከመገለጫዎ ወጥተዋል። እንደገና ይግቡ።',
    contact_required: 'ኢሜይል ወይም ስልክ ቁጥር ያስገቡ።', invalid_email: 'ኢሜይሉ ትክክል አይደለም።', invalid_phone: 'ስልክ ቁጥሩን ከሀገር ኮድ ጋር ይጻፉ፤ ለምሳሌ +251 911 234567።', invalid_username: 'የተጠቃሚ ስም በላቲን ፊደል የሚጀምር ከ3 እስከ 30 ፊደላት፣ ቁጥሮች፣ ነጥቦች ወይም ሰረዞች ነው።',
    email_taken: 'ይህን ኢሜይል ሌላ መገለጫ ይጠቀምበታል።', phone_taken: 'ይህን ስልክ ቁጥር ሌላ መገለጫ ይጠቀምበታል።', username_taken: 'ይህ የተጠቃሚ ስም ተይዟል።',
    invalid_link: 'ይህ አገናኝ ጊዜው አልፏል ወይም ጥቅም ላይ ውሏል። አዲስ ይጠይቁ።', email_unavailable: 'በኢሜይል መቀየር አሁን አይቻልም። የቅዳሴ አስተዳዳሪን ያነጋግሩ።',
  },
};

const ti: ChurchStrings = {
  back: 'ናብ ስላይዳት ተመለስ', title: 'መግለጺ ቤተ ክርስቲያን',
  signIn: 'እቶ', signUp: 'መግለጺ ፍጠር', signOut: 'ውጻእ', newHere: 'መግለጺ ቤተ ክርስቲያን ፍጠሩ', haveOne: 'መግለጺ ኣለኩም? እተዉ',
  step: n => `ደረጃ ${n} ካብ 2`, next: 'ቀጽል', previous: 'ናብ ደረጃ 1 ተመለስ',
  login: 'ኢመይል፣ ስልኪ ወይ ስም ተጠቃሚ', password: 'ቃል ምስጢር', newPassword: 'ሓድሽ ቃል ምስጢር', currentPassword: 'ናይ ሕጂ ቃል ምስጢር', passwordHint: 'እንተወሓደ 8 ፊደላት።',
  forgot: 'ቃል ምስጢር ረሲዕኩም?', forgotTitle: 'ቃል ምስጢርኩም ቀይሩ', forgotSub: 'ኢመይል መግለጺኹም ኣእትዉ፤ ሊንክ ክንሰደልኩም ኢና።', sendLink: 'ሊንክ ስደድ',
  linkSent: 'በዚ ኢመይል ዝተመዝገበ መግለጺ እንተሎ ሊንክ ተላኢኹ ኣሎ። ን1 ሰዓት ይሰርሕ።', forgotPhone: 'ብቑጽሪ ስልኪ ጥራይ ዲኹም ተመዝጊብኩም? ንሓድሽ ሊንክ ንኣመሓዳሪ ቅዳሴ ተወከሱ።',
  resetTitle: 'ሓድሽ ቃል ምስጢር ምረጹ', savePassword: 'ቃል ምስጢር ኣቐምጥ',
  churchName: 'ስም ቤተ ክርስቲያን (ብኣምሓርኛ)', churchNameEn: 'ስም ቤተ ክርስቲያን (ብእንግሊዝኛ)', enHint: 'ኣብ ስላይዳት እንግሊዝኛን ካልኦት ቋንቋታትን ይርአ።',
  country: 'ቤተ ክርስቲያን ዘለዋ ሃገር', choose: 'ምረጹ…', city: 'ከተማ', diocese: 'ሃገረ ስብከት',
  slides: 'ኣብ ስላይዳት', archbishop: 'ሊቀ ጳጳስ (ብኣምሓርኛ)', archbishopEn: 'ሊቀ ጳጳስ (ብእንግሊዝኛ)',
  prayerCountry: 'ኣብ ጸሎት ዝጥቀስ ሃገር', patriarch: 'ፓትርያርክ (ብኣምሓርኛ)', patriarchEn: 'ፓትርያርክ (ብእንግሊዝኛ)', patriarchHint: 'ነቲ ምስ ላዕላይ ሃገር ዝመጽእ ስም ንምጥቃም ባዶ ግደፍዎ።',
  languages: 'ቋንቋታትን ቅደም ተኸተሎምን', languagesHint: n => `ክሳብ ${n} ምረጹ። እቲ ቀዳማይ ኣብ ላዕሊ ይርአ። እንተዘይመሪጽኩም እቲ ልሙድ ምርጫ ይርአ።`, up: 'ንላዕሊ', down: 'ንታሕቲ', remove: 'ኣወግድ', addLanguage: 'ቋንቋ ወስኽ…',
  account: 'መእተዊ', email: 'ኢመይል', phone: 'ስልኪ', phoneHint: 'ስልኪ በይኑ ይኣክል፤ መቐየሪ ቃል ምስጢር ግን ብኢመይል ጥራይ ኢና ንሰድድ።', username: 'ስም ተጠቃሚ', optional: 'ኣማራጺ',
  usageNotice: 'ኣቲኹም ከለኹም ቤተ ክርስቲያንኩም ነዚ መተግበሪ ዝተጠቐመትሉ መዓልትታትን ደቓይቕን ንምዝግብ።',
  save: 'ኣቐምጥ', saved: 'ተቐሚጡ', saving: 'ይቕመጥ ኣሎ…', saveAccount: 'መእተዊ ኣቐምጥ', newPasswordHint: 'ነቲ ናይ ሕጂ ንምዕቃብ ባዶ ግደፍዎ። ሓድሽ እንተኣእቲኹም ካልኦት መሳርሒታትኩም ይወጹ።',
  deleteTitle: 'መግለጺ ሰርዝ', deleteSub: 'ነቲ መግለጺ፣ መእተውን ዝተመዝገበ ኣጠቓቕማን የጥፍእ። ክምለስ ኣይክእልን።', deleteBtn: 'መግለጺ ሰርዝ',
  errors: {
    offline: 'ምስ ኣገልጋሊ ርክብ የለን። መሊስኩም ፈትኑ።', failed: 'ጸገም ኣጋጢሙ። ነቲ ዝመላእኩምዎ ኣረጋጊጽኩም መሊስኩም ፈትኑ።', too_many: 'ብዙሕ ፈተነታት ተገይሩ። ቁሩብ ጸኒሕኩም ፈትኑ።',
    bad_credentials: 'መእተዊ ወይ ቃል ምስጢር ጌጋ እዩ።', wrong_password: 'ናይ ሕጂ ቃል ምስጢር ጌጋ እዩ።', disabled: 'እዚ መግለጺ ተዓጊቱ ኣሎ። ንኣመሓዳሪ ቅዳሴ ተወከሱ።', unauthorized: 'ካብ መግለጺኹም ወጺእኩም ኣለኹም። መሊስኩም እተዉ።',
    contact_required: 'ኢመይል ወይ ቁጽሪ ስልኪ ኣእትዉ።', invalid_email: 'እቲ ኢመይል ቅኑዕ ኣይኮነን።', invalid_phone: 'ቁጽሪ ስልኪ ምስ ኮድ ሃገር ጽሓፉ፤ ንኣብነት +291 1 234567።', invalid_username: 'ስም ተጠቃሚ ብላቲን ፊደል ዝጅምር ካብ 3 ክሳብ 30 ፊደላት፣ ቁጽርታት፣ ነጥብታት ወይ ሰረዛት እዩ።',
    email_taken: 'ነዚ ኢመይል ካልእ መግለጺ ይጥቀመሉ ኣሎ።', phone_taken: 'ነዚ ቁጽሪ ስልኪ ካልእ መግለጺ ይጥቀመሉ ኣሎ።', username_taken: 'እዚ ስም ተጠቃሚ ተታሒዙ ኣሎ።',
    invalid_link: 'እዚ ሊንክ ግዜኡ ሓሊፉ ወይ ተጠቒምኩምሉ ኣለኹም። ሓድሽ ሕተቱ።', email_unavailable: 'ብኢመይል ምቕያር ሕጂ ኣይከኣልን። ንኣመሓዳሪ ቅዳሴ ተወከሱ።',
  },
};

export const CHURCH_T: Record<UiLang, ChurchStrings> = { en, am, ti };
