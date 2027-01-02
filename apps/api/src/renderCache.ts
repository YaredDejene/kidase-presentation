import { brotliCompress, constants } from 'node:zlib';
import { promisify } from 'node:util';

const compress = promisify(brotliCompress);

/**
 * LRU of brotli-compressed JSON bodies, limited by size rather than count: one Kidase deck is
 * about 2 MB as a string and 0.1 to 0.3 MB here. Ready to send, so a hit costs no compression.
 */
export class RenderCache {
  private readonly map = new Map<string, Buffer>();
  private readonly pending = new Map<string, Promise<Buffer>>();
  private bytes = 0;
  constructor(private readonly maxBytes = 64 * 1024 * 1024) {}

  /** Requests for the same missing key wait for one `produce`. A failure is not kept. */
  async getOrCreate(key: string, produce: () => Promise<string>): Promise<Buffer> {
    const hit = this.map.get(key);
    if (hit) {
      // refresh recency
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    let job = this.pending.get(key);
    if (!job) {
      job = this.create(key, produce).finally(() => this.pending.delete(key));
      this.pending.set(key, job);
    }
    return job;
  }

  private async create(key: string, produce: () => Promise<string>): Promise<Buffer> {
    const body = await compress(await produce(), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
    this.map.set(key, body);
    this.bytes += body.length;
    for (const [oldest, { length }] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(oldest);
      this.bytes -= length;
    }
    return body;
  }
}
