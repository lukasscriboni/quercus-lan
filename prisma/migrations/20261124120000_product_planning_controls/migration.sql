CREATE TYPE "ProductAvailability" AS ENUM ('ACTIVE', 'TEMPORARY', 'OUT_OF_SALE');

ALTER TABLE "Product"
ADD COLUMN "subcategory" TEXT,
ADD COLUMN "availability" "ProductAvailability" NOT NULL DEFAULT 'ACTIVE';

UPDATE "Product"
SET "availability" = CASE WHEN "isActive" THEN 'ACTIVE'::"ProductAvailability" ELSE 'OUT_OF_SALE'::"ProductAvailability" END;

ALTER TABLE "Stock"
ADD COLUMN "ideal" DECIMAL(14,3) NOT NULL DEFAULT 0,
ADD COLUMN "suggestedOrderQty" DECIMAL(14,3) NOT NULL DEFAULT 0;

CREATE TABLE "ProductAlternateSupplier" (
  "productId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductAlternateSupplier_pkey" PRIMARY KEY ("productId", "supplierId")
);

CREATE INDEX "ProductAlternateSupplier_supplierId_idx" ON "ProductAlternateSupplier"("supplierId");

ALTER TABLE "ProductAlternateSupplier"
ADD CONSTRAINT "ProductAlternateSupplier_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductAlternateSupplier"
ADD CONSTRAINT "ProductAlternateSupplier_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;
