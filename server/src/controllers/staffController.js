import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import { sanitizeUser } from '../services/authService.js';

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().min(7).max(20).optional().or(z.literal('')),
  roleId: z.string().uuid(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must contain at least one number.'),
});

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(20).optional().nullable(),
  roleId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
});

export const setStaffPermissionsSchema = z.object({
  overrides: z.array(
    z.object({
      permissionCode: z.string().min(1),
      granted: z.boolean(),
    })
  ),
});

export const resetStaffPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
});

const userWithRbacInclude = {
  role: {
    include: {
      permissions: { include: { permission: true } },
    },
  },
  permissionOverrides: { include: { permission: true } },
};

export async function handleGetStaffMeta(_req, res, next) {
  try {
    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        orderBy: { name: 'asc' },
        include: {
          permissions: { include: { permission: true } },
        },
      }),
      prisma.permission.findMany({ orderBy: { code: 'asc' } }),
    ]);

    res.json({
      ok: true,
      data: {
        roles: roles.map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
          permissions: r.permissions.map((rp) => rp.permission.code),
        })),
        permissions,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleListStaff(_req, res, next) {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      include: userWithRbacInclude,
    });

    res.json({
      ok: true,
      data: users.map((u) => ({
        ...sanitizeUser(u),
        overrides: u.permissionOverrides.map((ov) => ({
          permissionCode: ov.permission.code,
          granted: ov.granted,
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateStaff(req, res, next) {
  try {
    const role = await prisma.role.findUnique({ where: { id: req.body.roleId } });
    if (!role) {
      return next(new AppError('Selected role does not exist.', 400, 'INVALID_ROLE'));
    }

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const created = await prisma.user.create({
      data: {
        name: req.body.name.trim(),
        email: req.body.email.trim().toLowerCase(),
        phone: req.body.phone?.trim() || null,
        passwordHash,
        roleId: role.id,
        isActive: true,
      },
      include: userWithRbacInclude,
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'STAFF_CREATED',
      entityType: 'User',
      entityId: created.id,
      req,
      details: { email: created.email, role: role.name },
    });

    res.status(201).json({
      ok: true,
      data: { ...sanitizeUser(created), overrides: [] },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateStaff(req, res, next) {
  try {
    const { id } = req.params;
    const target = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!target) {
      return next(new AppError('Staff user not found.', 404, 'NOT_FOUND'));
    }

    if (req.body.roleId) {
      const nextRole = await prisma.role.findUnique({ where: { id: req.body.roleId } });
      if (!nextRole) {
        return next(new AppError('Target role not found.', 400, 'INVALID_ROLE'));
      }
      if (target.role.name === 'OWNER' && nextRole.name !== 'OWNER') {
        const activeOwnerCount = await prisma.user.count({
          where: { role: { name: 'OWNER' }, isActive: true },
        });
        if (activeOwnerCount <= 1) {
          return next(
            new AppError('Cannot demote the last active restaurant owner.', 400, 'LAST_OWNER')
          );
        }
      }
    }

    if (req.body.isActive === false && target.role.name === 'OWNER') {
      const activeOwnerCount = await prisma.user.count({
        where: { role: { name: 'OWNER' }, isActive: true },
      });
      if (activeOwnerCount <= 1) {
        return next(
          new AppError('Cannot deactivate the last active restaurant owner.', 400, 'LAST_OWNER')
        );
      }
    }

    const shouldBumpTokenVersion =
      req.body.isActive === false || (req.body.roleId && req.body.roleId !== target.roleId);

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name.trim() } : {}),
        ...(req.body.phone !== undefined ? { phone: req.body.phone?.trim() || null } : {}),
        ...(req.body.roleId !== undefined ? { roleId: req.body.roleId } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        ...(shouldBumpTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
      },
      include: userWithRbacInclude,
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'STAFF_UPDATED',
      entityType: 'User',
      entityId: updated.id,
      req,
      details: req.body,
    });

    res.json({
      ok: true,
      data: {
        ...sanitizeUser(updated),
        overrides: updated.permissionOverrides.map((ov) => ({
          permissionCode: ov.permission.code,
          granted: ov.granted,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleSetStaffPermissions(req, res, next) {
  try {
    const { id } = req.params;
    const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) {
      return next(new AppError('Staff user not found.', 404, 'NOT_FOUND'));
    }

    const permissions = await prisma.permission.findMany();
    const permByCode = new Map(permissions.map((p) => [p.code, p]));

    for (const item of req.body.overrides) {
      if (!permByCode.has(item.permissionCode)) {
        return next(
          new AppError(`Unknown permission code: ${item.permissionCode}`, 400, 'INVALID_PERMISSION')
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.userPermissionOverride.deleteMany({ where: { userId: id } });

      if (req.body.overrides.length > 0) {
        await tx.userPermissionOverride.createMany({
          data: req.body.overrides.map((ov) => ({
            userId: id,
            permissionId: permByCode.get(ov.permissionCode).id,
            granted: ov.granted,
          })),
        });
      }

      const user = await tx.user.update({
        where: { id },
        data: { tokenVersion: { increment: 1 } },
        include: userWithRbacInclude,
      });

      await recordAuditLog(tx, {
        actor: req.user,
        action: 'STAFF_PERMISSIONS_UPDATED',
        entityType: 'User',
        entityId: id,
        req,
        details: { overrides: req.body.overrides },
      });

      return user;
    });

    res.json({
      ok: true,
      data: {
        ...sanitizeUser(updated),
        overrides: updated.permissionOverrides.map((ov) => ({
          permissionCode: ov.permission.code,
          granted: ov.granted,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleResetStaffPassword(req, res, next) {
  try {
    const { id } = req.params;
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      return next(new AppError('Staff user not found.', 404, 'NOT_FOUND'));
    }

    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    await prisma.user.update({
      where: { id },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'STAFF_PASSWORD_RESET',
      entityType: 'User',
      entityId: id,
      req,
    });

    res.json({ ok: true, message: 'Staff password reset successfully.' });
  } catch (err) {
    next(err);
  }
}
