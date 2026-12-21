import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeProductLocationRect } from "@/lib/product-locations";

const schema = z.object({
  version: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(80),
  x: z.coerce.number().finite(), y: z.coerce.number().finite(), width: z.coerce.number().finite(), height: z.coerce.number().finite(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  productIds: z.array(z.string().min(1)).max(5000),
});

function serialize(spot: { id: string; name: string; x: unknown; y: unknown; width: unknown; height: unknown; color: string; version: number; assignments: Array<{ product: { id: string; name: string; barcode: string | null } }> }) {
  return { id: spot.id, name: spot.name, x: Number(spot.x), y: Number(spot.y), width: Number(spot.width), height: Number(spot.height), color: spot.color, version: spot.version, products: spot.assignments.map(({ product }) => product) };
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá los datos del lugar específico" }, { status: 400 });
  const { id } = await context.params;
  const before = await db.productLocationSpot.findFirst({ where: { id, area: { branch: { organizationId: auth.user.organizationId } } }, include: { assignments: true } });
  if (!before) return Response.json({ error: "El lugar específico ya no existe" }, { status: 404 });
  const duplicate = await db.productLocationSpot.findFirst({ where: { areaId: before.areaId, id: { not: id }, name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true } });
  if (duplicate) return Response.json({ error: "Ya existe un lugar con ese nombre dentro de la ubicación" }, { status: 409 });
  const productIds = [...new Set(parsed.data.productIds)];
  const valid = await db.product.count({ where: { id: { in: productIds }, organizationId: auth.user.organizationId, isActive: true } });
  if (valid !== productIds.length) return Response.json({ error: "Hay productos que ya no están disponibles" }, { status: 400 });
  const rect = normalizeProductLocationRect(parsed.data);
  try {
    const spot = await db.$transaction(async (tx) => {
      const changed = await tx.productLocationSpot.updateMany({ where: { id, version: parsed.data.version }, data: { name: parsed.data.name, color: parsed.data.color, ...rect, version: { increment: 1 } } });
      if (changed.count !== 1) throw new Error("CONFLICT");
      await tx.productLocationSpotAssignment.deleteMany({ where: { spotId: id, productId: { notIn: productIds } } });
      const existing = new Set(before.assignments.map((item) => item.productId));
      const added = productIds.filter((productId) => !existing.has(productId));
      if (added.length) await tx.productLocationSpotAssignment.createMany({ data: added.map((productId) => ({ spotId: id, productId })), skipDuplicates: true });
      await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATION_SPOT_UPDATED", entityType: "ProductLocationSpot", entityId: id, before: { name: before.name, productIds: before.assignments.map((item) => item.productId) }, after: { name: parsed.data.name, productIds, ...rect } } });
      return tx.productLocationSpot.findUniqueOrThrow({ where: { id }, include: { assignments: { include: { product: { select: { id: true, name: true, barcode: true } } } } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return Response.json({ spot: serialize(spot) });
  } catch (error) {
    return Response.json({ error: error instanceof Error && error.message === "CONFLICT" ? "El lugar cambió en otra terminal. Recargá el plano." : "No se pudo guardar el lugar" }, { status: 409 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const version = Number(new URL(request.url).searchParams.get("version"));
  const spot = await db.productLocationSpot.findFirst({ where: { id, area: { branch: { organizationId: auth.user.organizationId } } } });
  if (!spot) return Response.json({ error: "El lugar específico ya no existe" }, { status: 404 });
  if (spot.version !== version) return Response.json({ error: "El lugar cambió en otra terminal. Recargá antes de eliminar." }, { status: 409 });
  await db.productLocationSpot.delete({ where: { id } });
  return Response.json({ ok: true });
}
