import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import jsPDF from 'jspdf';
import type { OrderedLanguage } from '@kidase/shared';
import { WebSlideRenderer } from '../components/WebSlideRenderer';
import { loadArabicFont } from '@kidase/shared/render/SlideView';
import type { RenderPayload } from '../api/client';

export type Progress = (current: number, total: number) => void;
type RSlide = RenderPayload['slides'][number];

const DESIGN_W = 1920;
const DESIGN_H = 1080;
/** Page in points (13.33 x 7.5 in). jsPDF's px unit mis-scales fonts, so everything is points. */
const PAGE_W = 960;
const PAGE_H = 540;
/** Design px to page points. */
const K = PAGE_W / DESIGN_W;

const FONT = 'NotoSerifEthiopic';
/** Same face the slides are rendered with, as TrueType for embedding (public/fonts, OFL). */
const FONT_URL = '/fonts/NotoSerifEthiopic.ttf';
/** Arabic letters only (no punctuation or digits, which come from FONT), embedded only when an export has Arabic. */
const ARABIC_FONT = 'NotoNaskhArabic';
const ARABIC_FONT_URL = '/fonts/NotoNaskhArabic.ttf';

/** Anything that needs the Arabic font. */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/** Arabic letters and vowel marks, which jsPDF joins and reverses; Arabic punctuation, digits and Quranic signs stay out. */
const ARABIC_LETTERS = '\u0610-\u061A\u0620-\u065F\u066E-\u06D3\u06D5-\u06DC\u06DF-\u06EF\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF';
const LETTERS = new RegExp(`[${ARABIC_LETTERS}]`);
const ARABIC_SRC = ARABIC.source.slice(1, -1);
/**
 * A word split into Arabic letters, other characters the Arabic font has (its punctuation and digits),
 * and the rest (e.g. a full stop or bracket, from the main font).
 */
const SCRIPT_RUNS = new RegExp(`[${ARABIC_LETTERS}]+|(?:(?![${ARABIC_LETTERS}])[${ARABIC_SRC}])+|[^${ARABIC_SRC}]+`, 'g');
/** Brackets a right-to-left line shows mirrored. */
const MIRRORED: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' };

/** Mount one resolved slide off-screen at design size; the caller unmounts. */
function mountSlide(payload: RenderPayload, slide: RSlide, languages: OrderedLanguage[], pageLabel: string) {
  const def = payload.templates[slide.templateId];
  if (!def) return null;
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', left: '-99999px', top: '0', width: `${DESIGN_W}px`, height: `${DESIGN_H}px`, overflow: 'hidden' });
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => root.render(
    <WebSlideRenderer definition={def} languages={languages} block={slide.block} title={slide.title} footer={slide.footer} titleInfo={slide.titleInfo} pageLabel={pageLabel} />,
  ));
  return { host, def, unmount: () => { root.unmount(); document.body.removeChild(host); } };
}

async function embedFont(pdf: jsPDF, url: string, name: string): Promise<void> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  pdf.addFileToVFS(`${name}.ttf`, btoa(bin));
  pdf.addFont(`${name}.ttf`, name, 'normal');
}

interface Word { text: string; rect: DOMRect; style: CSSStyleDeclaration; arabic?: boolean }

/**
 * Every word of a mounted slide with the box the browser laid it out in; a word broken across lines
 * yields its characters. A word with Arabic yields its Arabic and other parts separately, each in its own box.
 */
function* words(host: HTMLElement): Generator<Word> {
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    const style = getComputedStyle(node.parentElement!);
    for (const m of text.matchAll(/\S+/g)) {
      const start = m.index!;
      if (ARABIC.test(m[0])) {
        for (const run of m[0].matchAll(SCRIPT_RUNS)) {
          const arabic = LETTERS.test(run[0]);
          // A run broken across lines (a long word in a narrow column) is drawn one line at a time.
          let from = 0;
          let top: number | undefined;
          for (let i = 0; i <= run[0].length; i++) {
            let r: DOMRect | undefined;
            if (i < run[0].length) {
              range.setStart(node, start + run.index! + i); range.setEnd(node, start + run.index! + i + 1);
              r = range.getClientRects()[0];
              top ??= r?.top;
            }
            if (i < run[0].length && (!r || Math.abs(r.top - top!) < 1)) continue;
            range.setStart(node, start + run.index! + from); range.setEnd(node, start + run.index! + i);
            const line = range.getClientRects()[0];
            if (line) yield { text: run[0].slice(from, i), rect: line, style, arabic };
            from = i; top = r?.top;
          }
        }
        continue;
      }
      range.setStart(node, start); range.setEnd(node, start + m[0].length);
      const rects = range.getClientRects();
      if (rects.length === 1) { yield { text: m[0], rect: rects[0], style }; continue; }
      for (let i = 0; i < m[0].length; i++) {
        range.setStart(node, start + i); range.setEnd(node, start + i + 1);
        const r = range.getClientRects()[0];
        if (r) yield { text: m[0][i], rect: r, style };
      }
    }
  }
}

