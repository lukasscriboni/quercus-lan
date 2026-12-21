export const PRODUCT_LOCATION_CANVAS = { width: 1000, height: 650 } as const;

export type ProductLocationRect = { x: number; y: number; width: number; height: number };

export function normalizeProductLocationRect(rect: ProductLocationRect): ProductLocationRect {
  const width = Math.min(PRODUCT_LOCATION_CANVAS.width, Math.max(90, rect.width));
  const height = Math.min(PRODUCT_LOCATION_CANVAS.height, Math.max(70, rect.height));
  return {
    x: Math.min(PRODUCT_LOCATION_CANVAS.width - width, Math.max(0, rect.x)),
    y: Math.min(PRODUCT_LOCATION_CANVAS.height - height, Math.max(0, rect.y)),
    width,
    height,
  };
}
