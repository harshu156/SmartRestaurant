import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../../.env');

if (!fs.existsSync(envPath)) {
  console.error('server/.env not found.');
  process.exit(1);
}

const raw = fs.readFileSync(envPath, 'utf8');
const parsed = dotenv.parse(raw);

const host = parsed.DB_HOST || 'localhost';
const port = parsed.DB_PORT || '5432';
const dbName = parsed.DB_NAME || 'smart_restaurant';
const user = parsed.DB_USER || 'postgres';
const password = parsed.DB_PASSWORD;

if (!password || password.trim() === '') {
  console.error('DB_PASSWORD in server/.env is empty. Please set DB_PASSWORD first.');
  process.exit(1);
}

const encodedUser = encodeURIComponent(user);
const encodedPassword = encodeURIComponent(password);
const newDatabaseUrl = `postgresql://${encodedUser}:${encodedPassword}@${host}:${port}/${dbName}?schema=public`;

const updatedLines = raw.split(/\r?\n/).map((line) => {
  if (line.startsWith('DATABASE_URL=')) {
    return `DATABASE_URL="${newDatabaseUrl}"`;
  }
  return line;
});

fs.writeFileSync(envPath, updatedLines.join('\n'), 'utf8');
console.log('Updated DATABASE_URL in server/.env with URL-encoded credentials.');
