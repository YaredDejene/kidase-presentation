import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import type { FastifyInstance } from 'fastify';
import { templateSeeds } from '@kidase/shared';
import { createMongoRepositories, ensureIndexes } from '../src/repositories/mongo';
import { importKidaseBackup, KidaseBackup } from '../src/importer/kidaseImporter';
import { buildApp } from '../src/app';

const names = ['Default Template', 'Kidan', 'Mahlet', 'Mahlet Heading', 'Mahlet Recited'];
const presentation = (id: string, type: string, template_id: string, is_primary = 0, more = {}) =>
  ({ id, name: id, type, template_id, language_map: JSON.stringify({ Lang1: 'Geez', Lang2: 'Amharic', ...more }), is_primary, is_active: 0, created_at: '2026-01-01' });
const slide = (id: string, presentation_id: string, slide_order: number, template_override_id?: string) =>
  ({ id, presentation_id, slide_order, blocks_json: JSON.stringify([{ Lang1: id, Lang2: 'b' }]), is_disabled: 0, is_dynamic: 0, template_override_id });
const rule = (presentation_id: string, when: object) =>
  ({ id: `r-${presentation_id}`, name: 'day', scope: 'presentation', presentation_id, rule_json: JSON.stringify({ id: 'x', when, then: { selected: true } }), is_enabled: 1, created_at: '2026-01-01' });
const backup: KidaseBackup = {
  data: {
    templates: templateSeeds.filter(s => names.includes(s.name)).map(s => ({ id: s.name, name: s.name, max_lang_count: s.maxLangCount, definition_json: JSON.stringify(s.definitionJson), created_at: '2026-01-01' })),
    presentations: [presentation('kidase', 'Divine Liturgy', 'Default Template', 1), presentation('kidan', 'Kidan', 'Kidan'), presentation('tekle', 'Mahlet', 'Mahlet', 0, { Lang4: 'English' }), presentation('lidet', 'Mahlet', 'Mahlet', 0, { Lang3: 'Tigrigna' }), presentation('plain', 'Mahlet', 'Mahlet', 0, { Lang3: 'Tigrigna', Lang5: 'Oromo' })],
    slides: [slide('k', 'kidase', 0), slide('n', 'kidan', 0), slide('cover', 'lidet', 0, 'Mahlet Heading'), slide('wazema', 'lidet', 1, 'Mahlet Heading'), slide('sung', 'lidet', 2), slide('recited', 'lidet', 3, 'Mahlet Recited'), slide('p', 'plain', 0), slide('t', 'tekle', 0), { ...slide('t2', 'tekle', 1, 'Mahlet Recited'), blocks_json: JSON.stringify([{ Lang1: 'recited in tekle', Lang4: 'e' }]) }],
    rule_definitions: [rule('tekle', { 'meta.ethMonthDay': { $eq: '04-24' } }), rule('lidet', { 'meta.date': { $eq: '$ref:meta.holidays.gena' } })],
  },
};
const ADMIN = { email: 'admin@test.org', password: 'secret123' };
const SETTINGS = '/api/v1/admin/site-settings';

let mongod: MongoMemoryServer; let client: MongoClient; let db: Db; let app: FastifyInstance; let headers: { authorization: string };
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri()); await client.connect();
  db = client.db('test'); await ensureIndexes(db);
  await importKidaseBackup(db, backup);
  app = await buildApp({ repos: createMongoRepositories(db), db, adminEmail: ADMIN.email, adminPassword: ADMIN.password, jwtSecret: 'test-secret' });
  await app.ready();
  headers = { authorization: `Bearer ${(await app.inject({ method: 'POST', url: '/api/v1/admin/login', payload: ADMIN })).json().token}` };
});
afterAll(async () => { await app?.close(); await client?.close(); await mongod?.stop(); });

