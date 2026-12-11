import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import app, { isAllowedOrigin } from './app.js';
import { getEnvConfig } from './config/env.js';
import { disconnectDatabase, prisma, verifyDatabaseConnection } from './config/database.js';
import { ensureSystemRolesAndPermissions } from './services/rbacService.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';
import { startScheduledJobs } from './services/backupService.js';
import { logger } from './utils/logger.js';

const env = getEnvConfig();
const server = http.createServer(app);

export const io = new SocketIOServer(server, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  },
});

app.set('io', io);
registerSocketHandlers(io);

async function bootstrap() {
  await verifyDatabaseConnection();
  await ensureSystemRolesAndPermissions(prisma);
  startScheduledJobs();

  server.listen(env.port, () => {
    logger.info(`SmartRestaurant server listening on port ${env.port}`);
  });
}

bootstrap().catch((err) => {
  logger.error('Failed to start SmartRestaurant server', { error: err.message });
  process.exit(1);
});

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
