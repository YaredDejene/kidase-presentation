import { describe, it, expect } from 'vitest';
import { LANG_SLOTS, firstText, getAllLanguages, type LangSlot, type LangText, type LanguageSettings } from '../src/domain/entities/Presentation';
import { templateLanguages, type TemplateDefinition } from '../src/domain/entities/Template';
import { COUNTRY_VARIABLES } from '../src/domain/country';
import { PlaceholderService, withReadingReference } from '../src/services/PlaceholderService';
import type { Variable } from '../src/domain/entities/Variable';
import * as XLSX from 'xlsx';
import { ExcelImportService } from '../src/services/ExcelImportService';
import { fakeRepositories } from './render/fakeRepos';

describe('language order', () => {
  const names = ['Geez', 'Amharic', 'Tigrigna', 'English', 'Afaan Oromoo', 'Swedish', 'Geez Transliteration', 'Arabic'];
  const settings = (order: number[]) => Object.fromEntries(names.map((name, i) =>
    [LANG_SLOTS[i], { name, enabled: true, order: order[i] }])) as LanguageSettings;

  it('uses the preferred order while the saved order still follows the slots', () => {
    expect(getAllLanguages(settings([1, 2, 3, 4, 5, 6, 7, 8]), {}).map(l => l.name)).toEqual(
      ['Geez', 'Geez Transliteration', 'Amharic', 'Tigrigna', 'Afaan Oromoo', 'English', 'Swedish', 'Arabic']);
  });

  it('keeps an order set by hand', () => {
    expect(getAllLanguages(settings([2, 1, 3, 4, 5, 6, 7, 8]), {}).map(l => l.name).slice(0, 3)).toEqual(['Amharic', 'Geez', 'Tigrigna']);
  });

  it('applies to presentations with only a language map', () => {
    expect(getAllLanguages(undefined, { Lang1: 'English', Lang2: 'Amharic' }).map(l => l.name)).toEqual(['Amharic', 'English']);
  });
});

describe('language slots', () => {
  it('firstText returns the first non-empty slot in order', () => {
    expect(firstText({ Lang2: '', Lang3: 'c', Lang4: 'd' })).toBe('c');
    expect(firstText({})).toBeUndefined();
    expect(firstText(null)).toBeUndefined();
  });

  it('replaceInBlock substitutes per-language values for every slot', () => {
    const v = { name: '@Saint', value: 'X', valueLang1: 'a', valueLang2: 'b', valueLang3: 'c', valueLang4: 'd' } as Variable;
    const block = Object.fromEntries(LANG_SLOTS.map(s => [s, '@Saint!']));
    // Slots without their own value fall back to English.
    expect(new PlaceholderService().replaceInBlock(block, [v])).toEqual({
      ...Object.fromEntries(LANG_SLOTS.map(s => [s, 'd!'])),
      Lang1: 'a!', Lang2: 'b!', Lang3: 'c!', Lang4: 'd!',
    });
    // Without English either, the single value is used.
    expect(new PlaceholderService().replaceInBlock({ Lang7: '@Saint' }, [{ name: '@Saint', value: 'X' } as Variable])).toEqual({ Lang7: 'X' });
  });

  it('shows reading references in English outside the Ethiopic languages', () => {
    const service = new PlaceholderService();
    const meta = { gitsawe: { wengel: 'ሉቃስ ም 12 ቁ 26-32', name: 'ዘነነዌ' } };
    const ref = '@meta.gitsawe.wengel';
    expect(service.replaceInTitle({ Lang1: ref }, [], meta)).toEqual({ Lang1: 'ሉቃስ ም 12 ቁ 26-32', Lang4: 'Luke 12:26-32' });
    expect(service.replaceInTitle({ Lang2: ref, Lang7: ref }, [], meta)).toEqual({ Lang2: 'ሉቃስ ም 12 ቁ 26-32', Lang7: 'Luke 12:26-32' });
    // No English form: nothing is added.
    expect(service.replaceInTitle({ Lang1: '@meta.gitsawe.name' }, [], meta)).toEqual({ Lang1: 'ዘነነዌ' });
  });

  it('shows a reading reference once per alphabet, whichever languages are shown', () => {
    const rec = { Lang1: 'ሉቃስ ም 12 ቁ 26-32', Lang4: 'Luke 12:26-32' };
    const show = (...slots: LangSlot[]) => withReadingReference(rec, slots.map(slot => ({ slot })));
    expect(show('Lang1', 'Lang8', 'Lang5')).toEqual({ ...rec, Lang8: 'Luke 12:26-32' });
    // English shown already, or nothing in Latin letters: unchanged.
    expect(show('Lang1', 'Lang5', 'Lang4')).toEqual(rec);
    expect(show('Lang1', 'Lang2', 'Lang3', 'Lang11')).toEqual(rec);
    // Without Geez, the first of Amharic and Tigrigna carries the original.
    expect(show('Lang2', 'Lang3', 'Lang7')).toEqual({ ...rec, Lang2: rec.Lang1, Lang7: 'Luke 12:26-32' });
    // Two readings to choose from have no English form; Amharic still gets the original.
    const two = { Lang1: 'ሮሜ ም 2 ቁ 1-12, ቲቶ ም 2 ቁ 1-9' };
    expect(withReadingReference(two, [{ slot: 'Lang2' }, { slot: 'Lang7' }])).toEqual({ ...two, Lang2: two.Lang1 });
    const across: LangText = { Lang1: 'ገላ ም 1 ቁ 20-ገላ ም 2 ቁ 5' };
    expect(withReadingReference(across, [{ slot: 'Lang7' }])?.Lang7).toBe('Galatians 1:20-2:5');
    // Ordinary footer text is never borrowed from English.
    const amen = { Lang1: 'አሜን።', Lang4: 'Amen.' };
    expect(withReadingReference(amen, [{ slot: 'Lang5' }])).toBe(amen);
  });

  it('has country values for all 18 languages', () => {
    for (const vars of Object.values(COUNTRY_VARIABLES)) {
      for (const values of Object.values(vars)) expect(LANG_SLOTS.slice(0, 18).filter(s => !values[s])).toEqual([]);
    }
  });

  it('templateLanguages styles by position, caps at the row count, keeps color with the language', () => {
    const row = (slot: LangSlot | undefined, fontSize: number, color: string) =>
      ({ slot, fontSize, color, fontFamily: 'f', alignment: 'left' as const, lineHeight: 1 });
    const def = { languages: [row('Lang1', 62, 'white'), row('Lang2', 46, 'yellow'), row(undefined, 40, 'grey')] } as TemplateDefinition;

    const shown = templateLanguages(def, [{ slot: 'Lang2' }, { slot: 'Lang6', color: 'pink' }, { slot: 'Lang7' }, { slot: 'Lang3' }]);
    expect(shown.map(l => [l.slot, l.fontSize, l.color])).toEqual([
      ['Lang2', 62, 'yellow'],  // row 1 size, its slot's color in the template
      ['Lang6', 46, 'pink'],    // its own color setting
      ['Lang7', 40, '#F0E68C'], // not in the template: default palette, not the row's grey
    ]);                          // Lang3 is beyond the 3 rows
  });
});

