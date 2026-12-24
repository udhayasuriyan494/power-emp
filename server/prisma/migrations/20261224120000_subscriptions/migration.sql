ALTER TABLE "Organization" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'TRIAL';
ALTER TABLE "Organization" ADD COLUMN "subscriptionEndsAt" TEXT;
ALTER TABLE "Organization" ADD COLUMN "employeeLimit" INTEGER;
-- Organizations that already exist get the same 14-day trial as new ones
UPDATE "Organization" SET "subscriptionEndsAt" = date('now', '+14 days');

CREATE TABLE "LoginAttempt" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "failures" INTEGER NOT NULL,
    "resetAt" DATETIME NOT NULL
);
