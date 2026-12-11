import { runDatabaseBackup } from '../services/backupService.js';

runDatabaseBackup()
  .then((res) => {
    console.log('Backup created:', res);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Backup failed:', err.message);
    process.exit(1);
  });
