import { Types } from 'mongoose';
import { Lead, User, Workspace } from '../models';

const stale = (now: Date) => ({
  $or: [
    { demoExpiresAt: { $lte: now } },
    { demoState: 'closing' as const },
    { demoState: 'provisioning' as const, createdAt: { $lte: new Date(now.getTime() - 120_000) } },
  ],
});

async function removeChildren(id: Types.ObjectId): Promise<void> {
  const owned = { workspaceId: id, isDemo: true, demoOwnerId: id };
  await Lead.deleteMany(owned);
  await User.deleteMany(owned);
}

// Closing is irreversible. Keep the parent (and its capacity slot) until both
// child deletes succeed, so any interrupted cleanup can be replayed.
export async function closeDemo(
  id: Types.ObjectId,
  condition: { demoUserId: Types.ObjectId } | ReturnType<typeof stale>
): Promise<boolean> {
  const parent = await Workspace.findOneAndUpdate(
    { _id: id, isDemo: true, ...condition },
    { $set: { demoState: 'closing' } }
  );
  if (!parent) return false;
  try {
    await removeChildren(id);
    await Workspace.deleteOne({ _id: id, isDemo: true, demoState: 'closing' });
  } catch {
    console.warn('Demo cleanup deferred');
  }
  return true;
}

export async function cleanupDemos(now = new Date(), checkOrphans = true): Promise<void> {
  const condition = stale(now);
  const parents = await Workspace.find({ isDemo: true, ...condition }).select('_id').lean();
  for (const parent of parents) {
    await closeDemo(parent._id, condition);
  }
  if (!checkOrphans) return;

  // A process can die after an in-flight insert races a parent deletion.
  // Only consider explicitly tagged children with two matching ownership IDs.
  const owners = new Set<string>();
  for (const model of [Lead, User]) {
    const ids = await model.collection.distinct('demoOwnerId', {
      isDemo: true, workspaceId: { $type: 'objectId' },
      $expr: { $eq: ['$workspaceId', '$demoOwnerId'] },
    });
    for (const id of ids) owners.add(String(id));
  }
  if (!owners.size) return;
  const existing = await Workspace.find({ _id: { $in: [...owners] } }).select('_id').lean();
  for (const parent of existing) owners.delete(String(parent._id));
  for (const id of owners) await removeChildren(new Types.ObjectId(id));
}

export async function startDemoCleanup(): Promise<() => Promise<void>> {
  let pending: Promise<void> | undefined;
  const sweep = () => {
    pending ??= cleanupDemos()
      .catch(() => { console.warn('Demo sweep deferred'); })
      .finally(() => { pending = undefined; });
    return pending;
  };
  await sweep();
  const timer = setInterval(sweep, 60_000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await pending;
  };
}
