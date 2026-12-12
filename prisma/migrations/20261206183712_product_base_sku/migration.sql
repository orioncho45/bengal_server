-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "baseSku" TEXT;

UPDATE "Product"
SET "baseSku" = CASE
  WHEN "sizeId" IS NOT NULL OR "colorId" IS NOT NULL
    THEN regexp_replace("sku", '-(S[0-9]+(-C[0-9]+)?|C[0-9]+)$', '')
  ELSE "sku"
END;

-- CreateIndex
CREATE INDEX "Product_baseSku_idx" ON "Product"("baseSku");
