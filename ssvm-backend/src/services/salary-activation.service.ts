import { randomUUID } from "node:crypto";
import prisma, { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";

export interface SalaryActivationResult {
  schoolsChecked: number;
  activatedCount: number;
  supersededCount: number;
}

/**
 * Idempotently activates all APPROVED salary assignments whose `effectiveFrom`
 * is on or before `todayKey` (YYYY-MM-DD), superseding any prior ACTIVE assignment
 * for the same employee inside a tenant-scoped transaction.
 */
export async function activateDueSalaryAssignments(
  todayKey = new Date().toISOString().slice(0, 10),
): Promise<SalaryActivationResult> {
  const schools = await prisma.school.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });

  let activatedCount = 0;
  let supersededCount = 0;

  for (const school of schools) {
    await runWithTenantDatabaseTransaction(school.id, async (tx) => {
      const dueRows = await tx.$queryRawUnsafe<
        Array<{ id: string; userId: string; effectiveFrom: string }>
      >(
        'SELECT "id", "userId", "effectiveFrom"::text AS "effectiveFrom" FROM "salary_assignments" WHERE "schoolId" = $1 AND "status" = \'APPROVED\' AND "effectiveFrom" <= $2::date ORDER BY "effectiveFrom" ASC, "version" ASC FOR UPDATE',
        school.id,
        todayKey,
      );

      for (const due of dueRows) {
        const effectiveFrom = String(due.effectiveFrom).slice(0, 10);
        const superseded = await tx.$executeRawUnsafe(
          'UPDATE "salary_assignments" SET "status" = \'SUPERSEDED\', "supersededAt" = NOW(), "effectiveTo" = COALESCE("effectiveTo", ($4::date - INTERVAL \'1 day\')::date) WHERE "schoolId" = $1 AND "userId" = $2 AND "id" <> $3 AND "status" = \'ACTIVE\' AND "effectiveFrom" < $4::date',
          school.id,
          due.userId,
          due.id,
          effectiveFrom,
        );
        supersededCount += Number(superseded ?? 0);

        const activated = await tx.$executeRawUnsafe(
          'UPDATE "salary_assignments" SET "status" = \'ACTIVE\' WHERE "schoolId" = $1 AND "id" = $2 AND "status" = \'APPROVED\'',
          school.id,
          due.id,
        );
        if (Number(activated ?? 0) > 0) {
          activatedCount += 1;
          await tx.$executeRawUnsafe(
            'INSERT INTO "audit_logs" ("id", "schoolId", "userId", "action", "entity", "entityId", "details", "createdAt") VALUES ($1, $2, NULL, $3, $4, $5, $6, NOW())',
            randomUUID(),
            school.id,
            "SALARY_ASSIGNMENT_ACTIVATED",
            "SalaryAssignment",
            due.id,
            JSON.stringify({ userId: due.userId, effectiveFrom, activatedOn: todayKey }),
          );
        }
      }
    });
  }

  if (activatedCount > 0) {
    logger.info({ activatedCount, supersededCount, todayKey }, "Activated due future-dated salary assignments");
  }

  return {
    schoolsChecked: schools.length,
    activatedCount,
    supersededCount,
  };
}
