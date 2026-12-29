#!/usr/bin/env node
/**
 * Starts an isolated, project-local MongoDB instance for development.
 * Bound to 127.0.0.1 only; data is ephemeral and discarded on shutdown.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');

const HOST = '127.0.0.1';
const PORT = Number(process.env.LOCAL_MONGO_PORT || 27017);
const DB_NAME = process.env.LOCAL_MONGO_DB || 'smart-leads-dev';

async function main() {
  const mongod = await MongoMemoryServer.create({
    instance: {
      ip: HOST,
      port: PORT,
      dbName: DB_NAME,
    },
  });

  console.log(`Local MongoDB ready on ${HOST}:${PORT} (database: ${DB_NAME})`);
  console.log('Press Ctrl+C to stop the database and discard local data.');

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await mongod.stop();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('Failed to start local MongoDB:', error.message);
  process.exit(1);
});
