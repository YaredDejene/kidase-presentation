import { describe, expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { ExcelImportService } from '../src/services/ExcelImportService';
import { fakeRepositories } from './render/fakeRepos';

async function importType(type: string) {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.json_to_sheet([{ LineId: 1, Text_Lang1: 'text' }]), 'Slides');
  utils.book_append_sheet(book, utils.json_to_sheet([{ PresentationName: 'P', PresentationType: type, IsPrimary: 'Yes' }]), 'Metadata');
  return new ExcelImportService(fakeRepositories({})).importFromArrayBuffer(write(book, { type: 'array' }), 't1');
}

describe('Excel import', () => {
  it('never makes a Kidan the primary presentation', async () => {
    expect((await importType('Divine Liturgy')).presentation.isPrimary).toBe(true);
    expect((await importType('Kidan')).presentation.isPrimary).toBe(false);
  });
});
