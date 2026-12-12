BEGIN;

-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CostSource" AS ENUM ('MANUAL', 'COMMISSION_PAYMENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_OUT';
ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_IN';

-- DropForeignKey
ALTER TABLE "SalesmanAttendance" DROP CONSTRAINT "SalesmanAttendance_createdById_fkey";

-- DropForeignKey
ALTER TABLE "SalesmanAttendance" DROP CONSTRAINT "SalesmanAttendance_updatedById_fkey";

-- AlterTable
ALTER TABLE "CommissionLedger" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "CommissionPayment" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "Cost" ADD COLUMN     "branchId" INTEGER,
ADD COLUMN     "commissionPaymentId" INTEGER,
ADD COLUMN     "isVoided" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "source" "CostSource" NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "DailyCommission" DROP CONSTRAINT "DailyCommission_pkey",
ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "FixedCost" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "InventoryBalance" DROP CONSTRAINT "InventoryBalance_pkey",
ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "InventoryMovement" ADD COLUMN     "branchId" INTEGER,
ADD COLUMN     "stockTransferId" INTEGER;

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "Salesman" ADD COLUMN     "branchId" INTEGER;

-- AlterTable
ALTER TABLE "SalesmanAttendance" ADD COLUMN     "biometricDeviceId" INTEGER,
ADD COLUMN     "branchId" INTEGER,
ALTER COLUMN "createdById" DROP NOT NULL,
ALTER COLUMN "updatedById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Branch" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBranch" (
    "userId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBranch_pkey" PRIMARY KEY ("userId","branchId")
);

-- The default branch was explicitly selected for existing company records.
INSERT INTO "Branch" ("code", "name", "isDefault", "isActive", "updatedAt")
VALUES ('MAIN', 'Main Branch', true, true, CURRENT_TIMESTAMP);

UPDATE "InventoryBalance" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "InventoryMovement" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "Purchase" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "Sale" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "DailyCommission" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "Salesman" SET "branchId" = (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN');
UPDATE "CommissionLedger" AS ledger
SET "branchId" = sale."branchId"
FROM "Sale" AS sale
WHERE ledger."saleId" = sale."id";
INSERT INTO "UserBranch" ("userId", "branchId")
SELECT "id", (SELECT "id" FROM "Branch" WHERE "code" = 'MAIN') FROM "User";

ALTER TABLE "InventoryBalance" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "InventoryMovement" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "Purchase" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "Sale" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "DailyCommission" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_pkey" PRIMARY KEY ("branchId", "productId");
ALTER TABLE "DailyCommission" ADD CONSTRAINT "DailyCommission_pkey" PRIMARY KEY ("salesmanId", "date", "branchId");

-- CreateTable
CREATE TABLE "StockTransfer" (
    "id" SERIAL NOT NULL,
    "transferNumber" TEXT NOT NULL,
    "sourceBranchId" INTEGER NOT NULL,
    "destinationBranchId" INTEGER NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "dispatchedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransferItem" (
    "id" SERIAL NOT NULL,
    "stockTransferId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCost" DECIMAL(18,6) NOT NULL DEFAULT 0,

    CONSTRAINT "StockTransferItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiometricDevice" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "branchId" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiometricDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_code_key" ON "Branch"("code");

-- CreateIndex
CREATE INDEX "Branch_isActive_name_idx" ON "Branch"("isActive", "name");

-- CreateIndex
CREATE INDEX "UserBranch_branchId_idx" ON "UserBranch"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_transferNumber_key" ON "StockTransfer"("transferNumber");

-- CreateIndex
CREATE INDEX "StockTransfer_sourceBranchId_status_idx" ON "StockTransfer"("sourceBranchId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_destinationBranchId_status_idx" ON "StockTransfer"("destinationBranchId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_createdAt_idx" ON "StockTransfer"("createdAt");

-- CreateIndex
CREATE INDEX "StockTransferItem_productId_idx" ON "StockTransferItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferItem_stockTransferId_productId_key" ON "StockTransferItem"("stockTransferId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "BiometricDevice_code_key" ON "BiometricDevice"("code");

-- CreateIndex
CREATE INDEX "BiometricDevice_branchId_isActive_idx" ON "BiometricDevice"("branchId", "isActive");

-- CreateIndex
CREATE INDEX "CommissionLedger_branchId_createdAt_idx" ON "CommissionLedger"("branchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Cost_commissionPaymentId_key" ON "Cost"("commissionPaymentId");

-- CreateIndex
CREATE INDEX "Cost_branchId_date_idx" ON "Cost"("branchId", "date");

-- CreateIndex
CREATE INDEX "DailyCommission_branchId_date_idx" ON "DailyCommission"("branchId", "date");

-- CreateIndex
CREATE INDEX "FixedCost_branchId_idx" ON "FixedCost"("branchId");

-- CreateIndex
CREATE INDEX "InventoryBalance_productId_idx" ON "InventoryBalance"("productId");

-- CreateIndex
CREATE INDEX "InventoryMovement_branchId_productId_createdAt_idx" ON "InventoryMovement"("branchId", "productId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryMovement_stockTransferId_idx" ON "InventoryMovement"("stockTransferId");

-- CreateIndex
CREATE INDEX "Purchase_branchId_purchaseDate_idx" ON "Purchase"("branchId", "purchaseDate");

-- CreateIndex
CREATE INDEX "Sale_branchId_saleDate_idx" ON "Sale"("branchId", "saleDate");

-- CreateIndex
CREATE INDEX "Salesman_branchId_idx" ON "Salesman"("branchId");

-- CreateIndex
CREATE INDEX "SalesmanAttendance_branchId_date_idx" ON "SalesmanAttendance"("branchId", "date");

-- AddForeignKey
ALTER TABLE "UserBranch" ADD CONSTRAINT "UserBranch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBranch" ADD CONSTRAINT "UserBranch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Salesman" ADD CONSTRAINT "Salesman_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cost" ADD CONSTRAINT "Cost_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cost" ADD CONSTRAINT "Cost_commissionPaymentId_fkey" FOREIGN KEY ("commissionPaymentId") REFERENCES "CommissionPayment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyCommission" ADD CONSTRAINT "DailyCommission_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_biometricDeviceId_fkey" FOREIGN KEY ("biometricDeviceId") REFERENCES "BiometricDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_stockTransferId_fkey" FOREIGN KEY ("stockTransferId") REFERENCES "StockTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_sourceBranchId_fkey" FOREIGN KEY ("sourceBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_destinationBranchId_fkey" FOREIGN KEY ("destinationBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_stockTransferId_fkey" FOREIGN KEY ("stockTransferId") REFERENCES "StockTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiometricDevice" ADD CONSTRAINT "BiometricDevice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_distinct_branches_check"
CHECK ("sourceBranchId" <> "destinationBranchId");
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_quantity_check"
CHECK ("quantity" > 0);
CREATE UNIQUE INDEX "Branch_one_default_idx" ON "Branch"("isDefault") WHERE "isDefault" = true;

COMMIT;

