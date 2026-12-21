import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureDefaultPaymentMethods } from "@/lib/payment-methods";
import { PERMISSIONS } from "@/lib/permissions";
import { publishEvent } from "@/lib/realtime";

const createSchema = z.object({ name: z.string().trim().min(2).max(60) });

export async function GET() {
  const auth = await requireApiUser(PERMISSIONS.SETTINGS_MANAGE);
  if ("error" in auth) return auth.error;

  await ensureDefaultPaymentMethods(db);
  const methods = await db.paymentMethod.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, name: true, isActive: true, _count: { select: { payments: true } } },
  });
  return Response.json({ methods: methods.map((method) => ({ ...method, paymentCount: method._count.payments, _count: undefined })) });
}

export async function POST(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.SETTINGS_MANAGE);
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Ingresá un nombre de entre 2 y 60 caracteres" }, { status: 400 });

  const duplicate = await db.paymentMethod.findFirst({ where: { name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true } });
  if (duplicate) return Response.json({ error: "Ya existe un medio de pago con ese nombre" }, { status: 409 });

  const method = await db.$transaction(async (tx) => {
    const created = await tx.paymentMethod.create({ data: { name: parsed.data.name }, select: { id: true, name: true, isActive: true } });
    await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PAYMENT_METHOD_CREATED", entityType: "PaymentMethod", entityId: created.id, after: created } });
    return created;
  });
  publishEvent("payment-methods.changed", { paymentMethodId: method.id });
  return Response.json({ method: { ...method, paymentCount: 0 } }, { status: 201 });
}
