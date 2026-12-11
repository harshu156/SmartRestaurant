import pg from 'pg';
import { getEnvConfig } from '../config/env.js';

const { Client } = pg;

function parseDbTarget() {
  const cfg = getEnvConfig();
  if (!cfg.databaseUrl) {
    throw new Error(
      'Missing PostgreSQL credentials in server/.env. Set DATABASE_URL or DB_USER and DB_PASSWORD.'
    );
  }

  const parsed = new URL(cfg.databaseUrl);
  const databaseName = parsed.pathname.replace(/^\//, '') || cfg.dbName;

  if (!/^[a-zA-Z0-9_]+$/.test(databaseName)) {
    throw new Error(`Invalid PostgreSQL database name: ${databaseName}`);
  }

  return {
    host: parsed.hostname || cfg.dbHost,
    port: Number(parsed.port || cfg.dbPort),
    user: decodeURIComponent(parsed.username || cfg.dbUser),
    password: decodeURIComponent(parsed.password || cfg.dbPassword),
    databaseName,
  };
}

export async function ensureDatabaseExists() {
  const target = parseDbTarget();
  const adminClient = new Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: 'postgres',
  });

  await adminClient.connect();
  try {
    const res = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [target.databaseName]
    );
    if (res.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${target.databaseName}"`);
      return { created: true, database: target.databaseName };
    }
    return { created: false, database: target.databaseName };
  } finally {
    await adminClient.end();
  }
}

if (process.argv[1] && process.argv[1].endsWith('ensureDatabase.js')) {
  ensureDatabaseExists()
    .then((result) => {
      console.log(
        result.created
          ? `Created PostgreSQL database "${result.database}".`
          : `PostgreSQL database "${result.database}" already exists.`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('Database bootstrap failed:', err.message);
      process.exit(1);
    });
}
