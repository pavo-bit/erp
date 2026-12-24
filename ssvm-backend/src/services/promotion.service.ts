import { Prisma } from "@prisma/client";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import { createAuditLog } from "../lib/audit";
import { calculateExamSummary, SubjectMarkDetail } from "./gradebook.service";
import logger from "../lib/logger";

export type PromotionOutcome = "PROMOTED" | "RETAINED" | "GRADUATED" | "TRANSFERRED" | "WITHDRAWN";

export interface PromotionCriteria {
  minimumPassingPercentage?: number;
  requireAllSubjectsPassed?: boolean;
}

export interface EffectivePromotionPolicy {
  version: number;
  curriculum: string;
  minimumPassingPercentage: number;
  requireAllSubjectsPassed: boolean;
  requirePublishedResults: boolean;
}

export interface StudentPromotionEvaluation {
  studentId: string;
  studentName: string;
  admissionNo: string;
  rollNo: string;
  currentSessionId?: string;
  currentSessionName?: string;
  currentClassId?: string;
  currentClassName?: string;
  currentSectionId?: string | null;
  currentSectionName?: string;
  currentShiftId?: string | null;
  currentShiftName?: string | null;
  currentEnrollmentId?: string | null;
  overallPercentage: number;
  overallGpa: number;
  attendancePercentage: number | null;
  attendanceStatus: string;
  totalWorkingDays: number;
  presentDays: number;
  failedSubjects: string[];
  hasPublishedResults: boolean;
  eligible: boolean;
  ineligibilityReasons: string[];
}

export interface PromotionBatchRequest {
  schoolId: string;
  studentIds: string[];
  targetClassId: string;
  targetSectionId: string;
  force?: boolean;
  remarks?: string;
  promotedById?: string;
  approverId?: string;
}

export interface PromotionResultItem {
  studentId: string;
  studentName: string;
  status: "PROMOTED" | "RETAINED" | "ERROR";
  previousClass?: string;
  previousSection?: string;
  newClass?: string;
  newSection?: string;
  reason?: string;
}

export interface PromotionBatchResponse {
  success: boolean;
  totalRequested: number;
  promotedCount: number;
  retainedCount: number;
  results: PromotionResultItem[];
}

export interface AcademicPromotionItemInput {
  studentId: string;
  outcome?: PromotionOutcome;
  proposedRollNo?: string;
  targetClassId?: string;
  targetSectionId?: string;
  targetShiftId?: string;
}

export interface AcademicPromotionPreviewRequest {
  schoolId: string;
  sourceSessionId: string;
  sourceClassId: string;
  sourceSectionId?: string;
  sourceShiftId?: string;
  targetSessionId?: string;
  targetClassId?: string;
  targetSectionId?: string;
  targetShiftId?: string;
  retainedTargetClassId?: string;
  retainedTargetSectionId?: string;
  retainedTargetShiftId?: string;
  items?: AcademicPromotionItemInput[];
}

export interface AcademicPromotionExecuteRequest extends AcademicPromotionPreviewRequest {
  items: AcademicPromotionItemInput[];
  force?: boolean;
  overrideReason?: string;
  remarks?: string;
  idempotencyKey?: string;
  promotedById: string;
  approverId?: string;
}

export interface AcademicPromotionPreviewItem {
  studentId: string;
  admissionNo: string;
  studentName: string;
  sourceEnrollmentId: string | null;
  currentSessionId: string | null;
  currentSessionName: string | null;
  currentClassId: string | null;
  currentClassName: string | null;
  currentSectionId: string | null;
  currentSectionName: string | null;
  currentShiftId: string | null;
  currentShiftName: string | null;
  previousRollNo: string | null;
  proposedRollNo: string | null;
  overallPercentage: number;
  overallGpa: number;
  hasPublishedResults: boolean;
  attendancePercentage: number | null;
  attendanceStatus: string;
  eligible: boolean;
  recommendedOutcome: PromotionOutcome;
  selectedOutcome: PromotionOutcome;
  validationErrors: string[];
}

function makeHttpError(message: string, status: number, code?: string): Error & { status?: number; code?: string } {
  const err = new Error(message) as Error & { status?: number; code?: string };
  err.status = status;
  if (code) err.code = code;
  return err;
}

async function verifyPromotionOverrideApprover(
  tx: Prisma.TransactionClient,
  schoolId: string,
  actorId: string,
  approverId?: string
): Promise<string> {
  if (!approverId || !approverId.trim()) {
    throw makeHttpError(
      "Exceptional forced promotion requires an independent authorized approverId (maker-checker).",
      400
    );
  }
  if (approverId.trim() === actorId) {
    throw makeHttpError(
      "Separation of duties violation: the initiating actor cannot approve their own forced promotion.",
      403
    );
  }

  const approver = await tx.user.findFirst({
    where: {
      id: approverId.trim(),
      schoolId,
      isActive: true,
      deletedAt: null,
    },
    include: {
      permissionGroup: {
        select: { isActive: true, permissions: true },
      },
    },
  });

  if (!approver) {
    throw makeHttpError(
      "Designated promotion approver was not found or is inactive in this school.",
      403
    );
  }

  const hasAuthority =
    approver.role === "ERP_ADMIN" ||
    (approver.role === "CUSTOM_STAFF" &&
      Boolean(approver.permissionGroup?.isActive) &&
      (approver.permissionGroup?.permissions.includes("academics.write") ||
        approver.permissionGroup?.permissions.includes("academics.approve")));

  if (!hasAuthority) {
    throw makeHttpError(
      "Designated approver does not hold academic promotion approval authority.",
      403
    );
  }

  return approver.id;
}

