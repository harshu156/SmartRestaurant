import { verifyDatabaseConnection, disconnectDatabase, prisma } from '../config/database.js';

async function main() {
  try {
    await verifyDatabaseConnection();
    const tables = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `;
    console.log('PostgreSQL connection verified.');
    console.log('Public tables:', tables.map((t) => t.table_name));
    process.exitCode = 0;
  } catch (err) {
    console.error('Database connectivity verification failed:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

main();