describe('Excel import language columns', () => {
  const book = (sheets: Record<string, unknown[][]>) => {
    const wb = XLSX.utils.book_new();
    for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  };
  const service = new ExcelImportService(fakeRepositories({}));

  it('reads every column naming per slot', async () => {
    const result = await service.importFromArrayBuffer(book({
      Metadata: [['PresentationName', 'Lang1Name', 'Language2', 'Lang3'], ['P', "Ge'ez", 'Amharic', 'Tigrinya']],
      Slides: [
        ['Title_Lang2', 'Text_Lang1', 'Lang2Text', 'Lang3', 'FooterText_Lang4'],
        ['T2', 'a', 'b', 'c', 'f4'],
      ],
      Variables: [['VariableName', 'Variable_Lang1', 'Variable_Lang3'], ['Saint', 'x', 'z']],
    }), 'tmpl');

    expect(result.presentation.languageMap).toEqual({ Lang1: "Ge'ez", Lang2: 'Amharic', Lang3: 'Tigrinya' });
    const slide = result.slides[0];
    expect(slide.titleJson).toEqual({ Lang2: 'T2' });
    expect(slide.blocksJson[0]).toEqual({ Lang1: 'a', Lang2: 'b', Lang3: 'c' });
    expect(slide.footerJson).toEqual({ text: { Lang4: 'f4' } });
    expect(result.variables[0]).toMatchObject({ name: '@Saint', value: 'x', valueLang1: 'x', valueLang2: '', valueLang3: 'z' });
  });

  it('reads verse title and text per slot', async () => {
    const { verses } = await service.importVersesFromArrayBuffer(book({
      Verses: [['SegmentId', 'Title_Lang1', 'Text_Lang2'], ['Ps 1', ' t1 ', 'v2']],
    }));
    expect(verses[0]).toMatchObject({ segmentId: 'Ps 1', titleLang1: 't1', textLang2: 'v2' });
    expect(verses[0].textLang1).toBeUndefined();
  });

  it('numbers verses per segment, even when segments interleave', async () => {
    const { verses } = await service.importVersesFromArrayBuffer(book({
      Verses: [['SegmentId', 'Text_Lang1'], ['A', 'a1'], ['B', 'b1'], ['A', 'a2']],
    }));
    expect(verses.map(v => [v.segmentId, v.verseOrder])).toEqual([['A', 1], ['B', 1], ['A', 2]]);
  });
});
