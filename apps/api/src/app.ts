import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import compress from '@fastify/compress';
import rateLimit from '@fastify/rate-limit';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import { brotliDecompress } from 'node:zlib';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import scalarApiReference from '@scalar/fastify-api-reference';
import { Db } from 'mongodb';
import type { Repositories, Presentation, LangSlot } from '@kidase/shared';
import { RenderService, ReadingsService, MahletService, serviceOf, MAHLET_HEADING_TEMPLATE, MAHLET_RECITED_TEMPLATE, parseIsoDate, getOrderedLanguages, LANG_SLOTS, COUNTRIES, type Country, type RenderResult } from '@kidase/shared';
import { getContentState, bumpContentVersion } from './contentVersion';
import { RenderCache } from './renderCache';
import { cachedRepositories } from './cachedRepos';
import { createBackup, BackupData } from './backup';
import { importKidaseBackup } from './importer/kidaseImporter';
import { registerChurchRoutes } from './church';
import { applySiteSettings, getSiteSettings, saveSiteSettings, siteSettingsChangeSchema, type SiteSettingsChange } from './siteSettings';
import type { SendEmail } from './email';

class RenderFailed extends Error {}

export interface BuildAppOptions {
  repos: Repositories;
  db: Db;
  renderMaxAge?: number;
  /** How long (ms) the content version is remembered between database checks; 0 checks on every request. */
  versionTtl?: number;
  /** Names the release, the same in every pod, so they agree on ETags and slide addresses. Defaults to the start time. */
  buildId?: string;
  rateLimitMax?: number;
  adminEmail?: string;
  adminPassword?: string;
  jwtSecret?: string;
  siteUrl?: string;
  sendEmail?: SendEmail;
  appVersion?: string;
}

/** Viewer language codes for the picker badges, by slot. Other slots use the language name. */
const LANG_CODE: Partial<Record<LangSlot, string>> = {
  Lang1: 'geez',
  Lang2: 'amharic',
  Lang3: 'tigrinya',
  Lang4: 'english',
};

function langCodes(p: Presentation): string[] {
  return LANG_SLOTS.filter(s => p.languageMap[s]).map(s => LANG_CODE[s] ?? p.languageMap[s]!.toLowerCase());
}

const decompress = promisify(brotliDecompress);

const langSlug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');

/**
 * Trims a render to the slide text of the wanted languages, each given as a slot or a name
 * ("Lang3" or "tigrinya"). "default", or nothing recognised, means the presentation's own selection,
 * as far as its templates have rows to show it.
 * Titles, footers and the language list stay whole: slide sizing reads the first two whatever
 * is shown, and viewers pick from the full list.
 */
