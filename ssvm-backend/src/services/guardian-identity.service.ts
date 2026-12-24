import { Prisma } from "@prisma/client";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import { createAuditLog } from "../lib/audit";

export interface GuardianCandidateInput {
  name: string;
  primaryPhone: string;
  primaryEmail?: string | null;
  relationship?: string;
  address?: string | null;
}

export interface GuardianResolutionResult {
  guardianId: string;
  ambiguous: boolean;
  candidateGuardianId?: string;
  signals?: {
    matchedPhone: string;
    nameMatch: boolean;
    emailMatch: boolean | null;
    multipleCandidates: boolean;
  };
}

function normalizeText(value?: string | null): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Multi-signal guardian resolution within a school transaction.
 * Never silently links two unrelated families on phone match alone:
 * if phone matches an existing guardian whose name or email conflicts (or >1 candidate exists),
 * a separate Guardian is created and flagged for authorized staff review.
 */
export async function resolveOrCreateGuardianWithSignals(
  tx: Prisma.TransactionClient,
  schoolId: string,
  input: GuardianCandidateInput
): Promise<GuardianResolutionResult> {
  const phone = input.primaryPhone.trim();
  const candidates = await tx.guardian.findMany({
    where: { schoolId, primaryPhone: phone },
    orderBy: { createdAt: "asc" },
  });

  if (candidates.length === 0) {
    const created = await tx.guardian.create({
      data: {
        schoolId,
        primaryName: input.name.trim(),
        primaryPhone: phone,
        primaryEmail: input.primaryEmail || null,
        primaryRelation: input.relationship || "FATHER",
        address: input.address || null,
      },
    });
    return { guardianId: created.id, ambiguous: false };
  }

  const incomingName = normalizeText(input.name);
  const incomingEmail = normalizeText(input.primaryEmail);

  const exactMatch =
    candidates.length === 1
      ? candidates.find((c) => {
          const candName = normalizeText(c.primaryName);
          const candEmail = normalizeText(c.primaryEmail);
          const nameMatches = candName === incomingName;
          const emailMatches =
            !incomingEmail || !candEmail ? true : candEmail === incomingEmail;
          return nameMatches && emailMatches;
        })
      : undefined;

  if (exactMatch) {
    return { guardianId: exactMatch.id, ambiguous: false };
  }

  // Ambiguous match: create distinct guardian so unrelated families are never silently merged.
  const firstCandidate = candidates[0];
  const created = await tx.guardian.create({
    data: {
      schoolId,
      primaryName: input.name.trim(),
      primaryPhone: phone,
      primaryEmail: input.primaryEmail || null,
      primaryRelation: input.relationship || "FATHER",
      address: input.address || null,
    },
  });

  return {
    guardianId: created.id,
    ambiguous: true,
    candidateGuardianId: firstCandidate.id,
    signals: {
      matchedPhone: phone,
      nameMatch: normalizeText(firstCandidate.primaryName) === incomingName,
      emailMatch:
        incomingEmail && normalizeText(firstCandidate.primaryEmail)
          ? normalizeText(firstCandidate.primaryEmail) === incomingEmail
          : null,
      multipleCandidates: candidates.length > 1,
    },
  };
}

export async function recordGuardianMatchReview(
  tx: Prisma.TransactionClient,
  params: {
    schoolId: string;
    studentId: string;
    newGuardianId: string;
    candidateGuardianId: string;
    matchedPhone: string;
    signals: Record<string, unknown>;
  }
) {
  return tx.guardianMatchReview.create({
    data: {
      schoolId: params.schoolId,
      studentId: params.studentId,
      newGuardianId: params.newGuardianId,
      candidateGuardianId: params.candidateGuardianId,
      matchedPhone: params.matchedPhone,
      signals: JSON.stringify(params.signals),
      status: "PENDING_REVIEW",
    },
  });
}

export async function listGuardianMatchReviews(schoolId: string, status?: string) {
  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.guardianMatchReview.findMany({
      where: {
        schoolId,
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: "desc" },
    })
  );
}

export async function resolveGuardianMatchReview(params: {
  schoolId: string;
  reviewId: string;
  decision: "LINK_EXISTING" | "KEEP_SEPARATE";
  actorId: string;
  resolutionNote?: string;
}) {
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const review = await tx.guardianMatchReview.findFirst({
      where: { id: params.reviewId, schoolId: params.schoolId },
    });
    if (!review) {
      return { kind: "NOT_FOUND" as const };
    }
    if (review.status !== "PENDING_REVIEW") {
      return { kind: "ALREADY_RESOLVED" as const };
    }

    if (params.decision === "LINK_EXISTING") {
      await tx.student.update({
        where: { id: review.studentId },
        data: { guardianId: review.candidateGuardianId },
      });
      await tx.studentGuardian.upsert({
        where: {
          studentId_guardianId: {
            studentId: review.studentId,
            guardianId: review.candidateGuardianId,
          },
        },
        create: {
          schoolId: params.schoolId,
          studentId: review.studentId,
          guardianId: review.candidateGuardianId,
          relationship: "GUARDIAN",
          isPrimary: true,
        },
        update: { isPrimary: true },
      });
    }

    const updated = await tx.guardianMatchReview.update({
      where: { id: review.id },
      data: {
        status: params.decision === "LINK_EXISTING" ? "LINKED_EXISTING" : "KEPT_SEPARATE",
        reviewedById: params.actorId,
        reviewedAt: new Date(),
        resolutionNote: params.resolutionNote || null,
      },
    });

    await createAuditLog({
      data: {
        schoolId: params.schoolId,
        userId: params.actorId,
        action: "GUARDIAN_MATCH_REVIEW_RESOLVED",
        entity: "GuardianMatchReview",
        entityId: updated.id,
        details: JSON.stringify({ decision: params.decision, studentId: review.studentId }),
      },
    });

    return { kind: "OK" as const, data: updated };
  });
}
