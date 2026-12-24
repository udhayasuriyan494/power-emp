DO $$
BEGIN
    -- Runs once: a fresh database has no table yet, and an upgraded one already has the column
    IF to_regclass('"Organization"') IS NULL OR EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('"Organization"') AND attname = 'plan' AND NOT attisdropped
    ) THEN
        RETURN;
    END IF;

    ALTER TABLE "Organization"
        ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'TRIAL',
        ADD COLUMN "subscriptionEndsAt" TEXT,
        ADD COLUMN "employeeLimit" INTEGER;
    UPDATE "Organization"
        SET "subscriptionEndsAt" = to_char((now() AT TIME ZONE 'Asia/Kolkata')::date + 14, 'YYYY-MM-DD');
END;
$$;