/** Where the baseline sits inside the browser's line box, from a font's own metrics. */
function baselineOf(pdf: jsPDF, font: string): number {
  pdf.setFont(font, 'normal');
  const meta = (pdf.getFont() as unknown as { metadata: { ascender: number; decender: number } }).metadata;
  return meta.ascender / (meta.ascender - meta.decender);
}

/**
 * Draw the slide's text where the browser placed it, word by word, so the PDF
 * keeps the renderer's fit, wrapping and justification without rasterizing.
 */
function drawSlide(pdf: jsPDF, host: HTMLElement, background: string): void {
  pdf.setFillColor(background);
  pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
  const origin = host.getBoundingClientRect();
  const baseline = baselineOf(pdf, FONT);
  const arabicFont = pdf.getFontList()[ARABIC_FONT] ? ARABIC_FONT : FONT;
  const arabicBaseline = baselineOf(pdf, arabicFont);
  for (const w of words(host)) {
    const fontPt = parseFloat(w.style.fontSize) * K;
    const [r, g, b] = (w.style.color.match(/[\d.]+/g) ?? ['255', '255', '255']).map(Number);
    const bold = parseInt(w.style.fontWeight, 10) >= 600;
    pdf.setFontSize(fontPt);
    pdf.setTextColor(r, g, b);
    if (bold) { pdf.setDrawColor(r, g, b); pdf.setLineWidth(fontPt * 0.03); }
    const x = (w.rect.left - origin.left) * K;
    const y = (w.rect.top - origin.top + w.rect.height * (w.arabic ? arabicBaseline : baseline)) * K;
    const mode = bold ? 'fillThenStroke' : 'fill';
    if (w.arabic) {
      // jsPDF joins the letters and puts them in visual order; the browser already ordered the words.
      // Centred in the browser's box, since jsPDF has no mark positioning and widths differ slightly.
      pdf.setFont(arabicFont, 'normal');
      const width = pdf.getTextWidth((pdf as unknown as { processArabic: (t: string) => string }).processArabic(w.text));
      pdf.text(w.text, x + (w.rect.width * K - width) / 2, y, { renderingMode: mode, isInputVisual: false, isOutputVisual: true });
      continue;
    }
    pdf.setFont(ARABIC.test(w.text) ? arabicFont : FONT, 'normal');
    // Punctuation in a right-to-left line reads the other way round, with brackets mirrored.
    const rtlPunctuation = w.style.direction === 'rtl' && !/[\p{L}\p{N}]/u.test(w.text);
    const text = rtlPunctuation ? [...w.text].reverse().map(c => MIRRORED[c] ?? c).join('') : w.text;
    pdf.text(text, x, y, { renderingMode: mode });
  }
  for (const el of host.querySelectorAll<HTMLElement>('[data-href]')) {
    const r = el.getBoundingClientRect();
    pdf.link((r.left - origin.left) * K, (r.top - origin.top) * K, r.width * K, r.height * K, { url: el.dataset.href! });
  }
  // Jumps within the PDF, e.g. a reading on the title slide to its page (one page per slide).
  for (const el of host.querySelectorAll<HTMLElement>('[data-page]')) {
    const r = el.getBoundingClientRect();
    pdf.link((r.left - origin.left) * K, (r.top - origin.top) * K, r.width * K, r.height * K, { pageNumber: Number(el.dataset.page) + 1 });
  }
}

export async function exportPdf(payload: RenderPayload, languages: OrderedLanguage[], filename: string, onProgress?: Progress): Promise<void> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [PAGE_W, PAGE_H] });
  await embedFont(pdf, FONT_URL, FONT);
  const shown = (rec: Partial<Record<string, string>> | null | undefined) => languages.some(l => ARABIC.test(rec?.[l.slot] ?? ''));
  if (payload.slides.some(s => shown(s.block) || shown(s.title) || shown(s.footer?.title) || shown(s.footer?.text))) {
    await embedFont(pdf, ARABIC_FONT_URL, ARABIC_FONT);
    await loadArabicFont();
  }
  try { await document.fonts?.ready; } catch { /* ignore */ }
  let first = true;
  for (let i = 0; i < payload.slides.length; i++) {
    onProgress?.(i + 1, payload.slides.length);
    const mounted = mountSlide(payload, payload.slides[i], languages, `${i + 1} / ${payload.slides.length}`);
    if (!mounted) continue;
    try {
      if (!first) pdf.addPage([PAGE_W, PAGE_H], 'landscape');
      first = false;
      drawSlide(pdf, mounted.host, mounted.def.background?.color || '#000000');
    } finally {
      mounted.unmount();
    }
    // Let the progress bar paint; a long export otherwise freezes the dialog.
    if (i % 20 === 19) await new Promise(r => setTimeout(r, 0));
  }
  pdf.save(filename);
}

