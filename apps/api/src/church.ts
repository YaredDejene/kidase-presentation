import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Collection, Db } from 'mongodb';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { COUNTRIES, LANG_SLOTS, cleanNames, normalizePhone, type ChurchProfile, type LoginNames } from '@kidase/shared';
import type { SendEmail } from './email';

/**
 * Church accounts. They live outside COLLECTIONS on purpose: a .kidase restore replaces every
 * collection listed there, and a .kidase backup must never carry password hashes.
 */
export interface ChurchDoc {
  _id: string;
  email?: string;
  phone?: string;
  username?: string;
  passwordHash: string;
  /** Earlier passwords, newest last. The reset flow refuses them. */
  oldPasswordHashes?: string[];
  /** Raised to end every open session (password change or reset, disable). */
  sessionVersion: number;
  disabled: boolean;
  createdAt: Date;
  lastSeenAt?: Date;
  profile: ChurchProfile;
  /** Open password reset links; only the hash of each token is kept. A new link leaves earlier ones valid, so nobody can cancel another's. */
  resets?: { hash: string; expiresAt: Date }[];
  /** When the last reset email went out. */
  resetMailedAt?: Date;
}

/** One row per church per UTC day. */
interface UsageDoc { _id: string; churchId: string; day: string; firstAt: Date; lastAt: Date; seconds: number }

export const churches = (db: Db): Collection<ChurchDoc> => db.collection<ChurchDoc>('churches');

const usage = (db: Db): Collection<UsageDoc> => db.collection<UsageDoc>('church_usage');

export async function ensureChurchIndexes(db: Db): Promise<void> {
  // Sparse, so accounts without one of the three do not collide with each other.
  await Promise.all([
    ...(['email', 'phone', 'username'] as const).map(k => churches(db).createIndex({ [k]: 1 }, { unique: true, sparse: true })),
    churches(db).createIndex({ 'resets.hash': 1 }, { sparse: true }),
    usage(db).createIndex({ churchId: 1, day: 1 }),
  ]);
}

// ---- Passwords ----
const KEY_LEN = 64;
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, KEY_LEN, (err, key) => (err ? reject(err) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':').map(h => Buffer.from(h, 'hex'));
  return timingSafeEqual(await derive(password, salt), key);
}
/** How many earlier passwords are remembered next to the current one. */
const OLD_PASSWORDS = 4;
const rememberPassword = (hash: string) => ({ oldPasswordHashes: { $each: [hash], $slice: -OLD_PASSWORDS } });
/** Checked when the account does not exist, so the answer takes as long as a wrong password. */
const NO_ACCOUNT_HASH = `${'00'.repeat(16)}:${'00'.repeat(KEY_LEN)}`;

// ---- Login names ----
function loginFilter(raw: string): LoginNames {
  const id = raw.trim().toLowerCase();
  if (id.includes('@')) return { email: id };
  const phone = normalizePhone(id);
  return phone ? { phone } : { username: id };
}

// ---- Schemas ----
const text = (maxLength = 120) => ({ type: 'string', maxLength });
const required = { type: 'string', maxLength: 120, pattern: '\\S' };
const password = { type: 'string', minLength: 8, maxLength: 128 };
const names = { email: text(254), phone: text(30), username: text(30) };
const profileSchema = {
  type: 'object',
  required: ['churchName', 'country', 'city'],
  additionalProperties: false,
  properties: {
    churchName: required, churchNameEn: text(),
    archbishop: text(), archbishopEn: text(),
    patriarch: text(), patriarchEn: text(),
    priest: text(), priestEn: text(),
    country: { type: 'string', pattern: '^[A-Z]{2}$', description: 'Where the church is, ISO 3166 code' },
    city: required, diocese: text(),
    prayerCountry: { type: 'string', enum: COUNTRIES, default: 'et' },
    extraCountry: { type: 'string', pattern: '^[A-Z]{2}$', description: 'One more country named in the prayers, ISO 3166 code' },
    languages: { type: 'array', items: { type: 'string', enum: [...LANG_SLOTS] }, uniqueItems: true, maxItems: LANG_SLOTS.length, default: [] },
  },
} as const;

