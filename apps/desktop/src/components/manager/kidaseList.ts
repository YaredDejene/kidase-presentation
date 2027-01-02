import type { Presentation } from '@kidase/shared/domain/entities/Presentation';

export interface PresentationRow {
  presentation: Presentation;
  slideCount: number;
}

export type SortKey = 'name' | 'type' | 'slides' | 'languages' | 'created' | 'lastUpdated';
export interface Sort { key: SortKey; descending: boolean }
export interface ListView { search: string; type: string; sort: Sort | null; page: number }

export const PAGE_SIZE = 25;

export const languageNames = (p: Presentation): string[] => Object.values(p.languageMap).filter(Boolean);

/** Letters that sound the same are typed interchangeably (ታህሳስ, ታኅሣሥ): [first code of the row, first code of the row it folds into]. */
const SAME_SOUND = [[0x1210, 0x1200], [0x1280, 0x1200], [0x1220, 0x1230], [0x12d0, 0x12a0], [0x1340, 0x1338]];

function fold(text: string): string {
  return text.toLowerCase().replace(/[\u1200-\u1357]/g, c => {
    let code = c.charCodeAt(0);
    const row = SAME_SOUND.find(([from]) => code >= from && code < from + 7);
    if (row) code += row[1] - row[0];
    // ሃ and ኣ sound like ሀ and አ.
    if (code === 0x1203 || code === 0x12a3) code -= 3;
    return String.fromCharCode(code);
  });
}

const SORT_VALUE: Record<SortKey, (r: PresentationRow) => string | number> = {
  name: r => r.presentation.name,
  type: r => r.presentation.type,
  slides: r => r.slideCount,
  languages: r => languageNames(r.presentation).length,
  created: r => r.presentation.createdAt,
  lastUpdated: r => r.presentation.updatedAt ?? '',
};

/** The rows to show, on all pages. Every word of the search has to appear in the name, type or languages. Unsorted, the open kidase comes first. */
export function selectRows(rows: PresentationRow[], { search, type, sort }: ListView, openId?: string): PresentationRow[] {
  const words = fold(search).split(/\s+/).filter(Boolean);
  const found = rows.filter(({ presentation: p }) => {
    if (type && p.type !== type) return false;
    const text = fold([p.name, p.type, ...languageNames(p)].join(' '));
    return words.every(w => text.includes(w));
  });
  if (!sort) return found.sort((a, b) => Number(b.presentation.id === openId) - Number(a.presentation.id === openId));
  const value = SORT_VALUE[sort.key];
  return found.sort((a, b) => {
    const x = value(a), y = value(b);
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return sort.descending ? -order : order;
  });
}

/** Ascending, then descending, then back to the usual order. */
export function nextSort(current: Sort | null, key: SortKey): Sort | null {
  if (current?.key !== key) return { key, descending: false };
  return current.descending ? null : { key, descending: true };
}
