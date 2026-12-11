import { PrismaClient } from '@prisma/client';
import { buildDatabaseUrlFromEnv } from './env.js';

buildDatabaseUrlFromEnv();

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__smartRestaurantPrisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__smartRestaurantPrisma = prisma;
}

export async function verifyDatabaseConnection() {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'Database credentials not configured. Please set DATABASE_URL or DB_USER/DB_PASSWORD in server/.env.'
    );
  }
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
}