const trimProfile = (p: ChurchProfile) => Object.fromEntries(
  Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v !== ''),
) as unknown as ChurchProfile;

const publicChurch = (c: ChurchDoc) => ({ id: c._id, email: c.email, phone: c.phone, username: c.username, profile: c.profile });

/** Error code when a write hit one of the unique login names, e.g. "email_taken". */
function takenCode(err: unknown): string {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (e.code !== 11000) throw err;
  return `${Object.keys(e.keyPattern ?? {})[0] ?? 'login'}_taken`;
}

/** Public routes take small bodies only; the app-wide limit is sized for backups. */
const bodyLimit = 32 * 1024;
const limited = (max: number, timeWindow: string) => ({ rateLimit: { max, timeWindow } });

const MINUTE = 60_000;
/** Counted from the last visit, since every visit renews it. Browsers keep no cookie longer. */
const SESSION_DAYS = 400;
const COOKIE = 'kidase_church';
/** Viewers ping every 5 minutes; a longer stretch means the computer slept in between and is not counted. */
const MAX_PING_SECONDS = 6 * 60;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export interface ChurchOptions {
  db: Db;
  requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  /** The web app has one sign-in form, so the church login also accepts the admin. */
  adminLogin: (email: string, password: string) => string | null;
  /** Where reset links lead, without a trailing slash. */
  siteUrl: string;
  /** Unset when no email service is configured. */
  sendEmail?: SendEmail;
}

