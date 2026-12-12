-- CreateEnum
CREATE TYPE "CommissionLedgerType" AS ENUM ('EARNING', 'PAYMENT', 'ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'LEAVE', 'HOLIDAY');

-- AlterTable
ALTER TABLE "Salesman" ADD COLUMN     "commissionRate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "commissionAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
ADD COLUMN     "commissionRate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DailyCommission" (
    "salesmanId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "totalSales" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalCommission" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "saleCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyCommission_pkey" PRIMARY KEY ("salesmanId","date")
);

-- CreateTable
CREATE TABLE "CommissionPayment" (
    "id" SERIAL NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "salesmanId" INTEGER NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "TransactionStatus" NOT NULL DEFAULT 'DRAFT',
    "reference" TEXT,
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionBalance" (
    "salesmanId" INTEGER NOT NULL,
    "totalEarned" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalPaid" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "dueAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionBalance_pkey" PRIMARY KEY ("salesmanId")
);

-- CreateTable
CREATE TABLE "CommissionLedger" (
    "id" BIGSERIAL NOT NULL,
    "salesmanId" INTEGER NOT NULL,
    "type" "CommissionLedgerType" NOT NULL,
    "amountChange" DECIMAL(16,2) NOT NULL,
    "previousBalance" DECIMAL(16,2) NOT NULL,
    "resultingBalance" DECIMAL(16,2) NOT NULL,
    "saleId" INTEGER,
    "paymentId" INTEGER,
    "userId" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommissionLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesmanAttendance" (
    "id" SERIAL NOT NULL,
    "salesmanId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "checkInAt" TIMESTAMP(3),
    "checkOutAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "updatedById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesmanAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DailyCommission_date_idx" ON "DailyCommission"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionPayment_paymentNumber_key" ON "CommissionPayment"("paymentNumber");

-- CreateIndex
CREATE INDEX "CommissionPayment_salesmanId_paymentDate_idx" ON "CommissionPayment"("salesmanId", "paymentDate");

-- CreateIndex
CREATE INDEX "CommissionPayment_status_paymentDate_idx" ON "CommissionPayment"("status", "paymentDate");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionLedger_idempotencyKey_key" ON "CommissionLedger"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CommissionLedger_salesmanId_createdAt_idx" ON "CommissionLedger"("salesmanId", "createdAt");

-- CreateIndex
CREATE INDEX "CommissionLedger_saleId_idx" ON "CommissionLedger"("saleId");

-- CreateIndex
CREATE INDEX "CommissionLedger_paymentId_idx" ON "CommissionLedger"("paymentId");

-- CreateIndex
CREATE INDEX "SalesmanAttendance_date_idx" ON "SalesmanAttendance"("date");

-- CreateIndex
CREATE INDEX "SalesmanAttendance_status_idx" ON "SalesmanAttendance"("status");

-- CreateIndex
CREATE INDEX "SalesmanAttendance_salesmanId_idx" ON "SalesmanAttendance"("salesmanId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesmanAttendance_salesmanId_date_key" ON "SalesmanAttendance"("salesmanId", "date");

-- AddForeignKey
ALTER TABLE "DailyCommission" ADD CONSTRAINT "DailyCommission_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionBalance" ADD CONSTRAINT "CommissionBalance_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "CommissionPayment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLedger" ADD CONSTRAINT "CommissionLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business invariants enforced independently of application validation.
ALTER TABLE "Salesman" ADD CONSTRAINT "Salesman_commissionRate_range" CHECK ("commissionRate" >= 0 AND "commissionRate" <= 100);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_commissionRate_range" CHECK ("commissionRate" >= 0 AND "commissionRate" <= 100);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_commissionAmount_nonnegative" CHECK ("commissionAmount" >= 0);
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "DailyCommission" ADD CONSTRAINT "DailyCommission_nonnegative" CHECK ("totalSales" >= 0 AND "totalCommission" >= 0 AND "saleCount" >= 0);
ALTER TABLE "CommissionBalance" ADD CONSTRAINT "CommissionBalance_totals_nonnegative" CHECK ("totalEarned" >= 0 AND "totalPaid" >= 0);
ALTER TABLE "SalesmanAttendance" ADD CONSTRAINT "SalesmanAttendance_time_order" CHECK ("checkOutAt" IS NULL OR ("checkInAt" IS NOT NULL AND "checkOutAt" >= "checkInAt"));
