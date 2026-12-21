-- AlterTable
ALTER TABLE "Employee" ADD COLUMN "payCycleDays" INTEGER;

-- AlterTable
ALTER TABLE "Payroll" ADD COLUMN "periodIndex" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Payroll" ADD COLUMN "periodFrom" TEXT;
ALTER TABLE "Payroll" ADD COLUMN "periodTo" TEXT;

-- DropIndex
DROP INDEX "Payroll_employeeId_year_month_key";

-- CreateIndex
CREATE UNIQUE INDEX "Payroll_employeeId_year_month_periodIndex_key" ON "Payroll"("employeeId", "year", "month", "periodIndex");

-- CreateTable
CREATE TABLE "MachineryRental" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "organizationId" INTEGER NOT NULL,
    "billNo" TEXT NOT NULL,
    "machine" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "partyPhone" TEXT,
    "location" TEXT,
    "unit" TEXT NOT NULL,
    "ratePaise" INTEGER NOT NULL,
    "quantity" REAL NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidPaise" INTEGER NOT NULL DEFAULT 0,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MachineryRental_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MachineryRental_organizationId_billNo_key" ON "MachineryRental"("organizationId", "billNo");

-- CreateIndex
CREATE INDEX "MachineryRental_organizationId_startDate_idx" ON "MachineryRental"("organizationId", "startDate");