export async function getActivePromotionPolicy(
  schoolId: string,
  curriculum = "DEFAULT"
): Promise<EffectivePromotionPolicy> {
  const policy = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.promotionPolicy.findFirst({
      where: { schoolId, curriculum, isActive: true },
      orderBy: { version: "desc" },
    })
  );

  if (!policy) {
    return {
      version: 1,
      curriculum,
      minimumPassingPercentage: 33.0,
      requireAllSubjectsPassed: true,
      requirePublishedResults: true,
    };
  }

  return {
    version: policy.version,
    curriculum: policy.curriculum,
    minimumPassingPercentage: policy.minimumPassingPercentage,
    requireAllSubjectsPassed: policy.requireAllSubjectsPassed,
    requirePublishedResults: policy.requirePublishedResults,
  };
}

export async function updatePromotionPolicy(params: {
  schoolId: string;
  curriculum?: string;
  minimumPassingPercentage: number;
  requireAllSubjectsPassed: boolean;
  requirePublishedResults?: boolean;
  approvedById: string;
}) {
  const curriculum = params.curriculum || "DEFAULT";
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const latest = await tx.promotionPolicy.findFirst({
      where: { schoolId: params.schoolId, curriculum },
      orderBy: { version: "desc" },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    await tx.promotionPolicy.updateMany({
      where: { schoolId: params.schoolId, curriculum, isActive: true },
      data: { isActive: false },
    });

    const created = await tx.promotionPolicy.create({
      data: {
        schoolId: params.schoolId,
        curriculum,
        version: nextVersion,
        minimumPassingPercentage: params.minimumPassingPercentage,
        requireAllSubjectsPassed: params.requireAllSubjectsPassed,
        requirePublishedResults: params.requirePublishedResults ?? true,
        isActive: true,
        approvedById: params.approvedById,
        approvedAt: new Date(),
      },
    });

    await createAuditLog({
      data: {
        schoolId: params.schoolId,
        userId: params.approvedById,
        action: "PROMOTION_POLICY_UPDATED",
        entity: "PromotionPolicy",
        entityId: created.id,
        details: JSON.stringify({
          curriculum,
          version: nextVersion,
          minimumPassingPercentage: created.minimumPassingPercentage,
          requireAllSubjectsPassed: created.requireAllSubjectsPassed,
        }),
      },
    });

    return created;
  });
}

