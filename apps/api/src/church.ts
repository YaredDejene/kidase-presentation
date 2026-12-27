import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Collection, Db } from 'mongodb';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { COUNTRIES, LANG_SLOTS, type ChurchProfile } from '@kidase/shared';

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
  /** Raised to end every open session (password change or reset, disable). */
  sessionVersion: number;
  disabled: boolean;
  createdAt: Date;
  profile: ChurchProfile;
}

export const churches = (db: Db): Collection<ChurchDoc> => db.collection<ChurchDoc>('churches');

export async function ensureChurchIndexes(db: Db): Promise<void> {
  // Sparse, so accounts without one of the three do not collide with each other.
  await Promise.all((['email', 'phone', 'username'] as const).map(k => churches(db).createIndex({ [k]: 1 }, { unique: true, sparse: true })));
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
/** Checked when the account does not exist, so the answer takes as long as a wrong password. */
const NO_ACCOUNT_HASH = `${'00'.repeat(16)}:${'00'.repeat(KEY_LEN)}`;

// ---- Login names ----
interface LoginNames { email?: string; phone?: string; username?: string }

/** "+46 70-123 45 67" and "0046701234567" both become "+46701234567"; null when it is no international number. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** The cleaned names, or the error code of the first bad one. A username can never look like an email or a phone. */
function cleanNames(raw: LoginNames): LoginNames | string {
  const out: LoginNames = {};
  const email = raw.email?.trim().toLowerCase();
  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid_email';
    out.email = email;
  }
  if (raw.phone?.trim()) {
    const phone = normalizePhone(raw.phone);
    if (!phone) return 'invalid_phone';
    out.phone = phone;
  }
  const username = raw.username?.trim().toLowerCase();
  if (username) {
    if (!/^[a-z][a-z0-9._-]{2,29}$/.test(username)) return 'invalid_username';
    out.username = username;
  }
  return out.email || out.phone ? out : 'contact_required';
}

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
    country: { type: 'string', pattern: '^[A-Z]{2}$', description: 'Where the church is, ISO 3166 code' },
    city: required, diocese: text(),
    prayerCountry: { type: 'string', enum: COUNTRIES, default: 'et' },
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

export interface ChurchOptions { db: Db }

export async function registerChurchRoutes(app: FastifyInstance, opts: ChurchOptions): Promise<void> {
  const col = churches(opts.db);
  const fail = (reply: FastifyReply, status: number, error: string) => reply.code(status).send({ error });
  const session = (c: ChurchDoc) => ({
    token: app.jwt.sign({ sub: c._id, role: 'church', v: c.sessionVersion }, { expiresIn: '90d' }),
    church: publicChurch(c),
  });

  /** The signed-in church, or null after answering 401. */
  async function currentChurch(req: FastifyRequest, reply: FastifyReply): Promise<ChurchDoc | null> {
    try {
      const claims = await req.jwtVerify<{ sub: string; role: string; v: number }>();
      const church = claims.role === 'church' ? await col.findOne({ _id: claims.sub }) : null;
      if (church && !church.disabled && church.sessionVersion === claims.v) return church;
    } catch { /* answered below */ }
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
    return reply.code(201).send(session(church));
  });

  app.post<{ Body: { login: string; password: string } }>('/api/v1/church/login', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: {
      tags: ['church'], summary: 'Sign in with an email, phone or username',
      body: { type: 'object', required: ['login', 'password'], properties: { login: text(254), password: text(128) } },
    },
  }, async (req, reply) => {
    const church = await col.findOne(loginFilter(req.body.login));
    const ok = await verifyPassword(req.body.password, church?.passwordHash ?? NO_ACCOUNT_HASH);
    if (!church || !ok) return fail(reply, 401, 'bad_credentials');
    if (church.disabled) return fail(reply, 403, 'disabled');
    return session(church);
  });

  const secured = { tags: ['church'], security: [{ bearerAuth: [] }] };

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
        ...(removed.length > 0 && { $unset: Object.fromEntries(removed.map(k => [k, ''])) }),
      }, { returnDocument: 'after' });
      return updated ? session(updated) : fail(reply, 401, 'unauthorized');
    } catch (e) { return fail(reply, 409, takenCode(e)); }
  });

  app.post<{ Body: { password: string } }>('/api/v1/church/delete', {
    bodyLimit, config: limited(10, '1 minute'),
    schema: { ...secured, summary: 'Delete the account and everything stored about it', body: { type: 'object', required: ['password'], properties: { password: text(128) } } },
  }, async (req, reply) => {
    const church = await currentChurch(req, reply);
    if (!church) return reply;
    if (!await verifyPassword(req.body.password, church.passwordHash)) return fail(reply, 403, 'wrong_password');
    await col.deleteOne({ _id: church._id });
    return { deleted: true };
  });
}
