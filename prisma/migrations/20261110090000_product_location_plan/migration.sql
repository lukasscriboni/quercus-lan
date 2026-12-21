CREATE TABLE "ProductLocationArea" (
  "id" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "x" DECIMAL(9,2) NOT NULL DEFAULT 40,
  "y" DECIMAL(9,2) NOT NULL DEFAULT 40,
  "width" DECIMAL(9,2) NOT NULL DEFAULT 180,
  "height" DECIMAL(9,2) NOT NULL DEFAULT 120,
  "color" TEXT NOT NULL DEFAULT '#4f5b57',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductLocationArea_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductLocationAssignment" (
  "areaId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductLocationAssignment_pkey" PRIMARY KEY ("areaId", "productId")
);

CREATE UNIQUE INDEX "ProductLocationArea_branchId_name_key" ON "ProductLocationArea"("branchId", "name");
CREATE INDEX "ProductLocationArea_branchId_name_idx" ON "ProductLocationArea"("branchId", "name");
CREATE INDEX "ProductLocationAssignment_productId_idx" ON "ProductLocationAssignment"("productId");

ALTER TABLE "ProductLocationArea"
  ADD CONSTRAINT "ProductLocationArea_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductLocationAssignment"
  ADD CONSTRAINT "ProductLocationAssignment_areaId_fkey"
  FOREIGN KEY ("areaId") REFERENCES "ProductLocationArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductLocationAssignment"
  ADD CONSTRAINT "ProductLocationAssignment_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
