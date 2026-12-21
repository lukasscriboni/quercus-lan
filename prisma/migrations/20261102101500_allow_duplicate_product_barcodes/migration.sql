DROP INDEX IF EXISTS "Product_organizationId_barcode_key";

CREATE INDEX IF NOT EXISTS "Product_organizationId_barcode_idx"
ON "Product"("organizationId", "barcode");