export function withLanguages<T extends Pick<RenderResult, 'languages' | 'slides' | 'templates'>>(result: T, wanted: string): T & { includedSlots: LangSlot[] } {
  const names = wanted.split(',');
  const asked = result.languages.filter(l => names.includes(l.slot) || names.includes(langSlug(l.name)));
  const capacity = Math.max(0, ...Object.values(result.templates).map(def => def.languages.length));
  const includedSlots = (asked.length ? asked : result.languages.filter(l => l.enabled).slice(0, capacity)).map(l => l.slot);
  const slides = result.slides.map(s => ({
    ...s,
    block: Object.fromEntries(includedSlots.filter(slot => s.block[slot] !== undefined).map(slot => [slot, s.block[slot]])),
  }));
  return { ...result, slides, includedSlots };
}

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  // bodyLimit raised so /admin/restore can accept a full .kidase backup (about 4 MB per language of verse text).
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024 * 1024, trustProxy: true });
  const repoCache = cachedRepositories(opts.repos);
  const renderService = new RenderService(repoCache.repos);
  const readingsService = new ReadingsService(repoCache.repos);
  const mahletService = new MahletService(repoCache.repos);
  const cache = new RenderCache();
  // Part of every render ETag so a new build invalidates what browsers kept under stale-while-revalidate.
  const build = opts.buildId || Date.now().toString(36);
  const maxAge = opts.renderMaxAge ?? 60;
  let known: { state: ReturnType<typeof getContentState>; until: number } | undefined;
  /** Spares the database a read per request. Another process's publish shows after at most versionTtl, our own at once. */
  function contentState(): ReturnType<typeof getContentState> {
    if (known && Date.now() < known.until) return known.state;
    const entry = { state: getContentState(opts.db), until: Date.now() + (opts.versionTtl ?? 0) };
    known = entry;
    entry.state.catch(() => { if (known === entry) known = undefined; });
    return entry.state;
  }
  const contentVersion = async () => (await contentState()).version;
  /** The version a page asks for can be ahead of ours when another pod has just published; then the database is read again. */
  async function contentVersionFor(asked: string | undefined): Promise<number> {
    const version = await contentVersion();
    if (!asked || !(parseInt(asked, 10) > version)) return version;
    known = undefined;
    return contentVersion();
  }
  async function raiseContentVersion(restoring = false): Promise<number> {
    const version = await bumpContentVersion(opts.db, restoring);
    known = undefined;
    return version;
  }
  const adminEmail = opts.adminEmail ?? 'admin@church.org';
  const adminPassword = opts.adminPassword ?? 'changeme';
  const appVersion = opts.appVersion ?? '1.0.3';

  // Native apps send no Origin header, so this only restricts browsers to our own pages (and the local dev servers).
  await app.register(cors, { origin: ['https://kidase.org', 'https://kidase.online', /^http:\/\/localhost(:\d+)?$/] });
  // CSP is off because the Scalar docs page at /docs inlines its scripts.
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(compress, { global: true });
  await app.register(rateLimit, {
    max: opts.rateLimitMax ?? 120,
    timeWindow: '1 minute',
    // Behind the Cloudflare proxy the socket peer is an edge node shared by many users; CF-Connecting-IP is the client.
    // Trusting it is safe only while the Hetzner firewall admits 80/443 from Cloudflare ranges alone.
    keyGenerator: req => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip,
  });
  const jwtSecret = opts.jwtSecret ?? 'dev-insecure-secret-change-me';
  await app.register(jwt, { secret: jwtSecret });

  // OpenAPI document (generated from route schemas) + Scalar reference/testing UI.
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Kidase Presentation API',
        version: '1.0.3',
        description: 'Public read API for the Kidase web viewer. Render output is deterministic per (presentation, date, mehella) and HTTP-cacheable.',
      },
      tags: [
        { name: 'public', description: 'Public viewer endpoints' },
        { name: 'church', description: 'Church accounts and profiles (JWT bearer)' },
        { name: 'admin', description: 'Auth-protected admin endpoints (JWT bearer)' },
      ],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    },
  });
  await app.register(scalarApiReference, { routePrefix: '/docs' });
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  function cacheHeaders(reply: FastifyReply, etag: string): void {
    reply.header('ETag', etag);
    reply.header('Cache-Control', `public, max-age=${maxAge}, stale-while-revalidate=86400`);
  }
  /** For an address that names the version it shows: its content never changes, so browsers and the CDN keep it. */
  function foreverHeaders(reply: FastifyReply, etag: string): void {
    reply.header('ETag', etag);
    reply.header('Cache-Control', 'public, max-age=2592000, immutable');
  }
  /** For an address that names another version than the one sent, and for anything read during a restore: nobody may keep it. */
  function noStoreHeaders(reply: FastifyReply, etag: string): void {
    reply.header('ETag', etag);
    reply.header('Cache-Control', 'no-store');
  }
  /** Readings change only with a content edit; let the CDN hold them for an hour so spikes never reach the pod. */
  function cdnCacheHeaders(reply: FastifyReply, etag: string): void {
    reply.header('ETag', etag);
    reply.header('Cache-Control', `public, max-age=${maxAge}, s-maxage=3600, stale-while-revalidate=86400`);
  }

  /** Serves JSON under an ETag made of its key, from the in-process cache when warm. */
  async function sendCached(req: FastifyRequest, reply: FastifyReply, key: string, produce: () => Promise<unknown>, headers = cacheHeaders) {
    if ((await contentState()).restoring) headers = noStoreHeaders;
    const etag = `"${key}"`;
    // Cloudflare marks the tag weak (W/) when it compresses a response itself; it still names the same content.
    if (req.headers['if-none-match']?.replace(/^W\//, '') === etag) {
      headers(reply, etag);
      return reply.code(304).send();
    }
    const body = await cache.getOrCreate(key, async () => JSON.stringify(await produce()));
    headers(reply, etag);
    reply.header('content-type', 'application/json; charset=utf-8').header('vary', [reply.getHeader('vary'), 'accept-encoding'].filter(Boolean).join(', '));
    if (/\bbr\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(String(req.headers['accept-encoding'] ?? ''))) return reply.header('content-encoding', 'br').send(body);
    return reply.send((await decompress(body)).toString()); // the compress plugin takes it from here
  }

  app.get('/api/v1/health', { schema: { tags: ['public'], summary: 'Health check' } }, async () => ({ ok: true }));

  /** Primary first (then active), so the viewer's default matches desktop bootstrap. */
  async function catalog(repos: Repositories): Promise<Presentation[]> {
    const rank = (p: Presentation) => (p.isPrimary ? 2 : 0) + (p.isActive ? 1 : 0);
    return [...await repos.presentation.getAll()].sort((a, b) => rank(b) - rank(a));
  }

  // Picker catalog: every presentation in the store, less the services the admin has hidden.
  app.get<{ Querystring: { v?: string } }>('/api/v1/presentations', {
    schema: {
      tags: ['public'], summary: 'List the presentation catalog for the picker',
      querystring: { type: 'object', properties: { v: { type: 'string', maxLength: 60, description: 'A content version the caller has just made; the answer is at least that new' } } },
    },
  }, async (req, reply) => {
    const cv = await contentVersionFor(req.query.v);
    const repos = repoCache.atVersion(cv);
    // Viewers put this in the address of the slides (`v`). Not announced during a restore, so nothing incomplete gets an address.
    if (!(await contentState()).restoring) reply.header('x-content-version', `${cv}.${build}`);
    return sendCached(req, reply, `${cv}.${build}:plist`, async () => {
      const { showKidan, showMahlet } = await getSiteSettings(opts.db);
      const shown = { kidase: true, kidan: showKidan, mahlet: showMahlet };
      const all = (await catalog(repos)).filter(p => shown[serviceOf(p.type)]);
      return Promise.all(all.map(async p => ({
        id: p.id,
        name: p.name,
        type: p.type,
        slideCount: await repos.slide.count(p.id),
        langs: langCodes(p),
        languages: getOrderedLanguages(p.languageSettings, p.languageMap),
      })));
    });
  });

  // Viewer config meta for one presentation.
  app.get<{ Params: { id: string } }>('/api/v1/presentations/:id', {
    schema: {
      tags: ['public'],
      summary: 'Viewer config meta for one presentation',
      params: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
  }, async (req, reply) => {
    const cv = await contentVersion();
    const repos = repoCache.atVersion(cv);
    const etag = `"pmeta:${cv}:${req.params.id}"`;
    if (req.headers['if-none-match']?.replace(/^W\//, '') === etag) {
      cacheHeaders(reply, etag);
      return reply.code(304).send();
    }
    const p = await repos.presentation.getById(req.params.id);
    if (!p) {
      return reply.code(404).send({ error: 'Presentation not found' });
    }
    cacheHeaders(reply, etag);
    return {
      id: p.id,
      name: p.name,
      type: p.type,
      templateId: p.templateId,
      langs: langCodes(p),
      languages: getOrderedLanguages(p.languageSettings, p.languageMap),
      defaultConfig: { isMehella: false },
    };
  });

  // The heavy, deterministic, cacheable render.
  app.get<{ Params: { id: string }; Querystring: { date?: string; mehella?: string; country?: Country; readings?: string; line?: string; limit?: number; langs?: string; names?: 'keep'; extraNames?: 'keep'; v?: string } }>(
    '/api/v1/presentations/:id/render',
    {
      schema: {
        tags: ['public'],
        summary: 'Render a presentation for a date (deterministic, cacheable)',
        params: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        querystring: {
          type: 'object',
          properties: {
            date: { type: 'string', description: 'Service date, YYYY-MM-DD (defaults to today)' },
            mehella: { type: 'string', description: '"1"/"true" for the Mehella variant', enum: ['0', '1', 'true', 'false'] },
            country: { type: 'string', description: 'Patriarch and country placeholders for this country; parish placeholders left blank', enum: COUNTRIES },
            readings: { type: 'string', description: 'Chosen alternative for readings that list more than one, e.g. "gospel:1,misbak:1" (0-based; default 0)', pattern: '^([A-Za-z]+:\\d{1,2}(,[A-Za-z]+:\\d{1,2})*)?$' },
            line: { type: 'string', maxLength: 40, description: 'lineId of another gitsawe line matching the date (see `lines` in the response); defaults to the highest-priority one' },
            limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Return only the first N slides (everything else is complete); totalSlides gives the full count' },
            names: { type: 'string', enum: ['keep'], description: 'Leave @CHURCH_NAME, @ARCHBISHOP_NAME and @PATRIARCH_NAME in the text for the viewer to fill, so every church shares one cached render' },
            extraNames: { type: 'string', enum: ['keep'], description: 'Leave @COUNTRY_NAME and @HEAD_NAME in the text too. Separate from `names`, whose older callers do not fill them' },
            v: { type: 'string', maxLength: 60, description: 'The `x-content-version` header of the presentation list. While it is current and `date` is given, the answer may be cached for good' },
            langs: { type: 'string', maxLength: 300, description: 'Send slide text only for these languages, by slot or name, e.g. "Lang1,Lang3" or "geez,tigrinya"; "default" for the presentation\'s own selection. Omit for every language. `includedSlots` in the response lists what was sent.' },
          },
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      // Named even when it is today, or the cached answer would still be served tomorrow.
      const date = req.query.date ?? new Date().toISOString().slice(0, 10);
      const mehella = req.query.mehella === '1' || req.query.mehella === 'true';
      const country = req.query.country;
      const line = req.query.line || undefined;
      const keepNames = req.query.names === 'keep';
      const keepExtras = req.query.extraNames === 'keep';
      // Sorted and without zeros (the default), so equivalent choices share a cache entry.
      const readingChoice = Object.fromEntries((req.query.readings ?? '').split(',').filter(Boolean)
        .map(p => p.split(':')).filter(([, n]) => Number(n) > 0).map(([k, n]) => [k, Number(n)]).sort(([a], [b]) => String(a).localeCompare(String(b))));
      const readingsKey = Object.entries(readingChoice).map(([k, n]) => `${k}${n}`).join('.');
      const { v } = req.query;
      const cv = await contentVersionFor(v);
      repoCache.atVersion(cv);
      const headers = !v ? cacheHeaders : v === `${cv}.${build}` && req.query.date ? foreverHeaders : noStoreHeaders;
      const fullKey = `${cv}.${build}:${id}:${date}:${mehella ? 1 : 0}:${country ?? ''}:${readingsKey}:${encodeURIComponent(line ?? '')}${keepNames ? ':n' : ''}${keepExtras ? ':x' : ''}`;
      const limit = req.query.limit;
      const langs = req.query.langs;
      const key = fullKey + (langs ? `:g${encodeURIComponent(langs)}` : '') + (limit ? `:l${limit}` : '');

      const renderFull = async () => {
        let result = await renderService.render({ presentationId: id, date, isMehella: mehella, country, readingChoice, line, keepNames, keepExtras })
          .catch(() => { throw new RenderFailed(); });
        result = applySiteSettings(result, await getSiteSettings(opts.db), await repoCache.repos.template.getAll());
        return { ...result, totalSlides: result.slides.length, dataVersion: String(cv) };
      };
      // A limited or language-trimmed response is cut from the full one, so they all share a single render.
      const cutFromFull = async () => {
        const full = await cache.getOrCreate(fullKey, async () => JSON.stringify(await renderFull()));
        let parsed = JSON.parse((await decompress(full)).toString());
        if (limit) parsed = { ...parsed, slides: parsed.slides.slice(0, limit) };
        return langs ? withLanguages(parsed, langs) : parsed;
      };
      try {
        return await sendCached(req, reply, key, limit || langs ? cutFromFull : renderFull, headers);
      } catch (e) {
        if (e instanceof RenderFailed) return reply.code(404).header('Cache-Control', 'no-store').send({ error: 'Presentation not found' });
        throw e;
      }
    },
  );

  // ---- Lectionary readings for the mobile app ----
  const MAX_RANGE_DAYS = 400;
  const dateDesc = { type: 'string', description: 'YYYY-MM-DD' } as const;

  app.get<{ Querystring: { date?: string; from?: string; to?: string } }>('/api/v1/readings', {
    schema: {
      tags: ['public'],
      summary: 'The five Gitsawe readings with verse text for one date, or { days } for a range',
      querystring: {
        type: 'object',
        properties: {
          date: { ...dateDesc, description: 'One day, YYYY-MM-DD (defaults to today when no range is given)' },
          from: { ...dateDesc, description: 'Range start, with `to`; at most 400 days' },
          to: dateDesc,
        },
      },
    },
  }, async (req, reply) => {
    const { from, to } = req.query;
    const cv = await contentVersion();
    repoCache.atVersion(cv);
    if (from || to) {
      const start = from ? parseIsoDate(from) : null;
      const end = to ? parseIsoDate(to) : null;
      if (!start || !end || end < start) return reply.code(400).send({ error: 'from and to must be valid YYYY-MM-DD dates, from first' });
      if ((end.getTime() - start.getTime()) / 86_400_000 >= MAX_RANGE_DAYS) return reply.code(400).send({ error: `Range longer than ${MAX_RANGE_DAYS} days` });
      return sendCached(req, reply, `${cv}.${build}:readings:${from}..${to}`, async () => ({ days: await readingsService.getRange(from!, to!) }), cdnCacheHeaders);
    }
    const date = req.query.date ?? new Date().toISOString().slice(0, 10);
    if (!parseIsoDate(date)) return reply.code(400).send({ error: 'date must be YYYY-MM-DD' });
    return sendCached(req, reply, `${cv}.${build}:readings:${date}`, () => readingsService.getDay(date), cdnCacheHeaders);
  });

  // The days of one Ethiopian year that have a Mahlet, with the presentation for each. kenat fails from 2062 on, hence the maximum.
  app.get<{ Querystring: { year: number } }>('/api/v1/mahlet', {
    schema: {
      tags: ['public'], summary: 'Days with a Mahlet in an Ethiopian year',
      querystring: { type: 'object', required: ['year'], properties: { year: { type: 'integer', minimum: 1900, maximum: 2060, description: 'Ethiopian year, e.g. 2019' } } },
    },
  }, async (req, reply) => {
    const { year } = req.query;
    const cv = await contentVersion();
    repoCache.atVersion(cv);
    return sendCached(req, reply, `${cv}.${build}:mahlet:${year}`, async () =>
      ({ days: (await getSiteSettings(opts.db)).showMahlet ? await mahletService.getYear(year) : [] }));
  });

  app.get('/api/v1/languages', {
    schema: { tags: ['public'], summary: 'Languages that carry verse text, each named in its own script' },
  }, async (req, reply) => {
    const cv = await contentVersion();
    repoCache.atVersion(cv);
    return sendCached(req, reply, `${cv}.${build}:languages`, async () => ({ languages: await readingsService.getLanguages() }), cdnCacheHeaders);
  });

  // ---- Admin (JWT-protected) ----
  const ADMIN_DAYS = 30;
  /** In every admin token, so changing ADMIN_PASSWORD ends the open admin sessions. Keyed, so the token gives nothing away about the password. */
  const adminVersion = createHmac('sha256', jwtSecret).update(adminPassword).digest('base64url').slice(0, 16);
  async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    // Church sessions are signed with the same secret, so a valid token alone is not enough.
    const claims = await req.jwtVerify<{ role?: string; v?: string }>().catch(() => null);
    if (claims?.role !== 'admin' || claims.v !== adminVersion) return reply.code(401).send({ error: 'Unauthorized' });
  }

  const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

  /** A token when these are the admin's credentials, otherwise null. */
  const adminLogin = (email: string, password: string): string | null =>
    safeEqual(email, adminEmail) && safeEqual(password, adminPassword) ? app.jwt.sign({ sub: email, role: 'admin', v: adminVersion }, { expiresIn: `${ADMIN_DAYS}d` }) : null;

  app.post<{ Body: { email?: string; password?: string } }>('/api/v1/admin/login', {
    // The only credential-guessing surface: a much tighter bucket than the public routes.
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      tags: ['admin'], summary: 'Sign in, returns a JWT bearer token',
      body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } },
    },
  }, async (req, reply) => {
    const { email, password } = req.body ?? {};
    const token = adminLogin(email ?? '', password ?? '');
    if (!token) return reply.code(401).send({ error: 'Invalid credentials' });
    return { token, tokenType: 'Bearer', expiresIn: ADMIN_DAYS * 86_400 };
  });

  app.get('/api/v1/admin/backup', {
    preHandler: requireAdmin,
    schema: { tags: ['admin'], summary: 'Download a full .kidase backup of all collections', security: [{ bearerAuth: [] }] },
  }, async (_req, reply) => {
    const backup = await createBackup(opts.db, appVersion);
    reply.header('content-type', 'application/json; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="kidase-backup-${backup.createdAt.slice(0, 10)}.kidase"`);
    return backup;
  });

  app.get<{ Querystring: { from: string; to: string } }>('/api/v1/admin/line-overlaps', {
    preHandler: requireAdmin,
    schema: {
      tags: ['admin'], summary: 'Dates where more than one gitsawe line matches, with the lines in priority order',
      security: [{ bearerAuth: [] }],
      querystring: { type: 'object', required: ['from', 'to'], properties: { from: dateDesc, to: dateDesc } },
    },
  }, async (req, reply) => {
    const { from, to } = req.query;
    const start = parseIsoDate(from);
    const end = parseIsoDate(to);
    if (!start || !end || end < start) return reply.code(400).send({ error: 'from and to must be valid YYYY-MM-DD dates, from first' });
    if ((end.getTime() - start.getTime()) / 86_400_000 >= MAX_RANGE_DAYS) return reply.code(400).send({ error: `Range longer than ${MAX_RANGE_DAYS} days` });
    repoCache.atVersion(await contentVersion());
    return { days: await readingsService.getLineOverlaps(from, to) };
  });

  app.post<{ Body: BackupData }>('/api/v1/admin/restore', {
    preHandler: requireAdmin,
    schema: {
      tags: ['admin'], summary: 'Restore a .kidase backup (replaces all data)',
      security: [{ bearerAuth: [] }],
      body: { type: 'object', additionalProperties: true },
    },
  }, async (req, reply) => {
    if (!req.body?.data || typeof req.body.data !== 'object') {
      return reply.code(400).send({ error: 'Invalid backup: missing data' });
    }
    // The import clears everything first, so a wrong or cut-off file has to be refused before that.
    const { presentations, slides } = req.body.data as Record<string, unknown>;
    if (![presentations, slides].every(rows => Array.isArray(rows) && rows.length > 0)) {
      return reply.code(400).send({ error: 'This backup has no slides. Nothing was changed.' });
    }
    // The import empties the collections and refills them. Raised before that, and once every pod has
    // noticed, the version keeps the half-filled slides out of all caches; raised again at the end, also of a failed one.
    await raiseContentVersion(true);
    let counts: Record<string, number>;
    let contentVersion: number;
    try {
      await wait(opts.versionTtl ?? 0);
      counts = await importKidaseBackup(opts.db, req.body);
    } finally {
      contentVersion = await raiseContentVersion();
    }
    return { counts, contentVersion };
  });

  /** What the settings page needs to show one service: its own colour and languages before any setting, and a slide to try them on. */
  async function serviceSample(repos: Repositories, service: 'kidase' | 'kidan') {
    const p = (await catalog(repos)).find(x => serviceOf(x.type) === service);
    if (!p) return null;
    const { languages, templates, slides } = await renderService.render({ presentationId: p.id, country: 'et' });
    const slide = fullest(slides.slice(0, 40));
    return {
      languages,
      capacity: capacityOf(templates),
      template: slide ? templates[slide.templateId] : null,
      block: slide?.block ?? null,
    };
  }
  type Slides = RenderResult['slides'];
  const filled = (s: Slides[number]) => Object.values(s.block).filter(Boolean).length;
  const fullest = (slides: Slides) => slides.reduce<Slides[number] | undefined>((best, s) => (!best || filled(s) > filled(best) ? s : best), undefined);
  const capacityOf = (templates: RenderResult['templates']) => Math.max(0, ...Object.values(templates).map(def => def.languages.length));

  /** One sample for all Mahlets, since a single one can lack a part or a language. */
  async function mahletSample(repos: Repositories) {
    const named = (p: Presentation) => LANG_SLOTS.filter(slot => p.languageMap[slot]);
    const decks = (await catalog(repos)).filter(p => serviceOf(p.type) === 'mahlet').sort((a, b) => named(b).length - named(a).length);
    if (!decks.length) return null;
    const allTemplates = await repos.template.getAll();
    const idOf = (name: string) => allTemplates.find(t => t.name === name)?.id;
    const seen = new Set<LangSlot>();
    const languages: RenderResult['languages'] = [];
    const parts: Record<'sung' | 'heading' | 'recited', { template: RenderResult['templates'][string]; block: Slides[number]['block'] } | null> = { sung: null, heading: null, recited: null };
    let capacity = 0;
    for (const p of decks) {
      // Skip a Mahlet that adds no part and no language.
      if (Object.values(parts).every(Boolean) && named(p).every(slot => seen.has(slot))) continue;
      named(p).forEach(slot => seen.add(slot));
      const r = await renderService.render({ presentationId: p.id, country: 'et' });
      languages.push(...r.languages.filter(l => !languages.some(x => x.slot === l.slot)));
      capacity = Math.max(capacity, capacityOf(r.templates));
      const ids = { sung: p.templateId, heading: idOf(MAHLET_HEADING_TEMPLATE), recited: idOf(MAHLET_RECITED_TEMPLATE) };
      for (const key of ['sung', 'heading', 'recited'] as const) {
        const slide = fullest(r.slides.filter(x => x.templateId === ids[key]));
        if (slide) parts[key] ??= { template: r.templates[slide.templateId], block: slide.block };
      }
    }
    const { sung, heading, recited } = parts;
    return { languages, capacity, template: sung?.template ?? null, block: sung?.block ?? null, parts: { heading, recited } };
  }

  app.get('/api/v1/admin/site-settings', {
    preHandler: requireAdmin,
    schema: { tags: ['admin'], summary: 'Website settings, with a sample slide of each service', security: [{ bearerAuth: [] }] },
  }, async () => {
    const repos = repoCache.atVersion(await contentVersion());
    const [settings, kidase, kidan, mahlet] = await Promise.all([getSiteSettings(opts.db), serviceSample(repos, 'kidase'), serviceSample(repos, 'kidan'), mahletSample(repos)]);
    return { settings, samples: { kidase, kidan, mahlet } };
  });

  app.patch<{ Body: SiteSettingsChange }>('/api/v1/admin/site-settings', {
    preHandler: requireAdmin,
    schema: { tags: ['admin'], summary: 'Change website settings; what is left out stays as it is', security: [{ bearerAuth: [] }], body: siteSettingsChangeSchema },
  }, async req => {
    await saveSiteSettings(opts.db, req.body);
    const contentVersion = await raiseContentVersion();
    return { settings: await getSiteSettings(opts.db), contentVersion };
  });

  await app.register(async scope => registerChurchRoutes(scope, {
    db: opts.db, requireAdmin, adminLogin, siteUrl: opts.siteUrl ?? 'http://localhost:5174', sendEmail: opts.sendEmail,
  }));

  return app;
}
