import { FiscalEnvironment } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getFiscalReadiness, isValidCuit, normalizeTaxId } from "@/lib/fiscal";
import { PERMISSIONS } from "@/lib/permissions";

const schema = z.object({
  enabled: z.boolean(),
  environment: z.nativeEnum(FiscalEnvironment),
  legalName: z.string().trim().max(160).nullable(),
  taxId: z.string().trim().max(20).nullable(),
  taxCondition: z.string().trim().max(80).nullable(),
  grossIncomeNumber: z.string().trim().max(40).nullable(),
  activityStartDate: z.string().trim().nullable(),
  defaultDocumentType: z.enum(["A", "B", "C"]),
  pointOfSale: z.coerce.number().int().min(1).max(99999).nullable(),
  certificateAlias: z.string().trim().max(120).nullable(),
});

export async function GET() {
  const auth = await requireApiUser(PERMISSIONS.SETTINGS_MANAGE);
  if ("error" in auth) return auth.error;
  const readiness = await getFiscalReadiness(db, auth.user.organizationId);
  return Response.json({
    settings: readiness.settings ? { ...readiness.settings, activityStartDate: readiness.settings.activityStartDate?.toISOString().slice(0, 10) ?? null } : null,
    certificateConfigured: readiness.certificateConfigured,
    identityComplete: readiness.identityComplete,
    readyForSimulation: readiness.readyForSimulation,
    readyForHomologation: readiness.readyForHomologation,
    readyForProduction: readiness.readyForProduction,
  });
}

export async function PUT(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.SETTINGS_MANAGE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá los datos fiscales ingresados" }, { status: 400 });
  const data = parsed.data;
  const taxId = normalizeTaxId(data.taxId);
  if (taxId && !isValidCuit(taxId)) return Response.json({ error: "El CUIT no es válido" }, { status: 400 });
  if (data.environment === FiscalEnvironment.PRODUCTION && data.enabled) {
    return Response.json({ error: "La activación de producción queda bloqueada hasta completar y aprobar la homologación" }, { status: 409 });
  }
  const settings = await db.fiscalSettings.upsert({
    where: { organizationId: auth.user.organizationId },
    create: { organizationId: auth.user.organizationId, ...data, taxId: taxId || null, activityStartDate: data.activityStartDate ? new Date(`${data.activityStartDate}T12:00:00.000Z`) : null },
    update: { ...data, taxId: taxId || null, activityStartDate: data.activityStartDate ? new Date(`${data.activityStartDate}T12:00:00.000Z`) : null },
  });
  await db.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "FISCAL_SETTINGS_UPDATED", entityType: "FiscalSettings", entityId: settings.id, after: { enabled: settings.enabled, environment: settings.environment, legalName: settings.legalName, taxId: settings.taxId, taxCondition: settings.taxCondition, pointOfSale: settings.pointOfSale } } });
  return GET();
}
