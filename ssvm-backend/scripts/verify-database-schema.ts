import fs from "node:fs";
import path from "node:path";
import prisma from "../src/lib/prisma";
import { TENANT_CLASSIFICATION } from "../src/generated/tenantClassification";

interface PublicTable {
  tableName: string;
}

interface SchemaModelMapping {
  modelName: string;
  tableName: string;
}

/**
 * Parses model -> database table mappings directly from prisma/schema.prisma
 * so schema verification never relies on a hardcoded count or a single generated file.
 */
function parsePrismaSchemaModels(schemaPath: string): SchemaModelMapping[] {
  const schemaContent = fs.readFileSync(schemaPath, "utf8");
  const lines = schemaContent.split(/\r?\n/);
  const models: SchemaModelMapping[] = [];

  let currentModel: string | null = null;
  let currentMappedTable: string | null = null;
  let braceDepth = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\/\/.*$/, "").trim();
    if (!line) continue;

    if (currentModel === null) {
      const modelMatch = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line);
      if (modelMatch) {
        currentModel = modelMatch[1];
        currentMappedTable = null;
        braceDepth = (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
        if (braceDepth <= 0) {
          models.push({ modelName: currentModel, tableName: currentModel });
          currentModel = null;
        }
      }
      continue;
    }

    const mapMatch = /^@@map\(\s*"([^"]+)"\s*\)/.exec(line);
    if (mapMatch) {
      currentMappedTable = mapMatch[1];
    }

    braceDepth += (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
    if (braceDepth <= 0) {
      models.push({
        modelName: currentModel,
        tableName: currentMappedTable ?? currentModel,
      });
      currentModel = null;
      currentMappedTable = null;
    }
  }

  return models;
}

async function verifyDatabaseSchema(): Promise<void> {
  const schemaPath = path.resolve(__dirname, "..", "prisma", "schema.prisma");
  const schemaModels = parsePrismaSchemaModels(schemaPath);
  if (schemaModels.length === 0) {
    throw new Error(`No Prisma models parsed from ${schemaPath}`);
  }

  const schemaTableByModel = new Map(schemaModels.map((m) => [m.modelName, m.tableName]));
  const classificationEntries = Object.entries(TENANT_CLASSIFICATION);
  const classificationTableByModel = new Map(
    classificationEntries.map(([modelName, meta]) => [modelName, meta.table])
  );

  const missingFromClassification = schemaModels
    .map((m) => m.modelName)
    .filter((name) => !classificationTableByModel.has(name));
  if (missingFromClassification.length > 0) {
    throw new Error(
      `Prisma schema models missing from TENANT_CLASSIFICATION: ${missingFromClassification.join(", ")}`
    );
  }

  const staleInClassification = classificationEntries
    .map(([modelName]) => modelName)
    .filter((name) => !schemaTableByModel.has(name));
  if (staleInClassification.length > 0) {
    throw new Error(
      `Stale models in TENANT_CLASSIFICATION not present in prisma/schema.prisma: ${staleInClassification.join(", ")}`
    );
  }

  const tableMappingMismatches: string[] = [];
  for (const { modelName, tableName } of schemaModels) {
    const classifiedTable = classificationTableByModel.get(modelName);
    if (classifiedTable !== tableName) {
      tableMappingMismatches.push(
        `${modelName}: schema="${tableName}" vs classification="${classifiedTable}"`
      );
    }
  }
  if (tableMappingMismatches.length > 0) {
    throw new Error(
      `Model-to-table mapping mismatch between prisma/schema.prisma and TENANT_CLASSIFICATION: ${tableMappingMismatches.join("; ")}`
    );
  }

  const expectedTables = schemaModels.map((m) => m.tableName);
  const uniqueExpectedTables = new Set(expectedTables);
  if (uniqueExpectedTables.size !== expectedTables.length) {
    throw new Error(
      `Duplicate database table mappings detected in prisma/schema.prisma: ${expectedTables.length} models map to ${uniqueExpectedTables.size} unique tables.`
    );
  }

  const actualTables = await prisma.$queryRaw<PublicTable[]>`
    SELECT tablename AS "tableName"
    FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
  `;
  const actualTableNames = new Set(actualTables.map((table) => table.tableName));
  const missingTables = [...uniqueExpectedTables].filter((table) => !actualTableNames.has(table));
  if (missingTables.length > 0) {
    throw new Error(`Missing Prisma model tables after migration deploy: ${missingTables.join(", ")}`);
  }

  const paymentUniqueIndex = await prisma.$queryRaw<Array<{
    indexName: string;
    indexDefinition: string;
  }>>`
    SELECT indexname AS "indexName", indexdef AS "indexDefinition"
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'payment_transactions'
      AND indexname = 'payment_transactions_invoiceId_transactionId_key'
  `;
  if (
    paymentUniqueIndex.length !== 1 ||
    !paymentUniqueIndex[0].indexDefinition.startsWith("CREATE UNIQUE INDEX") ||
    !paymentUniqueIndex[0].indexDefinition.includes('("invoiceId", "transactionId")')
  ) {
    throw new Error("The payment invoiceId/transactionId composite unique index is missing from the migrated database.");
  }

  console.log(
    `Database schema contains all ${uniqueExpectedTables.size} Prisma model tables (verified dynamically against prisma/schema.prisma and TENANT_CLASSIFICATION) and the payment invoiceId/transactionId unique index.`
  );
}

verifyDatabaseSchema()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
