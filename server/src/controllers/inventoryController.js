import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';

export const createInventoryItemSchema = z.object({
  name: z.string().trim().min(2, 'Ingredient name is required.').max(120),
  sku: z.string().trim().max(50).optional().or(z.literal('')).nullable(),
  unit: z.enum(['KG', 'G', 'L', 'ML', 'PCS', 'PACK', 'BOX']),
  currentStock: z.coerce.number().min(0).default(0),
  lowStockThreshold: z.coerce.number().min(0).default(0),
  unitCost: z.coerce.number().min(0).optional().nullable(),
});

export const updateInventoryItemSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  sku: z.string().trim().max(50).optional().nullable(),
  unit: z.enum(['KG', 'G', 'L', 'ML', 'PCS', 'PACK', 'BOX']).optional(),
  lowStockThreshold: z.coerce.number().min(0).optional(),
  unitCost: z.coerce.number().min(0).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const stockTransactionSchema = z.object({
  type: z.enum(['ADDITION', 'DEDUCTION', 'ADJUSTMENT', 'WASTAGE']),
  quantity: z.coerce.number().positive('Quantity must be greater than zero.'),
  reason: z.string().trim().min(2, 'Reason is required.').max(300),
});

export const setMenuRecipeSchema = z.object({
  ingredients: z.array(
    z.object({
      inventoryItemId: z.string().uuid(),
      quantityRequired: z.coerce.number().positive(),
    })
  ),
});

function formatInventory(item) {
  const current = Number(item.currentStock);
  const threshold = Number(item.lowStockThreshold);
  return {
    ...item,
    currentStock: current,
    lowStockThreshold: threshold,
    unitCost: item.unitCost !== null ? Number(item.unitCost) : null,
    isLowStock: current <= threshold,
  };
}

export async function handleListInventory(req, res, next) {
  try {
    const { lowStockOnly, search } = req.query;
    const items = await prisma.inventoryItem.findMany({
      where: {
        isActive: true,
        ...(search ? { name: { contains: String(search), mode: 'insensitive' } } : {}),
      },
      orderBy: { name: 'asc' },
    });

    let formatted = items.map(formatInventory);
    if (lowStockOnly === 'true') {
      formatted = formatted.filter((i) => i.isLowStock);
    }

    res.json({ ok: true, data: formatted });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateInventoryItem(req, res, next) {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: {
          name: req.body.name,
          sku: req.body.sku || null,
          unit: req.body.unit,
          currentStock: req.body.currentStock.toFixed(3),
          lowStockThreshold: req.body.lowStockThreshold.toFixed(3),
          unitCost:
            req.body.unitCost !== undefined && req.body.unitCost !== null
              ? req.body.unitCost.toFixed(2)
              : null,
        },
      });

      if (req.body.currentStock > 0) {
        await tx.stockTransaction.create({
          data: {
            inventoryItemId: item.id,
            type: 'ADDITION',
            quantityChange: req.body.currentStock.toFixed(3),
            previousStock: '0.000',
            newStock: req.body.currentStock.toFixed(3),
            reason: 'Initial opening stock',
            performedById: req.user.id,
          },
        });
      }

      await recordAuditLog(tx, {
        actor: req.user,
        action: 'INVENTORY_ITEM_CREATED',
        entityType: 'InventoryItem',
        entityId: item.id,
        req,
        details: { name: item.name, initialStock: req.body.currentStock },
      });

      return item;
    });

    res.status(201).json({ ok: true, data: formatInventory(created) });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateInventoryItem(req, res, next) {
  try {
    const updated = await prisma.inventoryItem.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.sku !== undefined ? { sku: req.body.sku || null } : {}),
        ...(req.body.unit !== undefined ? { unit: req.body.unit } : {}),
        ...(req.body.lowStockThreshold !== undefined
          ? { lowStockThreshold: req.body.lowStockThreshold.toFixed(3) }
          : {}),
        ...(req.body.unitCost !== undefined
          ? { unitCost: req.body.unitCost !== null ? req.body.unitCost.toFixed(2) : null }
          : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'INVENTORY_ITEM_UPDATED',
      entityType: 'InventoryItem',
      entityId: updated.id,
      req,
      details: req.body,
    });

    res.json({ ok: true, data: formatInventory(updated) });
  } catch (err) {
    next(err);
  }
}

