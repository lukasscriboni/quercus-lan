export const PRICE_STEP = 100;

export function isValidProductPrice(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value % PRICE_STEP === 0;
}

export function calculatePriceFromCost(costValue: number | string, markupValue: number | string) {
  const cost = Number(costValue);
  const markup = Number(markupValue);
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(markup) || markup < 0) return 0;
  return Math.round((cost * (1 + markup / 100)) / PRICE_STEP) * PRICE_STEP;
}

export function calculateMarkupFromPrice(costValue: number | string, priceValue: number | string) {
  const cost = Number(costValue);
  const price = Number(priceValue);
  if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price) || price < 0) return "";
  return String(Math.max(0, Math.round(((price / cost - 1) * 100) * 100) / 100));
}
