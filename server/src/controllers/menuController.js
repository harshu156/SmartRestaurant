import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import { storeUploadedImage } from '../services/uploadService.js';

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required.').max(80),
  description: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid('Valid category is required.'),
  name: z.string().trim().min(2, 'Item name is required.').max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
  price: z.coerce.number().positive('Price must be greater than 0.').max(999999),
  dietaryType: z.enum(['VEG', 'NON_VEG', 'VEGAN', 'EGG']).default('VEG'),
  isAvailable: z.boolean().default(true),
  prepTimeMinutes: z.coerce.number().int().min(1).max(240).default(15),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  imageUrl: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
});

export const updateMenuItemSchema = createMenuItemSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

function formatMenuItem(item) {
  return {
    ...item,
    price: Number(item.price),
  };
}

export async function handleListCategories(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const categories = await prisma.menuCategory.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: {
            items: { where: { isArchived: false } },
          },
        },
      },
    });

    res.json({ ok: true, data: categories });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateCategory(req, res, next) {
  try {
    const created = await prisma.menuCategory.create({
      data: {
        name: req.body.name,
        description: req.body.description || null,
        sortOrder: req.body.sortOrder,
        isActive: req.body.isActive,
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_CATEGORY_CREATED',
      entityType: 'MenuCategory',
      entityId: created.id,
      req,
      details: { name: created.name },
    });

    res.status(201).json({ ok: true, data: created });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateCategory(req, res, next) {
  try {
    const updated = await prisma.menuCategory.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.description !== undefined ? { description: req.body.description || null } : {}),
        ...(req.body.sortOrder !== undefined ? { sortOrder: req.body.sortOrder } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_CATEGORY_UPDATED',
      entityType: 'MenuCategory',
      entityId: updated.id,
      req,
      details: req.body,
    });

    res.json({ ok: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function handleDeleteCategory(req, res, next) {
  try {
    const itemCount = await prisma.menuItem.count({
      where: { categoryId: req.params.id },
    });
    if (itemCount > 0) {
      return next(
        new AppError(
          'Cannot delete category while menu items belong to it. Archive or reassign those items first.',
          400,
          'CATEGORY_IN_USE'
        )
      );
    }

    await prisma.menuCategory.delete({ where: { id: req.params.id } });
    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_CATEGORY_DELETED',
      entityType: 'MenuCategory',
      entityId: req.params.id,
      req,
    });

    res.json({ ok: true, message: 'Category deleted.' });
  } catch (err) {
    next(err);
  }
}

export async function handleListMenuItems(req, res, next) {
  try {
    const { categoryId, dietaryType, search, availableOnly, includeArchived } = req.query;
    const where = {
      ...(includeArchived === 'true' ? {} : { isArchived: false }),
      ...(categoryId ? { categoryId } : {}),
      ...(dietaryType ? { dietaryType } : {}),
      ...(availableOnly === 'true' ? { isAvailable: true } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: String(search), mode: 'insensitive' } },
              { description: { contains: String(search), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const items = await prisma.menuItem.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        category: { select: { id: true, name: true, isActive: true } },
      },
    });

    res.json({ ok: true, data: items.map(formatMenuItem) });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateMenuItem(req, res, next) {
  try {
    const category = await prisma.menuCategory.findUnique({ where: { id: req.body.categoryId } });
    if (!category) {
      return next(new AppError('Menu category not found.', 404, 'CATEGORY_NOT_FOUND'));
    }

    const created = await prisma.menuItem.create({
      data: {
        categoryId: req.body.categoryId,
        name: req.body.name,
        description: req.body.description || null,
        price: req.body.price.toFixed(2),
        dietaryType: req.body.dietaryType,
        isAvailable: req.body.isAvailable,
        prepTimeMinutes: req.body.prepTimeMinutes,
        sortOrder: req.body.sortOrder,
        imageUrl: req.body.imageUrl || null,
      },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_ITEM_CREATED',
      entityType: 'MenuItem',
      entityId: created.id,
      req,
      details: { name: created.name, price: Number(created.price) },
    });

    res.status(201).json({ ok: true, data: formatMenuItem(created) });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateMenuItem(req, res, next) {
  try {
    if (req.body.categoryId) {
      const category = await prisma.menuCategory.findUnique({ where: { id: req.body.categoryId } });
      if (!category) {
        return next(new AppError('Menu category not found.', 404, 'CATEGORY_NOT_FOUND'));
      }
    }

    const updated = await prisma.menuItem.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.categoryId !== undefined ? { categoryId: req.body.categoryId } : {}),
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.description !== undefined ? { description: req.body.description || null } : {}),
        ...(req.body.price !== undefined ? { price: req.body.price.toFixed(2) } : {}),
        ...(req.body.dietaryType !== undefined ? { dietaryType: req.body.dietaryType } : {}),
        ...(req.body.isAvailable !== undefined ? { isAvailable: req.body.isAvailable } : {}),
        ...(req.body.isArchived !== undefined ? { isArchived: req.body.isArchived } : {}),
        ...(req.body.prepTimeMinutes !== undefined
          ? { prepTimeMinutes: req.body.prepTimeMinutes }
          : {}),
        ...(req.body.sortOrder !== undefined ? { sortOrder: req.body.sortOrder } : {}),
        ...(req.body.imageUrl !== undefined ? { imageUrl: req.body.imageUrl || null } : {}),
      },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_ITEM_UPDATED',
      entityType: 'MenuItem',
      entityId: updated.id,
      req,
      details: req.body,
    });

    res.json({ ok: true, data: formatMenuItem(updated) });
  } catch (err) {
    next(err);
  }
}

export async function handleUploadMenuItemImage(req, res, next) {
  try {
    const existing = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return next(new AppError('Menu item not found.', 404, 'NOT_FOUND'));
    }

    const uploaded = await storeUploadedImage(req.file, 'menu');
    const updated = await prisma.menuItem.update({
      where: { id: existing.id },
      data: {
        imageUrl: uploaded.url,
        imagePublicId: uploaded.publicId,
      },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_ITEM_IMAGE_UPDATED',
      entityType: 'MenuItem',
      entityId: updated.id,
      req,
      details: { storage: uploaded.storage },
    });

    res.json({
      ok: true,
      data: {
        item: formatMenuItem(updated),
        storage: uploaded.storage,
        cloudinaryConfigured: uploaded.cloudinaryConfigured,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleArchiveOrDeleteMenuItem(req, res, next) {
  try {
    const { id } = req.params;
    const orderRefCount = await prisma.orderItem.count({ where: { menuItemId: id } });

    if (orderRefCount > 0 || req.query.archive === 'true') {
      const archived = await prisma.menuItem.update({
        where: { id },
        data: { isArchived: true, isAvailable: false },
      });
      await recordAuditLog(prisma, {
        actor: req.user,
        action: 'MENU_ITEM_ARCHIVED',
        entityType: 'MenuItem',
        entityId: id,
        req,
        details: { historicalOrders: orderRefCount },
      });
      return res.json({
        ok: true,
        archived: true,
        message: 'Menu item archived to preserve order history.',
        data: formatMenuItem(archived),
      });
    }

    await prisma.menuItem.delete({ where: { id } });
    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'MENU_ITEM_DELETED',
      entityType: 'MenuItem',
      entityId: id,
      req,
    });
    res.json({ ok: true, archived: false, message: 'Menu item deleted.' });
  } catch (err) {
    next(err);
  }
}
