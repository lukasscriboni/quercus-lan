type QuantityValue = number | string | { toString(): string };

type QuantityItem = { quantity: QuantityValue };
type KitchenItem = QuantityItem & { kitchenStationId: string | null; status: string };
type ProductItem = QuantityItem & { productId: string };
type SaleLine = { id: string; productId?: string; name: string; quantity: QuantityValue; total: number };

function quantityAsNumber(value: QuantityValue) {
  const quantity = Number(value.toString());
  return Number.isFinite(quantity) ? quantity : 0;
}

export function sumItemQuantities(items: QuantityItem[]) {
  return items.reduce((total, item) => total + quantityAsNumber(item.quantity), 0);
}

export function itemQuantitiesByProduct(items: ProductItem[]) {
  return items.reduce<Record<string, number>>((quantities, item) => {
    quantities[item.productId] = (quantities[item.productId] ?? 0) + quantityAsNumber(item.quantity);
    return quantities;
  }, {});
}

export function groupSaleLines(items: SaleLine[]) {
  const grouped = new Map<string, { id: string; productId?: string; name: string; quantity: number; total: number }>();
  for (const item of items) {
    const quantity = quantityAsNumber(item.quantity);
    const unitPrice = quantity > 0 ? item.total / quantity : item.total;
    const key = item.productId || `${item.name}\u0000${unitPrice.toFixed(4)}`;
    const current = grouped.get(key);
    if (current) {
      current.quantity += quantity;
      current.total += item.total;
    } else {
      grouped.set(key, { id: item.id, productId: item.productId, name: item.name, quantity, total: item.total });
    }
  }
  return [...grouped.values()];
}

export function summarizePendingKitchenItems(items: KitchenItem[]) {
  const pending = items.filter((item) => item.status === "PENDING");
  return {
    lines: pending.length,
    quantity: sumItemQuantities(pending),
  };
}
