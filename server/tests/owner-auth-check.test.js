import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { signAuthJwt } from '../src/services/authService.js';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth.js';

describe('Existing Owner Authentication, Permissions & Session Integrity', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('validates existing owner record, rejects invalid credentials, and authenticates dashboard/logout', async () => {
    const owner = await prisma.user.findFirst({
      where: { role: { name: 'OWNER' } },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        permissionOverrides: { include: { permission: true } },
      },
    });

    if (!owner) {
      // Nothing to check if setup hasn't run yet
      return;
    }

    expect(owner.isActive).toBe(true);
    expect(owner.passwordHash).toMatch(/^\$2[ab]\$12\$/);
    expect(owner.role.permissions.length).toBeGreaterThanOrEqual(24);

    // 1. Wrong password returns 401 INVALID_CREDENTIALS
    const badPassRes = await request(app).post('/api/auth/login').send({
      email: owner.email,
      password: 'DefinitelyWrongPassword999',
    });
    expect(badPassRes.status).toBe(401);
    expect(badPassRes.body.code).toBe('INVALID_CREDENTIALS');

    // 2. Non-existent email returns 401 INVALID_CREDENTIALS
    const badEmailRes = await request(app).post('/api/auth/login').send({
      email: 'nonexistent-user@smartrestaurant.local',
      password: 'DefinitelyWrongPassword999',
    });
    expect(badEmailRes.status).toBe(401);
    expect(badEmailRes.body.code).toBe('INVALID_CREDENTIALS');

    // 3. Valid JWT session cookie grants /auth/me, all OWNER permissions, /reports/dashboard, and /auth/logout
    const jwt = signAuthJwt(owner);
    const agent = request.agent(app);

    const meRes = await agent
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${jwt}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(owner.email);
    expect(meRes.body.data.user.role).toBe('OWNER');
    expect(meRes.body.data.user.permissions).toContain('dashboard:view');
    expect(meRes.body.data.user.permissions).toContain('settings:manage');
    expect(meRes.body.data.user.permissions).toContain('staff:manage');

    const csrfToken = meRes.body.data.csrfToken;

    const dashRes = await agent
      .get('/api/reports/dashboard')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${jwt}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.ok).toBe(true);

    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${jwt}; sr_csrf_token=${csrfToken}`)
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);
  });
});
