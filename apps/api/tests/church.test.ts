import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import type { FastifyInstance } from 'fastify';
import { createMongoRepositories, ensureIndexes } from '../src/repositories/mongo';
import { importKidaseBackup } from '../src/importer/kidaseImporter';
import { buildApp } from '../src/app';

const ADMIN = { email: 'admin@test.org', password: 'secret123' };
const profile = { churchName: 'ቅድስት ማርያም', churchNameEn: 'St Mary', country: 'SE', city: 'Stockholm', prayerCountry: 'et', languages: ['Lang2', 'Lang1'] };
const PASSWORD = 'long enough';
const sent: { to: string; text: string }[] = [];
let mailDown = false;
let mongod: MongoMemoryServer; let client: MongoClient; let db: Db; let app: FastifyInstance;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri()); await client.connect();
  db = client.db('test'); await ensureIndexes(db);
  app = await buildApp({ repos: createMongoRepositories(db), db, adminEmail: ADMIN.email, adminPassword: ADMIN.password, jwtSecret: 'test-secret',
    siteUrl: 'https://kidase.test', sendEmail: async (to, _subject, text) => { if (mailDown) throw new Error('mail is down'); sent.push({ to, text }); } });
  await app.ready();
});
afterAll(async () => { await app?.close(); await client?.close(); await mongod?.stop(); });
beforeEach(async () => { await db.collection('churches').deleteMany({}); await db.collection('church_usage').deleteMany({}); sent.length = 0; });

