import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import type { FastifyInstance } from 'fastify';
import { createMongoRepositories, ensureIndexes } from '../src/repositories/mongo';
import { importKidaseBackup, KidaseBackup } from '../src/importer/kidaseImporter';
import { buildApp, withLanguages } from '../src/app';
import { bumpContentVersion, getContentVersion } from '../src/contentVersion';

const templateDef = {
  layout: { columns: 1, rows: 1, gap: 16, verticalAlign: 'center' },
  title: { show: true, fontSize: 48, color: '#fff', alignment: 'center' },
  languages: [{ slot: 'Lang1', fontSize: 40, fontFamily: 'Noto', color: '#fff', alignment: 'center', lineHeight: 1.3 }],
  background: { color: '#000' },
  margins: { top: 40, right: 40, bottom: 40, left: 40 },
  safeArea: { horizontal: 0, vertical: 0 },
};

const backup: KidaseBackup = {
  data: {
    templates: [{ id: 't1', name: 'Default', max_lang_count: 4, definition_json: JSON.stringify(templateDef), created_at: '2026-01-01' }],
    presentations: [{ id: 'p1', name: 'Kidase', type: 'Kidase', template_id: 't1', language_map: JSON.stringify({ Lang1: "Ge'ez", Lang2: 'Amharic' }), language_settings: null, is_primary: 1, is_active: 1, created_at: '2026-01-01' }],
    slides: [
      { id: 's2', presentation_id: 'p1', slide_order: 0, blocks_json: JSON.stringify([{ Lang1: 'First' }]), is_disabled: 0, is_dynamic: 0 },
      { id: 's1', presentation_id: 'p1', slide_order: 1, blocks_json: JSON.stringify([{ Lang1: 'Hello {{NAME}}' }]), is_disabled: 0, is_dynamic: 0 },
    ],
    variables: [{ id: 'v1', presentation_id: 'p1', name: '{{NAME}}', value: 'World' }],
    gitsawes: [
      { id: 'g1', line_id: 'ዘወ43', name: 'ጥቅምት 13', priority: 3, kidase_type: 'ዘዮሐንስ አፈወርቅ', evangelist: 'ሉቃስ',
        message_st_paul: '2ኛ ቆሮ ም 9 ቁ 1-10', message_apostle: 'ያዕቆብ ም 1 ቁ 9-17', message_book_of_acts: 'ሐዋ ም 20 ቁ 16-28',
        misbak: 'መዝ ም 91(92) ቁ 12-13', wengel: 'ሉቃስ ም 12 ቁ 26-32', created_at: '2026-01-01' },
      { id: 'g2', line_id: 'በዓ4', name: 'ጥምቀት', priority: 0, wengel: 'ሉቃስ ም 3 ቁ 21-ፍም', created_at: '2026-01-01' },
    ],
    rule_definitions: [
      { id: 'r1', name: 'ዘወ43', scope: 'gitsawe', gitsawe_id: 'g1', is_enabled: 1, created_at: '2026-01-01',
        rule_json: JSON.stringify({ id: 'sel-ዘወ43', when: { 'meta.ethMonthDay': { $eq: '02-13' } }, then: { selected: true }, otherwise: { selected: false } }) },
      { id: 'r2', name: 'በዓ4', scope: 'gitsawe', gitsawe_id: 'g2', is_enabled: 1, created_at: '2026-01-01',
        rule_json: JSON.stringify({ id: 'sel-በዓ4', when: { 'meta.date': { $eq: '$ref:meta.holidays.timket' } }, then: { selected: true }, otherwise: { selected: false } }) },
    ],
    verses: [
      { id: 'w1', segment_id: 'ሉቃስ ም 12 ቁ 26-32', verse_order: 1, text_lang2: '26 እንግዲህ ትንሹን ነገር', text_lang4: '26 If ye then be not able', created_at: '2026-01-01' },
      { id: 'w2', segment_id: 'ሉቃስ ም 12 ቁ 26-32', verse_order: 2, text_lang2: '27 አበቦች እንዴት', text_lang4: '27 Consider the lilies', created_at: '2026-01-01' },
      { id: 'w3', segment_id: 'መዝ ም 91(92) ቁ 12-13', verse_order: 1, text_lang1: 'ጻድቅሰ ከመ በቀልት ይፈሪ፤\nወይበዝኅ ከመ ዘግባ ዘሊባኖስ።', text_lang2: 'ጻድቅ እንደ ዘንባባ ያፈራል', text_lang4: 'The righteous shall flourish', created_at: '2026-01-01' },
      { id: 'w4', segment_id: 'ሉቃስ ም 3 ቁ 21-ፍም', verse_order: 1, text_lang2: '21 ሕዝቡም ሁሉ', text_lang4: '21 Now when all the people', created_at: '2026-01-01' },
      { id: 'w5', segment_id: 'ሉቃስ ም 3 ቁ 21-ፍም', verse_order: 2, text_lang2: '38 የሄኖስ ልጅ', text_lang4: '38 Which was the son of Enos', created_at: '2026-01-01' },
    ],
  },
};