async function evaluateWithClient(
  tx: Prisma.TransactionClient,
  schoolId: string,
  studentId: string,
  policy: EffectivePromotionPolicy,
  sourceSessionId?: string
): Promise<StudentPromotionEvaluation> {
  const student = await tx.student.findFirst({
    where: { id: studentId, schoolId },
    include: {
      sectionRef: { include: { class: { include: { session: true } } } },
    },
  });

  if (!student) {
    throw makeHttpError("Student not found or access denied.", 404);
  }

  const enrollment = await tx.studentEnrollment.findFirst({
    where: {
      schoolId,
      studentId,
      status: "ACTIVE",
      ...(sourceSessionId ? { sessionId: sourceSessionId } : {}),
    },
    include: {
      session: true,
      class: true,
      section: true,
      shift: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const evalClassId = enrollment?.classId ?? student.sectionRef?.classId;
  const exams = evalClassId
    ? await tx.exam.findMany({
      where: {
        schoolId,
        classId: evalClassId,
        isArchived: false,
        ...(policy.requirePublishedResults ? { isPublished: true } : {}),
      },
      select: { id: true },
    })
    : [];

  const examIds = exams.map((e) => e.id);
  const marks =
    examIds.length > 0
      ? await tx.studentMark.findMany({
        where: {
          studentId,
          examSubject: { examId: { in: examIds } },
        },
        include: { examSubject: { include: { subject: true } } },
      })
      : [];

  const subjectDetails: SubjectMarkDetail[] = marks.map((m) => ({
    subjectId: m.examSubject.subjectId,
    subjectName: m.examSubject.subject.name,
    subjectCode: m.examSubject.subject.code,
    maxMarks: m.examSubject.maxMarks,
    passMarks: m.examSubject.passMarks,
    theoryMaxMarks: m.examSubject.theoryMaxMarks,
    theoryPassMarks: m.examSubject.theoryPassMarks,
    practicalMaxMarks: m.examSubject.practicalMaxMarks,
    practicalPassMarks: m.examSubject.practicalPassMarks,
    theoryMarksObtained: m.theoryMarksObtained,
    practicalMarksObtained: m.practicalMarksObtained,
    marksObtained: m.marksObtained,
    grade: m.grade,
  }));

  const examSummary = calculateExamSummary(subjectDetails);
  const hasPublishedResults = marks.length > 0;

  // Attendance is informational only and never blocks promotion.
  const sessionWindow = enrollment?.session ?? student.sectionRef?.class?.session;
  const attendanceRecords = await tx.attendance.findMany({
    where: {
      schoolId,
      studentId,
      ...(sessionWindow
        ? { date: { gte: sessionWindow.startDate, lte: sessionWindow.endDate } }
        : {}),
    },
  });

  const totalWorkingDays = attendanceRecords.length;
  const presentDays = attendanceRecords.filter(
    (a) => a.status === "PRESENT" || a.status === "LATE"
  ).length;
  const attendancePercentage =
    totalWorkingDays > 0 ? Math.round((presentDays / totalWorkingDays) * 100 * 10) / 10 : null;
  const attendanceStatus =
    attendancePercentage !== null ? `${attendancePercentage}%` : "No attendance data";

  const ineligibilityReasons: string[] = [];
  if (policy.requirePublishedResults && !hasPublishedResults) {
    ineligibilityReasons.push("No published examination results available.");
  } else {
    if (examSummary.percentage < policy.minimumPassingPercentage) {
      ineligibilityReasons.push(
        `Academic score (${examSummary.percentage}%) is below minimum required (${policy.minimumPassingPercentage}%).`
      );
    }
    if (policy.requireAllSubjectsPassed && examSummary.failedSubjects.length > 0) {
      ineligibilityReasons.push(
        `Failed in ${examSummary.failedSubjects.length} subject(s): ${examSummary.failedSubjects.join(", ")}.`
      );
    }
  }

  return {
    studentId: student.id,
    studentName: student.name,
    admissionNo: student.admissionNo ?? "",
    rollNo: enrollment?.rollNo ?? student.rollNo ?? "",
    currentSessionId: enrollment?.sessionId ?? student.sectionRef?.class?.sessionId,
    currentSessionName: enrollment?.session?.name ?? student.sectionRef?.class?.session?.name,
    currentClassId: enrollment?.classId ?? student.sectionRef?.classId,
    currentClassName: enrollment?.class?.name ?? student.sectionRef?.class?.name,
    currentSectionId: enrollment?.sectionId ?? student.sectionId,
    currentSectionName: enrollment?.section?.name ?? student.sectionRef?.name,
    currentShiftId: enrollment?.shiftId ?? null,
    currentShiftName: enrollment?.shift?.name ?? null,
    currentEnrollmentId: enrollment?.id ?? null,
    overallPercentage: examSummary.percentage,
    overallGpa: examSummary.gpa,
    attendancePercentage,
    attendanceStatus,
    totalWorkingDays,
    presentDays,
    failedSubjects: examSummary.failedSubjects,
    hasPublishedResults,
    eligible: ineligibilityReasons.length === 0,
    ineligibilityReasons,
  };
}

/**
 * Evaluate a single student's eligibility for promotion based on published academic results.
 * Attendance is computed for informational visibility only and never blocks promotion.
 */
export async function evaluateStudentForPromotion(
  schoolId: string,
  studentId: string
): Promise<StudentPromotionEvaluation> {
  const effectivePolicy = await getActivePromotionPolicy(schoolId);

  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    evaluateWithClient(tx, schoolId, studentId, effectivePolicy)
  );
}

async function validatePromotionContext(
  tx: Prisma.TransactionClient,
  req: AcademicPromotionPreviewRequest
) {
  const sourceSession = await tx.academicSession.findFirst({
    where: { id: req.sourceSessionId, schoolId: req.schoolId },
  });
  if (!sourceSession) throw makeHttpError("Source academic session not found in this school.", 404);

  const sourceClass = await tx.class.findFirst({
    where: { id: req.sourceClassId, schoolId: req.schoolId, sessionId: sourceSession.id },
  });
  if (!sourceClass) throw makeHttpError("Source class not found in source academic session.", 404);

  if (req.sourceSectionId) {
    const sourceSection = await tx.section.findFirst({
      where: { id: req.sourceSectionId, classId: sourceClass.id },
    });
    if (!sourceSection) throw makeHttpError("Source section not found in source class.", 404);
  }

  let targetSession = null;
  let targetClass = null;
  let targetSection = null;
  let targetShift = null;

  if (req.targetSessionId) {
    targetSession = await tx.academicSession.findFirst({
      where: { id: req.targetSessionId, schoolId: req.schoolId },
    });
    if (!targetSession) throw makeHttpError("Target academic session not found in this school.", 404);
  }

  if (req.targetClassId) {
    targetClass = await tx.class.findFirst({
      where: {
        id: req.targetClassId,
        schoolId: req.schoolId,
        ...(targetSession ? { sessionId: targetSession.id } : {}),
      },
    });
    if (!targetClass) throw makeHttpError("Target class not found in target academic session.", 404);
  }

  if (req.targetSectionId) {
    if (!targetClass) throw makeHttpError("Target class is required when target section is specified.", 400);
    targetSection = await tx.section.findFirst({
      where: { id: req.targetSectionId, classId: targetClass.id, isActive: true },
    });
    if (!targetSection) throw makeHttpError("Target section not found or inactive in target class.", 404);
  }

  if (req.targetShiftId) {
    targetShift = await tx.schoolShift.findFirst({
      where: { id: req.targetShiftId, schoolId: req.schoolId, isActive: true },
      include: { shiftClasses: { where: { isActive: true } } },
    });
    if (!targetShift || targetShift.publicationStatus === "ARCHIVED") {
      throw makeHttpError("Target shift is invalid, inactive, or does not belong to this school.", 400);
    }
    if (targetSession && targetShift.sessionId && targetShift.sessionId !== targetSession.id) {
      throw makeHttpError("Target shift does not belong to the target academic session.", 400);
    }
    if (targetClass && targetShift.shiftClasses.length > 0) {
      const mapped = targetShift.shiftClasses.some(
        (sc) => sc.classId === targetClass.id && (!targetSession || sc.sessionId === targetSession.id)
      );
      if (!mapped) {
        throw makeHttpError("Target shift is not mapped to the target class.", 400);
      }
    }
  }

  return { sourceSession, sourceClass, targetSession, targetClass, targetSection, targetShift };
}

export async function previewAcademicPromotionBatch(req: AcademicPromotionPreviewRequest) {
  const policy = await getActivePromotionPolicy(req.schoolId);

  return runWithTenantDatabaseTransaction(req.schoolId, async (tx) => {
    const ctx = await validatePromotionContext(tx, req);

    const enrollments = await tx.studentEnrollment.findMany({
      where: {
        schoolId: req.schoolId,
        sessionId: req.sourceSessionId,
        classId: req.sourceClassId,
        status: "ACTIVE",
        ...(req.sourceSectionId ? { sectionId: req.sourceSectionId } : {}),
        ...(req.sourceShiftId ? { shiftId: req.sourceShiftId } : {}),
      },
      include: {
        student: true,
      },
      orderBy: [{ rollNo: "asc" }],
    });

    const requestedMap = new Map<string, AcademicPromotionItemInput>();
    if (req.items && req.items.length > 0) {
      for (const item of req.items) {
        requestedMap.set(item.studentId, item);
      }
    }

    const candidateIds =
      req.items && req.items.length > 0
        ? req.items.map((i) => i.studentId)
        : enrollments.map((e) => e.studentId);

    const existingTargetRollNos = new Set<string>();
    if (ctx.targetSession && ctx.targetSection) {
      const targetRows = await tx.studentEnrollment.findMany({
        where: {
          schoolId: req.schoolId,
          sessionId: ctx.targetSession.id,
          sectionId: ctx.targetSection.id,
          status: "ACTIVE",
        },
        select: { rollNo: true },
      });
      for (const r of targetRows) {
        if (r.rollNo) existingTargetRollNos.add(r.rollNo.trim());
      }
    }

    const batchProposedRolls = new Set<string>();
    const items: AcademicPromotionPreviewItem[] = [];

    for (const studentId of candidateIds) {
      const evalRes = await evaluateWithClient(tx, req.schoolId, studentId, policy, req.sourceSessionId);
      const reqItem = requestedMap.get(studentId);
      const recommendedOutcome: PromotionOutcome = evalRes.eligible ? "PROMOTED" : "RETAINED";
      const selectedOutcome: PromotionOutcome = reqItem?.outcome ?? recommendedOutcome;
      const proposedRollNo =
        selectedOutcome === "PROMOTED" || selectedOutcome === "RETAINED"
          ? (reqItem?.proposedRollNo?.trim() || evalRes.rollNo || null)
          : null;

      const validationErrors: string[] = [];
      if (!evalRes.currentEnrollmentId) {
        validationErrors.push("Missing active StudentEnrollment in source session.");
      } else if (evalRes.currentSessionId !== req.sourceSessionId || evalRes.currentClassId !== req.sourceClassId) {
        validationErrors.push("Student active enrollment does not match source session/class.");
      }

      if (selectedOutcome === "PROMOTED") {
        if (!ctx.targetSession || !ctx.targetClass || !ctx.targetSection) {
          validationErrors.push("Target academic session, class, and section are required for promotion.");
        } else if (ctx.targetSession.id === ctx.sourceSession.id) {
          validationErrors.push("Target academic session must differ from source session for academic-year promotion.");
        }
        if (proposedRollNo) {
          if (existingTargetRollNos.has(proposedRollNo) || batchProposedRolls.has(proposedRollNo)) {
            validationErrors.push(`Duplicate roll number "${proposedRollNo}" in target section.`);
          } else {
            batchProposedRolls.add(proposedRollNo);
          }
        }
      }

      items.push({
        studentId: evalRes.studentId,
        admissionNo: evalRes.admissionNo,
        studentName: evalRes.studentName,
        sourceEnrollmentId: evalRes.currentEnrollmentId ?? null,
        currentSessionId: evalRes.currentSessionId ?? null,
        currentSessionName: evalRes.currentSessionName ?? null,
        currentClassId: evalRes.currentClassId ?? null,
        currentClassName: evalRes.currentClassName ?? null,
        currentSectionId: evalRes.currentSectionId ?? null,
        currentSectionName: evalRes.currentSectionName ?? null,
        currentShiftId: evalRes.currentShiftId ?? null,
        currentShiftName: evalRes.currentShiftName ?? null,
        previousRollNo: evalRes.rollNo ?? null,
        proposedRollNo,
        overallPercentage: evalRes.overallPercentage,
        overallGpa: evalRes.overallGpa,
        hasPublishedResults: evalRes.hasPublishedResults,
        attendancePercentage: evalRes.attendancePercentage,
        attendanceStatus: evalRes.attendanceStatus,
        eligible: evalRes.eligible,
        recommendedOutcome,
        selectedOutcome,
        validationErrors,
      });
    }

    return {
      policy,
      sourceSession: ctx.sourceSession,
      sourceClass: ctx.sourceClass,
      targetSession: ctx.targetSession,
      targetClass: ctx.targetClass,
      targetSection: ctx.targetSection,
      targetShift: ctx.targetShift,
      items,
    };
  });
}

export async function executeAcademicPromotionBatch(req: AcademicPromotionExecuteRequest) {
  if (!req.promotedById) {
    throw makeHttpError("Authenticated actor identity (promotedById) is required.", 401);
  }
  const forceOverride = req.force === true;
  if (forceOverride && (!req.overrideReason || req.overrideReason.trim().length < 5)) {
    throw makeHttpError("Exceptional promotion override requires an overrideReason (min 5 characters).", 400);
  }
  if (!req.items || req.items.length === 0) {
    throw makeHttpError("At least one student decision item is required.", 400);
  }

  const policy = await getActivePromotionPolicy(req.schoolId);

  return runWithTenantDatabaseTransaction(req.schoolId, async (tx) => {
    if (req.idempotencyKey) {
      const existingBatch = await tx.promotionBatch.findUnique({
        where: { schoolId_idempotencyKey: { schoolId: req.schoolId, idempotencyKey: req.idempotencyKey } },
        include: { decisions: true },
      });
      if (existingBatch) {
        return { batch: existingBatch, idempotentReplay: true };
      }
    }

    const ctx = await validatePromotionContext(tx, req);

    let verifiedApproverId: string | null = null;
    if (forceOverride) {
      verifiedApproverId = await verifyPromotionOverrideApprover(
        tx,
        req.schoolId,
        req.promotedById,
        req.approverId
      );
    }

    const seenStudents = new Set<string>();
    const usedRollsBySection = new Map<string, Set<string>>();
    const ensureSectionRollSet = async (sessionId: string, sectionId: string) => {
      const key = `${sessionId}:${sectionId}`;
      let set = usedRollsBySection.get(key);
      if (!set) {
        const existingRolls = await tx.studentEnrollment.findMany({
          where: {
            schoolId: req.schoolId,
            sessionId,
            sectionId,
            status: "ACTIVE",
          },
          select: { rollNo: true },
        });
        set = new Set<string>();
        for (const r of existingRolls) {
          if (r.rollNo) set.add(r.rollNo.trim());
        }
        usedRollsBySection.set(key, set);
      }
      return set;
    };

    if (ctx.targetSession && ctx.targetSection) {
      await ensureSectionRollSet(ctx.targetSession.id, ctx.targetSection.id);
    }

    const batch = await tx.promotionBatch.create({
      data: {
        schoolId: req.schoolId,
        idempotencyKey: req.idempotencyKey || null,
        sourceSessionId: req.sourceSessionId,
        sourceClassId: req.sourceClassId,
        sourceSectionId: req.sourceSectionId || null,
        sourceShiftId: req.sourceShiftId || null,
        targetSessionId: req.targetSessionId || null,
        targetClassId: req.targetClassId || null,
        targetSectionId: req.targetSectionId || null,
        targetShiftId: req.targetShiftId || null,
        policyVersion: policy.version,
        policySnapshot: JSON.stringify(policy),
        actorId: req.promotedById,
        approverId: verifiedApproverId,
        forceOverride,
        overrideReason: forceOverride ? req.overrideReason!.trim() : null,
        remarks: req.remarks || null,
        totalRequested: req.items.length,
      },
    });

    let promotedCount = 0;
    let retainedCount = 0;
    let graduatedCount = 0;
    let transferredCount = 0;
    let withdrawnCount = 0;
    const now = new Date();

    for (const item of req.items) {
      if (seenStudents.has(item.studentId)) {
        throw makeHttpError(`Duplicate studentId ${item.studentId} in promotion batch.`, 400);
      }
      seenStudents.add(item.studentId);

      const evalRes = await evaluateWithClient(tx, req.schoolId, item.studentId, policy, req.sourceSessionId);
      if (!evalRes.currentEnrollmentId) {
        throw makeHttpError(`Student ${evalRes.studentName} has no active enrollment in the source session.`, 409);
      }

      const requestedOutcome: PromotionOutcome = item.outcome ?? (evalRes.eligible ? "PROMOTED" : "RETAINED");
      let finalOutcome: PromotionOutcome = requestedOutcome;
      let overridden = false;

      if (requestedOutcome === "PROMOTED" && !evalRes.eligible) {
        if (forceOverride) {
          overridden = true;
        } else {
          finalOutcome = "RETAINED";
        }
      }

      let targetEnrollmentId: string | null = null;
      let newRollNo: string | null = null;

      if (finalOutcome === "PROMOTED") {
        if (!ctx.targetSession || !ctx.targetClass || !ctx.targetSection) {
          throw makeHttpError("Target academic session, class, and section are required for PROMOTED outcome.", 400);
        }
        if (ctx.targetSession.id === ctx.sourceSession.id) {
          throw makeHttpError("Target academic session must be different from source session.", 400);
        }

        const existingTargetEnrollment = await tx.studentEnrollment.findUnique({
          where: { studentId_sessionId: { studentId: evalRes.studentId, sessionId: ctx.targetSession.id } },
        });
        if (existingTargetEnrollment) {
          throw makeHttpError(
            `Student ${evalRes.studentName} is already enrolled in target session ${ctx.targetSession.name}.`,
            409
          );
        }

        newRollNo = item.proposedRollNo?.trim() || evalRes.rollNo;
        if (newRollNo) {
          const usedRolls = await ensureSectionRollSet(ctx.targetSession.id, ctx.targetSection.id);
          if (usedRolls.has(newRollNo)) {
            throw makeHttpError(`Duplicate roll number "${newRollNo}" in target section.`, 409);
          }
          usedRolls.add(newRollNo);
        }

        await tx.studentEnrollment.update({
          where: { id: evalRes.currentEnrollmentId },
          data: { status: "PROMOTED", endDate: now },
        });

        const createdEnrollment = await tx.studentEnrollment.create({
          data: {
            schoolId: req.schoolId,
            studentId: evalRes.studentId,
            sessionId: ctx.targetSession.id,
            classId: ctx.targetClass.id,
            sectionId: ctx.targetSection.id,
            rollNo: newRollNo,
            shiftId: ctx.targetShift?.id ?? null,
            shiftVersion: ctx.targetShift?.configurationVersion ?? 1,
            status: "ACTIVE",
            startDate: ctx.targetSession.startDate,
          },
        });
        targetEnrollmentId = createdEnrollment.id;

        await tx.student.update({
          where: { id: evalRes.studentId },
          data: {
            sectionId: ctx.targetSection.id,
            ...(newRollNo ? { rollNo: newRollNo } : {}),
          },
        });

        await tx.studentTimeline.create({
          data: {
            studentId: evalRes.studentId,
            title: `Promoted to ${ctx.targetClass.name} - ${ctx.targetSection.name} (${ctx.targetSession.name})`,
            type: "PROMOTION",
            description: [
              `Promoted from ${ctx.sourceClass.name} (${ctx.sourceSession.name}).`,
              `Academic: ${evalRes.overallPercentage}%, Attendance: ${evalRes.attendanceStatus}.`,
              overridden ? `[OVERRIDE]: ${req.overrideReason}` : null,
              req.remarks ? `Remarks: ${req.remarks}` : null,
            ]
              .filter(Boolean)
              .join(" "),
            date: now,
          },
        });

        promotedCount++;
      } else if (finalOutcome === "RETAINED") {
        if (ctx.targetSession && ctx.targetSession.id !== ctx.sourceSession.id) {
          const existingTargetEnrollment = await tx.studentEnrollment.findUnique({
            where: { studentId_sessionId: { studentId: evalRes.studentId, sessionId: ctx.targetSession.id } },
          });
          if (existingTargetEnrollment) {
            throw makeHttpError(
              `Student ${evalRes.studentName} is already enrolled in target session ${ctx.targetSession.name}.`,
              409
            );
          }

          const explicitRetainedClassId = item.targetClassId || req.retainedTargetClassId;
          const retainedClass = explicitRetainedClassId
            ? await tx.class.findFirst({
                where: {
                  id: explicitRetainedClassId,
                  schoolId: req.schoolId,
                  sessionId: ctx.targetSession.id,
                },
              })
            : await tx.class.findFirst({
                where: {
                  schoolId: req.schoolId,
                  sessionId: ctx.targetSession.id,
                  name: ctx.sourceClass.name,
                },
              });

          if (!retainedClass) {
            throw makeHttpError(
              `No valid target-session class found for retained student ${evalRes.studentName} in session ${ctx.targetSession.name}.`,
              400
            );
          }

          const explicitRetainedSectionId = item.targetSectionId || req.retainedTargetSectionId;
          const retainedSection = explicitRetainedSectionId
            ? await tx.section.findFirst({
                where: {
                  id: explicitRetainedSectionId,
                  classId: retainedClass.id,
                  isActive: true,
                  class: { schoolId: req.schoolId, sessionId: ctx.targetSession.id },
                },
              })
            : evalRes.currentSectionName
              ? await tx.section.findFirst({
                  where: {
                    classId: retainedClass.id,
                    name: evalRes.currentSectionName,
                    isActive: true,
                    class: { schoolId: req.schoolId, sessionId: ctx.targetSession.id },
                  },
                })
              : null;

          if (!retainedSection) {
            throw makeHttpError(
              `No valid target-session section found for retained student ${evalRes.studentName} in class ${retainedClass.name} (${ctx.targetSession.name}).`,
              400
            );
          }

          const desiredRetainedShiftId =
            item.targetShiftId || req.retainedTargetShiftId || retainedSection.shiftId || null;
          let retainedShift = null;
          if (desiredRetainedShiftId) {
            retainedShift = await tx.schoolShift.findFirst({
              where: { id: desiredRetainedShiftId, schoolId: req.schoolId, isActive: true },
              include: { shiftClasses: { where: { isActive: true } } },
            });
            if (!retainedShift || retainedShift.publicationStatus === "ARCHIVED") {
              throw makeHttpError("Target shift for retained student is invalid or inactive.", 400);
            }
            if (retainedShift.sessionId && retainedShift.sessionId !== ctx.targetSession.id) {
              throw makeHttpError(
                "Target shift for retained student does not belong to the target academic session.",
                400
              );
            }
            if (retainedShift.shiftClasses.length > 0) {
              const mapped = retainedShift.shiftClasses.some(
                (sc) => sc.classId === retainedClass.id && sc.sessionId === ctx.targetSession!.id
              );
              if (!mapped) {
                throw makeHttpError(
                  "Target shift for retained student is not mapped to the target-session class.",
                  400
                );
              }
            }
          }

          newRollNo = item.proposedRollNo?.trim() || evalRes.rollNo;
          if (newRollNo) {
            const usedRolls = await ensureSectionRollSet(ctx.targetSession.id, retainedSection.id);
            if (usedRolls.has(newRollNo)) {
              throw makeHttpError(
                `Duplicate roll number "${newRollNo}" in target retained section ${retainedClass.name} - ${retainedSection.name}.`,
                409
              );
            }
            usedRolls.add(newRollNo);
          }

          await tx.studentEnrollment.update({
            where: { id: evalRes.currentEnrollmentId },
            data: { status: "COMPLETED", endDate: now },
          });
          const retainedEnrollment = await tx.studentEnrollment.create({
            data: {
              schoolId: req.schoolId,
              studentId: evalRes.studentId,
              sessionId: ctx.targetSession.id,
              classId: retainedClass.id,
              sectionId: retainedSection.id,
              rollNo: newRollNo,
              shiftId: retainedShift?.id ?? null,
              shiftVersion: retainedShift?.configurationVersion ?? 1,
              status: "ACTIVE",
              startDate: ctx.targetSession.startDate,
            },
          });
          targetEnrollmentId = retainedEnrollment.id;

          await tx.student.update({
            where: { id: evalRes.studentId },
            data: {
              sectionId: retainedSection.id,
              ...(newRollNo ? { rollNo: newRollNo } : {}),
            },
          });
        }
        await tx.studentTimeline.create({
          data: {
            studentId: evalRes.studentId,
            title: `Retained in ${ctx.sourceClass.name}`,
            type: "RETENTION",
            description: evalRes.ineligibilityReasons.join("; ") || "Retained per academic review",
            date: now,
          },
        });
        retainedCount++;
      } else if (finalOutcome === "GRADUATED") {
        await tx.studentEnrollment.update({
          where: { id: evalRes.currentEnrollmentId },
          data: { status: "COMPLETED", endDate: now },
        });
        await tx.student.update({
          where: { id: evalRes.studentId },
          data: { isActive: false },
        });
        await tx.studentTimeline.create({
          data: {
            studentId: evalRes.studentId,
            title: `Graduated from ${ctx.sourceClass.name} (${ctx.sourceSession.name})`,
            type: "GRADUATION",
            description: req.remarks || "Completed final academic class.",
            date: now,
          },
        });
        graduatedCount++;
      } else if (finalOutcome === "TRANSFERRED" || finalOutcome === "WITHDRAWN") {
        await tx.studentEnrollment.update({
          where: { id: evalRes.currentEnrollmentId },
          data: { status: finalOutcome, endDate: now },
        });
        await tx.student.update({
          where: { id: evalRes.studentId },
          data: { isActive: false },
        });
        await tx.studentTimeline.create({
          data: {
            studentId: evalRes.studentId,
            title: `${finalOutcome === "TRANSFERRED" ? "Transferred" : "Withdrawn"} from ${ctx.sourceClass.name}`,
            type: finalOutcome,
            description: req.remarks || `Student marked ${finalOutcome.toLowerCase()}.`,
            date: now,
          },
        });
        if (finalOutcome === "TRANSFERRED") transferredCount++;
        else withdrawnCount++;
      }

      await tx.promotionDecision.create({
        data: {
          schoolId: req.schoolId,
          batchId: batch.id,
          studentId: evalRes.studentId,
          sourceEnrollmentId: evalRes.currentEnrollmentId,
          targetEnrollmentId,
          outcome: finalOutcome,
          previousRollNo: evalRes.rollNo,
          newRollNo,
          overallPercentage: evalRes.overallPercentage,
          overallGpa: evalRes.overallGpa,
          attendancePercentage: evalRes.attendancePercentage,
          attendanceStatus: evalRes.attendanceStatus,
          eligible: evalRes.eligible,
          overridden,
          reason:
            finalOutcome === "RETAINED"
              ? evalRes.ineligibilityReasons.join("; ") || "Retained"
              : overridden
                ? `Overridden: ${req.overrideReason}`
                : req.remarks || null,
        },
      });
    }

    const completedBatch = await tx.promotionBatch.update({
      where: { id: batch.id },
      data: {
        promotedCount,
        retainedCount,
        graduatedCount,
        transferredCount,
        withdrawnCount,
      },
      include: { decisions: true },
    });

    await createAuditLog({
      data: {
        schoolId: req.schoolId,
        userId: req.promotedById,
        action: "ACADEMIC_PROMOTION_BATCH_EXECUTED",
        entity: "PromotionBatch",
        entityId: completedBatch.id,
        details: JSON.stringify({
          sourceSessionId: req.sourceSessionId,
          targetSessionId: req.targetSessionId,
          promotedCount,
          retainedCount,
          graduatedCount,
          transferredCount,
          withdrawnCount,
          forceOverride,
        }),
      },
    });

    return { batch: completedBatch, idempotentReplay: false };
  });
}

export async function listPromotionBatches(schoolId: string, limit = 25) {
  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.promotionBatch.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        decisions: true,
      },
    })
  );
}

