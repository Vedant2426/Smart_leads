import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

export interface TestDatabase {
  mongo: MongoMemoryServer;
  uri: string;
}

export function createEphemeralMongo(dbName = 'smart-leads-test'): Promise<MongoMemoryServer> {
  return MongoMemoryServer.create({
    instance: {
      ip: '127.0.0.1',
      dbName,
    },
  });
}

export async function startTestDatabase(): Promise<TestDatabase> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  const mongo = await createEphemeralMongo();
  const uri = mongo.getUri('smart-leads-test');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });

  // Ensure model indexes (including the unique user email) are ready before tests.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  return { mongo, uri };
}

export async function clearTestDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 1) {
    return;
  }

  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function stopTestDatabase(database: TestDatabase): Promise<void> {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase().catch(() => undefined);
      await mongoose.disconnect();
    }
  } finally {
    await database.mongo.stop();
  }
}

/**
 * Registers isolated per-file database lifecycle hooks.
 * Each integration test file gets its own ephemeral mongod on a dynamic port.
 */
export function setupIntegrationDatabase(): () => TestDatabase {
  let database: TestDatabase | undefined;

  beforeAll(async () => {
    database = await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    if (database) {
      await stopTestDatabase(database);
      database = undefined;
    }
  });

  return () => {
    if (!database) {
      throw new Error('Test database has not been initialized');
    }
    return database;
  };
}
