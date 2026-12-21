process.env.DATABASE_URL ||= "postgresql://quercus@localhost:5432/quercus";

const { PrismaClient } = require("../resources/app/node_modules/@prisma/client");
const { hash } = require("../resources/app/node_modules/bcryptjs");

const db = new PrismaClient();
const permissions = [
  "dashboard.view", "products.view", "products.write", "products.import",
  "stock.view", "stock.adjust", "floor.view", "floor.manage", "orders.view",
  "orders.write", "kitchen.view", "kitchen.write", "cash.view", "cash.write",
  "reports.view", "users.manage", "settings.manage", "audit.view",
];

async function main() {
  const organization = await db.organization.upsert({
    where: { id: "org_quercus" },
    update: { name: "Quercus" },
    create: { id: "org_quercus", name: "Quercus" },
  });
  const branch = await db.branch.upsert({
    where: { id: "branch_principal" },
    update: { name: "Principal" },
    create: { id: "branch_principal", organizationId: organization.id, name: "Principal" },
  });
  for (const key of permissions) {
    await db.permission.upsert({ where: { key }, update: {}, create: { key, description: key } });
  }
  const role = await db.role.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: "ADMIN" } },
    update: { isSystem: true },
    create: { organizationId: organization.id, name: "ADMIN", isSystem: true },
  });
  const permissionRows = await db.permission.findMany({ where: { key: { in: permissions } } });
  await db.rolePermission.deleteMany({ where: { roleId: role.id } });
  await db.rolePermission.createMany({ data: permissionRows.map((permission) => ({ roleId: role.id, permissionId: permission.id })) });
  await db.user.upsert({
    where: { organizationId_username: { organizationId: organization.id, username: "admin" } },
    update: { displayName: "Administrador", roleId: role.id, isActive: true },
    create: { organizationId: organization.id, roleId: role.id, username: "admin", displayName: "Administrador", passwordHash: await hash("admin123", 12) },
  });
  await db.cashRegister.upsert({ where: { branchId_name: { branchId: branch.id, name: "Caja principal" } }, update: {}, create: { branchId: branch.id, name: "Caja principal" } });
  console.log("Base nueva creada. Usuario: admin | Clave: admin123");
}

main().catch((error) => { console.error(error); process.exit(1); }).finally(() => db.$disconnect());
