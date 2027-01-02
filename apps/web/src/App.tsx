import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LangSlot, Country, MahletDay, Service } from '@kidase/shared';
import { isVerseSlide, serviceOf, fillChurchNames, DEFAULT_LANG_COLORS } from '@kidase/shared';
import { fetchMahletDays, fetchPresentations, fetchRender, RenderPayload } from './api/client';
import { ChurchError, STORE as CHURCH_STORE, finishSignOut, forgetSession, loadSession, ping, renewSession, storageCleared, storeSession, type ChurchSession } from './church/churchApi';
import { WebSlideRenderer } from './components/WebSlideRenderer';
import { Stage } from './components/Stage';
import { InfoPanel, readingLabel } from './components/InfoPanel';
import { toEC } from 'kenat';
import { themeVars, iconBtn, ThemeName } from './theme';
import { T, T_SERVICE, UiLang, LANG_BY_SLOT, ethDateText, langName, type Strings } from './i18n';
import * as I from './icons';

/** Slides in the first, small render request; enough for the title slide and the thumbnails in view. */
const FIRST_BATCH = 20;

// Panels that only open on click load in their own chunks, keeping the first download small.
const ConfigDrawer = lazy(() => import('./components/ConfigDrawer').then(m => ({ default: m.ConfigDrawer })));
const Admin = lazy(() => import('./components/Admin').then(m => ({ default: m.Admin })));
const ChurchPage = lazy(() => import('./components/ChurchPage').then(m => ({ default: m.ChurchPage })));
const ExportDialog = lazy(() => import('./components/ExportDialog').then(m => ({ default: m.ExportDialog })));
const HelpOverlay = lazy(() => import('./components/HelpOverlay').then(m => ({ default: m.HelpOverlay })));

const pad = (n: number) => String(n).padStart(2, '0');
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Native Fullscreen API helpers (with WebKit fallback) for true edge-to-edge projection. */
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
function fsElement(): Element | null {
  const d = document as FsDoc;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}
/** iPhone Safari has no element fullscreen; the caller then shows the overlay without it. */
function requestFs(el: HTMLElement): boolean {
  const e = el as FsEl;
  const fn = e.requestFullscreen ?? e.webkitRequestFullscreen;
  if (!fn) return false;
  fn.call(e);
  return true;
}
function exitFs() {
  const d = document as FsDoc;
  (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d);
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Horizontal swipe handlers: a clear sideways move (over 50px) turns the page. */
function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY }; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current; start.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? onLeft : onRight)();
    },
  };
}

/**
 * The address bar stays clean. A share link carries the view in readable
 * query words (date, slide, country, languages, mehella, readings, presentation), is
 * applied once on load and then removed from the address bar. Preferences
 * live in localStorage; the date and slide of the current tab in
 * sessionStorage, for today only, so a refresh during a service keeps the
 * place while tomorrow starts fresh.
 */
interface Link { presentation?: string; date?: string; slide?: number; country?: Country; languages?: string[]; mehella?: boolean; readings?: Record<string, number>; line?: string }
function readLink(): Link {
  const q = new URLSearchParams(location.search);
  const out: Link = {};
  if (q.get('presentation')) out.presentation = q.get('presentation')!;
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('date') ?? '')) out.date = q.get('date')!;
  if (q.get('slide')) out.slide = Math.max(0, (parseInt(q.get('slide')!, 10) || 1) - 1);
  if (q.get('country') === 'ethiopia') out.country = 'et';
  if (q.get('country') === 'eritrea') out.country = 'er';
  if (q.get('country') === 'ethiopia-eritrea') out.country = 'both';
  if (q.get('languages')) out.languages = q.get('languages')!.split(',').filter(Boolean);
  if (q.get('mehella') === '1') out.mehella = true;
  // Chosen alternatives, e.g. "gospel:1,kidaseType:1".
  if (/^[A-Za-z]+:\d{1,2}(,[A-Za-z]+:\d{1,2})*$/.test(q.get('readings') ?? '')) {
    out.readings = Object.fromEntries(q.get('readings')!.split(',').map(p => p.split(':')).map(([k, n]) => [k, Number(n)]));
  }
  // A lower-priority gitsawe line matching the date, by lineId, e.g. "ዘወ87".
  if (q.get('line')) out.line = q.get('line')!.slice(0, 40);
  return out;
}
const LINK = readLink();
if (location.search) { try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ } }
/** One viewer, three services: /kidan and /mahlet show their own, every other path the Kidase. The switch in the toolbar links between them. */
const SERVICE: Service = (/^\/(kidan|mahlet)\/?$/.exec(location.pathname)?.[1] as Service | undefined) ?? 'kidase';
const KIDASE = SERVICE === 'kidase';
/** A Mahlet is made for one day, so the date decides which one is open. */
const MAHLET = SERVICE === 'mahlet';
const SERVICES: { key: Service; href: string; amh: string; latin: string }[] = [
  { key: 'kidase', href: '/', amh: 'ቅዳሴ', latin: 'KIDASE' },
  { key: 'kidan', href: '/kidan', amh: 'ኪዳን', latin: 'KIDAN' },
  { key: 'mahlet', href: '/mahlet', amh: 'ማኅሌት', latin: 'MAHLET' },
];
const OWN = SERVICES.find(s => s.key === SERVICE)!;
if (!KIDASE) {
  const name = MAHLET ? 'Mahlet' : 'Kidan';
  document.title = `${name} Presentation · ${OWN.amh}`;
  document.querySelector('meta[name="description"]')?.setAttribute('content', `Free Ethiopian and Eritrean Orthodox Tewahedo ${name} (${OWN.amh}) slides for church projection${MAHLET ? ', by feast day' : ''}. Download as PDF.`);
  document.querySelector('link[rel="canonical"]')?.setAttribute('href', `https://kidase.org${OWN.href}`);
}
const langSlug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');
const COUNTRY_WORD: Record<Country, string> = { et: 'ethiopia', er: 'eritrea', both: 'ethiopia-eritrea' };

type Prefs = { ui?: UiLang; theme?: ThemeName; country?: Country; mehella?: boolean } & { [K in `${Service}Langs`]?: LangSlot[] } & { [K in `${Service}Color`]?: string };
interface Session { day: string; /** From a share link, so a refresh keeps them. */ languages?: LangSlot[]; presentation?: string; slide: number; date?: string; line?: string; readings?: Record<string, number> }
function readJson<T>(store: Storage, key: string): T | null {
  try { return JSON.parse(store.getItem(key) ?? 'null'); } catch { return null; }
}
const PREFS: Prefs = readJson<Prefs>(localStorage, 'kidase_prefs') ?? {};
const readToday = <S extends { day: string }>(key: string): S | null => { const s = readJson<S>(sessionStorage, key); return s?.day === todayIso() ? s : null; };
// The services share the date; each keeps its own place and slide languages.
const SESSION_KEY = `${SERVICE}_session`;
const SESSION = readToday<Session>(SESSION_KEY);
const START_DATE = (() => {
  const date = LINK.date ?? readToday<{ day: string; date: string }>('kidase_date')?.date ?? todayIso();
  // A Mahlet is looked up by its Ethiopian date, so a date that does not exist opens today's page instead.
  if (MAHLET) { try { toEC(...date.split('-').map(Number) as [number, number, number]); } catch { return todayIso(); } }
  return date;
})();
// The gitsawe option and readings picked for a date belong to that date only; a share link brings its own.
const PICKED = !LINK.date && SESSION?.date === START_DATE ? SESSION : null;