let mongod: MongoMemoryServer;
let client: MongoClient;
let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri());
  await client.connect();
  db = client.db('test');
  await ensureIndexes(db);
  await importKidaseBackup(db, backup);
  await bumpContentVersion(db);
  app = await buildApp({ repos: createMongoRepositories(db), db });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await client?.close();
  await mongod?.stop();
});

describe('public API', () => {
  it('GET /presentations lists the catalog with slide counts and language codes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/presentations' });
    expect(res.statusCode).toBe(200);
    const list = res.json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'p1', name: 'Kidase', type: 'Kidase', slideCount: 2, langs: ['geez', 'amharic'] });
  });

  it('GET /presentations lists the primary presentation first', async () => {
    const newer = { _id: 'p0', name: 'Anaphora', type: 'Kidase', templateId: 't1', languageMap: {}, isPrimary: false, isActive: false, createdAt: '2026-02-01' };
    await db.collection('presentations').insertOne(newer as never);
    await bumpContentVersion(db); // direct writes must bump the version, like every API write does, to clear the read cache
    const res = await app.inject({ method: 'GET', url: '/api/v1/presentations' });
    await db.collection('presentations').deleteOne({ _id: 'p0' as never });
    await bumpContentVersion(db);
    expect(res.json().map((p: { id: string }) => p.id)).toEqual(['p1', 'p0']);
  });

  it('GET /:id/render returns resolved, display-ready slides with no engine data', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.presentation.name).toBe('Kidase');
    expect(body.slides.map((s: { id: string }) => s.id)).toEqual(['s2', 's1']);
    expect(body.slides[1].block.Lang1).toBe('Hello World');
    expect(body.templates.t1).toBeTruthy();
    expect(body.dataVersion).toBe(String(await getContentVersion(db)));
    // boundary: no engine/rule/variable data leaks
    expect(JSON.stringify(body)).not.toContain('ruleJson');
    expect(res.headers.etag).toBeTruthy();
  });

  it('GET /:id/render?langs= sends slide text only for the wanted languages', async () => {
    const result = {
      languages: [
        { slot: 'Lang1', name: "Ge'ez", enabled: true },
        { slot: 'Lang2', name: 'Amharic', enabled: true },
        { slot: 'Lang5', name: 'Afaan Oromoo', enabled: false },
      ],
      templates: { t1: { languages: [{}, {}] } },
      slides: [{ title: { Lang1: 't' }, footer: null, block: { Lang1: 'a', Lang2: 'b', Lang5: 'c' } }],
    } as unknown as Parameters<typeof withLanguages>[0];
    const cut = (langs: string) => { const r = withLanguages(result, langs); return [r.includedSlots, r.slides[0].block]; };

    // By slot or by name, in display order; titles and the language list stay whole.
    expect(cut('Lang5')).toEqual([['Lang5'], { Lang5: 'c' }]);
    expect(cut('afaan-oromoo,Lang1')).toEqual([['Lang1', 'Lang5'], { Lang1: 'a', Lang5: 'c' }]);
    expect(withLanguages(result, 'Lang5')).toMatchObject({ languages: result.languages, slides: [{ title: { Lang1: 't' } }] });
    // "default" and unknown names fall back to the presentation's own selection, capped at the template's rows.
    expect(cut('default')).toEqual([['Lang1', 'Lang2'], { Lang1: 'a', Lang2: 'b' }]);
    expect(cut('klingon')[0]).toEqual(['Lang1', 'Lang2']);

    const get = async (q = '') => (await app.inject({ method: 'GET', url: `/api/v1/presentations/p1/render?date=2026-06-25${q}` })).json();
    expect((await get()).includedSlots).toBeUndefined();
    expect(await get('&langs=default&limit=1')).toMatchObject({ includedSlots: ['Lang1'], totalSlides: 2, slides: [{ block: { Lang1: 'First' } }] });
  });

  it('GET /:id/render?limit= returns only the first slides, with everything else intact', async () => {
    const full = (await app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25' }));
    const res = await app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25&limit=1' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.slides.map((s: { id: string }) => s.id)).toEqual(['s2']);
    expect(body.totalSlides).toBe(2);
    expect(full.json().totalSlides).toBe(2);
    expect(body.readings).toEqual(full.json().readings);
    expect(body.templates).toEqual(full.json().templates);
    expect(res.headers.etag).not.toBe(full.headers.etag);

    const bad = await app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?limit=0' });
    expect(bad.statusCode).toBe(400);
  });

  it('honors conditional GET (304) and busts the cache on content bump', async () => {
    const first = await app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25' });
    const etag = first.headers.etag as string;

    const notModified = await app.inject({
      method: 'GET',
      url: '/api/v1/presentations/p1/render?date=2026-06-25',
      headers: { 'if-none-match': etag },
    });
    expect(notModified.statusCode).toBe(304);

    const bumped = await bumpContentVersion(db);
    const afterBump = await app.inject({
      method: 'GET',
      url: '/api/v1/presentations/p1/render?date=2026-06-25',
      headers: { 'if-none-match': etag },
    });
    expect(afterBump.statusCode).toBe(200);
    expect(afterBump.headers.etag).not.toBe(etag);
    expect(afterBump.json().dataVersion).toBe(String(bumped));
  });

  it('answers 304 to a weak ETag on every cached route', async () => {
    for (const url of ['/api/v1/presentations', '/api/v1/presentations/p1', '/api/v1/presentations/p1/render?date=2026-06-25', '/api/v1/mahlet?year=2019', '/api/v1/languages']) {
      const { headers } = await app.inject({ method: 'GET', url });
      const again = await app.inject({ method: 'GET', url, headers: { 'if-none-match': `W/${headers.etag}` } });
      expect([url, again.statusCode]).toEqual([url, 304]);
    }
  });

  it('sends the same render as brotli, gzip or plain', async () => {
    const get = (encoding?: string) => app.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25', headers: encoding ? { 'accept-encoding': encoding } : {} });
    const plain = await get();
    expect(plain.headers['content-encoding']).toBeUndefined();
    const brotli = await get('gzip, br');
    expect(brotli.headers).toMatchObject({ 'content-encoding': 'br', vary: expect.stringContaining('accept-encoding') });
    expect(brotliDecompressSync(brotli.rawPayload).toString()).toBe(plain.body);
    const gzip = await get('gzip, br;q=0');
    expect(gzip.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(gzip.rawPayload).toString()).toBe(plain.body);
  });

  it('lets a render be kept for good only under the version it shows', async () => {
    const version = async () => (await app.inject({ method: 'GET', url: '/api/v1/presentations' })).headers['x-content-version'] as string;
    const get = async (query: string) => (await app.inject({ method: 'GET', url: `/api/v1/presentations/p1/render?${query}` })).headers['cache-control'];
    const v = await version();
    expect(await get(`date=2026-06-25&v=${v}`)).toBe('public, max-age=2592000, immutable');
    expect(await get(`v=${v}`)).toBe('no-store'); // "today" changes
    expect(await get(`date=2026-06-25&v=${v}x`)).toBe('no-store'); // another release
    expect(await get('date=2026-06-25')).toContain('max-age=60');
    expect((await app.inject({ method: 'GET', url: `/api/v1/presentations/nope/render?date=2026-06-25&v=${v}` })).headers['cache-control']).toBe('no-store');
    await bumpContentVersion(db);
    expect(await version()).not.toBe(v);
    expect(await get(`date=2026-06-25&v=${v}`)).toBe('no-store');
  });

  it('two pods of one release agree, also right after the other one published', async () => {
    const pod = () => buildApp({ repos: createMongoRepositories(db), db, versionTtl: 60_000, buildId: 'abc' });
    const [a, b] = [await pod(), await pod()];
    try {
      await a.inject({ method: 'GET', url: '/api/v1/presentations' }); // a remembers the old version
      await bumpContentVersion(db);
      const v = (await b.inject({ method: 'GET', url: '/api/v1/presentations' })).headers['x-content-version'];
      const url = `/api/v1/presentations/p1/render?date=2026-06-25&v=${v}`;
      const [fromA, fromB] = [await a.inject({ method: 'GET', url }), await b.inject({ method: 'GET', url })];
      expect(fromA.headers['cache-control']).toContain('immutable');
      expect(fromA.headers.etag).toBe(fromB.headers.etag);
      expect(`${fromA.json().dataVersion}.abc`).toBe(v);
    } finally { await a.close(); await b.close(); }
  });

  it('a pod that is behind lists at least the version the page asks for', async () => {
    const pod = await buildApp({ repos: createMongoRepositories(db), db, versionTtl: 60_000, buildId: 'abc' });
    try {
      const list = async (q = '') => (await pod.inject({ method: 'GET', url: `/api/v1/presentations${q}` })).headers['x-content-version'];
      const old = await list();
      const version = await bumpContentVersion(db);
      expect(await list()).toBe(old);
      expect(await list(`?v=${version}`)).toBe(`${version}.abc`);
    } finally { await pod.close(); }
  });

  it('lets nothing be kept while a restore is running', async () => {
    const v = (await app.inject({ method: 'GET', url: '/api/v1/presentations' })).headers['x-content-version'];
    await bumpContentVersion(db, true);
    try {
      const list = await app.inject({ method: 'GET', url: '/api/v1/presentations' });
      expect(list.headers['x-content-version']).toBeUndefined();
      const urls = ['/api/v1/presentations', `/api/v1/presentations/p1/render?date=2026-06-25&v=${v}`, '/api/v1/presentations/p1/render?date=2026-06-25', '/api/v1/readings?date=2026-10-23', '/api/v1/mahlet?year=2019'];
      for (const url of urls) expect([url, (await app.inject({ method: 'GET', url })).headers['cache-control']]).toEqual([url, 'no-store']);
    } finally { await bumpContentVersion(db); }
    expect((await app.inject({ method: 'GET', url: '/api/v1/presentations' })).headers['x-content-version']).toBeTruthy();
  });

  it('remembers the content version for versionTtl, but shows its own publish at once', async () => {
    const other = await buildApp({ repos: createMongoRepositories(db), db, versionTtl: 60_000, adminEmail: 'a', adminPassword: 'b' });
    try {
      const version = async () => (await other.inject({ method: 'GET', url: '/api/v1/presentations/p1/render?date=2026-06-25' })).json().dataVersion;
      const first = await version();
      await bumpContentVersion(db);
      expect(await version()).toBe(first);
      const { token } = (await other.inject({ method: 'POST', url: '/api/v1/admin/login', payload: { email: 'a', password: 'b' } })).json();
      await other.inject({ method: 'PATCH', url: '/api/v1/admin/site-settings', headers: { authorization: `Bearer ${token}` }, payload: { showKidan: true } });
      expect(await version()).toBe(String(Number(first) + 2));
    } finally { await other.close(); }
  });

  it('GET /:id/render lists matching gitsawe lines and switches with ?line=', async () => {
    // Make the Timket line (priority 0) match 2026-10-23 as well, ahead of ዘወ43.
    const rules = db.collection('rule_definitions');
    const timket = await rules.findOne({ _id: 'r2' as never });
    await rules.updateOne({ _id: 'r2' as never }, { $set: { ruleJson: JSON.stringify({ id: 'sel-both', when: { 'meta.ethMonthDay': { $eq: '02-13' } }, then: {}, otherwise: {} }) } });
    await bumpContentVersion(db);
    try {
      const get = (q = '') => app.inject({ method: 'GET', url: `/api/v1/presentations/p1/render?date=2026-10-23${q}` });
      const first = await get('&readings=');
      expect(first.statusCode).toBe(200);
      expect(first.json().lines.map((l: { lineId: string }) => l.lineId)).toEqual(['በዓ4', 'ዘወ43']);
      expect(first.json().lineChoice).toBe(0);

      const picked = await get(`&line=${encodeURIComponent('ዘወ43')}`);
      expect(picked.statusCode).toBe(200);
      expect(picked.json().lineChoice).toBe(1);
      expect(picked.json().context.feast).toBe('ጥቅምት 13');
      expect(picked.headers.etag).not.toBe(first.headers.etag);

      // An unknown line falls back to the default rather than failing.
      const unknown = await get(`&line=${encodeURIComponent('ዘወ99')}`);
      expect(unknown.statusCode).toBe(200);
      expect(unknown.json().lineChoice).toBe(0);
    } finally {
      await rules.updateOne({ _id: 'r2' as never }, { $set: { ruleJson: timket!.ruleJson } });
      await bumpContentVersion(db);
    }
  });

  it('GET /:id/render picks among a reading\'s alternatives via ?readings=', async () => {
    const g = db.collection('gitsawes');
    await g.updateOne({ _id: 'g1' as never }, { $set: { wengel: 'ሉቃስ ም 12 ቁ 26-32፣ ሉቃስ ም 3 ቁ 21-ፍም', kidaseType: 'ዘዮሐንስ አፈወርቅ, ዘሐዋርያት' } });
    await bumpContentVersion(db);
    try {
      const url = '/api/v1/presentations/p1/render?date=2026-10-23';
      const get = (q = '') => app.inject({ method: 'GET', url: url + q });
      const reading = (body: { readings: { key: string }[] }, key: string) => body.readings.find(r => r.key === key);

      const first = await get();
      expect(first.statusCode).toBe(200);
      expect(reading(first.json(), 'gospel')).toMatchObject({ value: 'ሉቃስ ም 12 ቁ 26-32', choice: 0, options: ['ሉቃስ ም 12 ቁ 26-32', 'ሉቃስ ም 3 ቁ 21-ፍም'] });
      expect(reading(first.json(), 'kidaseType')).toMatchObject({ value: 'ዘዮሐንስ አፈወርቅ', choice: 0 });

      const picked = await get('&readings=gospel:1,kidaseType:1');
      expect(picked.statusCode).toBe(200);
      expect(reading(picked.json(), 'gospel')).toMatchObject({ value: 'ሉቃስ ም 3 ቁ 21-ፍም', choice: 1, options: ['ሉቃስ ም 12 ቁ 26-32', 'ሉቃስ ም 3 ቁ 21-ፍም'] });
      expect(reading(picked.json(), 'kidaseType')).toMatchObject({ value: 'ዘሐዋርያት', choice: 1 });
      expect(picked.json().titleSlide.anaphora).toBe('ዘሐዋርያት');
      expect(picked.headers.etag).not.toBe(first.headers.etag);

      // Order and explicit defaults don't split the cache.
      expect((await get('&readings=kidaseType:1,gospel:1')).headers.etag).toBe(picked.headers.etag);
      expect((await get('&readings=gospel:0')).headers.etag).toBe(first.headers.etag);

      expect((await get('&readings=gospel')).statusCode).toBe(400);
      expect((await get('&readings=gospel:x')).statusCode).toBe(400);
    } finally {
      await g.updateOne({ _id: 'g1' as never }, { $set: { wengel: 'ሉቃስ ም 12 ቁ 26-32', kidaseType: 'ዘዮሐንስ አፈወርቅ' } });
      await bumpContentVersion(db);
    }
  });

  it('GET /readings returns the day with stripped verse numbers and English references', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/readings?date=2026-10-23' });
    expect(res.statusCode).toBe(200);
    const day = res.json();
    expect(day.date).toMatchObject({ gregorian: '2026-10-23', ethiopian: '2019-02-13', dayOfWeek: 'Fri', isFastingDay: true, season: 'tsige' });
    expect(day.day).toMatchObject({ kind: 'ordinary', title: null, anaphora: 'ዘዮሐንስ አፈወርቅ', evangelist: 'ሉቃስ' });
    expect(day.readings.map((r: { key: string }) => r.key)).toEqual(['pauline', 'apostle', 'acts', 'misbak', 'gospel']);
    expect(day.readings[4].ref).toEqual({ raw: 'ሉቃስ ም 12 ቁ 26-32', en: 'Luke 12:26-32' });
    expect(day.readings[4].verses[0]).toEqual({ n: '26', text: { am: 'እንግዲህ ትንሹን ነገር', en: 'If ye then be not able' } });
    expect(day.readings[3].verses[0].text.gz).toContain('\n');
    expect(day.readings[0]).toMatchObject({ ref: { en: '2 Corinthians 9:1-10' }, verses: [] });
    expect(day.holidays.timket).toBe('2027-01-19');
    expect(res.headers.etag).toBeTruthy();

    const notModified = await app.inject({ method: 'GET', url: '/api/v1/readings?date=2026-10-23', headers: { 'if-none-match': res.headers.etag as string } });
    expect(notModified.statusCode).toBe(304);
  });

  it('GET /readings resolves a feast and ፍም from the last verse', async () => {
    const day = (await app.inject({ method: 'GET', url: '/api/v1/readings?date=2027-01-19' })).json();
    expect(day.day).toMatchObject({ kind: 'feast', title: 'ጥምቀት' });
    expect(day.readings[4].ref.en).toBe('Luke 3:21-38');
    expect(day.readings[0].ref).toBeNull();
  });

  it('GET /readings serves a range and rejects bad input', async () => {
    const range = await app.inject({ method: 'GET', url: '/api/v1/readings?from=2026-10-23&to=2026-10-25' });
    expect(range.statusCode).toBe(200);
    expect(range.json().days.map((d: { date: { gregorian: string } }) => d.date.gregorian)).toEqual(['2026-10-23', '2026-10-24', '2026-10-25']);
    expect((await app.inject({ method: 'GET', url: '/api/v1/readings?date=2026-13-01' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/v1/readings?from=2026-10-25&to=2026-10-23' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/v1/readings?from=2026-01-01&to=2027-02-05' })).statusCode).toBe(400);
  });

  it('GET /languages lists reading languages in their own script', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/languages' });
    expect(res.statusCode).toBe(200);
    expect(res.json().languages).toEqual([{ code: 'am', slot: 'Lang2', name: 'አማርኛ' }]);
  });

  it('returns 404 for an unknown presentation', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/presentations/nope/render' });
    expect(res.statusCode).toBe(404);
  });

  it('serves the OpenAPI spec and the Scalar reference UI', async () => {
    const spec = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(spec.statusCode).toBe(200);
    const doc = spec.json();
    expect(doc.openapi).toBeTruthy();
    expect(doc.paths['/api/v1/presentations/{id}/render']).toBeTruthy();

    const ref = await app.inject({ method: 'GET', url: '/docs/' });
    expect(ref.statusCode).toBe(200);
    expect(String(ref.headers['content-type'])).toContain('text/html');
  });
});
