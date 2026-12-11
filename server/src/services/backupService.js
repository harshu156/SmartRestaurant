import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import cron from 'node-cron';
import { getEnvConfig } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { sendDailySalesSummaryWhatsApp } from './whatsappService.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backupDir = path.resolve(__dirname, '../../../database/backup');

function parseDatabaseConnection() {
  const cfg = getEnvConfig();
  if (!cfg.databaseUrl) {
    throw new Error('DATABASE_URL is not configured.');
  }
  const parsed = new URL(cfg.databaseUrl);
  return {
    host: parsed.hostname || cfg.dbHost,
    port: String(parsed.port || cfg.dbPort),
    user: decodeURIComponent(parsed.username || cfg.dbUser),
    password: decodeURIComponent(parsed.password || cfg.dbPassword),
    database: parsed.pathname.replace(/^\//, '') || cfg.dbName,
    pgDumpPath: cfg.pgDumpPath,
    retentionDays: cfg.backupRetentionDays,
  };
}

export async function runDatabaseBackup() {
  await fs.mkdir(backupDir, { recursive: true });
  const conn = parseDatabaseConnection();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `smart_restaurant-${timestamp}.dump`;
  const targetPath = path.join(backupDir, fileName);

  await execFileAsync(
    conn.pgDumpPath,
    [
      '-h',
      conn.host,
      '-p',
      conn.port,
      '-U',
      conn.user,
      '-F',
      'c',
      '-b',
      '-f',
      targetPath,
      conn.database,
    ],
    {
      env: {
        ...process.env,
        PGPASSWORD: conn.password,
      },
      timeout: 120000,
    }
  );

  const deletedOld = await pruneExpiredBackups(conn.retentionDays);
  const stat = await fs.stat(targetPath);

  logger.info('PostgreSQL backup completed', { fileName, sizeBytes: stat.size, deletedOld });

  return {
    fileName,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
    prunedCount: deletedOld,
  };
}

export async function pruneExpiredBackups(retentionDays = 14) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const entries = await fs.readdir(backupDir, { withFileTypes: true });
  let deleted = 0;

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith('.dump') && !entry.name.endsWith('.sql')) continue;
    const fullPath = path.join(backupDir, entry.name);
    const stat = await fs.stat(fullPath);
    if (stat.mtimeMs < cutoff) {
      await fs.unlink(fullPath);
      deleted += 1;
    }
  }
  return deleted;
}

export async function listAvailableBackups() {
  await fs.mkdir(backupDir, { recursive: true });
  const entries = await fs.readdir(backupDir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith('.dump') && !entry.name.endsWith('.sql')) continue;
    const fullPath = path.join(backupDir, entry.name);
    const stat = await fs.stat(fullPath);
    files.push({
      fileName: entry.name,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }

  return files.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function startScheduledJobs() {
  const cfg = getEnvConfig();
  if (cron.validate(cfg.backupCron)) {
    cron.schedule(cfg.backupCron, () => {
      runDatabaseBackup().catch((err) => {
        logger.error('Scheduled database backup failed', { error: err.message });
      });
    });
  }

  // Daily WhatsApp sales summary at 23:00 server time (safely skips if WhatsApp not configured)
  cron.schedule('0 23 * * *', () => {
    sendDailySalesSummaryWhatsApp().catch((err) => {
      logger.error('Scheduled daily summary notification failed', { error: err.message });
    });
  });
}
