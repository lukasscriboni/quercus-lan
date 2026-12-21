import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser(PERMISSIONS.DASHBOARD_VIEW);
  if ("error" in auth) return auth.error;

  const stockRows = await db.stock.findMany({
    where: { product: { organizationId: auth.user.organizationId, isActive: true, stockMode: { not: "NONE" } } },
    select: {
      quantity: true,
      minimum: true,
      product: { select: { id: true, name: true, barcode: true, unit: true } },
      warehouse: { select: { name: true } },
    },
  });
  const products = stockRows
    .filter((row) => row.quantity.lte(row.minimum))
    .sort((first, second) => first.quantity.sub(first.minimum).comparedTo(second.quantity.sub(second.minimum)))
    .map((row) => ({
      id: row.product.id,
      name: row.product.name,
      barcode: row.product.barcode,
      unit: row.product.unit,
      quantity: row.quantity.toString(),
      minimum: row.minimum.toString(),
      warehouseName: row.warehouse.name,
    }));

  return Response.json({ products });
}