export async function registerChurchRoutes(app: FastifyInstance, opts: ChurchOptions): Promise<void> {
  const col = churches(opts.db);
  const fail = (reply: FastifyReply, status: number, error: string) => reply.code(status).send({ error });
  const setCookie = (reply: FastifyReply, token: string, days: number) =>
    reply.header('Set-Cookie', `${COOKIE}=${token}; Path=/api/v1/church/session; Max-Age=${days * 86_400}; HttpOnly; Secure; SameSite=Strict`);
  /** Signs a church in. The cookie is a second copy of the token, for browsers that clear the page's own storage (Safari does after a week). */
  const session = (reply: FastifyReply, c: ChurchDoc, current?: string) => {
    const token = current ?? app.jwt.sign({ sub: c._id, role: 'church', v: c.sessionVersion }, { expiresIn: `${SESSION_DAYS}d` });
    setCookie(reply, token, SESSION_DAYS);
    return { token, church: publicChurch(c) };
  };

  type Claims = { sub: string; role: string; v: number; iat: number };
  /** The church these claims belong to, unless its sessions have ended. */
  async function churchOf(claims: Claims | null): Promise<ChurchDoc | null> {
    const church = claims?.role === 'church' ? await col.findOne({ _id: claims.sub }) : null;
    return church && !church.disabled && church.sessionVersion === claims?.v ? church : null;
  }

  /** The signed-in church, or null after answering 401. */
  async function currentChurch(req: FastifyRequest, reply: FastifyReply): Promise<ChurchDoc | null> {
    // Only a bad token means signed out; a database error must stay a 500, or viewers would drop a valid session.
    const church = await churchOf(await req.jwtVerify<Claims>().catch(() => null));
    if (church) return church;
    fail(reply, 401, 'unauthorized');
    return null;
  }

  app.addHook('onSend', async (_req, reply) => { reply.header('Cache-Control', 'no-store'); });

  app.post<{ Body: LoginNames & { password: string; profile: ChurchProfile } }>('/api/v1/church/signup', {
    bodyLimit, config: limited(10, '1 hour'),
    schema: {
      tags: ['church'], summary: 'Create a church profile; email or phone is required, username is optional',
      body: { type: 'object', required: ['password', 'profile'], properties: { ...names, password, profile: profileSchema } },
    },
  }, async (req, reply) => {
    const login = cleanNames(req.body);
    if (typeof login === 'string') return fail(reply, 400, login);
    const church: ChurchDoc = {
      _id: randomUUID(), ...login, passwordHash: await hashPassword(req.body.password),
      sessionVersion: 1, disabled: false, createdAt: new Date(), profile: trimProfile(req.body.profile),
    };
    try { await col.insertOne(church); } catch (e) { return fail(reply, 409, takenCode(e)); }
    return reply.code(201).send(session(reply, church));
  });

  app.post<{ Body: { login: string; password: string } }>('/api/v1/church/login', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: {
      tags: ['church'], summary: 'Sign in with an email, phone or username; the admin gets { admin: token } instead of a church session',
      body: { type: 'object', required: ['login', 'password'], properties: { login: text(254), password: text(128) } },
    },
  }, async (req, reply) => {
    const admin = opts.adminLogin(req.body.login.trim(), req.body.password);
    if (admin) return { admin };
    const church = await col.findOne(loginFilter(req.body.login));
    const ok = await verifyPassword(req.body.password, church?.passwordHash ?? NO_ACCOUNT_HASH);
    if (!church || !ok) return fail(reply, 401, 'bad_credentials');
    if (church.disabled) return fail(reply, 403, 'disabled');
    return session(reply, church);
  });

  const secured = { tags: ['church'], security: [{ bearerAuth: [] }] };

  app.post('/api/v1/church/session', {
    bodyLimit, schema: { ...secured, summary: 'Renew the session, so a church in use stays signed in; without a bearer token the cookie counts, and 204 means neither is there' },
  }, async (req, reply) => {
    const bearer = req.headers.authorization?.replace(/^Bearer /, '');
    const token = bearer ?? new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(req.headers.cookie ?? '')?.[1];
    let claims: Claims | null = null;
    try { claims = token ? app.jwt.verify<Claims>(token) : null; } catch { /* expired or not ours */ }
    const church = await churchOf(claims);
    // A token of today is handed back as it is, so open tabs keep sharing one.
    if (church) return session(reply, church, claims!.iat * 1000 > Date.now() - 24 * 60 * MINUTE ? token : undefined);
    if (bearer) return fail(reply, 401, 'unauthorized');
    return reply.code(204).send();
  });

  app.delete('/api/v1/church/session', { schema: { tags: ['church'], summary: 'Sign out: forget the cookie' } }, async (_req, reply) => {
    setCookie(reply, '', 0);
    return reply.code(204).send();
  });

  app.get('/api/v1/church/me', { schema: { ...secured, summary: 'The signed-in church' } }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    return church ? publicChurch(church) : reply;
  });

  app.put<{ Body: ChurchProfile }>('/api/v1/church/profile', {
    bodyLimit, schema: { ...secured, summary: 'Replace the church profile', body: profileSchema },
  }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    if (!church) return reply;
    const profile = trimProfile(req.body);
    await col.updateOne({ _id: church._id }, { $set: { profile } });
    return publicChurch({ ...church, profile });
  });

  app.put<{ Body: LoginNames & { currentPassword: string; newPassword?: string } }>('/api/v1/church/account', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: {
      ...secured, summary: 'Replace the login names and optionally the password; a new password ends all other sessions',
      body: { type: 'object', required: ['currentPassword'], properties: { ...names, currentPassword: text(128), newPassword: password } },
    },
  }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    if (!church) return reply;
    if (!await verifyPassword(req.body.currentPassword, church.passwordHash)) return fail(reply, 403, 'wrong_password');
    const login = cleanNames(req.body);
    if (typeof login === 'string') return fail(reply, 400, login);
    const { newPassword } = req.body;
    const removed = (['email', 'phone', 'username'] as const).filter(k => !login[k]);
    try {
      const updated = await col.findOneAndUpdate({ _id: church._id, sessionVersion: church.sessionVersion }, {
        $set: { ...login, ...(newPassword && { passwordHash: await hashPassword(newPassword) }) },
        $inc: { sessionVersion: newPassword ? 1 : 0 },
        ...(newPassword && { $push: rememberPassword(church.passwordHash) }),
        // An open reset link may sit in the mailbox that was just replaced.
        $unset: Object.fromEntries([...removed, 'resets', 'resetMailedAt'].map(k => [k, ''])),
      }, { returnDocument: 'after' });
      return updated ? session(reply, updated) : fail(reply, 401, 'unauthorized');
    } catch (e) { return fail(reply, 409, takenCode(e)); }
  });

  app.post<{ Body: { password: string } }>('/api/v1/church/delete', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: { ...secured, summary: 'Delete the account and everything stored about it', body: { type: 'object', required: ['password'], properties: { password: text(128) } } },
  }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    if (!church) return reply;
    if (!await verifyPassword(req.body.password, church.passwordHash)) return fail(reply, 403, 'wrong_password');
    await removeChurch(church._id);
    return { deleted: true };
  });

  // ---- Forgotten password ----
  async function createResetLink(churchId: string, validFor: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    await col.updateOne({ _id: churchId }, { $pull: { resets: { expiresAt: { $lte: now } } } });
    await col.updateOne({ _id: churchId }, { $push: { resets: { hash: sha256(token), expiresAt: new Date(now.getTime() + validFor) } } });
    // In the fragment, so the token never reaches a server log.
    return `${opts.siteUrl}/#reset=${token}`;
  }

  app.post<{ Body: { email: string } }>('/api/v1/church/forgot', {
    bodyLimit, config: limited(5, '15 minutes'),
    schema: {
      tags: ['church'], summary: 'Email a password reset link; answers the same whether or not the account exists',
      body: { type: 'object', required: ['email'], properties: { email: text(254) } },
    },
  }, async (req, reply) => {
    const { sendEmail } = opts;
    if (!sendEmail) return fail(reply, 503, 'email_unavailable');
    // Not awaited: the time a real email takes would give the account away.
    void (async () => {
      // One email per account every 5 minutes, whoever asks.
      const church = await col.findOneAndUpdate(
        { email: req.body.email.trim().toLowerCase(), disabled: false, $or: [{ resetMailedAt: { $exists: false } }, { resetMailedAt: { $lte: new Date(Date.now() - 5 * MINUTE) } }] },
        { $set: { resetMailedAt: new Date() } },
      );
      if (!church?.email) return;
      const link = await createResetLink(church._id, 60 * MINUTE);
      await sendEmail(church.email, 'Reset your Kidase password | የይለፍ ቃልዎን ይቀይሩ', [
        'Open this link to choose a new password. It works once, for 1 hour.',
        'አዲስ የይለፍ ቃል ለመምረጥ ይህን አገናኝ ይክፈቱ። ለ1 ሰዓት፣ አንድ ጊዜ ብቻ ይሠራል።',
        link,
        'If you did not ask for this, you can ignore this email.',
        'ይህን ካልጠየቁ ኢሜይሉን ችላ ይበሉት።',
      ].join('\n\n')).catch(async e => {
        // Nothing went out, so let the next request try again.
        await col.updateOne({ _id: church._id }, { $unset: { resetMailedAt: '' } });
        throw e;
      });
    })().catch(e => console.error('Password reset email failed:', (e as Error).message));
    return { ok: true };
  });

  app.post<{ Body: { token: string; password: string } }>('/api/v1/church/reset', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: {
      tags: ['church'], summary: 'Choose a new password with a reset link, not one used before; ends every open session',
      body: { type: 'object', required: ['token', 'password'], properties: { token: text(100), password } },
    },
  }, async (req, reply) => {
    const byLink = { resets: { $elemMatch: { hash: sha256(req.body.token), expiresAt: { $gt: new Date() } } }, disabled: false };
    const before = await col.findOne(byLink);
    if (!before) return fail(reply, 400, 'invalid_link');
    const used = await Promise.all([before.passwordHash, ...before.oldPasswordHashes ?? []].map(h => verifyPassword(req.body.password, h)));
    // The link stays valid, so another password can be tried right away.
    if (used.includes(true)) return fail(reply, 400, 'password_used');
    const church = await col.findOneAndUpdate(byLink, {
      $set: { passwordHash: await hashPassword(req.body.password) }, $inc: { sessionVersion: 1 },
      $push: rememberPassword(before.passwordHash), $unset: { resets: '', resetMailedAt: '' },
    }, { returnDocument: 'after' });
    return church ? session(reply, church) : fail(reply, 400, 'invalid_link');
  });

  // ---- Usage ----
  app.post<{ Body: { seconds: number } }>('/api/v1/church/ping', {
    bodyLimit,
    schema: {
      ...secured, summary: 'Report how long the app was on screen since the last ping',
      body: { type: 'object', required: ['seconds'], properties: { seconds: { type: 'number', minimum: 0 } } },
    },
  }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    if (!church) return reply;
    const now = new Date();
    // Swapping lastSeenAt in one step hands each stretch of time to one ping, so two open tabs do not count double,
    // and nobody can report more time than has passed.
    const before = await col.findOneAndUpdate({ _id: church._id }, { $set: { lastSeenAt: now } }, { returnDocument: 'before' });
    if (!before) return fail(reply, 401, 'unauthorized');
    const passed = before.lastSeenAt ? Math.max(0, (now.getTime() - before.lastSeenAt.getTime()) / 1000) : 0;
    const seconds = req.body.seconds <= MAX_PING_SECONDS ? Math.min(req.body.seconds, passed) : 0;
    const day = isoDay(now);
    await usage(opts.db).updateOne(
      { _id: `${church._id}:${day}` },
      { $setOnInsert: { churchId: church._id, day, firstAt: now }, $set: { lastAt: now }, $inc: { seconds } },
      { upsert: true },
    );
    // Deleted while this was running: leave nothing behind.
    if (!await col.findOne({ _id: church._id })) await usage(opts.db).deleteMany({ churchId: church._id });
    return { ok: true };
  });

  async function removeChurch(id: string): Promise<boolean> {
    // Usage first, so a failure halfway leaves an account that can be deleted again; then once more for a ping in between.
    await usage(opts.db).deleteMany({ churchId: id });
    const { deletedCount } = await col.deleteOne({ _id: id });
    await usage(opts.db).deleteMany({ churchId: id });
    return deletedCount > 0;
  }

  // ---- Admin ----
  const adminRoute = { tags: ['admin'], security: [{ bearerAuth: [] }] };
  const preHandler = opts.requireAdmin;
  type ById = { Params: { id: string } };

  app.get('/api/v1/admin/churches', { preHandler, schema: { ...adminRoute, summary: 'Every church with its use of the app in the last 30 days' } }, async () => {
    const since = isoDay(new Date(Date.now() - 29 * 24 * 60 * MINUTE));
    const [all, used] = await Promise.all([
      col.find().sort({ lastSeenAt: -1, createdAt: -1 }).toArray(),
      usage(opts.db).aggregate<{ _id: string; days: number; seconds: number }>([
        { $match: { day: { $gte: since } } },
        { $group: { _id: '$churchId', days: { $sum: 1 }, seconds: { $sum: '$seconds' } } },
      ]).toArray(),
    ]);
    const byId = new Map(used.map(u => [u._id, u]));
    return {
      churches: all.map(c => ({
        ...publicChurch(c), disabled: c.disabled, createdAt: c.createdAt, lastSeenAt: c.lastSeenAt,
        days30: byId.get(c._id)?.days ?? 0, minutes30: Math.round((byId.get(c._id)?.seconds ?? 0) / 60),
      })),
    };
  });

  app.put<ById & { Body: { disabled: boolean } }>('/api/v1/admin/churches/:id/disabled', {
    preHandler, bodyLimit,
    schema: { ...adminRoute, summary: 'Disable a church (ends its sessions) or enable it again', body: { type: 'object', required: ['disabled'], properties: { disabled: { type: 'boolean' } } } },
  }, async (req, reply) => {
    const { disabled } = req.body;
    const res = await col.updateOne({ _id: req.params.id }, { $set: { disabled }, $inc: { sessionVersion: 1 }, $unset: { resets: '', resetMailedAt: '' } });
    return res.matchedCount ? { disabled } : fail(reply, 404, 'not_found');
  });

  app.post<ById>('/api/v1/admin/churches/:id/reset-link', {
    preHandler, bodyLimit, schema: { ...adminRoute, summary: 'A reset link to pass on by hand, for accounts without email; works once, for 24 hours' },
  }, async (req, reply) => {
    if (!await col.findOne({ _id: req.params.id })) return fail(reply, 404, 'not_found');
    return { link: await createResetLink(req.params.id, 24 * 60 * MINUTE) };
  });

  app.delete<ById>('/api/v1/admin/churches/:id', { preHandler, schema: { ...adminRoute, summary: 'Delete a church and its usage' } }, async (req, reply) =>
    (await removeChurch(req.params.id)) ? { deleted: true } : fail(reply, 404, 'not_found'));
}
