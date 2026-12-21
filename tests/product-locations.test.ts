import { describe, expect, it } from "vitest";
import { normalizeProductLocationRect, PRODUCT_LOCATION_CANVAS } from "../lib/product-locations";

describe("plano de ubicación de productos", () => {
  it("mantiene los sectores dentro del plano", () => {
    expect(normalizeProductLocationRect({ x: 940, y: 620, width: 200, height: 100 })).toEqual({
      x: 800,
      y: 550,
      width: 200,
      height: 100,
    });
  });

  it("respeta el tamaño mínimo de una ubicación", () => {
    expect(normalizeProductLocationRect({ x: -20, y: -10, width: 2, height: 3 })).toEqual({
      x: 0,
      y: 0,
      width: 90,
      height: 70,
    });
  });

  it("limita un sector más grande que el plano", () => {
    expect(normalizeProductLocationRect({ x: 10, y: 10, width: 4000, height: 3000 })).toEqual({
      x: 0,
      y: 0,
      width: PRODUCT_LOCATION_CANVAS.width,
      height: PRODUCT_LOCATION_CANVAS.height,
    });
  });
});
