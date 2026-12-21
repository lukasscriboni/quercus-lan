import { describe, expect, it } from "vitest";
import { groupSaleLines, itemQuantitiesByProduct, sumItemQuantities, summarizePendingKitchenItems } from "../lib/order-item-summary";

describe("resumen de consumiciones", () => {
  it("suma las unidades cargadas aunque estén en líneas distintas", () => {
    expect(sumItemQuantities([{ quantity: "2" }, { quantity: 1 }, { quantity: "0.5" }])).toBe(3.5);
  });

  it("cuenta para cocina todos los productos pendientes, aunque todavía no tengan estación", () => {
    expect(summarizePendingKitchenItems([
      { quantity: "2", kitchenStationId: "cocina", status: "PENDING" },
      { quantity: "1", kitchenStationId: "barra", status: "SENT" },
      { quantity: "3", kitchenStationId: null, status: "PENDING" },
      { quantity: "0.5", kitchenStationId: "cocina", status: "PENDING" },
    ])).toEqual({ lines: 3, quantity: 5.5 });
  });

  it("agrupa las unidades por producto para mostrarlas en la búsqueda", () => {
    expect(itemQuantitiesByProduct([
      { productId: "café", quantity: "1" },
      { productId: "agua", quantity: "2" },
      { productId: "café", quantity: "3" },
    ])).toEqual({ café: 4, agua: 2 });
  });

  it("agrupa líneas repetidas del mismo producto en el cobro", () => {
    expect(groupSaleLines([
      { id: "línea-1", productId: "producto-14", name: "Pinta clásica", quantity: "1", total: 6000 },
      { id: "línea-2", productId: "producto-14", name: "Pinta clásica", quantity: "2", total: 12000 },
      { id: "línea-3", productId: "otro", name: "Pinta clásica", quantity: "1", total: 7000 },
    ])).toEqual([
      { id: "línea-1", productId: "producto-14", name: "Pinta clásica", quantity: 3, total: 18000 },
      { id: "línea-3", productId: "otro", name: "Pinta clásica", quantity: 1, total: 7000 },
    ]);
  });
});
