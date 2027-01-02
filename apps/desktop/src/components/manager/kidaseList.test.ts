import { describe, it, expect } from 'vitest';
import type { Presentation } from '@kidase/shared/domain/entities/Presentation';
import { nextSort, selectRows, type ListView, type PresentationRow } from './kidaseList';

const row = (id: string, name: string, type: string, slideCount: number, languageMap = {}, updatedAt?: string) =>
  ({ presentation: { id, name, type, languageMap, createdAt: `2026-01-0${id}`, updatedAt } as unknown as Presentation, slideCount }) as PresentationRow;
const rows = [
  row('1', 'ታኅሣሥ ፲፱ ቅዱስ ገብርኤል', 'Mahlet', 107, { Lang1: 'Geez' }, '2026-03-01'),
  row('2', 'ታኅሣሥ ፫ በዓታ ለማርያም', 'Mahlet', 143, { Lang1: 'Geez', Lang2: 'Amharic' }),
  row('3', 'ሥርዓተ ቅዳሴ', 'Divine Liturgy', 408, { Lang1: 'Geez', Lang4: 'English' }, '2026-02-01'),
];
const ids = (view: Partial<ListView>, openId?: string) => selectRows(rows, { search: '', type: '', sort: null, page: 0, ...view }, openId).map(r => r.presentation.id).join('');

describe('kidase list', () => {
  it('searches name, type and languages, whatever the spelling', () => {
    expect(ids({ search: 'ታህሳስ' })).toBe('12');
    expect(ids({ search: 'ስርአተ' })).toBe('3');
    expect(ids({ search: 'mahlet amharic' })).toBe('2');
    expect(ids({ search: '  ' })).toBe('123');
    expect(ids({ search: 'ENGLISH', type: 'Mahlet' })).toBe('');
  });

  it('sorts by any column, with days in number order', () => {
    expect(ids({ sort: { key: 'name', descending: false }, type: 'Mahlet' })).toBe('21');
    expect(ids({ sort: { key: 'slides', descending: true } })).toBe('321');
    expect(ids({ sort: { key: 'lastUpdated', descending: false } })).toBe('231');
  });

  it('puts the open kidase first only while unsorted, and leaves the input alone', () => {
    expect(ids({}, '3')).toBe('312');
    expect(ids({ sort: { key: 'created', descending: false } }, '3')).toBe('123');
    expect(rows.map(r => r.presentation.id).join('')).toBe('123');
  });

  it('cycles a column through ascending, descending and off', () => {
    const up = nextSort(null, 'name');
    const down = nextSort(up, 'name');
    expect([up, down, nextSort(down, 'name')]).toEqual([{ key: 'name', descending: false }, { key: 'name', descending: true }, null]);
    expect(nextSort(down, 'type')).toEqual({ key: 'type', descending: false });
  });
});
