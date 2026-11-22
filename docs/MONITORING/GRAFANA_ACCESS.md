# Grafana Access and Password Rotation

## Read-only database role

Grafana connects to PostgreSQL as `ssvm_grafana_ro`, a non-superuser, non-bypass-RLS role
with `SELECT` on `platform_metrics.*` only. It must never hold the legacy committed
password `grafana_ro_secure_pass_2026`.

## Rotation procedure (deploy)

1. Set the secret in the deploy environment:
   ```
   export GRAFANA_DB_PASSWORD="<strong random value>"
   ```
2. Run the rotation script against a privileged (owner) connection:
   ```
   DATABASE_URL_ADMIN="$DIRECT_URL" GRAFANA_DB_PASSWORD="$GRAFANA_DB_PASSWORD" \
     node ssvm-backend/scripts/rotate-grafana-password.js
   ```
   This executes `ALTER ROLE ssvm_grafana_ro WITH LOGIN PASSWORD ...`.
3. The migration `20261119183000_alter_ssvm_grafana_ro_password` performs the same
   rotation from `app.grafana_db_password` when set on the database:
   ```
   psql ... -c "ALTER DATABASE ssvm_test SET app.grafana_db_password = '$GRAFANA_DB_PASSWORD';"
   npx prisma migrate deploy
   ```
4. Configure Grafana provisioning (`GRAFANA_DB_PASSWORD`) and `DATABASE_URL_GRAFANA`
   with the same value.

## Startup guard

`validateEnvironment()` (production only) attempts a connection as `ssvm_grafana_ro`
using the legacy committed password. If it succeeds, boot fails with:
`ssvm_grafana_ro still accepts the legacy committed password`.

## Verification

- `npm --prefix ssvm-backend run test:api` includes `grafana-access.test.ts`, which
  requires `GRAFANA_DB_PASSWORD` and asserts the role can read `platform_metrics`
  views but not `public` tables.
- CI sets `GRAFANA_DB_PASSWORD` to a per-run generated value.