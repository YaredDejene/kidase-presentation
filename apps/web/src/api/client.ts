import { TITLE_SLIDE_ID, serviceOf, type RenderResult, type LangSlot, type Country, type MahletDay, type TitleSlideInfo } from '@kidase/shared';

export interface PresentationSummary {
  id: string;
  name: string;
  type: string;
  slideCount: number;
  langs: string[];
  languages: { slot: LangSlot; name: string }[];
}

export type RenderSlide = RenderResult['slides'][number] & { titleInfo?: TitleSlideInfo };
/** `slides` may be only the first few (see fetchRender's limit); `totalSlides` is always the full count. */
export type RenderPayload = Omit<RenderResult, 'slides'> & {
  slides: RenderSlide[];
  totalSlides: number;
  dataVersion: string;
  /** Languages whose slide text is in this payload (see fetchRender's langs). */
  includedSlots: LangSlot[];
};

/** Puts the generated title slide first; reading jumps move with the slides. A Mahlet brings a cover of its own. */
function withTitleSlide(payload: RenderPayload): RenderPayload {
  const first = payload.slides[0];
  if (!first || !payload.titleSlide || serviceOf(payload.presentation.type) === 'mahlet') return payload;
  const readings = payload.readings.map(r => (r.slideIndex === undefined ? r : { ...r, slideIndex: r.slideIndex + 1 }));
  const titleInfo = {
    ...payload.titleSlide,
    readings: payload.titleSlide.readings.map(r => ({ ...r, slide: readings.find(x => x.key === r.key)?.slideIndex })),
  };
  return {
    ...payload,
    slides: [
      { id: TITLE_SLIDE_ID, order: 0, isSecondary: false, templateId: first.templateId, title: null, footer: null, block: {}, titleInfo },
      ...payload.slides,
    ],
    readings,
    totalSlides: payload.totalSlides + 1,
  };
}

declare global {
  interface Window { __presentations?: Promise<Response>; __mahlet?: Record<string, Promise<Response> | undefined> }
}

// Empty base => same-origin (works with the Vite dev proxy and a CDN deploy).
const BASE = import.meta.env.VITE_API_BASE ?? '';

/** From the latest list request: the content version, which slide addresses carry so they can be cached for good. */
let listing: { at: number; version: Promise<string> } | undefined;
/** A page left open asks again after this long, so its next date shows what was published since. */
const VERSION_AGE = 5 * 60_000;

/** Made by a change in Admin on this page; the list is then asked for at least this version. */
let ownVersion: number | undefined;
export function contentChanged(version: number): void {
  ownVersion = version;
  if (listing) listing.at = 0;
}

function contentVersion(): Promise<string> {
  if (!listing || Date.now() - listing.at > VERSION_AGE) fetchPresentations().catch(() => { /* the version known before is used */ });
  return listing!.version;
}

export async function fetchPresentations(): Promise<PresentationSummary[]> {
  // index.html starts this same request early (keep the URL and cache option in sync); use it once, then fetch normally.
  const early = BASE === '' ? window.__presentations : undefined;
  window.__presentations = undefined;
  // Always re-check with the server (a cheap 304 via the ETag), so content edits show up on the next load.
  const request = early ?? fetch(`${BASE}/api/v1/presentations${ownVersion ? `?v=${ownVersion}` : ''}`, { cache: 'no-cache' });
  const before = listing?.version ?? '';
  listing = { at: Date.now(), version: request.then(r => (r.ok && r.headers.get('x-content-version')) || before, () => before) };
  const res = await request;
  if (!res.ok) throw new Error(`Failed to load presentations (${res.status})`);
  return res.json();
}

/** The days of an Ethiopian year that have a Mahlet, in date order. */
export async function fetchMahletDays(ethYear: number): Promise<MahletDay[]> {
  // index.html starts these for the opening date; each is used once.
  const url = `/api/v1/mahlet?year=${ethYear}`;
  const early = BASE === '' ? window.__mahlet?.[url] : undefined;
  if (early) window.__mahlet![url] = undefined;
  const res = await (early ?? fetch(`${BASE}${url}`, { cache: 'no-cache' }));
  if (!res.ok) throw new Error(`Failed to load the Mahlet days (${res.status})`);
  return (await res.json()).days;
}

export async function fetchRender(
  id: string,
  date: string | null,
  isMehella: boolean,
  country: Country,
  readings = '',
  line = '',
  limit?: number,
  /** Languages to send slide text for, by slot or name; 'default' is the presentation's own selection. */
  langs = 'default',
): Promise<RenderPayload> {
  const q = new URLSearchParams();
  if (date) q.set('date', date);
  if (isMehella) q.set('mehella', '1');
  q.set('country', country);
  q.set('names', 'keep'); // filled in the browser, see fillChurchNames
  q.set('extraNames', 'keep');
  if (readings) q.set('readings', readings);
  if (line) q.set('line', line);
  if (limit) q.set('limit', String(limit));
  q.set('langs', langs);
  const version = await contentVersion();
  if (version) q.set('v', version);
  const res = await fetch(`${BASE}/api/v1/presentations/${id}/render?${q.toString()}`, { cache: version ? 'default' : 'no-cache' });
  if (!res.ok) throw new Error(`Failed to render (${res.status})`);
  const payload = await res.json();
  payload.totalSlides ??= payload.slides.length; // responses cached before totalSlides existed
  payload.includedSlots ??= payload.languages.map((l: { slot: LangSlot }) => l.slot); // an API without langs sends every language
  return withTitleSlide(payload);
}