const days = async (year: number) => (await app.inject({ method: 'GET', url: `/api/v1/mahlet?year=${year}` })).json().days;
const render = async (id: string) => (await app.inject({ method: 'GET', url: `/api/v1/presentations/${id}/render?date=2027-01-07` })).json();
const colors = async (id: string) => Object.fromEntries(Object.entries((await render(id)).templates as Record<string, { background: { color: string } }>).map(([k, d]) => [k, d.background.color]));
const save = (payload: object) => app.inject({ method: 'PATCH', url: SETTINGS, headers, payload });

describe('Mahlet', () => {
  it('lists the days of a year, and refuses a bad year', async () => {
    expect(await days(2019)).toEqual([{ date: '2027-01-02', presentationId: 'tekle', name: 'tekle' }, { date: '2027-01-07', presentationId: 'lidet', name: 'lidet' }]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/mahlet' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/v1/mahlet?year=soon' })).statusCode).toBe(400);
    expect(await days(1900)).toHaveLength(2);
    expect(await days(2060)).toHaveLength(2);
    expect((await app.inject({ method: 'GET', url: '/api/v1/mahlet?year=2061' })).statusCode).toBe(400);
  });

  it('answers an unchanged year with 304', async () => {
    const first = await app.inject({ method: 'GET', url: '/api/v1/mahlet?year=2019' });
    expect((await app.inject({ method: 'GET', url: '/api/v1/mahlet?year=2019', headers: { 'if-none-match': first.headers.etag as string } })).statusCode).toBe(304);
  });

  it('renders its parts as sections', async () => {
    expect((await render('lidet')).sections).toMatchObject([{ name: 'wazema', startIndex: 1, endIndex: 3 }]);
    expect((await render('kidase')).sections).toEqual([]);
  });

  it('has a color per part, apart from the Kidan and the Kidase', async () => {
    expect(await colors('lidet')).toEqual({ Mahlet: '#500D13', 'Mahlet Heading': '#0F3A1F', 'Mahlet Recited': '#0D2050' });
    await save({ kidan: { background: '#111111' }, mahlet: { recited: '#222222' } });
    expect(await colors('lidet')).toEqual({ Mahlet: '#500D13', 'Mahlet Heading': '#0F3A1F', 'Mahlet Recited': '#222222' });
    const res = await save({ mahlet: { background: '#333333', heading: '#444444', recited: null } });
    expect(res.json().settings.mahlet).toEqual({ background: '#333333', heading: '#444444', recited: null, languages: [] });
    expect(await colors('lidet')).toEqual({ Mahlet: '#333333', 'Mahlet Heading': '#444444', 'Mahlet Recited': '#0D2050' });
    expect(await colors('kidan')).toEqual({ Kidan: '#111111' });
    expect(await colors('kidase')).toEqual({ 'Default Template': '#000000' });
    expect((await save({ mahlet: { heading: 'red' } })).statusCode).toBe(400);
    expect((await save({ kidan: { heading: '#444444' } })).json().settings.kidan).not.toHaveProperty('heading');
  });

  it('shows the admin each part and language, also those the largest Mahlet lacks', async () => {
    const { mahlet } = (await app.inject({ method: 'GET', url: SETTINGS, headers })).json().samples;
    expect(mahlet.template.background.color).toBe('#500D13');
    expect(mahlet.languages.map((l: { slot: string }) => l.slot)).toEqual(['Lang1', 'Lang2', 'Lang4']);
    expect(mahlet.parts).toMatchObject({ heading: { template: { background: { color: '#0F3A1F' } } }, recited: { template: { background: { color: '#0D2050' } }, block: { Lang1: 'recited in tekle' } } });
  });

  it('can be hidden without hiding the Kidan', async () => {
    const ids = async () => (await app.inject({ method: 'GET', url: '/api/v1/presentations' })).json().map((p: { id: string }) => p.id).sort();
    await save({ showMahlet: false });
    expect(await ids()).toEqual(['kidan', 'kidase']);
    expect(await days(2019)).toEqual([]);
    await save({ showMahlet: true, showKidan: false });
    expect(await ids()).toEqual(['kidase', 'lidet', 'plain', 'tekle']);
    expect(await days(2019)).toHaveLength(2);
  });
});
