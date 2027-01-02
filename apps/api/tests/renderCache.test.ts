import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { RenderCache } from '../src/renderCache';

describe('RenderCache', () => {
  it('shares one job between simultaneous requests and keeps the result', async () => {
    const cache = new RenderCache();
    let runs = 0;
    const produce = async () => { runs++; await new Promise(r => setTimeout(r, 10)); return 'ቅዳሴ'; };
    const [a, b] = await Promise.all([cache.getOrCreate('k', produce), cache.getOrCreate('k', produce)]);
    await cache.getOrCreate('k', produce);
    expect(runs).toBe(1);
    expect(b).toBe(a);
    expect(brotliDecompressSync(a).toString()).toBe('ቅዳሴ');
  });

  it('does not keep a failure', async () => {
    const cache = new RenderCache();
    await expect(cache.getOrCreate('k', async () => { throw new Error('down'); })).rejects.toThrow('down');
    expect(brotliDecompressSync(await cache.getOrCreate('k', async () => 'ok')).toString()).toBe('ok');
  });

  it('drops the least recently used bodies above its size', async () => {
    const cache = new RenderCache(2500);
    const runs: string[] = [];
    const get = (key: string) => cache.getOrCreate(key, async () => { runs.push(key); return randomBytes(700).toString('hex'); }); // about 800 to 900 bytes compressed
    await get('a'); await get('b'); await get('a'); await get('c'); await get('d');
    runs.length = 0;
    await get('d'); await get('b');
    expect(runs).toEqual(['b']);
  });
});
