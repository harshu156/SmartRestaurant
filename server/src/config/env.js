import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(serverRoot, '.env') });

export function buildDatabaseUrlFromEnv() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim() !== '') {
    return process.env.DATABASE_URL.trim();
  }

  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '5432';
  const dbName = process.env.DB_NAME || 'smart_restaurant';
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;

  if (!user || password === undefined || password === '') {
    return null;
  }

  const encodedUser = encodeURIComponent(user);
  const encodedPass = encodeURIComponent(password);
  const url = `postgresql://${encodedUser}:${encodedPass}@${host}:${port}/${dbName}?schema=public`;
  process.env.DATABASE_URL = url;
  return url;
}

export function getEnvConfig() {
  const databaseUrl = buildDatabaseUrlFromEnv();

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 5000),
    clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    publicAppUrl: process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || 'http://localhost:5173',
    databaseUrl,
    dbHost: process.env.DB_HOST || 'localhost',
    dbPort: Number(process.env.DB_PORT || 5432),
    dbName: process.env.DB_NAME || 'smart_restaurant',
    dbUser: process.env.DB_USER || '',
    dbPassword: process.env.DB_PASSWORD || '',
    jwtSecret: process.env.JWT_SECRET || '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
    cookieSecret: process.env.COOKIE_SECRET || '',
    qrSigningSecret: process.env.QR_SIGNING_SECRET || '',
    encryptionKey: process.env.ENCRYPTION_KEY || process.env.COOKIE_SECRET || '',
    backupCron: process.env.BACKUP_CRON || '0 2 * * *',
    backupRetentionDays: Number(process.env.BACKUP_RETENTION_DAYS || 14),
    pgDumpPath: process.env.PG_DUMP_PATH || 'pg_dump',
    pgRestorePath: process.env.PG_RESTORE_PATH || 'pg_restore',
    psqlPath: process.env.PSQL_PATH || 'psql',
  };
}