let ip = 0;
/** Every call comes from its own address, so the rate limits stay out of the way. */
function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, token?: string) {
  ip++;
  return app.inject({
    method, url: `/api/v1${path}`, payload,
    headers: { 'cf-connecting-ip': `10.0.${ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) },
  });
}
const signup = (over: object = {}) => call('POST', '/church/signup', { email: 'Mary@Church.org', phone: '+46 70-123 45 67', username: 'StMary', password: PASSWORD, profile, ...over });
const login = (id: string, password = PASSWORD) => call('POST', '/church/login', { login: id, password });
const adminToken = async () => (await call('POST', '/admin/login', ADMIN)).json().token as string;

describe('church accounts', () => {
  it('signs up and signs in by email, phone or username', async () => {
    const res = await signup();
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain('passwordHash');
    for (const id of ['mary@church.org', 'MARY@church.org', '0046701234567', '+46 (70) 1234567', '+46 (0)70 123 45 67', 'stmary']) {
      expect((await login(id)).statusCode, id).toBe(200);
    }
    expect((await login('stmary', 'wrong password')).json()).toEqual({ error: 'bad_credentials' });
    expect((await login('nobody')).json()).toEqual({ error: 'bad_credentials' });
  });

  it('needs an email or a phone, and rejects bad input', async () => {
    const error = async (over: object) => (await signup(over)).json().error;
    expect(await error({ email: '', phone: '' })).toBe('contact_required');
    expect(await error({ email: 'nope' })).toBe('invalid_email');
    expect(await error({ phone: '0701234567' })).toBe('invalid_phone');
    expect(await error({ username: '46701234567' })).toBe('invalid_username');
    expect((await signup({ password: 'short' })).statusCode).toBe(400);
    expect((await signup({ profile: { ...profile, churchName: '  ' } })).statusCode).toBe(400);
    expect((await signup({ profile: { ...profile, languages: ['Lang99'] } })).statusCode).toBe(400);
  });

  it('keeps login names unique, while leaving them out does not collide', async () => {
    await signup();
    expect((await signup({ phone: '', username: '' })).json()).toEqual({ error: 'email_taken' });
    expect((await signup({ email: 'a@b.se', username: '' })).json()).toEqual({ error: 'phone_taken' });
    expect((await signup({ email: 'a@b.se', phone: '' })).json()).toEqual({ error: 'username_taken' });
    expect((await signup({ email: 'a@b.se', phone: '', username: '' })).statusCode).toBe(201);
    expect((await signup({ email: 'c@d.se', phone: '', username: '' })).statusCode).toBe(201);
  });

  it('never lets a church token into the admin routes, nor an admin token into a church', async () => {
    const { token } = (await signup()).json();
    expect((await call('GET', '/admin/backup', undefined, token)).statusCode).toBe(401);
    expect((await call('POST', '/admin/restore', { data: {} }, token)).statusCode).toBe(401);
    expect((await call('GET', '/church/me', undefined, await adminToken())).statusCode).toBe(401);
    expect((await call('GET', '/church/me')).statusCode).toBe(401);
  });

  it('signs the admin in through the same form', async () => {
    const { admin, church } = (await login(ADMIN.email, ADMIN.password)).json();
    expect(church).toBeUndefined();
    expect((await call('GET', '/admin/churches', undefined, admin)).statusCode).toBe(200);
    expect((await login(ADMIN.email, 'wrong password')).statusCode).toBe(401);
    // A church registered under the admin's email gets a church session, nothing more.
    await signup({ email: ADMIN.email });
    expect((await login(ADMIN.email)).json().admin).toBeUndefined();
  });

  it('does not call a session ended when the database fails', async () => {
    const { token } = (await signup()).json();
    const findOne = vi.spyOn(Object.getPrototypeOf(db.collection('churches')), 'findOne').mockRejectedValueOnce(new Error('no primary'));
    expect((await call('GET', '/church/me', undefined, token)).statusCode).toBe(500);
    findOne.mockRestore();
    expect((await call('GET', '/church/me', undefined, token)).statusCode).toBe(200);
  });

  it('updates the profile and drops fields it does not know', async () => {
    const { token } = (await signup()).json();
    const res = await call('PUT', '/church/profile', { ...profile, city: ' Uppsala ', priest: ' ቀሲስ ዮሐንስ ', extraCountry: 'RW', disabled: true }, token);
    expect(res.json().profile).toEqual({ ...profile, city: 'Uppsala', priest: 'ቀሲስ ዮሐንስ', extraCountry: 'RW' });
    expect((await call('PUT', '/church/profile', { ...profile, extraCountry: 'Rwanda' }, token)).statusCode).toBe(400);
    expect((await call('GET', '/church/me', undefined, token)).json().profile.city).toBe('Uppsala');
  });

  it('changes login details only with the password, and a new password ends other sessions', async () => {
    const { token } = (await signup()).json();
    const body = { email: 'new@church.org', newPassword: 'another long one' };
    expect((await call('PUT', '/church/account', { ...body, currentPassword: 'wrong' }, token)).statusCode).toBe(403);
    const res = await call('PUT', '/church/account', { ...body, currentPassword: PASSWORD }, token);
    expect(res.statusCode).toBe(200);
    expect(res.json().church).toMatchObject({ email: 'new@church.org' });
    expect(res.json().church.phone).toBeUndefined();
    expect((await call('GET', '/church/me', undefined, token)).statusCode).toBe(401);
    expect((await call('GET', '/church/me', undefined, res.json().token)).statusCode).toBe(200);
    expect((await login('stmary')).statusCode).toBe(401);
    expect((await login('new@church.org', body.newPassword)).statusCode).toBe(200);
  });

  it('deletes the account with the password', async () => {
    const { token } = (await signup()).json();
    expect((await call('POST', '/church/delete', { password: 'wrong' }, token)).statusCode).toBe(403);
    expect((await call('POST', '/church/delete', { password: PASSWORD }, token)).statusCode).toBe(200);
    expect(await db.collection('churches').countDocuments()).toBe(0);
  });

  it('survives a .kidase restore and stays out of the backup', async () => {
    await signup();
    const backup = await call('GET', '/admin/backup', undefined, await adminToken());
    expect(backup.body).not.toContain('passwordHash');
    await importKidaseBackup(db, backup.json());
    expect((await login('stmary')).statusCode).toBe(200);
  });
});

describe('forgotten password', () => {
  const forgot = (email: string) => call('POST', '/church/forgot', { email });
  const reset = (token: string, password = 'a brand new one') => call('POST', '/church/reset', { token, password });
  const tokenIn = (s: string) => /#reset=([\w-]+)/.exec(s)![1];
  const mailed = async () => { await vi.waitFor(() => expect(sent).toHaveLength(1)); return tokenIn(sent[0].text); };

  it('emails a link that works once and ends other sessions', async () => {
    const { token } = (await signup()).json();
    expect((await forgot('Mary@church.org')).json()).toEqual({ ok: true });
    const link = await mailed();
    expect(sent[0].to).toBe('mary@church.org');
    expect(sent[0].text).toContain('https://kidase.test/#reset=');
    expect(JSON.stringify(await db.collection('churches').findOne())).not.toContain(link);

    const res = await reset(link);
    expect(res.statusCode).toBe(200);
    expect((await call('GET', '/church/me', undefined, res.json().token)).statusCode).toBe(200);
    expect((await call('GET', '/church/me', undefined, token)).statusCode).toBe(401);
    expect((await login('stmary', 'a brand new one')).statusCode).toBe(200);
    expect((await reset(link)).json()).toEqual({ error: 'invalid_link' });
  });

  it('refuses current and earlier passwords, and lets the same link try again', async () => {
    const { token } = (await signup()).json();
    await call('PUT', '/church/account', { email: 'mary@church.org', currentPassword: PASSWORD, newPassword: 'second password' }, token);
    await forgot('mary@church.org');
    const link = await mailed();
    for (const used of [PASSWORD, 'second password']) expect((await reset(link, used)).json()).toEqual({ error: 'password_used' });
    expect((await reset(link, 'third password')).statusCode).toBe(200);
    expect((await login('mary@church.org', 'third password')).statusCode).toBe(200);
    expect((await db.collection('churches').findOne())!.oldPasswordHashes).toHaveLength(2);
  });

  it('answers the same for an unknown email and does not repeat an email right away', async () => {
    await signup();
    expect((await forgot('nobody@church.org')).json()).toEqual({ ok: true });
    await forgot('mary@church.org');
    await mailed();
    await forgot('mary@church.org');
    await new Promise(r => setTimeout(r, 50));
    expect(sent).toHaveLength(1);
  });

  it('rejects an expired link, and one sent to a replaced email', async () => {
    const { token } = (await signup()).json();
    await forgot('mary@church.org');
    const link = await mailed();
    await db.collection('churches').updateOne({}, { $set: { 'resets.0.expiresAt': new Date(Date.now() - 1) } });
    expect((await reset(link)).statusCode).toBe(400);
    await db.collection('churches').updateOne({}, { $set: { 'resets.0.expiresAt': new Date(Date.now() + 60_000) } });
    await call('PUT', '/church/account', { email: 'new@church.org', currentPassword: PASSWORD }, token);
    expect((await reset(link)).statusCode).toBe(400);
  });

  it('sends again right away when the email service failed', async () => {
    await signup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mailDown = true;
    await forgot('mary@church.org');
    await vi.waitFor(async () => { expect(log).toHaveBeenCalled(); });
    mailDown = false; log.mockRestore();
    await forgot('mary@church.org');
    expect((await reset(await mailed())).statusCode).toBe(200);
  });

  it('keeps an admin link valid when someone asks for an email', async () => {
    const { church } = (await signup()).json();
    const { link } = (await call('POST', `/admin/churches/${church.id}/reset-link`, undefined, await adminToken())).json();
    await forgot('mary@church.org');
    const emailed = await mailed();
    expect((await reset(tokenIn(link))).statusCode).toBe(200);
    expect((await reset(emailed)).statusCode).toBe(400);
  });

  it('lets the admin make a link for an account without email', async () => {
    const { church } = (await signup({ email: '' })).json();
    const url = `/admin/churches/${church.id}/reset-link`;
    expect((await call('POST', url)).statusCode).toBe(401);
    const { link } = (await call('POST', url, undefined, await adminToken())).json();
    expect((await reset(tokenIn(link))).statusCode).toBe(200);
  });
});

describe('staying signed in', () => {
  const renew = (headers: object) => app.inject({ method: 'POST', url: '/api/v1/church/session', headers: { 'cf-connecting-ip': '10.9.9.9', ...headers } });
  const aged = async (days: number) => {
    const { _id } = (await db.collection('churches').findOne())!;
    return app.jwt.sign({ sub: String(_id), role: 'church', v: 1, iat: Math.floor(Date.now() / 1000) - days * 86_400 }, { expiresIn: '90d' });
  };

  it('renews an older token and keeps one of today', async () => {
    const { token } = (await signup()).json();
    expect((await renew({ authorization: `Bearer ${token}` })).json().token).toBe(token);
    const old = await aged(80);
    const fresh = (await renew({ authorization: `Bearer ${old}` })).json();
    expect(fresh.token).not.toBe(old);
    const { exp } = app.jwt.decode<{ exp: number }>(fresh.token)!;
    expect(exp).toBeGreaterThan(Date.now() / 1000 + 390 * 86_400);
    expect((await call('GET', '/church/me', undefined, fresh.token)).statusCode).toBe(200);
    expect((await renew({ authorization: `Bearer ${await aged(91)}` })).statusCode).toBe(401);
  });

  it('comes back from the cookie alone, until the password changes', async () => {
    const res = await signup();
    const set = String(res.headers['set-cookie']);
    expect(set).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    const cookie = `other=1; ${set.split(';')[0]}`;
    expect((await renew({ cookie })).json().church.username).toBe('stmary');
    // The cookie opens nothing else.
    expect((await app.inject({ url: '/api/v1/church/me', headers: { cookie } })).statusCode).toBe(401);
    await call('PUT', '/church/account', { email: 'mary@church.org', currentPassword: PASSWORD, newPassword: 'another password' }, res.json().token);
    expect((await renew({ cookie })).statusCode).toBe(204);
    expect((await renew({})).statusCode).toBe(204);
  });

  it('forgets the cookie on sign-out', async () => {
    expect(String((await call('DELETE', '/church/session')).headers['set-cookie'])).toMatch(/^kidase_church=;.*Max-Age=0/);
  });

  it('keeps the admin signed in until the password changes', async () => {
    const list = (token: string) => call('GET', '/admin/churches', undefined, token);
    const token = await adminToken();
    const { exp, v } = app.jwt.decode<{ exp: number; v: string }>(token)!;
    expect(exp).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);
    expect((await list(token)).statusCode).toBe(200);
    for (const other of [undefined, `${v}x`]) expect((await list(app.jwt.sign({ sub: ADMIN.email, role: 'admin', v: other }))).statusCode).toBe(401);
  });
});

describe('usage and admin', () => {
  const list = async () => (await call('GET', '/admin/churches', undefined, await adminToken())).json().churches;
  const seen = (secondsAgo: number) => db.collection('churches').updateOne({}, { $set: { lastSeenAt: new Date(Date.now() - secondsAgo * 1000) } });

  it('counts time on screen, once per stretch and never more than has passed', async () => {
    const { token } = (await signup()).json();
    const ping = (seconds: number) => call('POST', '/church/ping', { seconds }, token);
    await ping(300);
    expect(await list()).toMatchObject([{ days30: 1, minutes30: 0 }]);
    await seen(300);
    await Promise.all([ping(300), ping(300)]);
    expect(await list()).toMatchObject([{ days30: 1, minutes30: 5 }]);
    await seen(3600);
    await ping(60);
    expect(await list()).toMatchObject([{ days30: 1, minutes30: 6 }]);
    await seen(3600);
    await ping(3000);
    expect(await list()).toMatchObject([{ days30: 1, minutes30: 6 }]);
  });

  it('lists churches for the admin only, without secrets', async () => {
    const { token } = (await signup()).json();
    expect((await call('GET', '/admin/churches', undefined, token)).statusCode).toBe(401);
    expect(JSON.stringify(await list())).not.toMatch(/passwordHash|sessionVersion/);
  });

  it('disables, enables and deletes', async () => {
    const { token, church } = (await signup()).json();
    const admin = await adminToken();
    const setDisabled = (disabled: boolean) => call('PUT', `/admin/churches/${church.id}/disabled`, { disabled }, admin);
    await call('POST', '/church/ping', { seconds: 0 }, token);
    expect((await setDisabled(true)).statusCode).toBe(200);
    expect((await call('GET', '/church/me', undefined, token)).statusCode).toBe(401);
    expect((await login('stmary')).json()).toEqual({ error: 'disabled' });
    await setDisabled(false);
    expect((await login('stmary')).statusCode).toBe(200);
    expect((await call('DELETE', `/admin/churches/${church.id}`, undefined, admin)).statusCode).toBe(200);
    expect(await db.collection('church_usage').countDocuments()).toBe(0);
    expect((await call('DELETE', `/admin/churches/${church.id}`, undefined, admin)).statusCode).toBe(404);
  });
});
