import { Db } from 'mongodb';

const META = 'meta';
const ID = 'content';

/**
 * Monotonic content version, bumped on every import/restore. Embedded in ETags
 * and render cache keys so a content push invalidates all caches automatically.
 */
export async function getContentVersion(db: Db): Promise<number> {
  return (await getContentState(db)).version;
}

/** `restoring`: the content is being replaced right now, so what is read may be incomplete. */
export async function getContentState(db: Db): Promise<{ version: number; restoring: boolean }> {
  const doc = await db.collection(META).findOne({ _id: ID as never });
  return { version: (doc?.version as number | undefined) ?? 0, restoring: doc?.restoring === true };
}

export async function bumpContentVersion(db: Db, restoring = false): Promise<number> {
  const doc = await db.collection(META).findOneAndUpdate(
    { _id: ID as never },
    { $inc: { version: 1 }, $set: { restoring } },
    { upsert: true, returnDocument: 'after' },
  );
  return (doc?.version as number | undefined) ?? 1;
}
