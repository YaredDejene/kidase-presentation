import { describe, expect, it } from 'vitest';
import type { TemplateDefinition } from '../src/domain/entities/Template';
import type { Slide, SlideTitle } from '../src/domain/entities/Slide';
import { TITLE_SLIDE_ID, buildTitleSlideInfo, onlyReadingSlides, onlyReadings, withReadingSlides } from '../src/domain/titleSlide';

describe('buildTitleSlideInfo', () => {
  it('summarizes a Sunday with its readings and markers', () => {
    const info = buildTitleSlideInfo({
      date: '2026-11-01', isFastingSeason: true, isMehella: false,
      gitsawe: { priority: 1, gitsaweType: 'ሰንበት', name: 'ዘጽጌ ሰንበት', additionalInfo: '6ኛ እሑድ', kidaseType: 'ዘእግዝእትነ', evangelist: 'ሉቃስ', messageStPaul: 'ሮሜ ም 2 ቁ 1-17', misbak: ' ' },
    }, 'ሥርዓተ ቅዳሴ');
    expect(info).toMatchObject({ liturgy: 'ሥርዓተ ቅዳሴ', anaphora: 'ዘእግዝእትነ', dayType: 'ሰንበት', name: 'ዘጽጌ ሰንበት', note: '6ኛ እሑድ', tags: ['ጾም'] });
    expect(info.ethDate.startsWith('እሑድ')).toBe(true);
    expect(info.gregorian).toBe('Sunday, November 1, 2026');
    expect(info.readings).toEqual([{ key: 'pauline', label: 'መልእክተ ጳውሎስ', labelEn: 'Pauline Epistle', value: 'ሮሜ ም 2 ቁ 1-17' }]);
  });

  it('keeps the gitsawe name on ordinary days too', () => {
    const info = buildTitleSlideInfo({ date: '2026-10-31', gitsawe: { priority: 3, name: 'ጥቅምት 21' } }, 'ሥርዓተ ቅዳሴ');
    expect(info).toMatchObject({ name: 'ጥቅምት 21', note: null });
  });

  it('links each reading to the slide that shows it', () => {
    const info = buildTitleSlideInfo({ gitsawe: { messageStPaul: 'ሮሜ', wengel: 'ማቴ' } }, 'ቅዳሴ');
    const linked = withReadingSlides(info, [{}, { lineId: '@meta.gitsawe.wengel' }, { lineId: '@meta.gitsawe.messageStPaul' }]);
    expect(linked.readings.map(r => [r.key, r.slide])).toEqual([['pauline', 2], ['gospel', 1]]);
  });
});

describe('readings-only export', () => {
  it('keeps the title slide and the readings, headed by type, with working links', () => {
    const titleInfo = { ...buildTitleSlideInfo({ gitsawe: { messageStPaul: 'ሮሜ', wengel: 'ማቴ' } }, 'ቅዳሴ') };
    const slide = (id: string, reading?: string) => ({ id, reading, title: null as SlideTitle | null });
    const reading = (key: string, label: string, slideIndex?: number) => ({ key, label, labelAmh: label, slideIndex });
    const out = onlyReadings({
      slides: [{ ...slide(TITLE_SLIDE_ID), titleInfo }, slide('intro'), slide('a__verse_1', 'pauline'), slide('a__verse_2', 'pauline'), slide('psalm__verse_1'), slide('b', 'gospel')],
      templates: { t: { title: { show: false } } as TemplateDefinition },
      // The introduction and the fixed psalm show no reading; the gospel has no verses; Acts is not shown at all.
      readings: [reading('pauline', 'Paul', 1), reading('acts', 'Acts'), reading('gospel', 'Gospel', 5)],
    });
    expect(out.slides.map(s => [s.id, s.title?.Lang1])).toEqual([
      [TITLE_SLIDE_ID, undefined], ['a__verse_1', 'Paul • Paul'], ['a__verse_2', 'Paul • Paul'], ['b', 'Gospel • Gospel']]);
    expect((out.slides[0] as { titleInfo: typeof titleInfo }).titleInfo.readings.map(r => [r.key, r.slide])).toEqual([['pauline', 1], ['gospel', 3]]);
    expect(out.totalSlides).toBe(4);
    expect(out.templates.t.title.show).toBe(true);
  });

  it('does the same for desktop slides, leaving out fixed ones that name a reading', () => {
    const slide = (id: string, isDynamic: boolean, lineId?: string) => ({ id, isDynamic, lineId, blocksJson: [{}] }) as unknown as Slide;
    const out = onlyReadingSlides([
      slide(TITLE_SLIDE_ID, false), slide('intro', false, '@meta.gitsawe.messageApostle'), slide('x__verse_1', true, '@meta.gitsawe.messageApostle')]);
    expect(out.map(s => [s.id, s.titleJson?.Lang1])).toEqual([[TITLE_SLIDE_ID, undefined], ['x__verse_1', 'መልእክተ ሐዋርያት • Apostolic Epistle']]);
  });
});
