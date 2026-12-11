# SmartRestaurant — Single-Restaurant Management & QR Ordering System

Production-ready QR dining, Kitchen Display System (KDS), Waiter Dashboard, and Owner Admin Console built for a single commercial restaurant.

## Features
- **First-Run Onboarding (`/setup`)**: Secure one-time Owner account creation (automatically locked after creation) + Restaurant profile, GST/tax rules, hours, Wi-Fi, and Google Review setup.
- **Customer QR Website (`/order`)**: Mobile-first digital menu with HMAC-verified table QR tokens, veg/non-veg/vegan/egg badges, search & filters, cart with special instructions, server-calculated taxes, Razorpay + Cash at Table + Cash at Counter, live Socket.IO order tracking, Call Waiter / Water / Bill / Assistance requests, Wi-Fi modal, and feedback + Google Review link.
- **Kitchen Display System (`/kitchen`)**: Real-time incoming order tickets, Web Audio notification chime with mute toggle, automatic PostgreSQL resync on reconnect, and `PLACED → ACCEPTED → PREPARING → READY → COMPLETED` workflow.
- **Waiter Dashboard (`/waiter`)**: Live table assistance/call queue (`Acknowledge`, `Complete`), table-wise active orders, `Mark Served`, and cash payment verification.
- **Owner Admin Portal (`/owner`)**: Live analytics with date filters, Order management & printable bills, Menu & image uploads, Tables & downloadable/printable/regeneratable QR codes, Inventory & recipe-based stock deduction, Payments & refunds, CSV/PDF reports, Staff RBAC & per-user permission overrides, Encrypted Integration settings (Razorpay, WhatsApp Cloud API, Cloudinary), Automated `pg_dump` backups, and Security Audit Logs.

## Quick Start (Development)
1. Ensure `SmartRestaurant/server/.env` has your PostgreSQL credentials (`DB_PASSWORD` + `npm run db:sync-url` or `DATABASE_URL`).
2. Start backend & frontend in separate terminals:
   ```bash
   npm --prefix SmartRestaurant run dev:server
   npm --prefix SmartRestaurant run dev:client
   ```
3. Visit `http://localhost:5173/setup` to create the Owner account and configure your restaurant.

## Documentation
- [API & Socket Reference](docs/API.md)
- [Security Architecture](docs/SECURITY.md)
- [Backup & Restore Guide](docs/BACKUP_AND_RESTORE.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
