DO $$
DECLARE
    default_org INTEGER;
BEGIN
    IF to_regclass('"Employee"') IS NULL OR EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('"Employee"') AND attname = 'organizationId' AND NOT attisdropped
    ) THEN
        RETURN;
    END IF;

    CREATE TABLE "Organization" (
        "id" SERIAL PRIMARY KEY,
        "name" TEXT NOT NULL
    );
    CREATE UNIQUE INDEX "Organization_name_key" ON "Organization"("name");
    INSERT INTO "Organization" ("name") VALUES ('Default Organization') RETURNING "id" INTO default_org;

    ALTER TABLE "User" ADD COLUMN "organizationId" INTEGER,
        ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    UPDATE "User" SET "organizationId" = default_org WHERE "role" IN ('ADMIN', 'EMPLOYEE');
    CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

    ALTER TABLE "Employee" ADD COLUMN "organizationId" INTEGER,
        ADD CONSTRAINT "Employee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    UPDATE "Employee" SET "organizationId" = default_org;
    ALTER TABLE "Employee" ALTER COLUMN "organizationId" SET NOT NULL;
    DROP INDEX "Employee_empCode_key";
    DROP INDEX "Employee_status_idx";
    CREATE UNIQUE INDEX "Employee_organizationId_empCode_key" ON "Employee"("organizationId", "empCode");
    CREATE INDEX "Employee_organizationId_status_idx" ON "Employee"("organizationId", "status");

    ALTER TABLE "Site" ADD COLUMN "organizationId" INTEGER,
        ADD CONSTRAINT "Site_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    UPDATE "Site" SET "organizationId" = default_org;
    ALTER TABLE "Site" ALTER COLUMN "organizationId" SET NOT NULL;
    DROP INDEX "Site_name_key";
    CREATE UNIQUE INDEX "Site_organizationId_name_key" ON "Site"("organizationId", "name");
END;
$$;
