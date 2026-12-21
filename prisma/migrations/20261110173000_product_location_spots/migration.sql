CREATE TABLE "ProductLocationSpot" (
  "id" TEXT NOT NULL,
  "areaId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "x" DECIMAL(9,2) NOT NULL DEFAULT 40,
  "y" DECIMAL(9,2) NOT NULL DEFAULT 40,
  "width" DECIMAL(9,2) NOT NULL DEFAULT 180,
  "height" DECIMAL(9,2) NOT NULL DEFAULT 120,
  "color" TEXT NOT NULL DEFAULT '#59615e',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductLocationSpot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductLocationSpotAssignment" (
  "spotId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductLocationSpotAssignment_pkey" PRIMARY KEY ("spotId", "productId")
);

CREATE UNIQUE INDEX "ProductLocationSpot_areaId_name_key" ON "ProductLocationSpot"("areaId", "name");
CREATE INDEX "ProductLocationSpot_areaId_name_idx" ON "ProductLocationSpot"("areaId", "name");
CREATE INDEX "ProductLocationSpotAssignment_productId_idx" ON "ProductLocationSpotAssignment"("productId");

ALTER TABLE "ProductLocationSpot"
  ADD CONSTRAINT "ProductLocationSpot_areaId_fkey"
  FOREIGN KEY ("areaId") REFERENCES "ProductLocationArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductLocationSpotAssignment"
  ADD CONSTRAINT "ProductLocationSpotAssignment_spotId_fkey"
  FOREIGN KEY ("spotId") REFERENCES "ProductLocationSpot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductLocationSpotAssignment"
  ADD CONSTRAINT "ProductLocationSpotAssignment_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
