import { KitchenTicketStatus, OrderItemStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { itemStatusForTicket, nextKitchenTicketStatus, summarizeKitchenCoordination } from "../lib/kitchen";

describe("flujo de comandas", () => {
  it("avanza únicamente por el circuito operativo", () => {
    expect(nextKitchenTicketStatus(KitchenTicketStatus.NEW)).toBe(KitchenTicketStatus.DELIVERED);
    expect(nextKitchenTicketStatus(KitchenTicketStatus.PREPARING)).toBe(KitchenTicketStatus.DELIVERED);
    expect(nextKitchenTicketStatus(KitchenTicketStatus.READY)).toBe(KitchenTicketStatus.DELIVERED);
    expect(nextKitchenTicketStatus(KitchenTicketStatus.DELIVERED)).toBeNull();
    expect(nextKitchenTicketStatus(KitchenTicketStatus.CANCELLED)).toBeNull();
  });

  it("sincroniza el estado de los productos con la comanda", () => {
    expect(itemStatusForTicket(KitchenTicketStatus.NEW)).toBe(OrderItemStatus.SENT);
    expect(itemStatusForTicket(KitchenTicketStatus.PREPARING)).toBe(OrderItemStatus.PREPARING);
    expect(itemStatusForTicket(KitchenTicketStatus.READY)).toBe(OrderItemStatus.READY);
    expect(itemStatusForTicket(KitchenTicketStatus.DELIVERED)).toBe(OrderItemStatus.DELIVERED);
    expect(itemStatusForTicket(KitchenTicketStatus.CANCELLED)).toBe(OrderItemStatus.CANCELLED);
  });

  it("agrupa el resumen del otro sector por pedido y producto", () => {
    const result = summarizeKitchenCoordination([
      { orderId: "order-1", stationId: "bar-1", stationType: "BAR", stationName: "Barra", itemName: "Pinta clásica", quantity: "1", notes: null },
      { orderId: "order-1", stationId: "bar-1", stationType: "BAR", stationName: "Barra", itemName: "Pinta clásica", quantity: "1", notes: null },
      { orderId: "order-2", stationId: "kitchen-1", stationType: "KITCHEN", stationName: "Cocina", itemName: "Pancho", quantity: "4", notes: "Sin mostaza" },
    ]);

    expect(result.get("order-1")).toEqual([{ stationType: "BAR", stationName: "Barra", items: [{ name: "Pinta clásica", quantity: "2", notes: null }] }]);
    expect(result.get("order-2")).toEqual([{ stationType: "KITCHEN", stationName: "Cocina", items: [{ name: "Pancho", quantity: "4", notes: "Sin mostaza" }] }]);
  });
});
