import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const schema = z.object({
  areaIds: z.array(z.string().min(1)).max(500),
  spotIds: z.array(z.string().min(1)).max(2000),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_VIEW);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const product = await db.product.findFirst({ where: { id, organizationId: auth.user.organizationId }, select: { id: true } });
  if (!product) return Response.json({ error: "Producto inexistente" }, { status: 404 });
  const branch = await db.branch.findFirst({ where: { organizationId: auth.user.organizationId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!branch) return Response.json({ error: "No hay una sucursal configurada" }, { status: 404 });
  const areas = await db.productLocationArea.findMany({
    where: { branchId: branch.id },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      x: true,
      y: true,
      width: true,
      height: true,
      color: true,
      assignments: { where: { productId: id }, select: { productId: true } },
      spots: { orderBy: { name: "asc" }, select: { id: true, name: true, x: true, y: true, width: true, height: true, color: true, assignments: { where: { productId: id }, select: { productId: true } } } },
    },
  });
  return Response.json({
    areas: areas.map((area) => ({
      id: area.id,
      name: area.name,
      x: Number(area.x),
      y: Number(area.y),
      width: Number(area.width),
      height: Number(area.height),
      color: area.color,
      assigned: area.assignments.length > 0,
      spots: area.spots.map((spot) => ({ id: spot.id, name: spot.name, x: Number(spot.x), y: Number(spot.y), width: Number(spot.width), height: Number(spot.height), color: spot.color, assigned: spot.assignments.length > 0 })),
    })),
  });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá las ubicaciones elegidas" }, { status: 400 });
  const { id } = await context.params;
  const areaIds = [...new Set(parsed.data.areaIds)];
  const spotIds = [...new Set(parsed.data.spotIds)];
  try {
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id, organizationId: auth.user.organizationId }, select: { id: true } });
      if (!product) throw new Error("NOT_FOUND");
      const [validAreas, validSpots] = await Promise.all([
        tx.productLocationArea.count({ where: { id: { in: areaIds }, branch: { organizationId: auth.user.organizationId } } }),
        tx.productLocationSpot.count({ where: { id: { in: spotIds }, area: { branch: { organizationId: auth.user.organizationId } } } }),
      ]);
      if (validAreas !== areaIds.length || validSpots !== spotIds.length) throw new Error("INVALID_LOCATION");
      await tx.productLocationAssignment.deleteMany({ where: { productId: id } });
      await tx.productLocationSpotAssignment.deleteMany({ where: { productId: id } });
      if (areaIds.length) await tx.productLocationAssignment.createMany({ data: areaIds.map((areaId) => ({ areaId, productId: id })) });
      if (spotIds.length) await tx.productLocationSpotAssignment.createMany({ data: spotIds.map((spotId) => ({ spotId, productId: id })) });
      await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATIONS_UPDATED", entityType: "Product", entityId: id, after: { areaIds, spotIds } } });
      return { areaIds, spotIds };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") return Response.json({ error: "Producto inexistente" }, { status: 404 });
    if (message === "INVALID_LOCATION") return Response.json({ error: "Una ubicación elegida ya no está disponible" }, { status: 400 });
    return Response.json({ error: "No se pudieron guardar las ubicaciones" }, { status: 409 });
  }
}
