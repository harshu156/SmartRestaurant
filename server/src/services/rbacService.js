import { prisma } from '../config/database.js';
import { PERMISSIONS, SYSTEM_ROLE_DEFINITIONS } from '../config/permissions.js';

export async function ensureSystemRolesAndPermissions(db = prisma) {
  await db.permission.createMany({
    data: PERMISSIONS.map((perm) => ({
      code: perm.code,
      description: perm.description,
    })),
    skipDuplicates: true,
  });

  const allPermissions = await db.permission.findMany();
  const permByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  await db.role.createMany({
    data: Object.entries(SYSTEM_ROLE_DEFINITIONS).map(([roleName, def]) => ({
      name: roleName,
      description: def.description,
      isSystem: true,
    })),
    skipDuplicates: true,
  });

  const allRoles = await db.role.findMany({
    where: { name: { in: Object.keys(SYSTEM_ROLE_DEFINITIONS) } },
  });
  const roleByName = new Map(allRoles.map((r) => [r.name, r.id]));

  const rolePermRows = [];
  for (const [roleName, def] of Object.entries(SYSTEM_ROLE_DEFINITIONS)) {
    const roleId = roleByName.get(roleName);
    if (!roleId) continue;
    for (const code of def.permissions) {
      const permissionId = permByCode.get(code);
      if (permissionId) {
        rolePermRows.push({ roleId, permissionId });
      }
    }
  }

  if (rolePermRows.length > 0) {
    await db.rolePermission.createMany({
      data: rolePermRows,
      skipDuplicates: true,
    });
  }
}

export function resolveEffectivePermissions(user) {
  if (!user || !user.role) return [];
  const baseCodes = new Set(
    (user.role.permissions || []).map((rp) => rp.permission?.code).filter(Boolean)
  );

  for (const ov of user.permissionOverrides || []) {
    const code = ov.permission?.code;
    if (!code) continue;
    if (ov.granted) {
      baseCodes.add(code);
    } else {
      baseCodes.delete(code);
    }
  }

  if (user.role.name === 'OWNER') {
    baseCodes.add('staff:manage');
    baseCodes.add('settings:manage');
  }

  return Array.from(baseCodes).sort();
}
