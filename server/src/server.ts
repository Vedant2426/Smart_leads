import http from 'http';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import app from './app';
import { startDemoCleanup } from './services/demoCleanup';
import { formatErrorForLog } from './utils/redact';

let httpServer: http.Server | null = null;
let shuttingDown = false;
let stopDemoCleanup: (() => Promise<void>) | undefined;

const closeHttpServer = (server: http.Server): Promise<void> =>
  new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    // Close idle keep-alive sockets promptly so shutdown does not wait on them.
    server.closeIdleConnections();
  });

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}. Shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    if (httpServer) {
      await closeHttpServer(httpServer);
    }
    await stopDemoCleanup?.();
    await disconnectDatabase();
    clearTimeout(forceExitTimer);
    console.log('Shutdown complete');
    process.exit(0);
  } catch (error) {
    clearTimeout(forceExitTimer);
    console.error('Error during shutdown:', formatErrorForLog(error));
    process.exit(1);
  }
};

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();
    stopDemoCleanup = await startDemoCleanup();

    httpServer = app.listen(env.PORT, () => {
      console.log(`Server running in ${env.NODE_ENV} mode on port ${env.PORT}`);
      console.log(`API: http://localhost:${env.PORT}/api`);
    });

    httpServer.on('error', (error) => {
      console.error('HTTP server error:', formatErrorForLog(error));
      process.exit(1);
    });
  } catch (error) {
    console.error('Failed to start server:', formatErrorForLog(error));
    process.exit(1);
  }
};

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('unhandledRejection', (reason: unknown) => {
  console.error('Unhandled Rejection:', formatErrorForLog(reason));
  process.exit(1);
});

process.on('uncaughtException', (error: Error) => {
  console.error('Uncaught Exception:', formatErrorForLog(error));
  process.exit(1);
});

void startServer();
