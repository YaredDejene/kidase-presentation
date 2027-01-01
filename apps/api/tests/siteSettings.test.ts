import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import type { FastifyInstance } from 'fastify';
import { createMongoRepositories, ensureIndexes } from '../src/repositories/mongo';
import { importKidaseBackup, KidaseBackup } from '../src/importer/kidaseImporter';
import { buildApp } from '../src/app';

const row = (slot: string) => ({ slot, fontSize: 40, fontFamily: 'Noto', color: '#fff', alignment: 'center', lineHeight: 1.3 });
const template = (id: string, color: string) => ({
  id, name: id, max_lang_count: 2, created_at: '2026-01-01',
  definition_json: JSON.stringify({
    layout: { columns: 1, rows: 1, gap: 16, verticalAlign: 'center' }, title: { show: true, fontSize: 48, color: '#fff', alignment: 'center' },
    languages: [row('Lang1'), row('Lang2')], background: { color }, margins: { top: 40, right: 40, bottom: 40, left: 40 }, safeArea: { horizontal: 0, vertical: 0 },
  }),
});
const presentation = (id: string, type: string, template_id: string, is_primary: number) =>
  ({ id, name: id, type, template_id, language_map: JSON.stringify({ Lang1: 'Geez', Lang2: 'Amharic', Lang4: 'English' }), is_primary, is_active: 1, created_at: '2026-01-01' });
const slide = (id: string, presentation_id: string) =>
  ({ id, presentation_id, slide_order: 0, blocks_json: JSON.stringify([{ Lang1: 'a', Lang2: 'b', Lang4: 'c' }]), is_disabled: 0, is_dynamic: 0 });
const backup: KidaseBackup = {
  data: {
    templates: [template('black', '#000000'), template('navy', '#0B1D3A')],
    presentations: [presentation('kidase', 'Divine Liturgy', 'black', 1), presentation('kidan', 'Kidan', 'navy', 0)],
    slides: [slide('s1', 'kidase'), slide('s2', 'kidan')],
  },
};
const URL = '/api/v1/admin/site-settings';
const NONE = { background: null, languages: [] };
const NO_COLORS = { ...NONE, heading: null, recited: null };
const ADMIN = { email: 'admin@test.org', password: 'secret123' };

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

const render = async (id: string) => {
  const res = await app.inject({ method: 'GET', url: `/api/v1/presentations/${id}/render?date=2027-01-01&langs=default` });
  const body = res.json();
  return { etag: res.headers.etag, color: Object.values(body.templates as Record<string, { background: { color: string } }>)[0].background.color, shown: body.includedSlots };
};
const save = (payload: object) => app.inject({ method: 'PATCH', url: URL, headers, payload });

describe('website settings', () => {
  it('needs the admin', async () => {
    expect((await app.inject({ method: 'GET', url: URL })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PATCH', url: URL, payload: { kidase: NONE, kidan: NONE, showKidan: false } })).statusCode).toBe(401);
  });

  it('changes nothing until something is set', async () => {
    expect(await render('kidase')).toMatchObject({ color: '#000000', shown: ['Lang1', 'Lang2'] });
    expect(await render('kidan')).toMatchObject({ color: '#0B1D3A', shown: ['Lang1', 'Lang2'] });
  });

  it('refuses a bad colour, an unknown language or an empty change, and keeps the old settings', async () => {
    for (const bad of [
      { kidase: NONE, kidan: { ...NONE, background: 'red' }, showKidan: true },
      { kidase: NONE, kidan: { ...NONE, background: '#123456;x' }, showKidan: true },
      { kidase: NONE, kidan: { ...NONE, languages: ['Klingon'] }, showKidan: true },
      { kidan: {} },
      {},
    ]) expect((await save(bad)).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: URL, headers })).json().settings).toEqual({ kidase: NONE, kidan: NONE, mahlet: NO_COLORS, showKidan: true, showMahlet: true });
  });

  it('applies to its own service only, refreshes cached slides, and outlives a publish', async () => {
    const before = await render('kidan');
    expect((await save({ kidase: NONE, kidan: { background: '#2E0A12', languages: ['Lang1', 'Lang4'] }, showKidan: true })).statusCode).toBe(200);
    const after = await render('kidan');
    expect(after).toMatchObject({ color: '#2E0A12', shown: ['Lang1', 'Lang4'] });
    expect(after.etag).not.toBe(before.etag);
    expect(await render('kidase')).toMatchObject({ color: '#000000', shown: ['Lang1', 'Lang2'] });

    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/restore', headers, payload: backup as object })).statusCode).toBe(200);
    expect(await render('kidan')).toMatchObject({ color: '#2E0A12', shown: ['Lang1', 'Lang4'] });
    // The page still sees the template's own colour, to offer going back to it.
    expect((await app.inject({ method: 'GET', url: URL, headers })).json().samples.kidan).toMatchObject({ capacity: 2, template: { background: { color: '#0B1D3A' } }, block: { Lang4: 'c' } });
  });

  it('changes only what is sent, so an older page cannot undo a newer save', async () => {
    await save({ kidase: NONE, kidan: NONE, showKidan: true });
    await save({ kidase: { background: '#0A2A1C' } });
    await save({ kidan: { languages: ['Lang4'] } });
    const res = await save({ kidan: { background: '#2E0A12' } });
    expect(res.json().settings).toEqual({ kidase: { background: '#0A2A1C', languages: [] }, kidan: { background: '#2E0A12', languages: ['Lang4'] }, mahlet: NO_COLORS, showKidan: true, showMahlet: true });
  });

  it('falls back to the presentation when none of the chosen languages exist', async () => {
    await save({ kidase: { background: null, languages: ['Lang9'] }, kidan: NONE, showKidan: true });
    expect((await render('kidase')).shown).toEqual(['Lang1', 'Lang2']);
  });

  it('hides the Kidan from the catalog', async () => {
    const ids = async () => (await app.inject({ method: 'GET', url: '/api/v1/presentations' })).json().map((p: { id: string }) => p.id);
    await save({ kidase: NONE, kidan: NONE, showKidan: false });
    expect(await ids()).toEqual(['kidase']);
    await save({ kidase: NONE, kidan: NONE, showKidan: true });
    expect(await ids()).toEqual(['kidase', 'kidan']);
  });
});
