import { describe, expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { ExcelImportService } from '../src/services/ExcelImportService';
import { fakeRepositories } from './render/fakeRepos';

async function importType(type: string, SelectionRule?: string) {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.json_to_sheet([{ LineId: 1, Text_Lang1: 'text' }]), 'Slides');
  utils.book_append_sheet(book, utils.json_to_sheet([{ PresentationName: 'P', PresentationType: type, IsPrimary: 'Yes', SelectionRule }]), 'Metadata');
  return new ExcelImportService(fakeRepositories({})).importFromArrayBuffer(write(book, { type: 'array' }), 't1');
}

describe('Excel import', () => {
  it('never makes a Kidan the primary presentation', async () => {
    expect((await importType('Divine Liturgy')).presentation.isPrimary).toBe(true);
    expect((await importType('Kidan')).presentation.isPrimary).toBe(false);
  });

  it('takes the day of a Mahlet from the metadata, and refuses a Mahlet without a usable one', async () => {
    const when = { 'meta.ethMonthDay': { $eq: '04-24' } };
    const { presentation, selectionRule } = await importType('Mahlet', JSON.stringify(when));
    expect(presentation.isPrimary).toBe(false);
    expect(JSON.parse(selectionRule!.ruleJson)).toMatchObject({ when, then: { selected: true } });
    await expect(importType('Mahlet')).rejects.toThrow('needs a SelectionRule');
    await expect(importType('Mahlet', '{oops')).rejects.toThrow('not a valid rule');
    expect((await importType('Kidan')).selectionRule).toBeUndefined();
  });
});
