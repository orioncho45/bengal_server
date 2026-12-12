-- CreateEnum
CREATE TYPE "CommissionType" AS ENUM ('PERCENT', 'PER_AMOUNT');

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "commissionBase" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "commissionType" "CommissionType" NOT NULL DEFAULT 'PERCENT',
ALTER COLUMN "commissionRate" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Salesman" ADD COLUMN     "commissionBase" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "commissionType" "CommissionType" NOT NULL DEFAULT 'PERCENT',
ALTER COLUMN "commissionRate" SET DATA TYPE DECIMAL(14,2);

-- CreateTable
CREATE TABLE "FixedCost" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FixedCost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cost" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FixedCost_isActive_startDate_endDate_idx" ON "FixedCost"("isActive", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "FixedCost_name_idx" ON "FixedCost"("name");

-- CreateIndex
CREATE INDEX "Cost_date_idx" ON "Cost"("date");

-- CreateIndex
CREATE INDEX "Cost_name_idx" ON "Cost"("name");

-- AddForeignKey
ALTER TABLE "Cost" ADD CONSTRAINT "Cost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Salesman" ADD CONSTRAINT "Salesman_commission_rule_check"
CHECK (
  ("commissionType" = 'PERCENT' AND "commissionRate" BETWEEN 0 AND 100)
  OR ("commissionType" = 'PER_AMOUNT' AND "commissionBase" > 0 AND "commissionRate" >= 0)
);

ALTER TABLE "Sale" ADD CONSTRAINT "Sale_commission_rule_check"
CHECK (
  ("commissionType" = 'PERCENT' AND "commissionRate" BETWEEN 0 AND 100)
  OR ("commissionType" = 'PER_AMOUNT' AND "commissionBase" > 0 AND "commissionRate" >= 0)
);

ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_amount_check" CHECK ("amount" > 0);
ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_dates_check"
CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE "Cost" ADD CONSTRAINT "Cost_amount_check" CHECK ("amount" > 0);
