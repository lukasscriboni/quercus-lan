process.env.DATABASE_URL ||= "postgresql://quercus@127.0.0.1:55432/quercus";

const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

const modulesRoot = path.resolve(__dirname, "..", "resources", "app", "node_modules");
const modulePaths = [modulesRoot];
const packageStore = path.join(modulesRoot, ".pnpm");
if (fs.existsSync(packageStore)) {
  for (const entry of fs.readdirSync(packageStore, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const packageModules = path.join(packageStore, entry.name, "node_modules");
    if (fs.existsSync(packageModules)) modulePaths.push(packageModules);
  }
}
process.env.NODE_PATH = [...modulePaths, process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
Module._initPaths();

const { PrismaClient } = require(path.join(modulesRoot, "@prisma", "client"));
const initialPassword = require("node:crypto").randomBytes(12).toString("hex");
const ADMIN_PASSWORD_HASH = require("bcryptjs").hashSync(initialPassword, 12);

const db = new PrismaClient();
const permissionDescriptions = {
  "dashboard.view": "Ver tablero operativo",
  "products.view": "Consultar productos y categorías",
  "products.write": "Crear y modificar productos",
  "products.import": "Importar productos por CSV",
  "stock.view": "Consultar stock e historial",
  "stock.adjust": "Registrar ajustes de stock",
  "floor.view": "Consultar salón y mesas",
  "floor.manage": "Editar sectores y salón",
  "orders.view": "Consultar pedidos",
  "orders.write": "Crear y modificar pedidos",
  "kitchen.view": "Consultar comandas",
  "kitchen.write": "Actualizar comandas",
  "cash.view": "Consultar caja",
  "cash.write": "Operar y cerrar caja",
  "reports.view": "Consultar reportes",
  "users.manage": "Administrar usuarios y permisos",
  "settings.manage": "Administrar configuración",
  "audit.view": "Consultar auditoría",
};

async function main() {
  const organization = await db.organization.upsert({
    where: { id: "org_quercus" },
    update: {},
    create: { id: "org_quercus", name: "Quercus" },
  });
  const branch = await db.branch.upsert({
    where: { id: "branch_principal" },
    update: {},
    create: { id: "branch_principal", organizationId: organization.id, name: "Principal" },
  });

  for (const [key, description] of Object.entries(permissionDescriptions)) {
    await db.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
  }

  const role = await db.role.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: "ADMIN" } },
    update: { isSystem: true },
    create: { organizationId: organization.id, name: "ADMIN", isSystem: true },
  });
  const permissions = await db.permission.findMany({ where: { key: { in: Object.keys(permissionDescriptions) } } });
  await db.rolePermission.deleteMany({ where: { roleId: role.id } });
  await db.rolePermission.createMany({
    data: permissions.map((permission) => ({ roleId: role.id, permissionId: permission.id })),
    skipDuplicates: true,
  });

  await db.user.upsert({
    where: { organizationId_username: { organizationId: organization.id, username: "admin" } },
    update: { displayName: "Administrador", roleId: role.id, isActive: true },
    create: {
      organizationId: organization.id,
      roleId: role.id,
      username: "admin",
      displayName: "Administrador",
      passwordHash: ADMIN_PASSWORD_HASH,
    },
  });

  await db.warehouse.upsert({
    where: { branchId_name: { branchId: branch.id, name: "Depósito principal" } },
    update: { isDefault: true, isActive: true },
    create: { id: "warehouse_main", branchId: branch.id, name: "Depósito principal", isDefault: true, isActive: true },
  });
  await db.cashRegister.upsert({
    where: { branchId_name: { branchId: branch.id, name: "Caja principal" } },
    update: { isActive: true },
    create: { branchId: branch.id, name: "Caja principal", isActive: true },
  });
  for (const name of ["Efectivo", "Tarjeta", "Transferencia", "QR"]) {
    await db.paymentMethod.upsert({ where: { name }, update: { isActive: true }, create: { name, isActive: true } });
  }
  await db.kitchenStation.upsert({
    where: { branchId_name: { branchId: branch.id, name: "COCINA" } },
    update: { type: "KITCHEN", isActive: true },
    create: { id: "station_kitchen", branchId: branch.id, name: "COCINA", type: "KITCHEN", isActive: true },
  });
  await db.kitchenStation.upsert({
    where: { branchId_name: { branchId: branch.id, name: "BAR" } },
    update: { type: "BAR", isActive: true },
    create: { id: "station_bar", branchId: branch.id, name: "BAR", type: "BAR", isActive: true },
  });

  const counts = await Promise.all([
    db.product.count(),
    db.supplier.count(),
    db.order.count(),
    db.user.count(),
    db.role.count(),
    db.paymentMethod.count(),
  ]);
  if (counts[0] !== 0 || counts[1] !== 0 || counts[2] !== 0 || counts[3] !== 1 || counts[4] !== 1 || counts[5] < 1) {
    throw new Error(`La base inicial no quedó limpia: productos=${counts[0]}, proveedores=${counts[1]}, pedidos=${counts[2]}, usuarios=${counts[3]}, roles=${counts[4]}, mediosDePago=${counts[5]}`);
  }

  console.log("Base principal limpia creada. Usuario: admin | Clave: " + initialPassword);
  console.log("Guarda esta clave antes de continuar. No se vuelve a mostrar.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
