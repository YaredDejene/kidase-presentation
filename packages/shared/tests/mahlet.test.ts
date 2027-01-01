import { describe, expect, it } from 'vitest';
import { MahletService } from '../src/services/MahletService';
import { PresentationService } from '../src/services/PresentationService';
import { RenderService } from '../src/services/RenderService';
import { buildContext } from '../src/engine';
import type { ImportResult } from '../src/services/ExcelImportService';
import type { Repositories } from '../src/domain/interfaces/Repositories';
import type { RuleDefinition } from '../src/domain/entities/RuleDefinition';
import type { TemplateDefinition } from '../src/domain/entities/Template';
import seeds from '../src/data/template-seeds.json';
import { fakeRepositories } from './render/fakeRepos';

const GENA = { 'meta.date': { $eq: '$ref:meta.holidays.gena' } };
const on = (day: string) => ({ 'meta.ethMonthDay': { $eq: day } });
const presentation = (id: string, type = 'Mahlet') =>
  ({ id, name: id, type, templateId: 'Mahlet', languageMap: { Lang1: 'Geez' }, isPrimary: false, isActive: false, createdAt: '' });
const rule = (id: string, presentationId: string, when: object, isEnabled = true): RuleDefinition =>
  ({ id, name: id, scope: 'presentation', presentationId, ruleJson: JSON.stringify({ id: 'same', when, then: { selected: true } }), isEnabled, createdAt: '' });

describe('MahletService', () => {
  const service = new MahletService(fakeRepositories({
    presentations: [presentation('amanuel'), presentation('lidet'), presentation('off'), presentation('kidase', 'Divine Liturgy')],
    rules: [rule('r1', 'amanuel', on('04-28')), rule('r2', 'lidet', GENA), rule('r3', 'off', on('04-01'), false), rule('r4', 'kidase', on('04-02'))],
  }));
  const year = async (y: number) => (await service.getYear(y)).map(d => `${d.date} ${d.presentationId}`);

  it('lists the days of the year in order, for Mahlets with an enabled rule only', async () => {
    expect(await year(2019)).toEqual(['2027-01-06 amanuel', '2027-01-07 lidet']);
  });

  it.each([[2016, '2024-01-07'], [2020, '2028-01-07']])('puts Lidet on 7 January after a leap year too, ahead of Amanuel (%i)', async (y, date) => {
    expect(await year(y)).toEqual([`${date} lidet`, `${date} amanuel`]);
  });

  it('skips a malformed rule and keeps the other Mahlets', async () => {
    const broken = ['', '{x', 'null', '{}'].map((ruleJson, i) => ({ ...rule(`b${i}`, 'bad', {}), ruleJson }));
    const s = new MahletService(fakeRepositories({ presentations: [presentation('bad'), presentation('p')], rules: [...broken, rule('r', 'p', on('04-24'))] }));
    expect((await s.getYear(2019)).map(d => d.presentationId)).toEqual(['p']);
  });

  it('covers the sixth day of Pagume, and leaves the holiday of the Kidase rules alone', async () => {
    const last = new MahletService(fakeRepositories({ presentations: [presentation('p')], rules: [rule('r', 'p', on('13-06'))] }));
    expect(await last.getYear(2019)).toEqual([{ date: '2027-09-11', presentationId: 'p', name: 'p' }]);
    expect((buildContext({ overrideDate: new Date('2028-01-07T12:00:00') }).meta.holidays as Record<string, string>).gena).toBe('2028-01-08');
  });
});

describe('Mahlet slides', () => {
  const templates = seeds.map(s => ({ id: s.name, name: s.name, maxLangCount: s.maxLangCount, definitionJson: s.definitionJson as unknown as TemplateDefinition, createdAt: '' }));
  const slide = (slideOrder: number, Lang1: string, templateOverrideId?: string) =>
    ({ id: `s${slideOrder}`, presentationId: 'p', slideOrder, blocksJson: [{ Lang1 }], isDisabled: false, isDynamic: false, templateOverrideId });

  it('have a section per heading, after the cover', async () => {
    const repos = fakeRepositories({
      presentations: [presentation('p')], templates,
      slides: [slide(0, 'cover', 'Mahlet Heading'), slide(1, 'ሥርዓተ ዋዜማ\nዘልደት', 'Mahlet Heading'), slide(2, 'a'), slide(3, 'ነግሥ', 'Mahlet Heading'), slide(4, 'b', 'Mahlet Recited'), slide(5, 'c')],
    });
    const { sections, presentation: p } = await new RenderService(repos).render({ presentationId: 'p', date: '2027-01-07' });
    expect(sections).toEqual([
      { id: 's1', name: 'ሥርዓተ ዋዜማ', startIndex: 1, endIndex: 2 },
      { id: 's3', name: 'ነግሥ', startIndex: 3, endIndex: 5 },
    ]);
    expect(p.templateId).toBe('Mahlet');
  });
});

describe('importing a Mahlet', () => {
  it('stores its day, for a new one and for a replaced one', async () => {
    const created: Partial<RuleDefinition>[] = [];
    const removed: string[] = [];
    const create = async (x: object) => ({ id: 'new', ...x });
    const repos = {
      presentation: { create, update: async (id: string, x: object) => ({ id, ...x }) },
      slide: { createMany: async (x: object[]) => x, deleteByPresentationId: async () => {} },
      variable: { createMany: async (x: object[]) => x, deleteByPresentationId: async () => {} },
      rule: { create: async (r: RuleDefinition) => { created.push(r); return r; }, deleteByPresentationId: async (id: string) => { removed.push(id); } },
      template: { getById: async () => ({ id: 't' }) },
    } as unknown as Repositories;
    const result = { presentation: presentation('p'), slides: [], variables: [], displayRules: [], warnings: [], selectionRule: { name: 'day', ruleJson: '{}' } } as unknown as ImportResult;
    const service = new PresentationService(repos, { importFromArrayBuffer: async () => result } as never);
    await service.importFromArrayBuffer(new ArrayBuffer(0), 't');
    await service.replacePresentation('old', result);
    expect(removed).toEqual(['old']);
    expect(created).toMatchObject([{ scope: 'presentation', name: 'day', isEnabled: true }, { scope: 'presentation', presentationId: 'old' }]);
  });
});
