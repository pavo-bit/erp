#!/usr/bin/env node
/**
 * scripts/rotate-grafana-password.js
 *
 * Rotates the ssvm_grafana_ro database role password from the
 * GRAFANA_DB_PASSWORD environment variable. Run during deploy with a
 * privileged (owner) connection (DIRECT_URL / DATABASE_URL_ADMIN).
 *
 * Usage:
 *   GRAFANA_DB_PASSWORD=... DATABASE_URL_ADMIN=... node scripts/rotate-grafana-password.js
 */
const { PrismaClient } = require("@prisma/client");

async function main() {
  const newPassword = (process.env.GRAFANA_DB_PASSWORD || "").trim();
  if (!newPassword || newPassword.length < 12) {
    console.error("GRAFANA_DB_PASSWORD must be set to a strong value (>= 12 chars).");
    process.exit(1);
  }
  const url = process.env.DATABASE_URL_ADMIN || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL_ADMIN (or DIRECT_URL/DATABASE_URL) is required.");
    process.exit(1);
  }
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const escaped = newPassword.replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`ALTER ROLE ssvm_grafana_ro WITH LOGIN PASSWORD '${escaped}';`);
    console.log("ssvm_grafana_ro password rotated successfully.");
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error("Grafana password rotation failed:", err && err.message ? err.message : err);
  process.exit(1);
});