/**
 * Legacy-compatible batch promotion endpoint helper; also transitions StudentEnrollment when present.
 */
export async function promoteStudentsBatch(params: PromotionBatchRequest): Promise<PromotionBatchResponse> {
  const { schoolId, studentIds, targetClassId, targetSectionId, remarks, promotedById, approverId } = params;
  const force = params.force === true;

  if (!studentIds.length) {
    return {
      success: true,
      totalRequested: 0,
      promotedCount: 0,
      retainedCount: 0,
      results: [],
    };
  }

  return runWithTenantDatabaseTransaction(schoolId, async (tx: Prisma.TransactionClient) => {
    if (force) {
      if (!promotedById) {
        throw makeHttpError("Authenticated actor identity is required for forced promotion.", 401);
      }
      if (!remarks || remarks.trim().length < 5) {
        throw makeHttpError("Forced promotion requires a meaningful remarks/reason (min 5 characters).", 400);
      }
      await verifyPromotionOverrideApprover(tx, schoolId, promotedById, approverId);
    }

    const targetSection = await tx.section.findFirst({
      where: { id: targetSectionId, class: { id: targetClassId, schoolId } },
      include: { class: true },
    });

    if (!targetSection) {
      throw makeHttpError("Destination section or class not found in this school.", 404);
    }

    const students = await tx.student.findMany({
      where: { id: { in: studentIds }, schoolId, isActive: true },
      include: { sectionRef: { include: { class: true } } },
    });

    if (students.length !== studentIds.length) {
      const foundIds = new Set(students.map((s) => s.id));
      const missing = studentIds.filter((id) => !foundIds.has(id));
      throw makeHttpError(`One or more students were not found in this school: ${missing.join(", ")}`, 404);
    }

    const effectivePolicy = await getActivePromotionPolicy(schoolId);

    const results: PromotionResultItem[] = [];
    let promotedCount = 0;
    let retainedCount = 0;
    const now = new Date();

    for (const student of students) {
      const evalResult = await evaluateWithClient(tx, schoolId, student.id, effectivePolicy);

      if (!evalResult.eligible && !force) {
        retainedCount++;
        results.push({
          studentId: student.id,
          studentName: student.name,
          status: "RETAINED",
          previousClass: student.sectionRef?.class?.name,
          previousSection: student.sectionRef?.name,
          reason: evalResult.ineligibilityReasons.join("; "),
        });
        continue;
      }

      if (evalResult.currentEnrollmentId && evalResult.currentSessionId !== targetSection.class.sessionId) {
        await tx.studentEnrollment.update({
          where: { id: evalResult.currentEnrollmentId },
          data: { status: "PROMOTED", endDate: now },
        });
        await tx.studentEnrollment.create({
          data: {
            schoolId,
            studentId: student.id,
            sessionId: targetSection.class.sessionId,
            classId: targetSection.classId,
            sectionId: targetSection.id,
            rollNo: student.rollNo,
            status: "ACTIVE",
            startDate: now,
          },
        });
      }

      await tx.student.update({
        where: { id: student.id },
        data: { sectionId: targetSectionId },
      });

      const promoTitle = `Promoted to ${targetSection.class.name} - ${targetSection.name}`;
      const promoDesc = [
        `Promoted from ${student.sectionRef?.class?.name || "Previous Class"} - ${student.sectionRef?.name || "Section"}.`,
        `Academic Percentage: ${evalResult.overallPercentage}%, GPA: ${evalResult.overallGpa}, Attendance: ${evalResult.attendanceStatus}.`,
        force && !evalResult.eligible ? `[CONDONED/FORCED PROMOTION]: ${evalResult.ineligibilityReasons.join("; ")}.` : null,
        remarks ? `Remarks: ${remarks}` : null,
      ]
        .filter(Boolean)
        .join(" ");

      await tx.studentTimeline.create({
        data: {
          studentId: student.id,
          title: promoTitle,
          type: "PROMOTION",
          description: promoDesc,
          date: now,
        },
      });

      promotedCount++;
      results.push({
        studentId: student.id,
        studentName: student.name,
        status: "PROMOTED",
        previousClass: student.sectionRef?.class?.name,
        previousSection: student.sectionRef?.name,
        newClass: targetSection.class.name,
        newSection: targetSection.name,
        reason: force && !evalResult.eligible ? "Condoned promotion" : "Met promotion criteria",
      });
    }

    if (promotedById) {
      await createAuditLog({
        data: {
          schoolId,
          userId: promotedById,
          action: "ACADEMIC_PROMOTION_EXECUTED",
          entity: "Class",
          entityId: targetClassId,
          details: JSON.stringify({ promotedCount, retainedCount, force }),
        },
      });
    }

    logger.info(
      { schoolId, promotedCount, retainedCount, total: studentIds.length, promotedById },
      "Academic promotion batch executed successfully"
    );

    return {
      success: true,
      totalRequested: studentIds.length,
      promotedCount,
      retainedCount,
      results,
    };
  });
}
