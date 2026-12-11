import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { ensureSystemRolesAndPermissions } from '../src/services/rbacService.js';
import { runDatabaseBackup } from '../src/services/backupService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backupDir = path.resolve(__dirname, '../../database/backup');

describe('Phases 5-12: Restaurant E2E Backend Integration', () => {
  const runId = Date.now();
  const agent = request.agent(app);
  let csrfToken = '';
  let createdOwnerId = null;
  let createdSettingsId = null;
  let createdCategoryId = null;
  let createdItemId = null;
  let createdTableId = null;
  let createdInventoryId = null;
  let createdOrderId = null;
  let createdBackupFile = null;
  let skippedBecauseOwnerExists = false;

  beforeAll(async () => {
    await ensureSystemRolesAndPermissions(prisma);
    const existingOwners = await prisma.user.count({ where: { role: { name: 'OWNER' } } });
    if (existingOwners > 0) {
      skippedBecauseOwnerExists = true;
      return;
    }

    const setupRes = await agent.post('/api/setup/owner').send({
      name: 'Test Suite Owner',
      email: `e2e-owner-${runId}@smartrestaurant.local`,
      password: 'OwnerPassword1',
      confirmPassword: 'OwnerPassword1',
    });
    expect(setupRes.status).toBe(201);
    createdOwnerId = setupRes.body.data.user.id;
    csrfToken = setupRes.body.data.csrfToken;
  });

  afterAll(async () => {
    if (createdOrderId) {
      await prisma.notification.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.customerFeedback.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.waiterCall.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.paymentEvent.deleteMany({
        where: { payment: { orderId: createdOrderId } },
      });
      await prisma.payment.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.order.deleteMany({ where: { id: createdOrderId } });
    }
    if (createdTableId) {
      await prisma.waiterCall.deleteMany({ where: { tableId: createdTableId } });
      await prisma.qrToken.deleteMany({ where: { tableId: createdTableId } });
      await prisma.restaurantTable.deleteMany({ where: { id: createdTableId } });
    }
    if (createdItemId) {
      await prisma.recipeIngredient.deleteMany({ where: { menuItemId: createdItemId } });
      await prisma.menuItem.deleteMany({ where: { id: createdItemId } });
    }
    if (createdCategoryId) {
      await prisma.menuCategory.deleteMany({ where: { id: createdCategoryId } });
    }
    if (createdInventoryId) {
      await prisma.stockTransaction.deleteMany({ where: { inventoryItemId: createdInventoryId } });
      await prisma.inventoryItem.deleteMany({ where: { id: createdInventoryId } });
    }
    if (createdSettingsId) {
      await prisma.restaurantSettings.deleteMany({ where: { id: createdSettingsId } });
    }
    if (createdOwnerId) {
      await prisma.auditLog.deleteMany({ where: { actorId: createdOwnerId } });
      await prisma.user.deleteMany({ where: { id: createdOwnerId } });
    }
    if (createdBackupFile) {
      await fs.unlink(path.join(backupDir, createdBackupFile)).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('configures restaurant, menu, inventory recipe, QR table, orders, payments, reports & backup', async () => {
    if (skippedBecauseOwnerExists) {
      // Do not mutate an already-configured live owner environment
      return;
    }

    // 1. Verify external integrations start as Not Configured
    const initSettingsRes = await agent.get('/api/settings/admin');
    expect(initSettingsRes.status).toBe(200);
    expect(initSettingsRes.body.data.integrations.RAZORPAY.configured).toBe(false);
    expect(initSettingsRes.body.data.integrations.WHATSAPP.configured).toBe(false);
    expect(initSettingsRes.body.data.integrations.CLOUDINARY.configured).toBe(false);

    // 2. Save restaurant settings
    const saveSettingsRes = await agent
      .put('/api/settings/restaurant')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Test Bistro',
        addressLine1: '100 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'India',
        phone: '+919999999999',
        email: 'desk@testbistro.local',
        currency: 'INR',
        currencySymbol: '₹',
        gstin: '29ABCDE1234F1Z5',
        taxEnabled: true,
        taxLabel: 'GST',
        taxRatePercent: 5,
        taxInclusive: false,
        openingTime: '10:00',
        closingTime: '23:00',
        defaultPrepTimeMinutes: 12,
        perItemPrepMinutes: 2,
      });
    expect(saveSettingsRes.status).toBe(200);
    createdSettingsId = saveSettingsRes.body.data.id;

    // 3. Create Category & Menu Item
    const catRes = await agent
      .post('/api/menu/categories')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: `Starters-${runId}`, sortOrder: 1 });
    expect(catRes.status).toBe(201);
    createdCategoryId = catRes.body.data.id;

    const itemRes = await agent
      .post('/api/menu/items')
      .set('X-CSRF-Token', csrfToken)
      .send({
        categoryId: createdCategoryId,
        name: 'Paneer Tikka',
        description: 'Chargrilled cottage cheese',
        price: 200,
        dietaryType: 'VEG',
        prepTimeMinutes: 15,
      });
    expect(itemRes.status).toBe(201);
    createdItemId = itemRes.body.data.id;

    // 4. Create Inventory Ingredient & Recipe Mapping
    const invRes = await agent
      .post('/api/inventory')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: `Paneer-${runId}`,
        unit: 'G',
        currentStock: 1000,
        lowStockThreshold: 300,
      });
    expect(invRes.status).toBe(201);
    createdInventoryId = invRes.body.data.id;

    const recipeRes = await agent
      .put(`/api/inventory/recipes/${createdItemId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({
        ingredients: [{ inventoryItemId: createdInventoryId, quantityRequired: 200 }],
      });
    expect(recipeRes.status).toBe(200);

    // 5. Create Table & QR Code, test tamper + regeneration revocation
    const tableRes = await agent
      .post('/api/tables')
      .set('X-CSRF-Token', csrfToken)
      .send({ tableNumber: `T-${runId}`, capacity: 4, section: 'Main' });
    expect(tableRes.status).toBe(201);
    createdTableId = tableRes.body.data.id;

    const initialUrl = new URL(tableRes.body.data.activeQr.qrUrl);
    const oldToken = initialUrl.searchParams.get('t');
    const oldSig = initialUrl.searchParams.get('s');

    // Tampered signature rejected
    const tamperedRes = await request(app).get(
      `/api/public/table-session?t=${encodeURIComponent(oldToken)}&s=deadbeefdeadbeefdeadbeefdeadbeef`
    );
    expect(tamperedRes.status).toBe(403);
    expect(tamperedRes.body.code).toBe('QR_TAMPERED');

    // Regenerate QR token -> old token revoked
    const regenRes = await agent
      .post(`/api/tables/${createdTableId}/qr/regenerate`)
      .set('X-CSRF-Token', csrfToken);
    expect(regenRes.status).toBe(200);

    const revokedRes = await request(app).get(
      `/api/public/table-session?t=${encodeURIComponent(oldToken)}&s=${encodeURIComponent(oldSig)}`
    );
    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.code).toBe('QR_REVOKED');

    const newUrl = new URL(regenRes.body.data.qrUrl);
    const qrToken = newUrl.searchParams.get('t');
    const qrSig = newUrl.searchParams.get('s');

    // 6. Online payment rejected cleanly when Razorpay is Not Configured
    const unconfiguredPayRes = await request(app)
      .post('/api/public/orders')
      .send({
        token: qrToken,
        signature: qrSig,
        idempotencyKey: `idem-online-${runId}`,
        paymentMethod: 'ONLINE',
        items: [{ menuItemId: createdItemId, quantity: 1 }],
      });
    expect(unconfiguredPayRes.status).toBe(503);
    expect(unconfiguredPayRes.body.code).toBe('INTEGRATION_NOT_CONFIGURED');

    // 7. Place Cash order + verify server price calculation (2 * 200 = 400 + 5% GST = 420)
    const idemKey = `idem-cash-${runId}`;
    const orderRes = await request(app)
      .post('/api/public/orders')
      .send({
        token: qrToken,
        signature: qrSig,
        idempotencyKey: idemKey,
        paymentMethod: 'CASH_AT_TABLE',
        items: [{ menuItemId: createdItemId, quantity: 2, specialInstructions: 'Less spicy' }],
      });
    expect(orderRes.status).toBe(201);
    createdOrderId = orderRes.body.data.id;
    expect(orderRes.body.data.subtotal).toBe(400);
    expect(orderRes.body.data.taxAmount).toBe(20);
    expect(orderRes.body.data.totalAmount).toBe(420);

    // Duplicate order prevented with same idempotencyKey
    const dupRes = await request(app)
      .post('/api/public/orders')
      .send({
        token: qrToken,
        signature: qrSig,
        idempotencyKey: idemKey,
        paymentMethod: 'CASH_AT_TABLE',
        items: [{ menuItemId: createdItemId, quantity: 2 }],
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicatePrevented).toBe(true);
    expect(dupRes.body.data.id).toBe(createdOrderId);

    // Inventory deducted atomically (1000 - 2 * 200 = 600)
    const invCheckRes = await agent.get('/api/inventory');
    const paneer = invCheckRes.body.data.find((i) => i.id === createdInventoryId);
    expect(paneer.currentStock).toBe(600);

    // 8. Verify cash payment & kitchen lifecycle transitions
    const paymentId = orderRes.body.data.payments[0].id;
    const verifyPayRes = await agent
      .post(`/api/payments/${paymentId}/verify-cash`)
      .set('X-CSRF-Token', csrfToken);
    expect(verifyPayRes.status).toBe(200);
    expect(verifyPayRes.body.data.payment.status).toBe('PAID');

    for (const nextStatus of ['ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED']) {
      const stRes = await agent
        .patch(`/api/orders/${createdOrderId}/status`)
        .set('X-CSRF-Token', csrfToken)
        .send({ status: nextStatus });
      expect(stRes.status).toBe(200);
      expect(stRes.body.data.status).toBe(nextStatus);
    }

    // 9. Verify Dashboard metrics & CSV report reflect real order
    const dashRes = await agent.get('/api/reports/dashboard');
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.salesTotal).toBeGreaterThanOrEqual(420);
    expect(dashRes.body.data.completedOrders).toBeGreaterThanOrEqual(1);

    const csvRes = await agent.get('/api/reports/export?type=orders&format=csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain(orderRes.body.data.orderNumber);

    // 10. WhatsApp notification logged as SKIPPED_UNCONFIGURED
    const notifRes = await agent.get('/api/reports/notifications');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.some((n) => n.status === 'SKIPPED_UNCONFIGURED')).toBe(true);

    // 11. Menu item with order history archives instead of deleting
    const archiveRes = await agent
      .delete(`/api/menu/items/${createdItemId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.archived).toBe(true);

    // 12. Database backup via pg_dump succeeds
    const backupResult = await runDatabaseBackup();
    createdBackupFile = backupResult.fileName;
    expect(backupResult.sizeBytes).toBeGreaterThan(0);
  });
});
