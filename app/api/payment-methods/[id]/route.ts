import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { publishEvent } from "@/lib/realtime";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  isActive: z.boolean().optional(),
}).refine((data) => data.name !== undefined || data.isActive !== undefined);

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.SETTINGS_MANAGE);
  if ("error" in auth) return auth.error;
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Los datos del medio de pago no son válidos" }, { status: 400 });
  const { id } = await context.params;

  const current = await db.paymentMethod.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } });
  if (!current) return Response.json({ error: "El medio de pago no existe" }, { status: 404 });
  if (parsed.data.name && parsed.data.name.toLocaleLowerCase("es-AR") !== current.name.toLocaleLowerCase("es-AR")) {
    const duplicate = await db.paymentMethod.findFirst({ where: { id: { not: id }, name: { equals: parsed.data.name, mode: "insensitive" } }, select: { id: true } });
    if (duplicate) return Response.json({ error: "Ya existe otro medio de pago con ese nombre" }, { status: 409 });
  }
  if (parsed.data.isActive === false && current.isActive) {
    const activeCount = await db.paymentMethod.count({ where: { isActive: true } });
    if (activeCount <= 1) return Response.json({ error: "Debe quedar al menos un medio de pago activo para poder cobrar" }, { status: 400 });
  }

  const method = await db.$transaction(async (tx) => {
    const updated = await tx.paymentMethod.update({ where: { id }, data: parsed.data, select: { id: true, name: true, isActive: true, _count: { select: { payments: true } } } });
    await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PAYMENT_METHOD_UPDATED", entityType: "PaymentMethod", entityId: id, before: current, after: { id: updated.id, name: updated.name, isActive: updated.isActive } } });
    return updated;
  });
  publishEvent("payment-methods.changed", { paymentMethodId: method.id });
  return Response.json({ method: { id: method.id, name: method.name, isActive: method.isActive, paymentCount: method._count.payments } });
}
