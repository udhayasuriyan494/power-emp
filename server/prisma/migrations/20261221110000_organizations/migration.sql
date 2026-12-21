CREATE TABLE "Organization" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);
CREATE UNIQUE INDEX "Organization_name_key" ON "Organization"("name");
INSERT INTO "Organization" ("id", "name") VALUES (1, 'Default Organization');

ALTER TABLE "User" ADD COLUMN "organizationId" INTEGER REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
UPDATE "User" SET "organizationId" = 1 WHERE "role" IN ('ADMIN', 'EMPLOYEE');
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

PRAGMA foreign_keys=OFF;

CREATE TABLE "new_Employee" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "empCode" TEXT NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "joinDate" TEXT NOT NULL,
    "dailyRatePaise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Employee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Employee" ("id", "empCode", "organizationId", "name", "phone", "designation", "joinDate", "dailyRatePaise", "status", "createdAt", "updatedAt")
SELECT "id", "empCode", 1, "name", "phone", "designation", "joinDate", "dailyRatePaise", "status", "createdAt", "updatedAt" FROM "Employee";
DROP TABLE "Employee";
ALTER TABLE "new_Employee" RENAME TO "Employee";
CREATE UNIQUE INDEX "Employee_organizationId_empCode_key" ON "Employee"("organizationId", "empCode");
CREATE INDEX "Employee_organizationId_status_idx" ON "Employee"("organizationId", "status");

CREATE TABLE "new_Site" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Site_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Site" ("id", "name", "organizationId", "createdAt")
SELECT "id", "name", 1, "createdAt" FROM "Site";
DROP TABLE "Site";
ALTER TABLE "new_Site" RENAME TO "Site";
CREATE UNIQUE INDEX "Site_organizationId_name_key" ON "Site"("organizationId", "name");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
