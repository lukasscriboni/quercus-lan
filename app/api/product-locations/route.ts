import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeProductLocationRect } from "@/lib/product-locations";
import { productSearchFilters } from "@/lib/product-search";

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  x: z.coerce.number().finite().default(40),
  y: z.coerce.number().finite().default(40),
  width: z.coerce.number().finite().default(180),
  height: z.coerce.number().finite().default(120),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#4f5b57"),
});

function areaResponse(area: {
  id: string; name: string; x: unknown; y: unknown; width: unknown; height: unknown; color: string; version: number;
  assignments: Array<{ product: { id: string; name: string; barcode: string | null } }>;
  spots: Array<{ id: string; name: string; x: unknown; y: unknown; width: unknown; height: unknown; color: string; version: number; assignments: Array<{ product: { id: string; name: string; barcode: string | null } }> }>;
}) {
  return {
    id: area.id,
    name: area.name,
    x: Number(area.x),
    y: Number(area.y),
    width: Number(area.width),
    height: Number(area.height),
    color: area.color,
    version: area.version,
    products: area.assignments.map(({ product }) => product),
    spots: area.spots.map((spot) => ({ id: spot.id, name: spot.name, x: Number(spot.x), y: Number(spot.y), width: Number(spot.width), height: Number(spot.height), color: spot.color, version: spot.version, products: spot.assignments.map(({ product }) => product) })),
  };
}

async function firstBranch(organizationId: string) {
  return db.branch.findFirst({ where: { organizationId }, orderBy: { createdAt: "asc" }, select: { id: true } });
}

export async function GET(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_VIEW);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() ?? "";
  if (query) {
    const requestedMode = url.searchParams.get("mode");
    const mode = requestedMode === "barcode" || requestedMode === "name" ? requestedMode : "all";
    const filters = productSearchFilters(query, mode);
    const where: Prisma.ProductWhereInput = { organizationId: auth.user.organizationId, isActive: true, ...(filters.length ? { AND: filters } : {}) };
    const products = await db.product.findMany({ where, orderBy: [{ normalizedName: "asc" }, { id: "asc" }], take: 50, select: { id: true, name: true, barcode: true } });
    return Response.json({ products });
  }
  const branch = await firstBranch(auth.user.organizationId);
  if (!branch) return Response.json({ error: "No hay una sucursal configurada" }, { status: 404 });
  const areas = await db.productLocationArea.findMany({
    where: { branchId: branch.id },
    orderBy: [{ name: "asc" }],
    include: {
      assignments: { include: { product: { select: { id: true, name: true, barcode: true } } } },
      spots: { orderBy: [{ name: "asc" }], include: { assignments: { include: { product: { select: { id: true, name: true, barcode: true } } } } } },
    },
  });
  return Response.json({ areas: areas.map(areaResponse), products: [] });
}

export async function POST(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá el nombre y el tamaño de la ubicación" }, { status: 400 });
  const branch = await firstBranch(auth.user.organizationId);
  if (!branch) return Response.json({ error: "No hay una sucursal configurada" }, { status: 404 });
  const duplicate = await db.productLocationArea.findFirst({
    where: { branchId: branch.id, name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true },
  });
  if (duplicate) return Response.json({ error: "Ya existe una ubicación con ese nombre" }, { status: 409 });
  const rect = normalizeProductLocationRect(parsed.data);
  const area = await db.$transaction(async (tx) => {
    const created = await tx.productLocationArea.create({ data: { branchId: branch.id, name: parsed.data.name, color: parsed.data.color, ...rect } });
    await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_LOCATION_CREATED", entityType: "ProductLocationArea", entityId: created.id, after: { name: created.name, ...rect } } });
    return created;
  });
  return Response.json({ area: { ...areaResponse({ ...area, assignments: [], spots: [] }), products: [], spots: [] } }, { status: 201 });
}
