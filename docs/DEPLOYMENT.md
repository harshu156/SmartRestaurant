# Production Deployment Guide

## 1. Prerequisites
- Node.js 20+ / 22+
- PostgreSQL 16+ (with `pg_dump` / `pg_restore` on PATH)
- Reverse proxy (Nginx / Caddy / Cloud Load Balancer) terminating HTTPS

## 2. Backend Setup
1. Copy `SmartRestaurant/server/.env.example` to `SmartRestaurant/server/.env`.
2. Set `NODE_ENV=production`, `CLIENT_URL`, `PUBLIC_APP_URL`, `DATABASE_URL`, and strong 64-char hex secrets (`JWT_SECRET`, `COOKIE_SECRET`, `QR_SIGNING_SECRET`, `ENCRYPTION_KEY`).
3. Install dependencies and apply migrations:
   ```bash
   cd SmartRestaurant/server
   npm ci --omit=dev
   npx prisma generate
   npx prisma migrate deploy
   npm start
   ```

## 3. Frontend Build
1. Build static assets:
   ```bash
   cd SmartRestaurant/client
   npm ci
   npm run build
   ```
2. Serve `SmartRestaurant/client/dist` behind Nginx/Caddy, proxying `/api`, `/uploads`, and `/socket.io` (with WebSocket upgrade headers) to the Node.js server.

## 4. First-Run Initialization
1. Open `https://your-domain.com/setup` to create the initial Owner account.
2. Complete Step 2 to save your real restaurant name, address, tax settings, hours, and optional integrations (Razorpay, WhatsApp Cloud API, Cloudinary).