/** The signed-in church as this browser last saw it. Its settings come after a share link and before the browser's own. */
const CHURCH = loadSession();
/** Where the languages on screen come from. Only picked ones are saved as the visitor's own; "default" follows the website's. */
type LangSource = 'link' | 'church' | 'picked' | 'default';
const [START_SOURCE, START_LANGUAGES] = ((): [LangSource, LangSlot[]] => {
  const own = CHURCH ? CHURCH.church.profile.languages : PREFS[`${SERVICE}Langs`] ?? [];
  if (LINK.languages) return ['link', own];
  if (SESSION?.languages?.length) return ['link', SESSION.languages];
  return [!own.length ? 'default' : CHURCH ? 'church' : 'picked', own];
})();
/** The slide colour seen last, so the bars have it before the slides arrive. */
const START_COLOR = PREFS[`${SERVICE}Color`] ?? { kidase: undefined, kidan: '#0B1D3A', mahlet: '#500D13' }[SERVICE];
/** Token of a password reset link, taken out of the address bar at once. */
function takeResetToken(): string | null {
  const token = /^#reset=([\w-]+)$/.exec(location.hash)?.[1] ?? null;
  if (token) { try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ } }
  return token;
}
const RESET_TOKEN = takeResetToken();
const PING_EVERY = 5 * 60_000;
/** The server hands a token back unchanged on its first day. */
const RENEW_EVERY = 24 * 60 * 60_000;

const ETHIOPIC = "'Noto Serif Ethiopic Variable',serif";
const MOBILE_QUERY = '(max-width: 768px)';

/** Most languages any template in the payload shows at once; slides with smaller templates show the first ones. */
const languageCapacity = (payload: RenderPayload) =>
  Math.max(0, ...Object.values(payload.templates).map(def => def.languages.length));

/** The presentation's own selection. Older payloads have no `enabled` flag. */
const defaultSlots = (payload: RenderPayload) => payload.languages.filter(l => l.enabled !== false).map(l => l.slot);

