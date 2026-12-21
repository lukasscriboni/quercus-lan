import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeProductLocationRect } from "@/lib/product-locations";

const updateSchema = z.object({
  version: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(80),
  x: z.coerce.number().finite(),
  y: z.coerce.number().finite(),
  width: z.coerce.number().finite(),
  height: z.coerce.number().finite(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  productIds: z.array(z.string().min(1)).max(5000),
});

function serialize(area: {
  id: string; name: string; x: unknown; y: unknown; width: unknown; height: unknown; color: string; version: number;
  assignments: Array<{ product: { id: string; name: string; barcode: string | null } }>;
}) {
  return { id: area.id, name: area.name, x: Number(area.x), y: Number(area.y), width: Number(area.width), height: Number(area.height), color: area.color, version: area.version, products: area.assignments.map((item) => item.product) };
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá los datos de la ubicación" }, { status: 400 });
  const { id } = await context.params;
  const before = await db.productLocationArea.findFirst({ where: { id, branch: { organizationId: auth.user.organizationId } }, include: { assignments: true } });
  if (!before) return Response.json({ error: "La ubicación ya no existe" }, { status: 404 });
  const duplicate = await db.productLocationArea.findFirst({ where: { branchId: before.branchId, id: { not: id }, name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true } });
  if (duplicate) return Response.json({ error: "Ya existe una ubicación con ese nombre" }, { status: 409 });
  const productIds = [...new Set(parsed.data.productIds)];
  const validProducts = await db.product.count({ where: { id: { in: productIds }, organizationId: auth.user.organizationId, isActive: true } });
  if (validProducts !== productIds.length) return Response.json({ error: "Hay productos que ya no están disponibles" }, { status: 400 });
  const rect = normalizeProductLocationRect(parsed.data);
  try {
    const area = await db.$transaction(async (tx) => {
      const changed = await tx.productLocationArea.updateMany({ where: { id, version: parsed.data.version }, data: { name: parsed.data.name, color: parsed.data.color, ...rect, version: { increment: 1 } } });
      if (changed.count !== 1) throw new Error("CONFLICT");
      await tx.productLocationAssignment.deleteMany({ where: { areaId: id, productId: { notIn: productIds } } });
      const existingIds = new Set(before.assignments.map((item) => item.productId));
      const addedIds = productIds.filter((productId) => !existingIds.has(productId));
      if (addedIds.length) await tx.productLocationAssignment.createMany({ data: addedIds.map((productId) => ({ areaId: id, productId })), skipDuplicates: true });
      await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATION_UPDATED", entityType: "ProductLocationArea", entityId: id, before: { name: before.name, productIds: before.assignments.map((item) => item.productId) }, after: { name: parsed.data.name, productIds, ...rect } } });
      return tx.productLocationArea.findUniqueOrThrow({ where: { id }, include: { assignments: { include: { product: { select: { id: true, name: true, barcode: true } } } } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return Response.json({ area: serialize(area) });
  } catch (error) {
    const message = error instanceof Error && error.message === "CONFLICT" ? "La ubicación cambió en otra terminal. Recargá el plano." : "No se pudo guardar la ubicación";
    return Response.json({ error: message }, { status: 409 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const version = Number(new URL(request.url).searchParams.get("version"));
  const area = await db.productLocationArea.findFirst({ where: { id, branch: { organizationId: auth.user.organizationId } } });
  if (!area) return Response.json({ error: "La ubicación ya no existe" }, { status: 404 });
  if (area.version !== version) return Response.json({ error: "La ubicación cambió en otra terminal. Recargá antes de eliminar." }, { status: 409 });
  await db.$transaction(async (tx) => {
    await tx.productLocationArea.delete({ where: { id } });
    await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATION_DELETED", entityType: "ProductLocationArea", entityId: id, before: { name: area.name } } });
  });
  return Response.json({ ok: true });
}
