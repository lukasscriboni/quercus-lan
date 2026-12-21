import type { FiscalEnvironment, Prisma, PrismaClient } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export type FiscalReceiver = {
  documentType?: string | null;
  documentNumber?: string | null;
  name?: string | null;
  taxCondition?: string | null;
};

export function normalizeTaxId(value?: string | null) {
  return (value ?? "").replace(/\D/g, "");
}

export function isValidCuit(value?: string | null) {
  const cuit = normalizeTaxId(value);
  if (!/^\d{11}$/.test(cuit)) return false;
  const multipliers = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = multipliers.reduce((total, multiplier, index) => total + Number(cuit[index]) * multiplier, 0);
  const remainder = 11 - (sum % 11);
  const verifier = remainder === 11 ? 0 : remainder === 10 ? 9 : remainder;
  return verifier === Number(cuit[10]);
}

export function createSimulatedCae(now = Date.now()) {
  return `99${(BigInt(now) % 1_000_000_000_000n).toString().padStart(12, "0")}`;
}

export async function getFiscalReadiness(db: PrismaClient, organizationId: string) {
  const settings = await db.fiscalSettings.findUnique({ where: { organizationId } });
  const certificateConfigured = Boolean(process.env.ARCA_CERTIFICATE_PATH && process.env.ARCA_PRIVATE_KEY_PATH);
  const identityComplete = Boolean(settings?.legalName && isValidCuit(settings.taxId) && settings.taxCondition && settings.pointOfSale);
  return {
    settings,
    certificateConfigured,
    identityComplete,
    readyForSimulation: Boolean(settings?.enabled && settings.environment === "SIMULATION" && identityComplete),
    readyForHomologation: Boolean(settings?.enabled && settings.environment === "HOMOLOGATION" && identityComplete && certificateConfigured),
    readyForProduction: Boolean(settings?.enabled && settings.environment === "PRODUCTION" && identityComplete && certificateConfigured),
  };
}

export async function createPendingFiscalDocument(tx: Transaction, input: {
  organizationId: string;
  branchId: string;
  orderId: string;
  netAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  receiver?: FiscalReceiver;
}) {
  const settings = await tx.fiscalSettings.findUnique({ where: { organizationId: input.organizationId } });
  if (!settings?.enabled) throw new Error("FISCAL_NOT_ENABLED");
  if (!settings.pointOfSale || !settings.legalName || !isValidCuit(settings.taxId) || !settings.taxCondition) throw new Error("FISCAL_CONFIG_INCOMPLETE");
  if (settings.environment !== "SIMULATION" && (!process.env.ARCA_CERTIFICATE_PATH || !process.env.ARCA_PRIVATE_KEY_PATH)) throw new Error("FISCAL_CERTIFICATE_MISSING");
  const receiverNumber = normalizeTaxId(input.receiver?.documentNumber);
  if (receiverNumber && !/^\d{7,11}$/.test(receiverNumber)) throw new Error("FISCAL_RECEIVER_INVALID");

  if (settings.environment === "SIMULATION") {
    await tx.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_advisory_xact_lock(hashtext(${`fiscal-simulation-${input.branchId}-${settings.pointOfSale}-${settings.defaultDocumentType}`})) IS NULL AS locked`;
    const latest = await tx.fiscalDocument.aggregate({
      where: { branchId: input.branchId, environment: "SIMULATION", pointOfSale: settings.pointOfSale, documentType: settings.defaultDocumentType },
      _max: { number: true },
    });
    const issuedAt = new Date();
    const caeExpiresAt = new Date(issuedAt);
    caeExpiresAt.setDate(caeExpiresAt.getDate() + 10);
    const simulatedCae = createSimulatedCae();
    return tx.fiscalDocument.create({
      data: {
        branchId: input.branchId,
        orderId: input.orderId,
        status: "AUTHORIZED",
        environment: "SIMULATION",
        documentType: settings.defaultDocumentType,
        pointOfSale: settings.pointOfSale,
        number: (latest._max.number ?? 0) + 1,
        receiverDocumentType: input.receiver?.documentType || (receiverNumber ? "DNI" : "CONSUMIDOR_FINAL"),
        receiverDocumentNumber: receiverNumber || null,
        receiverName: input.receiver?.name?.trim() || null,
        receiverTaxCondition: input.receiver?.taxCondition?.trim() || "CONSUMIDOR_FINAL",
        netAmount: input.netAmount,
        taxAmount: input.taxAmount,
        totalAmount: input.totalAmount,
        cae: simulatedCae,
        caeExpiresAt,
        issuedAt,
        requestPayload: { source: "LOCAL_SIMULATOR", version: 1 },
        responsePayload: { result: "A", simulated: true, message: "Autorización local de prueba sin validez fiscal" },
      },
    });
  }

  return tx.fiscalDocument.create({
    data: {
      branchId: input.branchId,
      orderId: input.orderId,
      environment: settings.environment as FiscalEnvironment,
      documentType: settings.defaultDocumentType,
      pointOfSale: settings.pointOfSale,
      receiverDocumentType: input.receiver?.documentType || (receiverNumber ? "DNI" : "CONSUMIDOR_FINAL"),
      receiverDocumentNumber: receiverNumber || null,
      receiverName: input.receiver?.name?.trim() || null,
      receiverTaxCondition: input.receiver?.taxCondition?.trim() || "CONSUMIDOR_FINAL",
      netAmount: input.netAmount,
      taxAmount: input.taxAmount,
      totalAmount: input.totalAmount,
      requestPayload: { source: "SALE_CHECKOUT", version: 1 },
    },
  });
}
