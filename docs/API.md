# SmartRestaurant REST API & Socket.IO Reference

## Setup & Authentication
- `GET /api/setup/status` — Returns `{ ownerExists, restaurantConfigured, setupCompleted }`.
- `POST /api/setup/owner` — Creates the initial `OWNER` user (locked with `403 SETUP_LOCKED` once any owner exists).
- `GET /api/auth/csrf` — Issues double-submit CSRF cookie and returns `{ csrfToken }`.
- `POST /api/auth/login` — Authenticates staff via bcrypt, sets HTTP-only `sr_auth_token` cookie + `sr_csrf_token`.
- `POST /api/auth/logout` / `POST /api/auth/logout-all` — Clears session or increments `tokenVersion` across all sessions.
- `GET /api/auth/me` — Returns authenticated user & resolved RBAC permissions.

## Restaurant Settings & Integrations
- `GET /api/settings/public` — Public restaurant profile & integration configuration booleans (no secrets).
- `GET /api/settings/admin` — Full settings & masked integration status (`settings:manage`).
- `PUT /api/settings/restaurant` — Save restaurant profile, GSTIN/taxes, hours, Wi-Fi, Google Review URL (`settings:manage`).
- `POST /api/settings/logo` — Upload restaurant logo (`settings:manage`).
- `PUT /api/settings/integrations/:provider` — Encrypt & save `RAZORPAY`, `WHATSAPP`, or `CLOUDINARY` credentials (`integrations:manage`).
- `DELETE /api/settings/integrations/:provider` — Clear integration and mark `Not Configured` (`integrations:manage`).

## Menu, Tables & QR Codes
- `GET/POST/PATCH/DELETE /api/menu/categories`
- `GET/POST/PATCH/DELETE /api/menu/items` + `POST /api/menu/items/:id/image`
- `GET/POST/PATCH /api/tables`
- `GET /api/tables/:id/qr` — Returns PNG DataURL, SVG markup, and signed QR URL.
- `POST /api/tables/:id/qr/regenerate` — Revokes prior QR tokens and issues a new HMAC-signed QR token.

## Public Customer QR Endpoints
- `GET /api/public/table-session?t=<token>&s=<sig>` — Verifies table QR token/signature and returns live menu, active orders, and open waiter calls.
- `POST /api/public/orders` — Server-validated transactional order placement with `idempotencyKey`.
- `GET /api/public/orders/:orderId?t=<token>&s=<sig>` — Live order tracking.
- `POST /api/public/waiter-calls` / `GET /api/public/waiter-calls` — Waiter/water/bill/assistance requests.
- `POST /api/public/feedback` — Order-scoped customer ratings and comments.

## Staff Operations, Payments, Inventory & Reports
- `GET /api/orders`, `GET /api/orders/kitchen`, `GET /api/orders/:id/bill`, `PATCH /api/orders/:id/status`, `POST /api/orders/:id/cancel`
- `GET /api/waiter/overview`, `PATCH /api/waiter/calls/:id`
- `POST /api/payments/razorpay/create-order`, `POST /api/payments/razorpay/verify`, `POST /api/payments/razorpay/webhook`
- `GET /api/payments`, `POST /api/payments/:id/verify-cash`, `POST /api/payments/:id/refund`
- `GET/POST/PATCH /api/inventory`, `POST /api/inventory/:id/transactions`, `GET/PUT /api/inventory/recipes/:menuItemId`
- `GET /api/reports/dashboard`, `GET /api/reports/data`, `GET /api/reports/export?format=csv|pdf`, `GET /api/reports/audit-logs`, `GET /api/reports/notifications`
- `GET /api/backups`, `POST /api/backups/run`

## Socket.IO Events
- Server broadcasts: `order:new`, `order:updated`, `waiter:call`, `waiter:call_updated`
- Customer socket commands: `customer:join-table`, `customer:track-order` (verified via QR token + HMAC signature)
