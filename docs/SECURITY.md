# Security Architecture

1. **Authentication & Sessions**
   - Passwords hashed with `bcryptjs` (cost factor 12).
   - JWT signed with `JWT_SECRET` stored exclusively in an `httpOnly`, `SameSite=Lax` cookie (`sr_auth_token`).
   - Every authenticated request re-verifies `user.isActive` and `user.tokenVersion` against PostgreSQL, enabling instant revocation when staff are deactivated or passwords reset.

2. **First-Run Setup Protection**
   - `/api/setup/owner` acquires a PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) and rejects all subsequent calls with `403 SETUP_LOCKED` once any `OWNER` account exists.

3. **CSRF, CORS, Headers & Rate Limiting**
   - Double-submit CSRF cookie (`sr_csrf_token`) paired with `X-CSRF-Token` header verified using `crypto.timingSafeEqual`.
   - Helmet security headers, strict CORS origin with `credentials: true`, and tiered rate limiters on auth, setup, and public ordering endpoints.

4. **Order, QR & Payment Integrity**
   - Table QR URLs carry a cryptographically random token and HMAC-SHA256 signature (`QR_SIGNING_SECRET`); old tokens are revoked immediately on regeneration.
   - Item prices, taxes, prep times, and totals are always computed server-side inside PostgreSQL transactions; client totals are ignored.
   - `idempotencyKey` prevents duplicate order creation on double-taps or network retries.
   - Razorpay signatures and raw-body webhooks are verified server-side via HMAC-SHA256; card/UPI credentials are never touched or stored.
   - Integration credentials saved via Owner Settings are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).

5. **File Upload Hardening**
   - Multer memory storage capped at 5 MB, MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), plus magic-byte header verification before writing to Cloudinary or local `/uploads`.
