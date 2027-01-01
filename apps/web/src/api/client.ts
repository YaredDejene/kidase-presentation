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
  interface Window { __presentations?: Promise<Response> }
}

// Empty base => same-origin (works with the Vite dev proxy and a CDN deploy).
const BASE = import.meta.env.VITE_API_BASE ?? '';

export async function fetchPresentations(): Promise<PresentationSummary[]> {
  // index.html starts this same request early (keep the URL and cache option in sync); use it once, then fetch normally.
  const early = BASE === '' ? window.__presentations : undefined;
  window.__presentations = undefined;
  // Always re-check with the server (a cheap 304 via the ETag), so content edits show up on the next load.
  const res = await (early ?? fetch(`${BASE}/api/v1/presentations`, { cache: 'no-cache' }));
  if (!res.ok) throw new Error(`Failed to load presentations (${res.status})`);
  return res.json();
}

/** The days of an Ethiopian year that have a Mahlet, in date order. */
export async function fetchMahletDays(ethYear: number): Promise<MahletDay[]> {
  const res = await fetch(`${BASE}/api/v1/mahlet?year=${ethYear}`, { cache: 'no-cache' });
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
  const res = await fetch(`${BASE}/api/v1/presentations/${id}/render?${q.toString()}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to render (${res.status})`);
  const payload = await res.json();
  payload.totalSlides ??= payload.slides.length; // responses cached before totalSlides existed
  payload.includedSlots ??= payload.languages.map((l: { slot: LangSlot }) => l.slot); // an API without langs sends every language
  return withTitleSlide(payload);
}
