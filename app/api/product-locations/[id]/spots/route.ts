import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeProductLocationRect } from "@/lib/product-locations";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  x: z.coerce.number().finite().default(40),
  y: z.coerce.number().finite().default(40),
  width: z.coerce.number().finite().default(180),
  height: z.coerce.number().finite().default(120),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#59615e"),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá los datos del lugar específico" }, { status: 400 });
  const { id: areaId } = await context.params;
  const area = await db.productLocationArea.findFirst({ where: { id: areaId, branch: { organizationId: auth.user.organizationId } }, select: { id: true } });
  if (!area) return Response.json({ error: "La ubicación general ya no existe" }, { status: 404 });
  const duplicate = await db.productLocationSpot.findFirst({ where: { areaId, name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true } });
  if (duplicate) return Response.json({ error: "Ya existe un lugar con ese nombre dentro de la ubicación" }, { status: 409 });
  const rect = normalizeProductLocationRect(parsed.data);
  const spot = await db.$transaction(async (tx) => {
    const created = await tx.productLocationSpot.create({ data: { areaId, name: parsed.data.name, color: parsed.data.color, ...rect } });
    await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATION_SPOT_CREATED", entityType: "ProductLocationSpot", entityId: created.id, after: { areaId, name: created.name, ...rect } } });
    return created;
  });
  return Response.json({ spot: { id: spot.id, name: spot.name, x: Number(spot.x), y: Number(spot.y), width: Number(spot.width), height: Number(spot.height), color: spot.color, version: spot.version, products: [] } }, { status: 201 });
}