export async function handleRecordStockTransaction(req, res, next) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id: req.params.id } });
      if (!item) {
        throw new AppError('Inventory item not found.', 404, 'NOT_FOUND');
      }

      const prevStock = Number(item.currentStock);
      const qty = Number(req.body.quantity);
      let delta = 0;
      let nextStock = prevStock;

      if (req.body.type === 'ADDITION') {
        delta = qty;
        nextStock = Number((prevStock + qty).toFixed(3));
      } else if (req.body.type === 'DEDUCTION' || req.body.type === 'WASTAGE') {
        if (prevStock < qty) {
          throw new AppError(
            `Cannot deduct ${qty} ${item.unit}; only ${prevStock} ${item.unit} available.`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }
        delta = -qty;
        nextStock = Number((prevStock - qty).toFixed(3));
      } else if (req.body.type === 'ADJUSTMENT') {
        // Adjustment sets exact new stock level or adjusts directly; treat quantity as exact target stock
        nextStock = Number(qty.toFixed(3));
        delta = Number((nextStock - prevStock).toFixed(3));
      }

      const updatedItem = await tx.inventoryItem.update({
        where: { id: item.id },
        data: { currentStock: nextStock.toFixed(3) },
      });

      const txRecord = await tx.stockTransaction.create({
        data: {
          inventoryItemId: item.id,
          type: req.body.type,
          quantityChange: delta.toFixed(3),
          previousStock: prevStock.toFixed(3),
          newStock: nextStock.toFixed(3),
          reason: req.body.reason,
          performedById: req.user.id,
        },
        include: {
          performedBy: { select: { id: true, name: true } },
        },
      });

      await recordAuditLog(tx, {
        actor: req.user,
        action: 'STOCK_TRANSACTION_RECORDED',
        entityType: 'InventoryItem',
        entityId: item.id,
        req,
        details: {
          type: req.body.type,
          previousStock: prevStock,
          newStock: nextStock,
          reason: req.body.reason,
        },
      });

      return { item: updatedItem, transaction: txRecord };
    });

    res.status(201).json({
      ok: true,
      data: {
        item: formatInventory(result.item),
        transaction: {
          ...result.transaction,
          quantityChange: Number(result.transaction.quantityChange),
          previousStock: Number(result.transaction.previousStock),
          newStock: Number(result.transaction.newStock),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleListStockTransactions(req, res, next) {
  try {
    const { inventoryItemId, limit } = req.query;
    const rows = await prisma.stockTransaction.findMany({
      where: inventoryItemId ? { inventoryItemId: String(inventoryItemId) } : {},
      orderBy: { createdAt: 'desc' },
      take: Math.min(300, Math.max(1, Number(limit || 100))),
      include: {
        inventoryItem: { select: { id: true, name: true, unit: true } },
        performedBy: { select: { id: true, name: true } },
      },
    });

    res.json({
      ok: true,
      data: rows.map((r) => ({
        ...r,
        quantityChange: Number(r.quantityChange),
        previousStock: Number(r.previousStock),
        newStock: Number(r.newStock),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetMenuRecipe(req, res, next) {
  try {
    const rows = await prisma.recipeIngredient.findMany({
      where: { menuItemId: req.params.menuItemId },
      include: { inventoryItem: true },
    });

    res.json({
      ok: true,
      data: rows.map((r) => ({
        id: r.id,
        menuItemId: r.menuItemId,
        inventoryItemId: r.inventoryItemId,
        quantityRequired: Number(r.quantityRequired),
        inventoryItem: formatInventory(r.inventoryItem),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function handleSetMenuRecipe(req, res, next) {
  try {
    const menuItem = await prisma.menuItem.findUnique({ where: { id: req.params.menuItemId } });
    if (!menuItem) {
      return next(new AppError('Menu item not found.', 404, 'NOT_FOUND'));
    }

    const saved = await prisma.$transaction(async (tx) => {
      await tx.recipeIngredient.deleteMany({ where: { menuItemId: menuItem.id } });

      if (req.body.ingredients.length > 0) {
        await tx.recipeIngredient.createMany({
          data: req.body.ingredients.map((ing) => ({
            menuItemId: menuItem.id,
            inventoryItemId: ing.inventoryItemId,
            quantityRequired: ing.quantityRequired.toFixed(3),
          })),
        });
      }

      return tx.recipeIngredient.findMany({
        where: { menuItemId: menuItem.id },
        include: { inventoryItem: true },
      });
    });

    res.json({
      ok: true,
      data: saved.map((r) => ({
        id: r.id,
        menuItemId: r.menuItemId,
        inventoryItemId: r.inventoryItemId,
        quantityRequired: Number(r.quantityRequired),
        inventoryItem: formatInventory(r.inventoryItem),
      })),
    });
  } catch (err) {
    next(err);
  }
}
