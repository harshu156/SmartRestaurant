# Database Backup & Restore Guide

## Automated Backups
- Scheduled via `node-cron` (`BACKUP_CRON`, default `0 2 * * *` — daily at 02:00 AM).
- Uses PostgreSQL `pg_dump` custom archive format (`-F c -b`) stored in `database/backup/`.
- Retention policy (`BACKUP_RETENTION_DAYS`, default `14` days) automatically prunes older `.dump` files.
- Manual backup trigger available via Owner Settings -> **Run Backup Now** or CLI:
  ```bash
  npm --prefix SmartRestaurant/server run backup
  ```

## Verify a Backup Archive
```bash
pg_restore --list SmartRestaurant/database/backup/<backup-file>.dump
```

## Restore Procedure
1. Stop the Node.js API server so no active connections remain.
2. Restore into `smart_restaurant` (or a clean target database):
   ```bash
   pg_restore -h localhost -p 5432 -U postgres -d smart_restaurant --clean --if-exists SmartRestaurant/database/backup/<backup-file>.dump
   ```
3. Run Prisma migration status check:
   ```bash
   cd SmartRestaurant/server
   npx prisma migrate status
   ```
4. Restart the server and verify `/api/health`.