export const App: React.FC = () => {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  // The bottom bar has no room for the Project label on most phones.
  const isNarrow = useMediaQuery('(max-width: 430px)');
  const [theme, setTheme] = useState<ThemeName>(PREFS.theme ?? 'dark');
  const [uiLang, setUiLang] = useState<UiLang>(PREFS.ui ?? 'en');
  /** The services with a presentation; the switch needs at least two. */
  const [published, setPublished] = useState<Service[]>([]);
  const [listedId, setListedId] = useState<string>('');
  // The remembered liturgy is only used once the list confirms it still exists (data reloads change ids).
  const [pickedId, setPickedId] = useState<string>('');
  const wantedId = useRef<string | undefined>(LINK.presentation ?? (MAHLET ? PICKED : SESSION)?.presentation);
  const [gregDate, setGregDate] = useState<string>(START_DATE);
  // The Mahlets of the year of the date and of the years around it, for the date picker and the next one.
  const [mahletDays, setMahletDays] = useState<{ year: number; days: MahletDay[] } | null>(null);
  const ethYear = useMemo(() => { if (!MAHLET) return 0; const [y, m, d] = gregDate.split('-').map(Number); return toEC(y, m, d).year; }, [gregDate]);
  const daysKnown = mahletDays?.year === ethYear;
  const markedDates = useMemo(() => MAHLET ? [...new Set(mahletDays?.days.map(d => d.date))] : undefined, [mahletDays]);
  const decks = useMemo(() => daysKnown ? mahletDays.days.filter(d => d.date === gregDate) : [], [daysKnown, mahletDays, gregDate]);
  const selectedId = MAHLET ? (decks.find(d => d.presentationId === (pickedId || wantedId.current)) ?? decks[0])?.presentationId ?? '' : pickedId;
  /** A day without a Mahlet has nothing to project or download. */
  const emptyDay = MAHLET && daysKnown && !selectedId;
  const defaultId = MAHLET ? decks[0]?.presentationId ?? '' : listedId;
  /** Another Mahlet starts at its cover, whatever a link or the last visit asked for. */
  const openDeck = (id: string) => { wantedId.current = undefined; pendingSlide.current = 0; setPickedId(id); setSlideIndex(0); };
  const changeDate = (date: string) => { setGregDate(date); setReadingChoice({}); setLine(''); if (MAHLET) openDeck(''); };
  const [isMehella, setIsMehella] = useState(KIDASE && (LINK.mehella ?? PREFS.mehella ?? false));
  const [country, setCountry] = useState<Country>(LINK.country ?? CHURCH?.church.profile.prayerCountry ?? PREFS.country ?? 'et');
  // Picked alternatives for readings that list more than one; a new date starts from the first of each.
  const [readingChoice, setReadingChoice] = useState<Record<string, number>>(LINK.readings ?? PICKED?.readings ?? {});
  // Another gitsawe line matching the date, by lineId; empty means the highest-priority one.
  const [line, setLine] = useState(LINK.line ?? PICKED?.line ?? '');
  const readingsParam = Object.entries(readingChoice).filter(([, n]) => n > 0).map(([k, n]) => `${k}:${n}`).join(',');
  const [activeSlots, setActiveSlots] = useState<LangSlot[]>(START_LANGUAGES);
  const [langSource, setLangSource] = useState<LangSource>(START_SOURCE);
  // Keeps a chosen language that the open Mahlet lacks, for the next Mahlet that has it.
  const wantedLangs = useRef(START_LANGUAGES);
  // Read by the render effect, which should not run again when it changes.
  const langSourceRef = useRef(langSource);
  langSourceRef.current = langSource;
  const pendingSlide = useRef<number>(LINK.slide ?? (MAHLET ? PICKED : SESSION)?.slide ?? 0);
  // Language names from a share link, resolved against the payload once it arrives.
  const pendingLanguages = useRef<string[] | undefined>(LINK.languages);
  // Languages the payload is asked to carry text for; only the shown ones, so 24 cost no more than 5.
  const [langsParam, setLangsParam] = useState((LINK.languages ?? START_LANGUAGES).join(',') || 'default');
  // Set when a reload only adds a language, so the slide stays up while its text arrives.
  const quietReload = useRef(false);
  const [resetToken, setResetToken] = useState(RESET_TOKEN);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [church, setChurch] = useState<ChurchSession | null>(CHURCH);
  const profile = church?.church.profile;
  // As sent by the API, with the name placeholders still in the text.
  const [payload, setRender] = useState<RenderPayload | null>(null);
  const render = useMemo(() => payload && { ...payload, slides: fillChurchNames(payload.slides, country, profile) }, [payload, country, profile]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Raised by the Retry button to load again. */
  const [attempt, setAttempt] = useState(0);
  /** Website settings were saved or a backup was restored in Admin. The slides reload on leaving it: hiding the service on screen goes to another page. */
  const [contentChanged, setContentChanged] = useState(false);

  const [railOpen, setRailOpen] = useState(() => !window.matchMedia(MOBILE_QUERY).matches);
  const [configOpen, setConfigOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [apiFullscreen, setApiFullscreen] = useState(false);
  // Projection without the Fullscreen API (iPhone): the same overlay, inside the browser window.
  const [manualFullscreen, setManualFullscreen] = useState(false);
  const fullscreen = apiFullscreen || manualFullscreen;
  const [screen, setScreen] = useState<'viewer' | 'admin' | 'church' | 'signin'>(RESET_TOKEN ? 'church' : 'viewer');
  useEffect(() => {
    if (screen !== 'viewer' || !contentChanged) return;
    setContentChanged(false);
    quietReload.current = true;
    setAttempt(n => n + 1);
  }, [screen, contentChanged]);
  const [adminToken, setAdminToken] = useState<string | null>(storedAdminToken);
  const updateToken = useCallback((tk: string | null) => {
    setAdminToken(tk);
    try { if (tk) localStorage.setItem(ADMIN_STORE, tk); else localStorage.removeItem(ADMIN_STORE); } catch { /* ignore */ }
  }, []);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const t = useMemo(() => ({ ...T[uiLang], ...T_SERVICE[SERVICE][uiLang] }), [uiLang]);
  const isDark = theme === 'dark';
  useEffect(() => { document.documentElement.lang = uiLang; }, [uiLang]);

  useEffect(() => {
    fetchPresentations().then(all => {
      const list = all.filter(p => serviceOf(p.type) === SERVICE);
      // Nothing published for this service: its address shows the Kidase.
      if (!KIDASE && !list.length && all.length) { location.replace('/'); return; }
      setPublished(SERVICES.map(s => s.key).filter(key => all.some(p => serviceOf(p.type) === key)));
      if (!list.length) throw new Error('No presentations');
      if (MAHLET) return; // the date picks it
      setListedId(list[0].id);
      // A restore can change the ids, so a presentation that is gone gives way to one that exists.
      setPickedId(prev => [prev, wantedId.current].find(id => list.some(p => p.id === id)) ?? list[0].id);
    }).catch(e => {
      if (selectedId || MAHLET) return; // the slides, or the days of the Mahlet, are loading too and report their own error
      setError(String(e.message ?? e)); setLoading(false);
    });
  }, [attempt]);

  useEffect(() => {
    if (!MAHLET) return;
    let cancelled = false;
    Promise.all([ethYear - 1, ethYear, ethYear + 1].map(fetchMahletDays))
      .then(years => { if (!cancelled) setMahletDays({ year: ethYear, days: years.flat() }); })
      .catch(e => { if (!cancelled) { setError(String(e.message ?? e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [ethYear, attempt]);

  // Read by the render effect without re-running it on every slide change.
  const slideIndexRef = useRef(0);
  slideIndexRef.current = slideIndex;

  useEffect(() => {
    const quiet = quietReload.current;
    quietReload.current = false;
    if (!selectedId) {
      // No Mahlet on this day, or its year is still loading.
      if (MAHLET) { setRender(null); setLoading(!daysKnown); setError(null); }
      return;
    }
    let cancelled = false;
    if (!quiet) setLoading(true);
    setError(null);
    const load = (limit?: number) => fetchRender(selectedId, gregDate, isMehella, country, readingsParam, line, limit, langsParam);
    // Draw the first slides from a small request, then fetch the whole deck. Skip that when
    // opening (or staying) past the first batch, where the small request has nothing to show,
    // and when only adding a language to a deck that is already on screen.
    const startAt = pendingSlide.current || slideIndexRef.current;
    (startAt < FIRST_BATCH && !quiet ? load(FIRST_BATCH) : load())
      .then(payload => {
        if (cancelled) return;
        console.log("gitsawe context", { meta: payload.meta, context: payload.context, readings: payload.readings, titleSlide: payload.titleSlide });
        setRender(payload);
        // First load honours the shared link's slide; later reloads (date, country, mehella) keep the place.
        const wanted = pendingSlide.current;
        pendingSlide.current = 0;
        setSlideIndex(i => Math.min(wanted || i, Math.max(payload.totalSlides - 1, 0)));
        // Start with the presentation's own selection; viewers can switch to any other language.
        const avail = payload.languages.map(l => l.slot);
        const defaults = defaultSlots(payload);
        const cap = languageCapacity(payload);
        const linked = pendingLanguages.current?.map(n => payload.languages.find(l => langSlug(l.name) === n)?.slot).filter((s): s is LangSlot => !!s);
        pendingLanguages.current = undefined;
        if (linked?.length) wantedLangs.current = linked;
        setActiveSlots(prev => { const kept = (linked?.length ? linked : langSourceRef.current === 'default' ? [] : MAHLET ? wantedLangs.current : prev).filter(s => avail.includes(s)).slice(0, cap); return kept.length ? kept : defaults.slice(0, cap); });
        setLoading(false);
        if (payload.slides.length >= payload.totalSlides) return;
        // Wait until the first slide is painted (two frames, so React has committed and the browser
        // has asked for the fonts) and its fonts are in, so the big request doesn't compete with them.
        return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
          .then(() => document.fonts.ready)
          .then(() => load())
          .then(full => { if (!cancelled) setRender(full); });
      })
      .catch(e => !cancelled && setError(String(e.message ?? e)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [selectedId, daysKnown, gregDate, isMehella, country, readingsParam, line, langsParam, attempt]);

  // A language picked after loading has no text in the payload yet: ask again with it included.
  useEffect(() => {
    if (!render || activeSlots.every(s => render.includedSlots.includes(s))) return;
    const wanted = activeSlots.join(',');
    if (wanted === langsParam) return; // already asked; the server has no text for it
    quietReload.current = true;
    setLangsParam(wanted);
  }, [render, activeSlots, langsParam]);

  const slideCount = render?.totalSlides ?? 0;
  // A Mahlet opens on a heading, so its first template is not the main one.
  const slideColor = render ? (MAHLET && render.templates[render.presentation.templateId] || Object.values(render.templates)[0])?.background.color : START_COLOR;
  // False for the moment between the first batch and the full deck arriving.
  const complete = !!render && render.slides.length >= render.totalSlides;
  const next = useCallback(() => setSlideIndex(i => Math.min(i + 1, Math.max(slideCount - 1, 0))), [slideCount]);
  const prev = useCallback(() => setSlideIndex(i => Math.max(i - 1, 0)), []);
  const swipe = useSwipe(next, prev);

  const bumpControls = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setControlsVisible(true);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2800);
  }, []);
  const exitProjection = useCallback(() => {
    if (fsElement()) exitFs();
    setManualFullscreen(false);
  }, []);
  // "Project" enters real browser fullscreen (hides the address bar / OS chrome) where the browser allows it.
  const toggleFullscreen = useCallback(() => {
    if (fullscreen) { exitProjection(); return; }
    if (!requestFs(document.documentElement)) setManualFullscreen(true);
    // Phones: ask for landscape; only Android honours it, elsewhere it rejects quietly.
    try { (screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation?.lock?.('landscape')?.catch(() => { /* ignore */ }); } catch { /* ignore */ }
  }, [fullscreen, exitProjection]);

  // Keep the projection overlay in sync with the actual fullscreen state
  // (covers Esc, F11, and the OS exiting fullscreen).
  useEffect(() => {
    const onChange = () => { setApiFullscreen(!!fsElement()); setControlsVisible(true); bumpControls(); };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [bumpControls]);

  useEffect(() => {
    if (screen !== 'viewer') return; // forms need their spaces and arrows
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) { e.preventDefault(); setHelpOpen(v => !v); return; }
      if (helpOpen) { if (e.key === 'Escape') setHelpOpen(false); return; }
      if (configOpen) { if (e.key === 'Escape') setConfigOpen(false); return; }
      if (exportOpen) { if (e.key === 'Escape') setExportOpen(false); return; }
      if (accountOpen && e.key === 'Escape') { setAccountOpen(false); return; }
      if (infoOpen && e.key === 'Escape') { setInfoOpen(false); return; }
      // On the error screen Space belongs to the Retry button. Elsewhere it always turns the page, also with a button focused.
      if (e.key === ' ' && error && !fullscreen) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev(); }
      else if ((e.key === 'f' || e.key === 'F') && !emptyDay) { e.preventDefault(); toggleFullscreen(); }
      else if (e.key === 'Escape' && fullscreen) exitProjection();
      else if (KIDASE && (e.key === 'i' || e.key === 'I')) setInfoOpen(v => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, helpOpen, configOpen, exportOpen, infoOpen, accountOpen, fullscreen, error, emptyDay, next, prev, toggleFullscreen, exitProjection]);

  const capacity = render ? languageCapacity(render) : 0;
  const toggleLang = (slot: LangSlot) => {
    setLangSource('picked');
    const toggled = (prev: LangSlot[]) => (prev.includes(slot) ? prev.filter(s => s !== slot) : prev.length < capacity ? [...prev, slot] : prev);
    wantedLangs.current = [...toggled(activeSlots), ...wantedLangs.current.filter(s => !render?.languages.some(l => l.slot === s))];
    setActiveSlots(toggled);
  };
  const languagesFor = useCallback((slots: LangSlot[]) => {
    const shown = (render?.languages ?? []).filter(l => slots.includes(l.slot));
    if (!profile?.languages.length) return shown;
    // The church's own order; languages it did not list follow in the presentation's order.
    const rank = (slot: LangSlot) => { const i = profile.languages.indexOf(slot); return i < 0 ? Infinity : i; };
    return shown.sort((a, b) => (rank(a.slot) === rank(b.slot) ? 0 : rank(a.slot) - rank(b.slot)));
  }, [render, profile]);
  // Stable identity so the memoized slide renderers skip work when the selection is unchanged.
  const activeLanguages = useMemo(() => languagesFor(activeSlots), [languagesFor, activeSlots]);
  /** For an export in other languages than those on screen, whose text may not be loaded yet. */
  const loadSlides = async (slots: LangSlot[]): Promise<RenderPayload> => {
    if (render && slots.every(s => render.includedSlots.includes(s))) return render;
    const p = await fetchRender(selectedId, gregDate, isMehella, country, readingsParam, line, undefined, slots.join(','));
    return { ...p, slides: fillChurchNames(p.slides, country, profile) };
  };

  const churchRef = useRef(church);
  const renewedAt = useRef(0);
  /** Stores a session and applies what is new in it: everything after signing in, later only the settings that changed.
   * `silent` is for renewals nobody asked for: they leave the open screen and a share link's settings alone. */
  const updateChurch = (next: ChurchSession | null, silent = false) => {
    const before = churchRef.current?.church;
    churchRef.current = next;
    storeSession(next);
    setChurch(next);
    if (!silent) {
      setScreen(s => (s === 'signin' ? 'church' : s));
      setSessionEnded(false);
      setResetToken(null);
    }
    if (!next) return;
    const now = next.church.profile;
    const old = before?.id === next.church.id ? before.profile : undefined;
    if (now.prayerCountry !== old?.prayerCountry && !(silent && LINK.country)) setCountry(now.prayerCountry);
    if (now.languages.join() !== old?.languages.join() && !(silent && LINK.languages)) {
      // An empty list goes back to the presentation's own selection.
      setLangSource(now.languages.length ? 'church' : 'default');
      wantedLangs.current = now.languages;
      setActiveSlots(payload ? (now.languages.length ? now.languages : defaultSlots(payload)).slice(0, capacity) : now.languages);
      if (!payload) setLangsParam(now.languages.join(',') || 'default');
    }
  };
  const endSession = () => {
    // Another tab may have stored a newer session, after a password change for example.
    const stored = loadSession();
    if (stored && stored.token !== churchRef.current?.token) { updateChurch(stored); return; }
    updateChurch(null);
    setSessionEnded(true);
  };
  /** Keeps the church signed in and picks up changes made on another device. Offline, the stored profile stays. */
  const refreshChurch = () => {
    // Another tab may have renewed the session, or signed in again.
    const stored = loadSession();
    if (stored && stored.token !== churchRef.current?.token) latest.current.updateChurch(stored, true);
    const asked = churchRef.current;
    if (!asked && !storageCleared()) return;
    // Skip the answer when the church signed out, or saved, before it came.
    renewSession(asked?.token).then(fresh => {
      renewedAt.current = Date.now();
      if (churchRef.current === asked && JSON.stringify(fresh) !== JSON.stringify(asked)) latest.current.updateChurch(fresh, true);
      // Nobody to bring back: note it, unless another tab signed in meanwhile.
      else if (!fresh && storageCleared()) storeSession(null);
    }).catch(e => { if (churchRef.current === asked && e instanceof ChurchError && e.status === 401) latest.current.endSession(); });
  };
  // The versions of the current render, for answers that arrive later.
  const latest = useRef({ updateChurch, endSession });
  latest.current = { updateChurch, endSession };
  useEffect(refreshChurch, []);
  useEffect(() => {
    finishSignOut();
    // Signing out in one tab signs the others out too; a tab left signed in would bring the cookie back.
    const onStorage = (e: StorageEvent) => {
      // A tab that was asleep hears of this late, so what counts is what is stored now.
      if (e.key === CHURCH_STORE && e.newValue === 'null') latest.current.updateChurch(loadSession(), true);
      if (e.key === ADMIN_STORE) {
        const now = storedAdminToken();
        setAdminToken(now);
        if (!now) setScreen(s => (s === 'admin' ? 'viewer' : s));
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', finishSignOut);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('online', finishSignOut); };
  }, []);

  // A reset link opened in a tab that already shows the app only changes the hash.
  useEffect(() => {
    const onHash = () => { const token = takeResetToken(); if (token) { setResetToken(token); setScreen('church'); } };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Tell the server the app is in use, while it is on screen.
  const churchToken = church?.token;
  useEffect(() => {
    if (!churchToken) return;
    // Only time on screen counts: the clock restarts whenever the tab is shown again.
    let since = performance.now();
    const send = () => {
      const now = performance.now();
      ping(churchToken, (now - since) / 1000).catch(() => { /* offline time is not counted */ });
      since = now;
    };
    // A tab that is never reloaded has to renew the session as well.
    const renew = () => { if (Date.now() - renewedAt.current > RENEW_EVERY) refreshChurch(); };
    if (!document.hidden) send();
    const timer = setInterval(() => { if (!document.hidden) { send(); renew(); } }, PING_EVERY);
    // Report when the tab is hidden or closed too, so the last few minutes count.
    const onVisibility = () => { if (document.hidden) send(); else { since = performance.now(); renew(); } };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [churchToken]);

  useEffect(() => {
    const own: Prefs = { [`${SERVICE}Color`]: slideColor, ...(KIDASE && { mehella: isMehella }) };
    if (langSource === 'picked') own[`${SERVICE}Langs`] = MAHLET ? wantedLangs.current : activeSlots;
    // Read again, since another service may be open in another tab.
    const prefs: Prefs = { ...readJson<Prefs>(localStorage, 'kidase_prefs'), ui: uiLang, theme, country, ...own };
    try { localStorage.setItem('kidase_prefs', JSON.stringify(prefs)); } catch { /* ignore */ }
  }, [uiLang, theme, country, isMehella, activeSlots, langSource, slideColor]);
  useEffect(() => {
    const session: Session = { day: todayIso(), languages: langSource === 'link' ? activeSlots : undefined, presentation: selectedId, slide: slideIndex, date: gregDate, line, readings: readingChoice };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); sessionStorage.setItem('kidase_date', JSON.stringify({ day: todayIso(), date: gregDate })); } catch { /* ignore */ }
  }, [selectedId, gregDate, slideIndex, line, readingChoice, activeSlots, langSource]);

  // Built on demand for "Copy share link"; the address bar itself stays clean.
  const shareUrl = useMemo(() => {
    const q = new URLSearchParams();
    q.set('date', gregDate);
    q.set('slide', String(slideIndex + 1));
    q.set('country', COUNTRY_WORD[country]);
    if (activeLanguages.length) q.set('languages', activeLanguages.map(l => langSlug(l.name)).join(','));
    if (isMehella) q.set('mehella', '1');
    if (readingsParam) q.set('readings', readingsParam);
    if (line) q.set('line', line);
    if (selectedId && selectedId !== defaultId) q.set('presentation', selectedId);
    return `${location.origin}${location.pathname}?${q.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')}`;
  }, [gregDate, slideIndex, country, activeLanguages, isMehella, readingsParam, line, selectedId, defaultId]);

  // Keep the active thumbnail in view in the rail or the strip.
  const activeThumb = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeThumb.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [slideIndex, railOpen, isMobile]);

  // Until the full deck arrives, a jump past the first batch shows its last slide, then lands.
  const current = render?.slides[Math.min(slideIndex, Math.max(render.slides.length - 1, 0))];
  const definition = current ? render?.templates[current.templateId] : undefined;
  const pageLabel = slideCount ? `${slideIndex + 1} / ${slideCount}` : '';

  const rootStyle: React.CSSProperties = { background: 'var(--bg)', color: 'var(--text)', fontFamily: 'system-ui,-apple-system,"Segoe UI",sans-serif', ...themeVars(theme, slideColor) };

  const slideStage = (slide: NonNullable<typeof current>, def: NonNullable<typeof definition>) => (
    <Stage>
      <WebSlideRenderer definition={def} languages={activeLanguages} block={slide.block} title={slide.title} footer={slide.footer} titleInfo={slide.titleInfo} pageLabel={pageLabel} />
    </Stage>
  );

  const thumbnail = (s: RenderPayload['slides'][number], i: number) => {
    const def = render!.templates[s.templateId];
    const activeRow = i === slideIndex;
    const isVerse = isVerseSlide(s.id); // dynamically loaded verse, marked like desktop
    return (
      <div key={s.id} ref={activeRow ? activeThumb : undefined} onClick={() => setSlideIndex(i)} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 5, borderRadius: 8, cursor: 'pointer', flexShrink: 0, border: `1px solid ${activeRow ? 'var(--accent)' : 'transparent'}`, boxShadow: isVerse ? 'inset 3px 0 0 #4a6a4a' : undefined, background: activeRow ? 'var(--elevated)' : 'transparent' }}>
        <span style={{ fontSize: 11, color: isVerse ? '#b3a6e0' : activeRow ? 'var(--accent)' : 'var(--muted)', background: isVerse ? '#3a2a6a' : undefined, borderRadius: 4, padding: '4px 0', width: 20, flexShrink: 0, fontWeight: 600, textAlign: 'center' }}>{pad(i + 1)}</span>
        <div style={{ width: 150, height: 84, flexShrink: 0, borderRadius: 5, overflow: 'hidden', background: '#000' }}>
          {def && <LazyMount><Stage><WebSlideRenderer definition={def} languages={activeLanguages} block={s.block} title={s.title} footer={s.footer} titleInfo={s.titleInfo} /></Stage></LazyMount>}
        </div>
      </div>
    );
  };

  const ec = useMemo(() => {
    const g = render?.context.gregorian;
    if (!g) return null;
    const [y, m, d] = g.split('-').map(Number);
    return toEC(y, m, d);
  }, [render?.context.gregorian]);
  /** Three service names leave little room for the date on a phone. */
  const tight = isMobile && published.length > 2;
  /** The choices on this date: gitsawe lines, or the Mahlets of the day. */
  const options = MAHLET ? (decks.length > 1 ? decks.map(d => ({ lineId: d.presentationId, name: d.name })) : undefined) : render?.lines;
  const optionIndex = MAHLET ? decks.findIndex(d => d.presentationId === selectedId) : render?.lineChoice ?? 0;
  const chooseOption = (i: number) => {
    if (MAHLET) { openDeck(decks[i].presentationId); return; }
    setLine(i > 0 ? render?.lines?.[i]?.lineId ?? '' : ''); setReadingChoice({});
  };
  /** Liturgy name (desktop) and date, shown as plain text. */
  const contextText = render && ec && (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', minWidth: 0, lineHeight: 1.3, flexShrink: isMobile ? 0 : 1 }}>
      {!isMobile && <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{render.presentation.name}{render.presentation.secondaryName && ` + ${render.presentation.secondaryName}`}</span>}
      <span style={{ fontSize: 11, color: 'var(--text2)', whiteSpace: 'nowrap', display: 'flex', ...(tight ? { flexDirection: 'column-reverse', alignItems: 'flex-end', gap: 2 } : { alignItems: 'center', gap: 6 }) }}>
        {/* Shows that this date has a choice, which you make in settings. */}
        {options && options.length > 1 && (
          <button onClick={() => setConfigOpen(true)} title={t.lineTitle} style={{ padding: '1px 7px', borderRadius: 999, border: '1px solid var(--accent)', background: 'transparent', color: 'var(--accent)', fontSize: 10.5, fontWeight: 600, lineHeight: 1.4, cursor: 'pointer' }}>
            {t.lineShort} {optionIndex + 1}/{options.length}
          </button>
        )}
        {/* Under the date when it is tight. On a phone there is no room for it next to a choice. */}
        {tight && !(options && options.length > 1) && <span style={{ color: 'var(--muted)' }}>{render.context.gregorian}</span>}
        <span style={uiLang === 'en' ? undefined : { fontFamily: ETHIOPIC }}>{ethDateText(uiLang, ec)}</span>
        {!tight && !(isMobile && options && options.length > 1) && <span style={{ color: 'var(--muted)' }}> · {render.context.gregorian}</span>}
      </span>
    </div>
  );

  const secondaryStart = render?.slides.findIndex(sl => sl.isSecondary) ?? -1;
  const pctDone = slideCount > 1 ? (slideIndex / (slideCount - 1)) * 100 : 0;
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSlideIndex(Math.round(((e.clientX - r.left) / r.width) * (slideCount - 1)));
  };
  /** Places to jump to: the readings of a Kidase, the parts of a Mahlet. */
  const marks = [
    ...(render?.readings ?? []).filter(r => r.slideIndex !== undefined).map(r => ({ key: r.key, at: r.slideIndex!, title: readingLabel(r, uiLang) })),
    ...(render?.sections ?? []).map(s => ({ key: s.id, at: s.startIndex, title: s.name })),
  ];
  /** Progress through the liturgy along the bar's top edge; a mark jumps to its place. */
  const timeline = slideCount > 1 && (
    <div onClick={seek} style={{ position: 'absolute', left: 0, right: 0, top: -5, height: 12, cursor: 'pointer', zIndex: 1 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 5, height: 2, background: 'var(--border2)' }} />
      <div style={{ position: 'absolute', left: 0, top: 5, height: 2, width: `${pctDone}%`, background: 'var(--accent)', transition: 'width .15s' }} />
      {marks.map(m => (
        <button key={m.key} title={m.title} aria-label={m.title} onClick={e => { e.stopPropagation(); setSlideIndex(m.at); }} style={{ position: 'absolute', left: `${(m.at / (slideCount - 1)) * 100}%`, top: -6, width: 24, height: 24, marginLeft: -12, padding: 0, border: 'none', borderRadius: '50%', background: `radial-gradient(circle, ${m.at <= slideIndex ? 'var(--accent)' : 'var(--text2)'} 3px, var(--surface) 3px 5px, transparent 5px)`, cursor: 'pointer' }} />
      ))}
      {secondaryStart > 0 && (
        <button title={render!.presentation.secondaryName} onClick={e => { e.stopPropagation(); setSlideIndex(secondaryStart); }} style={{ position: 'absolute', left: `${(secondaryStart / (slideCount - 1)) * 100}%`, top: -6, width: 24, height: 24, marginLeft: -12, padding: 0, border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <span style={{ width: 12, height: 12, border: '2px solid var(--surface)', borderRadius: 2, transform: 'rotate(45deg)', background: 'var(--accent)' }} />
        </button>
      )}
    </div>
  );

  const liturgyInfo = render && (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMobile ? 'center' : 'flex-end', gap: 1, minWidth: 0, maxWidth: isMobile ? '100%' : 360, padding: isMobile ? 0 : '0 4px' }}>
      <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{render.presentation.name}{render.presentation.secondaryName && ` + ${render.presentation.secondaryName}`}</span>
    </div>
  );

  const projectBtn = (
    <button className="accent-btn" onClick={toggleFullscreen} disabled={emptyDay} title={`${t.project} (F)`} aria-label={t.project} style={{ opacity: emptyDay ? 0.4 : 1, height: isMobile ? 40 : 36, padding: isNarrow ? '0 12px' : '0 14px', display: 'flex', alignItems: 'center', gap: 7, borderRadius: 8, background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 500, flexShrink: 0 }}>
      <I.Project /> {!isNarrow && t.project}
    </button>
  );
  type MenuItem = { label: string; icon: React.ReactNode; run: () => void };
  const themeItem: MenuItem = { label: isDark ? t.themeLight : t.themeDark, icon: isDark ? <I.Sun /> : <I.Moon />, run: () => setTheme(v => v === 'dark' ? 'light' : 'dark') };
  // One sign-in form for churches and the admin; Admin shows up once signed in as the admin.
  const adminItems: MenuItem[] = adminToken ? [{ label: t.admin, icon: <I.Users />, run: () => setScreen('admin') }] : [];
  // The manual has English and Amharic only.
  const manualItem: MenuItem = { label: t.manual, icon: <I.Help />, run: () => window.open(`/manual/${uiLang === 'am' ? 'am' : 'en'}/`, '_blank', 'noopener') };
  const desktopMoreItems: MenuItem[] = [
    { label: `${t.shortcuts} (?)`, icon: <I.Help />, run: () => setHelpOpen(true) },
    manualItem,
    themeItem,
    ...adminItems,
  ];
  const menu = (close: () => void, items: MenuItem[], pos: React.CSSProperties, header?: React.ReactNode) => (
    <>
      <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
      <div style={{ position: 'absolute', ...pos, zIndex: 31, minWidth: 220, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: '0 12px 40px rgb(0 0 0 / 0.4)', padding: 6, animation: 'fadeup .15s ease' }}>
        {header}
        {items.map(item => (
          <button key={item.label} className="row-hover" onClick={() => { close(); item.run(); }} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', height: 44, padding: '0 12px', borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text)', fontSize: 14, cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ color: 'var(--text2)', display: 'flex' }}>{item.icon}</span>{item.label}
          </button>
        ))}
      </div>
    </>
  );
  const moreMenu = (items: MenuItem[], pos: React.CSSProperties) => moreOpen && menu(() => setMoreOpen(false), items, pos);
  // Signed out, a plain person that opens the sign-in form. Signed in, a filled badge with the church's first letter that opens a menu.
  const account = church
    ? { name: church.church.profile.churchName, login: church.church.username ?? church.church.email ?? church.church.phone }
    : adminToken ? { name: t.admin, login: adminName(adminToken) } : null;
  const accountTip = account ? account.name : t.signIn;
  const signOut = () => { forgetSession(); updateChurch(null); updateToken(null); };
  const accountBtn = (
    <div style={{ position: 'relative' }}>
      <button className="ic" onClick={() => account ? setAccountOpen(v => !v) : setScreen('church')} title={accountTip} aria-label={accountTip} aria-expanded={account ? accountOpen : undefined} style={isMobile ? mobileBtn : iconBtn}>
        {account ? <span aria-hidden style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--accent)', color: 'var(--on-accent)', display: 'grid', placeItems: 'center', fontFamily: ETHIOPIC, fontSize: 14, fontWeight: 700, lineHeight: 1 }}>{[...account.name][0]}</span> : <I.Users size={18} />}
      </button>
      {account && accountOpen && menu(() => setAccountOpen(false), [
        ...(church ? [{ label: t.church, icon: <I.Users />, run: () => setScreen('church') }] : []),
        ...adminItems,
        { label: t.signOut, icon: <I.LogOut />, run: signOut },
      ], { top: '100%', right: 0, marginTop: 6, maxWidth: 300 }, (
        <div style={{ padding: '8px 12px 10px', marginBottom: 6, borderBottom: '1px solid var(--border)', overflowWrap: 'anywhere' }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{account.name}</div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>{account.login}</div>
        </div>
      ))}
    </div>
  );
  const moreItems: MenuItem[] = [
    ...(!KIDASE ? [] : [{ label: t.context, icon: <I.Info />, run: () => setInfoOpen(true) }]),
    ...(emptyDay ? [] : [{ label: t.exportTip, icon: <I.Download />, run: () => setExportOpen(true) }]),
    manualItem,
    themeItem,
    ...adminItems,
  ];

  return (
    <div className="app-root" style={rootStyle}>
      <div className="app-root" role="main" style={{ display: 'flex', flexDirection: 'column', background: 'var(--bg)', overflow: 'hidden', position: 'relative' }}>

        {/* floating nav pill (desktop) */}
        {!isMobile && (
          <div style={{ position: 'absolute', zIndex: 20, display: 'flex', alignItems: 'center', gap: 2, background: 'var(--surface)', padding: 4, ...(railOpen
            // Docked to the bottom of the thumbnail column, so no thumbnails show beneath it.
            ? { bottom: 0, left: 0, width: 214, boxSizing: 'border-box', justifyContent: 'center', borderTop: '1px solid var(--border)', borderRight: '1px solid var(--border)' }
            : { bottom: 14, left: 14, borderRadius: 11, boxShadow: '0 6px 22px rgb(0 0 0 / 0.32)' }) }}>
            <button className="ic" onClick={() => setRailOpen(v => !v)} title={t.toggleThumbs} style={iconBtn}><I.Layout /></button>
            <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 2px' }} />
            <button className="ic" onClick={prev} title={`${t.prevSlide} (←)`} style={iconBtn}><I.ChevronLeft /></button>
            <span style={{ fontSize: 13, color: 'var(--text)', minWidth: 52, textAlign: 'center', fontWeight: 500 }}>{slideCount ? slideIndex + 1 : 0} / {slideCount}</span>
            <button className="ic" onClick={next} title={`${t.nextSlide} (→)`} style={iconBtn}><I.ChevronRight /></button>
          </div>
        )}

        {/* toolbar */}
        <div style={{ minHeight: 56, display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10, padding: '6px 12px 6px 14px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0 }}>
            {!(isMobile && published.length > 1) && <img src={isDark ? '/mark-dark.svg' : '/mark-light.svg'} alt="" width={34} height={34} />}
            {published.length > 1 ? (
              <nav aria-label={t.service} style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg)' }}>
                {SERVICES.filter(s => published.includes(s.key)).map(s => {
                  const on = s.key === SERVICE;
                  return <a key={s.href} href={s.href} title={s.latin} aria-current={on ? 'page' : undefined} className={on ? undefined : 'row-hover'} style={{ height: isMobile ? 36 : 30, padding: tight ? '0 clamp(4px, 7.5vw - 20px, 7px)' : isMobile ? '0 7px' : '0 13px', display: 'flex', alignItems: 'center', borderRadius: 7, fontFamily: ETHIOPIC, fontWeight: 700, fontSize: tight ? 'clamp(13px, 4.2vw, 15px)' : isMobile ? 15 : 16, lineHeight: 1, textDecoration: 'none', whiteSpace: 'nowrap', background: on ? 'var(--accent)' : undefined, color: on ? 'var(--on-accent)' : 'var(--text2)' }}>{s.amh}</a>;
                })}
              </nav>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontFamily: ETHIOPIC, fontWeight: 700, fontSize: 19, lineHeight: 1, color: 'var(--text)' }}>{OWN.amh}</span>
                {!isMobile && <span style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.32em', color: 'var(--text)', opacity: 0.8, whiteSpace: 'nowrap' }}>{OWN.latin}</span>}
              </div>
            )}
          </div>
          <div style={{ flex: 1 }} />
          {contextText}
          {isMobile && accountBtn}
          {!isMobile && (
            <>
              <div style={{ width: 1, height: 24, background: 'var(--border)', margin: '0 2px' }} />
              {KIDASE && <button className="ic" onClick={() => setInfoOpen(true)} title={`${t.context} (I)`} style={iconBtn}><I.Info /></button>}
              <button className="ic" onClick={() => setExportOpen(true)} disabled={emptyDay} title={t.exportTip} style={{ ...iconBtn, opacity: emptyDay ? 0.4 : 1 }}><I.Download /></button>
              <button className="ic" onClick={() => setConfigOpen(true)} title={t.settingsTip} style={iconBtn}><I.Gear /></button>
              {accountBtn}
              <div style={{ position: 'relative' }}>
                <button className="ic" onClick={() => setMoreOpen(v => !v)} title={t.more} style={iconBtn}><I.More /></button>
                {moreMenu(desktopMoreItems, { top: '100%', right: 0, marginTop: 6 })}
              </div>
              {projectBtn}
            </>
          )}
        </div>

        {/* body */}
        <div style={{ flex: 1, display: 'flex', flexDirection: isMobile ? 'column' : 'row', minHeight: 0 }}>
          {railOpen && !isMobile && (
            <div style={{ width: 214, borderRight: '1px solid var(--border)', background: 'var(--surface)', overflowX: 'hidden', overflowY: 'auto', padding: '10px 10px 64px', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
              {render?.slides.map(thumbnail)}
            </div>
          )}

          <div {...swipe} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isMobile ? 12 : 36, minWidth: 0, minHeight: 0, containerType: 'size' }}>
            {loading && (
              <div style={{ width: 'min(100cqw, calc(100cqh * 16 / 9))', aspectRatio: '16/9', borderRadius: 10, background: '#0c0c0c', outline: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666', fontSize: 13 }}>{t.loadingSlide}</div>
            )}
            {!loading && error && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: 380 }}>
                <div style={{ width: 54, height: 54, borderRadius: 14, background: 'rgba(239,68,68,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}><I.Alert color="#ef4444" /></div>
                <h3 style={{ fontSize: 17, fontWeight: 600, margin: '0 0 6px', color: 'var(--text)' }}>{t.errTitle}</h3>
                <p style={{ fontSize: 14, color: 'var(--text2)', margin: '0 0 18px' }}>{t.errSub}</p>
                <button className="outline-btn" onClick={() => { setError(null); setLoading(true); setAttempt(n => n + 1); }} style={{ height: 38, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>{t.retry}</button>
              </div>
            )}
            {!loading && !error && current && definition && (
              <div style={{ width: 'min(100cqw, calc((100cqh - 26px) * 16 / 9))' }}>
                <div style={{ aspectRatio: '16/9', borderRadius: 10, overflow: 'hidden', boxShadow: '0 24px 70px rgb(0 0 0 / 0.45), inset 0 1px 0 rgba(255,255,255,0.05)', outline: '1px solid rgba(255,255,255,0.06)' }}>
                  {slideStage(current, definition)}
                </div>
                {/* liturgy timeline, right under the slide */}
                <div style={{ position: 'relative', top: 16, height: 10 }}>{timeline}</div>
              </div>
            )}
            {!loading && !error && emptyDay && (
              <NoMahlet t={t} uiLang={uiLang} upcoming={mahletDays.days.filter(d => d.date > gregDate)} onPick={d => { changeDate(d.date); setPickedId(d.presentationId); }} onCalendar={() => setConfigOpen(true)} />
            )}
            {!loading && !error && render && render.slides.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: 380 }}>
                <div style={{ width: 54, height: 54, borderRadius: 14, background: 'var(--elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}><I.Calendar color="var(--muted)" /></div>
                <h3 style={{ fontSize: 17, fontWeight: 600, margin: '0 0 6px', color: 'var(--text)' }}>{t.noSlidesTitle}</h3>
                <p style={{ fontSize: 14, color: 'var(--text2)', margin: '0 0 18px' }}>{t.noSlidesSub}</p>
                <button className="outline-btn" onClick={() => setConfigOpen(true)} style={{ height: 38, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>{t.changeDate}</button>
              </div>
            )}
          </div>

          {railOpen && isMobile && (
            <div style={{ display: 'flex', flexDirection: 'row', gap: 6, padding: '6px 10px', overflowX: 'auto', overflowY: 'hidden', borderTop: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
              {render?.slides.map(thumbnail)}
            </div>
          )}
        </div>

        {isMobile && liturgyInfo && (
          <div style={{ padding: '6px 12px 0', borderTop: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>{liturgyInfo}</div>
        )}

        {/* bottom action bar (mobile) */}
        {isMobile && (
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 2, padding: '6px 8px', paddingBottom: 'calc(6px + env(safe-area-inset-bottom))', borderTop: liturgyInfo ? 'none' : '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
            <button className="ic" onClick={() => setRailOpen(v => !v)} title={t.toggleThumbs} style={mobileBtn}><I.Layout /></button>
            <button className="ic" onClick={prev} title={t.prevSlide} style={mobileBtn}><I.ChevronLeft /></button>
            <span style={{ whiteSpace: 'nowrap', fontSize: 13, color: 'var(--text)', minWidth: 52, textAlign: 'center', fontWeight: 500 }}>{slideCount ? slideIndex + 1 : 0} / {slideCount}</span>
            <button className="ic" onClick={next} title={t.nextSlide} style={mobileBtn}><I.ChevronRight /></button>
            <div style={{ flex: 1 }} />
            <button className="ic" onClick={() => setConfigOpen(true)} title={t.settingsTip} style={mobileBtn}><I.Gear /></button>
            {projectBtn}
            <button className="ic" onClick={() => setMoreOpen(v => !v)} title={t.more} style={mobileBtn}><I.More /></button>
            {moreMenu(moreItems, { bottom: '100%', right: 8, marginBottom: 6 })}
          </div>
        )}
      </div>

      {/* Separate from the Admin boundary below so a loading panel never blanks the fullscreen projection. */}
      <Suspense fallback={null}>
        {configOpen && (
          <ConfigDrawer
            isDark={isDark} t={t} onClose={() => setConfigOpen(false)}
            gregDate={gregDate} onGreg={changeDate} markedDates={markedDates}
            languages={render?.languages ?? []} activeSlots={activeSlots} toggleLang={toggleLang} capacity={capacity}
            isMehella={isMehella} toggleMehella={KIDASE ? () => setIsMehella(v => !v) : undefined}
            readings={render?.readings ?? []}
            chooseReading={(key, i) => setReadingChoice(c => ({ ...c, [key]: i }))}
            lines={options} lineChoice={optionIndex} chooseLine={chooseOption}
            uiLang={uiLang} setUiLang={setUiLang}
            country={country} setCountry={setCountry}
            shareUrl={shareUrl}
            sections={(render?.sections ?? []).map(s => ({ name: s.name, range: s.endIndex > s.startIndex ? `${s.startIndex + 1}-${s.endIndex + 1}` : `${s.startIndex + 1}`, active: slideIndex >= s.startIndex && slideIndex <= s.endIndex, jump: () => { setSlideIndex(s.startIndex); setConfigOpen(false); } }))}
          />
        )}
        {infoOpen && <InfoPanel t={t} uiLang={uiLang} onClose={() => setInfoOpen(false)} render={render} onJump={i => { setSlideIndex(i); setInfoOpen(false); }} />}
        {exportOpen && render && complete && <ExportDialog t={t} onClose={() => setExportOpen(false)} payload={render} uiLang={uiLang} isDark={isDark} activeSlots={activeSlots} capacity={capacity} languagesFor={languagesFor} loadSlides={loadSlides} />}
        {helpOpen && <HelpOverlay t={t} onClose={() => setHelpOpen(false)} showInfoKey={KIDASE} />}
      </Suspense>

      {/* fullscreen projection */}
      {fullscreen && current && definition && (
        <div {...swipe} onMouseMove={bumpControls} onPointerDown={bumpControls} style={{ position: 'fixed', inset: 0, zIndex: 100, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', containerType: 'size', cursor: controlsVisible ? 'default' : 'none' }}>
          <div style={{ width: 'min(100cqw, calc(100cqh * 16 / 9))', aspectRatio: '16/9' }}>{slideStage(current, definition)}</div>
          <div style={{ position: 'fixed', bottom: 'calc(24px + env(safe-area-inset-bottom))', left: 0, right: 0, display: 'flex', justifyContent: 'center', pointerEvents: controlsVisible ? 'auto' : 'none', opacity: controlsVisible ? 1 : 0, transform: controlsVisible ? 'translateY(0)' : 'translateY(12px)', transition: 'opacity .25s ease, transform .25s ease' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6, maxWidth: 'calc(100vw - 24px)', background: 'rgba(20,20,20,0.92)', border: '1px solid #333', borderRadius: 14, padding: '8px 10px', backdropFilter: 'blur(12px)', boxShadow: '0 12px 40px rgb(0 0 0 / 0.5)' }}>
              <button onClick={prev} title={`${t.prevSlide} (←)`} style={fsBtn}><I.ChevronLeft size={20} /></button>
              <span style={{ fontSize: 14, color: '#fff', minWidth: 64, textAlign: 'center', fontWeight: 500 }}>{slideIndex + 1} / {slideCount}</span>
              <button onClick={next} title={`${t.nextSlide} (→)`} style={fsBtn}><I.ChevronRight size={20} /></button>
              <div style={{ width: 1, height: 22, background: '#333', margin: '0 4px' }} />
              {(render?.languages ?? []).map(l => {
                const on = activeSlots.includes(l.slot);
                const meta = LANG_BY_SLOT[l.slot] || { short: l.name.slice(0, 2) };
                const blocked = !on && activeSlots.length >= capacity;
                return (
                  <button key={l.slot} onClick={() => toggleLang(l.slot)} disabled={blocked} title={blocked ? t.langSub(capacity) : langName(uiLang, l.name)} style={{ opacity: blocked ? 0.4 : 1, display: 'flex', alignItems: 'center', gap: 5, height: 30, padding: '0 9px', borderRadius: 7, fontSize: 12, fontWeight: 500, cursor: 'pointer', border: `1px solid ${on ? '#444' : '#2a2a2a'}`, background: on ? '#262626' : 'transparent', color: on ? '#fff' : '#666' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: l.color ?? DEFAULT_LANG_COLORS[l.slot], opacity: on ? 1 : 0.4, flexShrink: 0 }} />{meta.short}
                  </button>
                );
              })}
              <div style={{ width: 1, height: 22, background: '#333', margin: '0 4px' }} />
              <button onClick={exitProjection} title={`${t.exit} (Esc)`} style={fsBtn}><I.Minimize size={20} /></button>
            </div>
          </div>
        </div>
      )}

      {(screen === 'church' || screen === 'signin') && (
        <Suspense fallback={null}><ChurchPage key={resetToken ?? ''} session={church} askSignIn={screen === 'signin'} onAdmin={tk => { updateToken(tk); setSessionEnded(false); setScreen('admin'); }} resetToken={resetToken} sessionEnded={sessionEnded} onSignOut={signOut} onSession={s => { if (!s) forgetSession(); updateChurch(s); }} onSessionEnded={endSession} onOpen={refreshChurch} onBack={() => { setResetToken(null); setSessionEnded(false); setScreen('viewer'); }} uiLang={uiLang} isDark={isDark} languages={render?.languages ?? []} capacity={capacity} /></Suspense>
      )}
      {screen === 'admin' && adminToken && (
        <Suspense fallback={null}><Admin token={adminToken} isDark={isDark} onBack={() => setScreen('viewer')}
          onContentChanged={() => setContentChanged(true)}
          onSignOut={() => { updateToken(null); setScreen('viewer'); }}
          onExpired={() => {
            // Signed in again in another tab: carry on with that token.
            const stored = storedAdminToken();
            if (stored && stored !== adminToken) { setAdminToken(stored); return; }
            updateToken(null); setSessionEnded(true); setScreen('signin');
          }} /></Suspense>
      )}
    </div>
  );
};

/** A day without a Mahlet: the next one, and a few after it. */
const NoMahlet: React.FC<{ t: Strings; uiLang: UiLang; upcoming: MahletDay[]; onPick: (d: MahletDay) => void; onCalendar: () => void }> = ({ t, uiLang, upcoming, onPick, onCalendar }) => {
  const dateText = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return uiLang === 'en' ? new Date(y, m - 1, d).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : ethDateText(uiLang, toEC(y, m, d));
  };
  const row = (d: MahletDay, next = false) => (
    <button key={d.date + d.presentationId} className={next ? 'accent-btn' : 'outline-btn'} onClick={() => onPick(d)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '2px 14px', width: '100%', flexShrink: 0, padding: next ? '14px 16px' : '10px 14px', borderRadius: 10, border: next ? 'none' : '1px solid var(--border2)', background: next ? 'var(--accent)' : 'transparent', color: next ? 'var(--on-accent)' : 'var(--text)', textAlign: 'left', cursor: 'pointer' }}>
      <span style={{ fontFamily: ETHIOPIC, fontSize: next ? 16 : 14, fontWeight: 600 }}>{d.name}</span>
      <span style={{ fontSize: 12.5, fontFamily: uiLang === 'en' ? undefined : ETHIOPIC }}>{dateText(d.date)}</span>
    </button>
  );
  const label: React.CSSProperties = { fontSize: 13, fontWeight: 500, color: 'var(--text2)', margin: '10px 0 0' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 460, maxHeight: '100%', overflowY: 'auto' }}>
      <h3 style={{ fontSize: 19, fontWeight: 600, margin: 0, color: 'var(--text)' }}>{t.noSlidesTitle}</h3>
      {upcoming.length > 0 && <><p style={label}>{t.nextMahlet}</p>{row(upcoming[0], true)}</>}
      {upcoming.length > 1 && <><p style={label}>{t.laterMahlets}</p>{upcoming.slice(1, 6).map(d => row(d))}</>}
      <button className="outline-btn" onClick={onCalendar} style={{ alignSelf: 'flex-start', flexShrink: 0, height: 38, marginTop: 10, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>{t.changeDate}</button>
    </div>
  );
};

const ADMIN_STORE = 'kidase_admin_token';
function storedAdminToken(): string | null {
  try { return localStorage.getItem(ADMIN_STORE); } catch { return null; }
}
/** The login name inside an admin token. */
function adminName(token: string): string {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { return ''; }
}

/** Mounts its children the first time they scroll near the viewport, so a long thumbnail rail only lays out what is visible. */
const LazyMount: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setShown(true); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return <div ref={ref} style={{ width: '100%', height: '100%' }}>{shown && children}</div>;
};

const mobileBtn: React.CSSProperties = { ...iconBtn, width: 44, height: 44, flexShrink: 1, minWidth: 36 };
const fsBtn: React.CSSProperties = { width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, border: 'none', background: 'transparent', color: '#fff', cursor: 'pointer' };
