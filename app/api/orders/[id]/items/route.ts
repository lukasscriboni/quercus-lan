import { KitchenTicketStatus, OrderItemStatus, OrderStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { sendOrderItemToKitchen, syncPendingKitchenQuantity } from "@/lib/kitchen";
import { enqueueKitchenTicketPrint } from "@/lib/kitchen-print-queue";
import { lineTotal, recalculateOrder, serializable, serializeOrder } from "@/lib/order-service";
import { applyOrderStockDelta } from "@/lib/order-stock";
import { PERMISSIONS } from "@/lib/permissions";
import { publishEvent } from "@/lib/realtime";

const schema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().positive().max(100).default(1),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.ORDERS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Consumición inválida" }, { status: 400 });
  const { id } = await context.params;
  try {
    const result = await serializable(async (tx) => {
      const current = await tx.order.findFirst({ where: { id, branch: { organizationId: auth.user.organizationId } } });
      if (!current) throw new Error("NOT_FOUND");
      if (![OrderStatus.OPEN, OrderStatus.IN_PROGRESS, OrderStatus.READY].some((status) => status === current.status)) throw new Error("NOT_EDITABLE");
      const product = await tx.product.findFirst({ where: { id: parsed.data.productId, organizationId: auth.user.organizationId, isActive: true } });
      if (!product) throw new Error("PRODUCT_NOT_FOUND");
      const quantity = new Prisma.Decimal(parsed.data.quantity);
      const notes = parsed.data.notes || null;
      const existing = await tx.orderItem.findFirst({
        where: {
          orderId: current.id,
          productId: product.id,
          kitchenStationId: product.kitchenStationId,
          unitPrice: product.price,
          notes,
          OR: [
            { status: OrderItemStatus.PENDING },
            {
              status: OrderItemStatus.SENT,
              ticketItems: {
                some: { kitchenTicket: { status: KitchenTicketStatus.NEW } },
                every: { kitchenTicket: { status: KitchenTicketStatus.NEW } },
              },
            },
          ],
        },
        include: { ticketItems: { include: { kitchenTicket: { select: { id: true, status: true } } } } },
        orderBy: { createdAt: "desc" },
      });
      let itemId: string;
      let kitchenTicketId: string | null = null;
      let merged = false;
      if (existing) {
        const nextQuantity = existing.quantity.add(quantity);
        if (nextQuantity.gt(100)) throw new Error("MAX_QUANTITY");
        await tx.orderItem.update({
          where: { id: existing.id },
          data: { quantity: nextQuantity, total: lineTotal(existing.unitPrice, nextQuantity, existing.discount), version: { increment: 1 } },
        });
        await syncPendingKitchenQuantity(tx, existing.id, nextQuantity);
        itemId = existing.id;
        kitchenTicketId = existing.ticketItems.find((row) => row.kitchenTicket.status === KitchenTicketStatus.NEW)?.kitchenTicket.id ?? null;
        merged = true;
      } else {
        const item = await tx.orderItem.create({
          data: {
            orderId: current.id,
            productId: product.id,
            kitchenStationId: product.kitchenStationId,
            nameSnapshot: product.name,
            quantity,
            unitPrice: product.price,
            costSnapshot: product.cost,
            total: lineTotal(product.price, quantity),
            notes,
          },
        });
        itemId = item.id;
        kitchenTicketId = product.kitchenStationId
          ? await sendOrderItemToKitchen(tx, {
              orderId: current.id,
              orderNumber: current.number,
              orderItemId: item.id,
              kitchenStationId: product.kitchenStationId,
              quantity,
            })
          : null;
      }
      const stockChanged = await applyOrderStockDelta(tx, {
        branchId: current.branchId,
        orderId: current.id,
        orderNumber: current.number,
        orderItemId: itemId,
        productId: product.id,
        quantityDelta: quantity,
        userId: auth.user.id,
      });
      const updated = await recalculateOrder(tx, current.id, true);
      await tx.auditLog.create({
        data: {
          organizationId: auth.user.organizationId,
          userId: auth.user.id,
          action: "ORDER_ITEM_ADDED",
          entityType: "OrderItem",
          entityId: itemId,
          metadata: { orderId: current.id, productId: product.id, quantity: quantity.toString(), unitPrice: product.price.toString(), merged, automaticKitchenDispatch: Boolean(kitchenTicketId) },
        },
      });
      return { order: updated, stockChanged, kitchenTicketId, orderItemId: itemId, merged, addedQuantity: quantity.toString() };
    });
    publishEvent("orders.changed", { orderId: id, tableId: result.order.diningTableId ?? undefined });
    if (result.stockChanged) publishEvent("stock.changed", { orderId: id });
    if (result.kitchenTicketId) publishEvent("kitchen.changed", { ticketId: result.kitchenTicketId, orderId: id });
    if (result.kitchenTicketId) void enqueueKitchenTicketPrint(
      result.kitchenTicketId,
      [result.orderItemId],
      result.merged ? { [result.orderItemId]: result.addedQuantity } : undefined,
    ).catch(() => undefined);
    return Response.json({ order: serializeOrder(result.order) }, { status: result.merged ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") return Response.json({ error: "Cuenta inexistente" }, { status: 404 });
    if (message === "PRODUCT_NOT_FOUND") return Response.json({ error: "Producto inexistente o inactivo" }, { status: 404 });
    if (message === "NOT_EDITABLE") return Response.json({ error: "La cuenta ya fue solicitada y no admite nuevas consumiciones" }, { status: 409 });
    if (message === "MAX_QUANTITY") return Response.json({ error: "La cantidad máxima por producto es 100" }, { status: 400 });
    if (message === "WAREHOUSE_NOT_FOUND") return Response.json({ error: "No hay una ubicación de stock configurada" }, { status: 409 });
    if (message === "STOCK_CONFLICT") return Response.json({ error: "El stock cambió en otra terminal. Volvé a intentar." }, { status: 409 });
    if (message === "KITCHEN_LOCKED") return Response.json({ error: "La comanda ya está siendo preparada" }, { status: 409 });
    return Response.json({ error: "No se pudo agregar la consumición" }, { status: 409 });
  }
}
