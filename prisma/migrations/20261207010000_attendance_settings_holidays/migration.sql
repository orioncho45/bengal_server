CREATE TABLE "ErpSetting" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "joiningTime" TEXT NOT NULL DEFAULT '09:00',
  CONSTRAINT "ErpSetting_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ErpSetting" ("id", "joiningTime") VALUES (1, '09:00');

CREATE TABLE "Holiday" (
  "id" SERIAL NOT NULL,
  "date" DATE NOT NULL,
  "name" TEXT NOT NULL,
  "branchId" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Holiday_date_branchId_key" ON "Holiday"("date", "branchId");
CREATE INDEX "Holiday_branchId_date_idx" ON "Holiday"("branchId", "date");
ALTER TABLE "Holiday" ADD CONSTRAINT "Holiday_branchId_fkey"
FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
