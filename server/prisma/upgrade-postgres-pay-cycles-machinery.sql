-- Postgres upgrade for per-employee pay cycles and Machinery Rental.
-- Idempotent. Test on a Neon branch before running on production.
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "payCycleDays" INTEGER;

ALTER TABLE "Payroll" ADD COLUMN IF NOT EXISTS "periodIndex" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Payroll" ADD COLUMN IF NOT EXISTS "periodFrom" TEXT;
ALTER TABLE "Payroll" ADD COLUMN IF NOT EXISTS "periodTo" TEXT;

DROP INDEX IF EXISTS "Payroll_employeeId_year_month_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Payroll_employeeId_year_month_periodIndex_key" ON "Payroll"("employeeId", "year", "month", "periodIndex");

CREATE TABLE IF NOT EXISTS "MachineryRental" (
    "id" SERIAL PRIMARY KEY,
    "organizationId" INTEGER NOT NULL,
    "billNo" TEXT NOT NULL,
    "machine" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "partyPhone" TEXT,
    "location" TEXT,
    "unit" TEXT NOT NULL,
    "ratePaise" INTEGER NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidPaise" INTEGER NOT NULL DEFAULT 0,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "notes" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MachineryRental_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MachineryRental_organizationId_billNo_key" ON "MachineryRental"("organizationId", "billNo");
CREATE INDEX IF NOT EXISTS "MachineryRental_organizationId_startDate_idx" ON "MachineryRental"("organizationId", "startDate");
