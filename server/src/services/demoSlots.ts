import { AppError } from '../utils';

// The read is a hint only. A partial unique index arbitrates competing
// insertions, including requests handled by different application instances.
export async function insertInDemoSlot<T>(
  limit: number,
  occupied: () => Promise<(number | undefined)[]>,
  insert: (slot: number) => Promise<T>,
  atCapacity: AppError
): Promise<T> {
  for (let attempt = 0; attempt < Math.min(limit, 10); attempt++) {
    const used = new Set(await occupied());
    if (used.size >= limit) break;
    let slot = Math.floor(Math.random() * limit);
    while (used.has(slot)) slot = (slot + 1) % limit;
    try {
      return await insert(slot);
    } catch (error) {
      const duplicate = error as { code?: number; keyPattern?: { demoSlot?: number } };
      if (duplicate?.code !== 11000 || !duplicate.keyPattern?.demoSlot) throw error;
    }
  }
  throw atCapacity;
}
