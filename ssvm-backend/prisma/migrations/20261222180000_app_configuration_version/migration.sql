-- Forward-only migration: add optimistic-concurrency version column to global app_configurations
ALTER TABLE "app_configurations"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
