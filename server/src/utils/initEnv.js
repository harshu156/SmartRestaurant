import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../../.env');

if (fs.existsSync(envPath)) {
  console.log('server/.env already exists - leaving intact.');
  process.exit(0);
}

const gen = () => crypto.randomBytes(32).toString('hex');

const content = [
  'NODE_ENV=development',
  'PORT=5000',
  'CLIENT_URL=http://localhost:5173',
  'PUBLIC_APP_URL=http://localhost:5173',
  '',
  '# PostgreSQL Configuration',
  '# Enter your postgres password in DB_PASSWORD below, then run: npm run db:sync-url',
  'DB_HOST=localhost',
  'DB_PORT=5432',
  'DB_NAME=smart_restaurant',
  'DB_USER=postgres',
  'DB_PASSWORD=',
  'DATABASE_URL=""',
  '',
  '# Generated Cryptographic Secrets',
  `JWT_SECRET="${gen()}"`,
  'JWT_EXPIRES_IN="12h"',
  `COOKIE_SECRET="${gen()}"`,
  `QR_SIGNING_SECRET="${gen()}"`,
  `ENCRYPTION_KEY="${gen()}"`,
  '',
  '# Optional External Integrations (Leave empty until configured)',
  'RAZORPAY_KEY_ID=""',
  'RAZORPAY_KEY_SECRET=""',
  'RAZORPAY_WEBHOOK_SECRET=""',
  '',
  'WHATSAPP_ACCESS_TOKEN=""',
  'WHATSAPP_PHONE_NUMBER_ID=""',
  'WHATSAPP_API_VERSION="v21.0"',
  'WHATSAPP_OWNER_PHONE=""',
  '',
  'CLOUDINARY_CLOUD_NAME=""',
  'CLOUDINARY_API_KEY=""',
  'CLOUDINARY_API_SECRET=""',
  '',
  '# Automated PostgreSQL Backups',
  'BACKUP_CRON="0 2 * * *"',
  'BACKUP_RETENTION_DAYS=14',
  'PG_DUMP_PATH="pg_dump"',
  'PG_RESTORE_PATH="pg_restore"',
  'PSQL_PATH="psql"',
  '',
].join('\n');

fs.writeFileSync(envPath, content, { encoding: 'utf8' });
console.log('Created SmartRestaurant/server/.env with locally generated cryptographic secrets.');
