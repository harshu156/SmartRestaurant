import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { getEnvConfig } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import { ensureSystemRolesAndPermissions, resolveEffectivePermissions } from './rbacService.js';

const BCRYPT_ROUNDS = 12;

export function signAuthJwt(user) {
  const { jwtSecret, jwtExpiresIn } = getEnvConfig();
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new AppError('JWT_SECRET is not securely configured on the server.', 500, 'CONFIG_ERROR');
  }
  return jwt.sign(
    {
      sub: user.id,
      tv: user.tokenVersion,
      role: user.role.name,
    },
    jwtSecret,
    { expiresIn: jwtExpiresIn }
  );
}

export function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    isActive: user.isActive,
    role: user.role?.name || null,
    roleId: user.roleId,
    permissions: resolveEffectivePermissions(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export async function getSetupStatus() {
  const [ownerCount, settings] = await Promise.all([
    prisma.user.count({
      where: {
        role: { name: 'OWNER' },
      },
    }),
    prisma.restaurantSettings.findFirst({
      select: { isConfigured: true, name: true },
    }),
  ]);

  return {
    ownerExists: ownerCount > 0,
    restaurantConfigured: Boolean(settings?.isConfigured),
    setupCompleted: ownerCount > 0 && Boolean(settings?.isConfigured),
  };
}

export async function createInitialOwner({ name, email, password, phone }, req) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const createdUser = await prisma.$transaction(async (tx) => {
    // Advisory lock prevents concurrent first-run race conditions
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(90421001)`;

    const existingOwnerCount = await tx.user.count({
      where: { role: { name: 'OWNER' } },
    });

    if (existingOwnerCount > 0) {
      throw new AppError(
        'Initial owner account has already been created. Setup route is permanently locked.',
        403,
        'SETUP_LOCKED'
      );
    }

    await ensureSystemRolesAndPermissions(tx);

    const ownerRole = await tx.role.findUnique({ where: { name: 'OWNER' } });
    if (!ownerRole) {
      throw new AppError('OWNER system role could not be initialized.', 500, 'ROLE_INIT_FAILED');
    }

    const user = await tx.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        phone: phone?.trim() || null,
        passwordHash,
        roleId: ownerRole.id,
        isActive: true,
      },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
        permissionOverrides: { include: { permission: true } },
      },
    });

    await recordAuditLog(tx, {
      actor: user,
      action: 'INITIAL_OWNER_CREATED',
      entityType: 'User',
      entityId: user.id,
      req,
      details: { email: user.email },
    });

    return user;
  });

  const token = signAuthJwt(createdUser);
  return { user: sanitizeUser(createdUser), token };
}

export async function authenticateUser({ email, password }, req) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
      permissionOverrides: { include: { permission: true } },
    },
  });

  if (!user) {
    await recordAuditLog(prisma, {
      action: 'LOGIN_FAILED',
      entityType: 'User',
      req,
      details: { email: normalizedEmail, reason: 'USER_NOT_FOUND' },
    });
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    await recordAuditLog(prisma, {
      actor: user,
      action: 'LOGIN_BLOCKED_INACTIVE',
      entityType: 'User',
      entityId: user.id,
      req,
    });
    throw new AppError('Your account has been deactivated. Contact the owner.', 403, 'ACCOUNT_INACTIVE');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    await recordAuditLog(prisma, {
      actor: user,
      action: 'LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      req,
      details: { reason: 'BAD_PASSWORD' },
    });
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
      permissionOverrides: { include: { permission: true } },
    },
  });

  await recordAuditLog(prisma, {
    actor: updated,
    action: 'LOGIN_SUCCESS',
    entityType: 'User',
    entityId: updated.id,
    req,
  });

  const token = signAuthJwt(updated);
  return { user: sanitizeUser(updated), token };
}

export async function loadAuthenticatedUser(userId, tokenVersion) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
      permissionOverrides: { include: { permission: true } },
    },
  });

  if (!user || !user.isActive || user.tokenVersion !== tokenVersion) {
    return null;
  }

  return user;
}
