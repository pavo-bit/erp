-- School-scoped role templates and assignable staff roles.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ADMISSION_MANAGER';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'CUSTOM_STAFF';

ALTER TABLE "permission_groups"
  ADD COLUMN "roleKey" TEXT,
  ADD COLUMN "isSystemRole" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "users" ADD COLUMN "permissionGroupId" TEXT;

CREATE UNIQUE INDEX "permission_groups_schoolId_roleKey_key"
  ON "permission_groups"("schoolId", "roleKey");
CREATE INDEX "users_permissionGroupId_idx"
  ON "users"("permissionGroupId");

ALTER TABLE "users"
  ADD CONSTRAINT "users_permissionGroupId_fkey"
  FOREIGN KEY ("permissionGroupId") REFERENCES "permission_groups"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
