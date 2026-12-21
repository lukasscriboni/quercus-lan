import { PurchaseOrderStatus } from "@prisma/client";
import { can, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { publishEvent } from "@/lib/realtime";

export async function PATCH(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.STOCK_VIEW);
  if ("error" in auth) return auth.error;
  if (!can(auth.user, PERMISSIONS.USERS_MANAGE)) return Response.json({ error: "Solo el administrador puede confirmar que el pedido fue realizado" }, { status: 403 });
  const { id } = await context.params;
  const order = await db.purchaseOrder.findFirst({ where: { id, branch: { organizationId: auth.user.organizationId } }, select: { id: true, number: true, status: true } });
  if (!order) return Response.json({ error: "El pedido no existe" }, { status: 404 });
  if (order.status !== PurchaseOrderStatus.DRAFT) return Response.json({ error: "El pedido ya cambió de estado" }, { status: 409 });
  const updated = await db.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.ORDERED, orderedAt: new Date(), version: { increment: 1 } }, select: { id: true, number: true, status: true, orderedAt: true } });
  await db.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PURCHASE_ORDER_PLACED", entityType: "PurchaseOrder", entityId: id, before: { status: order.status }, after: { status: updated.status, orderedAt: updated.orderedAt } } });
  publishEvent("purchases.changed", { purchaseOrderId: id, status: updated.status });
  return Response.json({ order: updated });
}
