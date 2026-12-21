import type { Prisma, PrismaClient } from "@prisma/client";

type PaymentMethodClient = Pick<PrismaClient, "paymentMethod"> | Pick<Prisma.TransactionClient, "paymentMethod">;

export const DEFAULT_PAYMENT_METHODS = ["Efectivo", "Tarjeta", "Transferencia", "QR"] as const;

export async function ensureDefaultPaymentMethods(client: PaymentMethodClient) {
  const [count, activeCount] = await Promise.all([
    client.paymentMethod.count(),
    client.paymentMethod.count({ where: { isActive: true } }),
  ]);
  if (activeCount > 0) return;

  if (count > 0) {
    const cash = await client.paymentMethod.findFirst({ where: { name: { equals: "Efectivo", mode: "insensitive" } }, select: { id: true } });
    const fallback = cash ?? await client.paymentMethod.findFirst({ orderBy: [{ name: "asc" }], select: { id: true } });
    if (fallback) await client.paymentMethod.update({ where: { id: fallback.id }, data: { isActive: true } });
    return;
  }

  await Promise.all(DEFAULT_PAYMENT_METHODS.map((name) => client.paymentMethod.upsert({
    where: { name },
    update: { isActive: true },
    create: { name, isActive: true },
  })));
}
