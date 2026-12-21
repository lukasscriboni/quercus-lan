CREATE TYPE "FiscalEnvironment" AS ENUM ('HOMOLOGATION', 'PRODUCTION');
CREATE TYPE "FiscalDocumentStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'REJECTED', 'CANCELLED');

CREATE TABLE "FiscalSettings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "environment" "FiscalEnvironment" NOT NULL DEFAULT 'HOMOLOGATION',
    "legalName" TEXT,
    "taxId" TEXT,
    "taxCondition" TEXT,
    "grossIncomeNumber" TEXT,
    "activityStartDate" TIMESTAMP(3),
    "defaultDocumentType" TEXT NOT NULL DEFAULT 'B',
    "pointOfSale" INTEGER,
    "certificateAlias" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FiscalSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FiscalDocument" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "FiscalDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "environment" "FiscalEnvironment" NOT NULL,
    "documentType" TEXT NOT NULL,
    "pointOfSale" INTEGER NOT NULL,
    "number" INTEGER,
    "receiverDocumentType" TEXT,
    "receiverDocumentNumber" TEXT,
    "receiverName" TEXT,
    "receiverTaxCondition" TEXT,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "cae" TEXT,
    "caeExpiresAt" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "requestPayload" JSONB,
    "responsePayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FiscalDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FiscalSettings_organizationId_key" ON "FiscalSettings"("organizationId");
CREATE UNIQUE INDEX "FiscalDocument_orderId_key" ON "FiscalDocument"("orderId");
CREATE UNIQUE INDEX "FiscalDocument_pointOfSale_documentType_number_key" ON "FiscalDocument"("pointOfSale", "documentType", "number");
CREATE INDEX "FiscalDocument_branchId_status_createdAt_idx" ON "FiscalDocument"("branchId", "status", "createdAt");
CREATE INDEX "FiscalDocument_cae_idx" ON "FiscalDocument"("cae");

ALTER TABLE "FiscalSettings" ADD CONSTRAINT "FiscalSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FiscalDocument" ADD CONSTRAINT "FiscalDocument_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FiscalDocument" ADD CONSTRAINT "FiscalDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
