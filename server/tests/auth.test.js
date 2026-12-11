import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { ensureSystemRolesAndPermissions } from '../src/services/rbacService.js';

function extractCookieValue(setCookieHeaders, name) {
  if (!Array.isArray(setCookieHeaders)) return null;
  for (const header of setCookieHeaders) {
    const match = header.match(new RegExp(`^${name}=([^;]+)`));
    if (match) return match[1];
  }
  return null;
}

describe('Phase 4: Authentication, Setup Lock, CSRF & RBAC', () => {
  const testRunId = Date.now();
  const ownerEmail = `test-owner-${testRunId}@smartrestaurant.local`;
  const kitchenEmail = `test-kitchen-${testRunId}@smartrestaurant.local`;
  const createdUserIds = [];
  let initialOwnerAlreadyExisted = false;

  beforeAll(async () => {
    await ensureSystemRolesAndPermissions(prisma);
    const existingOwners = await prisma.user.count({
      where: { role: { name: 'OWNER' } },
    });
    initialOwnerAlreadyExisted = existingOwners > 0;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('GET /api/health reports connected PostgreSQL database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.database).toBe('connected');
  });

  it('enforces first-run /setup/owner lock and authenticates owner + staff RBAC', async () => {
    const statusRes = await request(app).get('/api/setup/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.ok).toBe(true);

    let ownerAgent = request.agent(app);
    let ownerCsrf = '';

    if (!initialOwnerAlreadyExisted) {
      // Mismatched confirmPassword should fail validation
      const badRes = await ownerAgent.post('/api/setup/owner').send({
        name: 'Test Owner',
        email: ownerEmail,
        password: 'StrongPassword1',
        confirmPassword: 'MismatchPassword1',
      });
      expect(badRes.status).toBe(400);

      // Valid initial owner setup
      const setupRes = await ownerAgent.post('/api/setup/owner').send({
        name: 'Test Owner',
        email: ownerEmail,
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      });
      expect(setupRes.status).toBe(201);
      expect(setupRes.body.data.user.role).toBe('OWNER');
      expect(setupRes.body.data.csrfToken).toBeTruthy();
      createdUserIds.push(setupRes.body.data.user.id);
      ownerCsrf = setupRes.body.data.csrfToken;

      // Second attempt must be rejected with 403 SETUP_LOCKED
      const secondRes = await request(app).post('/api/setup/owner').send({
        name: 'Rogue Owner',
        email: `rogue-${testRunId}@smartrestaurant.local`,
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      });
      expect(secondRes.status).toBe(403);
      expect(secondRes.body.code).toBe('SETUP_LOCKED');
    } else {
      // If real owner already exists, setup must already be locked
      const lockedRes = await request(app).post('/api/setup/owner').send({
        name: 'Rogue Owner',
        email: `rogue-${testRunId}@smartrestaurant.local`,
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      });
      expect(lockedRes.status).toBe(403);
      expect(lockedRes.body.code).toBe('SETUP_LOCKED');
      return;
    }

    // Missing CSRF token on state-changing staff creation must fail with 403 CSRF_INVALID
    const metaRes = await ownerAgent.get('/api/staff/meta');
    expect(metaRes.status).toBe(200);
    const kitchenRole = metaRes.body.data.roles.find((r) => r.name === 'KITCHEN');
    expect(kitchenRole).toBeTruthy();

    const noCsrfRes = await ownerAgent.post('/api/staff').send({
      name: 'Kitchen Chef',
      email: kitchenEmail,
      roleId: kitchenRole.id,
      password: 'ChefPassword1',
    });
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.code).toBe('CSRF_INVALID');

    // Valid CSRF token creates kitchen staff
    const createStaffRes = await ownerAgent
      .post('/api/staff')
      .set('X-CSRF-Token', ownerCsrf)
      .send({
        name: 'Kitchen Chef',
        email: kitchenEmail,
        roleId: kitchenRole.id,
        password: 'ChefPassword1',
      });
    expect(createStaffRes.status).toBe(201);
    const kitchenUserId = createStaffRes.body.data.id;
    createdUserIds.push(kitchenUserId);

    // Kitchen staff logs in
    const kitchenAgent = request.agent(app);
    const kitchenLoginRes = await kitchenAgent.post('/api/auth/login').send({
      email: kitchenEmail,
      password: 'ChefPassword1',
    });
    expect(kitchenLoginRes.status).toBe(200);
    expect(kitchenLoginRes.body.data.user.role).toBe('KITCHEN');
    const authCookie = extractCookieValue(kitchenLoginRes.headers['set-cookie'], 'sr_auth_token');
    expect(authCookie).toBeTruthy();

    // Kitchen staff cannot access staff management (403 FORBIDDEN)
    const forbiddenRes = await kitchenAgent.get('/api/staff');
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.code).toBe('FORBIDDEN');

    // Owner deactivates kitchen staff -> kitchen session immediately revoked
    const deactivateRes = await ownerAgent
      .patch(`/api/staff/${kitchenUserId}`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);

    const revokedRes = await kitchenAgent.get('/api/auth/me');
    expect(revokedRes.status).toBe(401);
  });
});
