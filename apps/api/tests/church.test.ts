import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import type { FastifyInstance } from 'fastify';
import { createMongoRepositories, ensureIndexes } from '../src/repositories/mongo';
import { importKidaseBackup } from '../src/importer/kidaseImporter';
import { buildApp } from '../src/app';

const ADMIN = { email: 'admin@test.org', password: 'secret123' };
const profile = { churchName: 'ቅድስት ማርያም', churchNameEn: 'St Mary', country: 'SE', city: 'Stockholm', prayerCountry: 'et', languages: ['Lang2', 'Lang1'] };
const PASSWORD = 'long enough';
let mongod: MongoMemoryServer; let client: MongoClient; let db: Db; let app: FastifyInstance;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri()); await client.connect();
  db = client.db('test'); await ensureIndexes(db);
  app = await buildApp({ repos: createMongoRepositories(db), db, adminEmail: ADMIN.email, adminPassword: ADMIN.password, jwtSecret: 'test-secret' });
  await app.ready();
});
afterAll(async () => { await app?.close(); await client?.close(); await mongod?.stop(); });
beforeEach(async () => { await db.collection('churches').deleteMany({}); });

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
    for (const id of ['mary@church.org', 'MARY@church.org', '0046701234567', '+46 (70) 1234567', 'stmary']) {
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

  it('updates the profile and drops fields it does not know', async () => {
    const { token } = (await signup()).json();
    const res = await call('PUT', '/church/profile', { ...profile, city: ' Uppsala ', disabled: true }, token);
    expect(res.json().profile).toEqual({ ...profile, city: 'Uppsala' });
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
