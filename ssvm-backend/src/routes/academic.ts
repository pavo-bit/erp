import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma, { runWithTenantDatabaseTransaction } from "../lib/prisma";
import { createAuditLog } from "../lib/audit";
import logger from "../lib/logger";
import { AuthRequest, authenticate, requireAcademicAdmin, requireTeacherOrAdmin, requireSchoolAccess } from "../middleware/auth";
import {
  evaluateStudentForPromotion,
  executeAcademicPromotionBatch,
  getActivePromotionPolicy,
  listPromotionBatches,
  previewAcademicPromotionBatch,
  promoteStudentsBatch,
  updatePromotionPolicy,
} from "../services/promotion.service";
import {
  DEFAULT_CBSE_PROFILE,
  DEFAULT_ICSE_PROFILE,
  CBSE_GRADING_SCALE,
  ICSE_GRADING_SCALE,
  STATE_BOARD_GRADING_SCALE,
  GPA_4_GRADING_SCALE,
  IB_GRADING_SCALE,
  AssessmentProfile,
} from "../services/gradebook.service";

const router = Router();

const createSessionSchema = z.object({
  schoolId: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(64),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  isCurrent: z.boolean().optional(),
});

const updateSessionSchema = z.object({
  name: z.string().trim().min(2).max(64).optional(),
  startDate: z.string().min(1).optional(),
  endDate: z.string().min(1).optional(),
});

async function validateShiftForClass(
  tx: Prisma.TransactionClient,
  schoolId: string,
  sessionId: string,
  classId: string,
  shiftId: string
): Promise<{ valid: true } | { valid: false; status: number; error: string }> {
  const shift = await tx.schoolShift.findFirst({
    where: { id: shiftId, schoolId },
    include: {
      shiftClasses: {
        where: { isActive: true },
        select: { classId: true, sessionId: true },
      },
    },
  });
  if (!shift || !shift.isActive || shift.publicationStatus === "ARCHIVED") {
    return { valid: false, status: 400, error: "Selected shift is invalid, inactive, or does not belong to this school" };
  }
  if (shift.sessionId && shift.sessionId !== sessionId) {
    return { valid: false, status: 400, error: "Selected shift does not belong to the target academic session" };
  }
  if (shift.shiftClasses.length > 0) {
    const matchesClass = shift.shiftClasses.some(
      (sc) => sc.classId === classId && sc.sessionId === sessionId
    );
    if (!matchesClass) {
      return { valid: false, status: 400, error: "Selected shift is not mapped to this class in the academic session" };
    }
  }
  return { valid: true };
}

// ─── ACADEMIC SESSIONS ───

// GET /api/v1/academic/sessions
router.get("/sessions", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessions = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.academicSession.findMany({
        where: { schoolId },
        orderBy: { startDate: "desc" },
        include: { _count: { select: { classes: true, studentEnrollments: true } } },
      })
    );
    res.json({ success: true, data: sessions });
  } catch (e) {
    logger.error({ err: e }, "List sessions error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/sessions
router.post("/sessions", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || "Invalid session payload" });
      return;
    }

    const schoolId = req.user!.role === "SUPER_ADMIN" ? parsed.data.schoolId : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const start = new Date(parsed.data.startDate);
    const end = new Date(parsed.data.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      res.status(400).json({ success: false, error: "startDate must be before endDate" });
      return;
    }

    const makeCurrent = Boolean(parsed.data.isCurrent);
    const session = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      if (makeCurrent) {
        await tx.academicSession.updateMany({
          where: { schoolId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const created = await tx.academicSession.create({
        data: {
          schoolId,
          name: parsed.data.name,
          startDate: start,
          endDate: end,
          isCurrent: makeCurrent,
          status: makeCurrent ? "ACTIVE" : "PLANNED",
        },
        include: { _count: { select: { classes: true, studentEnrollments: true } } },
      });

      await createAuditLog({
        data: {
          schoolId,
          userId: req.user!.id,
          action: "ACADEMIC_SESSION_CREATED",
          entity: "AcademicSession",
          entityId: created.id,
          details: JSON.stringify({ name: created.name, isCurrent: created.isCurrent }),
          ipAddress: req.ip || null,
        },
      });

      return created;
    });

    res.status(201).json({ success: true, data: session });
  } catch (e: unknown) {
    const prismaErr = e as { code?: string };
    if (prismaErr.code === "P2002") {
      res.status(409).json({ success: false, error: "An academic session with this name already exists" });
      return;
    }
    logger.error({ err: e }, "Create session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PATCH /api/v1/academic/sessions/:id
router.patch("/sessions/:id", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = updateSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || "Invalid session update" });
      return;
    }

    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.body.schoolId as string | undefined) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessionId = String(req.params.id);
    const updated = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.academicSession.findFirst({ where: { id: sessionId, schoolId } });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.status === "CLOSED" || existing.status === "ARCHIVED") {
        return { kind: "CLOSED" as const };
      }

      const nextStart = parsed.data.startDate ? new Date(parsed.data.startDate) : existing.startDate;
      const nextEnd = parsed.data.endDate ? new Date(parsed.data.endDate) : existing.endDate;
      if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime()) || nextStart >= nextEnd) {
        return { kind: "INVALID_DATES" as const };
      }

      const row = await tx.academicSession.update({
        where: { id: existing.id },
        data: {
          name: parsed.data.name ?? existing.name,
          startDate: nextStart,
          endDate: nextEnd,
        },
        include: { _count: { select: { classes: true, studentEnrollments: true } } },
      });
      return { kind: "OK" as const, data: row };
    });

    if (updated.kind === "NOT_FOUND") {
      res.status(404).json({ success: false, error: "Academic session not found in this school" });
      return;
    }
    if (updated.kind === "CLOSED") {
      res.status(409).json({ success: false, error: "Closed or archived academic sessions cannot be modified" });
      return;
    }
    if (updated.kind === "INVALID_DATES") {
      res.status(400).json({ success: false, error: "startDate must be before endDate" });
      return;
    }

    res.json({ success: true, data: updated.data });
  } catch (e: unknown) {
    const prismaErr = e as { code?: string };
    if (prismaErr.code === "P2002") {
      res.status(409).json({ success: false, error: "An academic session with this name already exists" });
      return;
    }
    logger.error({ err: e }, "Update session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/sessions/:id/activate — Atomically switch active current session
router.post("/sessions/:id/activate", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.body.schoolId as string | undefined) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessionId = String(req.params.id);
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const target = await tx.academicSession.findFirst({ where: { id: sessionId, schoolId } });
      if (!target) return { kind: "NOT_FOUND" as const };
      if (target.status === "CLOSED" || target.status === "ARCHIVED") {
        return { kind: "CLOSED" as const };
      }

      await tx.academicSession.updateMany({
        where: { schoolId, isCurrent: true, id: { not: target.id } },
        data: { isCurrent: false },
      });

      const activated = await tx.academicSession.update({
        where: { id: target.id },
        data: { isCurrent: true, status: "ACTIVE" },
        include: { _count: { select: { classes: true, studentEnrollments: true } } },
      });

      await createAuditLog({
        data: {
          schoolId,
          userId: req.user!.id,
          action: "ACADEMIC_SESSION_ACTIVATED",
          entity: "AcademicSession",
          entityId: activated.id,
          details: JSON.stringify({ name: activated.name }),
          ipAddress: req.ip || null,
        },
      });

      return { kind: "OK" as const, data: activated };
    });

    if (result.kind === "NOT_FOUND") {
      res.status(404).json({ success: false, error: "Academic session not found in this school" });
      return;
    }
    if (result.kind === "CLOSED") {
      res.status(409).json({ success: false, error: "Closed or archived sessions cannot be activated" });
      return;
    }

    res.json({ success: true, data: result.data });
  } catch (e) {
    logger.error({ err: e }, "Activate session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/sessions/:id/close — Safely close/archive a non-current session
router.post("/sessions/:id/close", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.body.schoolId as string | undefined) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessionId = String(req.params.id);
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const target = await tx.academicSession.findFirst({ where: { id: sessionId, schoolId } });
      if (!target) return { kind: "NOT_FOUND" as const };
      if (target.isCurrent) {
        return { kind: "CANNOT_CLOSE_CURRENT" as const };
      }
      const closed = await tx.academicSession.update({
        where: { id: target.id },
        data: { status: "CLOSED", closedAt: new Date(), closedById: req.user!.id },
        include: { _count: { select: { classes: true, studentEnrollments: true } } },
      });
      return { kind: "OK" as const, data: closed };
    });

    if (result.kind === "NOT_FOUND") {
      res.status(404).json({ success: false, error: "Academic session not found in this school" });
      return;
    }
    if (result.kind === "CANNOT_CLOSE_CURRENT") {
      res.status(409).json({
        success: false,
        error: "Activate another academic session before closing the current session",
      });
      return;
    }

    res.json({ success: true, data: result.data });
  } catch (e) {
    logger.error({ err: e }, "Close session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── SHIFTS (Read for Academic Management) ───

// GET /api/v1/academic/shifts
router.get("/shifts", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId : undefined;
    const shifts = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.schoolShift.findMany({
        where: {
          schoolId,
          isActive: true,
          ...(sessionId ? { OR: [{ sessionId }, { sessionId: null }] } : {}),
        },
        include: {
          shiftClasses: {
            where: { isActive: true },
            select: { classId: true, sessionId: true },
          },
        },
        orderBy: { startTime: "asc" },
      })
    );
    res.json({ success: true, data: shifts });
  } catch (e) {
    logger.error({ err: e }, "List academic shifts error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── CLASSES ───

// GET /api/v1/academic/classes
router.get("/classes", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId : undefined;
    const classId = typeof req.query.classId === "string" ? req.query.classId : undefined;
    const sectionId = typeof req.query.sectionId === "string" ? req.query.sectionId : undefined;
    const shiftId = typeof req.query.shiftId === "string" ? req.query.shiftId : undefined;
    const includeInactive = req.query.includeInactive === "true";

    const where: Prisma.ClassWhereInput = { schoolId };
    if (sessionId) where.sessionId = sessionId;
    if (classId) where.id = classId;
    if (!includeInactive) where.isActive = true;
    if (sectionId || shiftId) {
      where.sections = {
        some: {
          ...(sectionId ? { id: sectionId } : {}),
          ...(shiftId ? { shiftId } : {}),
          ...(!includeInactive ? { isActive: true } : {}),
        },
      };
    }

    const classes = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.class.findMany({
        where,
        orderBy: { sortOrder: "asc" },
        include: {
          session: { select: { id: true, name: true, isCurrent: true, status: true } },
          sections: {
            where: {
              ...(sectionId ? { id: sectionId } : {}),
              ...(shiftId ? { shiftId } : {}),
              ...(!includeInactive ? { isActive: true } : {}),
            },
            orderBy: { name: "asc" },
            include: {
              shift: { select: { id: true, name: true, type: true, startTime: true, endTime: true, configurationVersion: true } },
              _count: { select: { students: true, studentEnrollments: true } },
            },
          },
          _count: { select: { exams: true, assignments: true, studentEnrollments: true } },
        },
      })
    );
    res.json({ success: true, data: classes });
  } catch (e) {
    logger.error({ err: e }, "List classes error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/classes
router.post("/classes", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    const { sessionId, name, sortOrder } = req.body;

    if (!schoolId || !sessionId || !name) {
      res.status(400).json({ success: false, error: "schoolId, sessionId, and name are required" }); return;
    }

    const cls = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const session = await tx.academicSession.findFirst({ where: { id: String(sessionId), schoolId } });
      if (!session) return null;
      return tx.class.create({
        data: { schoolId, sessionId: session.id, name: String(name).trim(), sortOrder: Number(sortOrder) || 0 },
      });
    });

    if (!cls) {
      res.status(404).json({ success: false, error: "Academic session not found in this school" });
      return;
    }

    res.status(201).json({ success: true, data: cls });
  } catch (e: unknown) {
    const prismaErr = e as { code?: string };
    if (prismaErr.code === "P2002") {
      res.status(409).json({ success: false, error: "A class with this name already exists in the session" });
      return;
    }
    logger.error({ err: e }, "Create class error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PATCH /api/v1/academic/classes/:id
router.patch("/classes/:id", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const classId = String(req.params.id);
    const { name, sortOrder, isActive } = req.body;

    const updated = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.class.findFirst({ where: { id: classId, schoolId } });
      if (!existing) return null;
      return tx.class.update({
        where: { id: existing.id },
        data: {
          ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
          ...(typeof sortOrder === "number" ? { sortOrder } : {}),
          ...(typeof isActive === "boolean" ? { isActive } : {}),
        },
      });
    });

    if (!updated) {
      res.status(404).json({ success: false, error: "Class not found in this school" });
      return;
    }
    res.json({ success: true, data: updated });
  } catch (e) {
    logger.error({ err: e }, "Update class error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/classes/bulk — create multiple classes at once
router.post("/classes/bulk", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    const { sessionId, classes } = req.body; // classes: [{name, sortOrder}]

    if (!schoolId || !sessionId || !Array.isArray(classes)) {
      res.status(400).json({ success: false, error: "schoolId, sessionId, and classes array are required" }); return;
    }

    const created = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const session = await tx.academicSession.findFirst({ where: { id: String(sessionId), schoolId } });
      if (!session) return null;
      return tx.class.createMany({
        data: classes.map((c: { name: string; sortOrder?: number }, i: number) => ({
          schoolId, sessionId: session.id, name: String(c.name).trim(), sortOrder: c.sortOrder ?? i,
        })),
        skipDuplicates: true,
      });
    });

    if (!created) {
      res.status(404).json({ success: false, error: "Academic session not found in this school" });
      return;
    }

    res.status(201).json({ success: true, data: { count: created.count } });
  } catch (e) {
    logger.error({ err: e }, "Bulk create classes error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── SECTIONS ───

// GET /api/v1/academic/sections
router.get("/sections", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
    const { classId, shiftId, includeInactive } = req.query;
    if (!schoolId || !classId) { res.status(400).json({ success: false, error: "schoolId and classId query are required" }); return; }

    const sections = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.section.findMany({
        where: {
          classId: String(classId),
          class: { schoolId },
          ...(typeof shiftId === "string" && shiftId ? { shiftId } : {}),
          ...(includeInactive === "true" ? {} : { isActive: true }),
        },
        include: {
          shift: { select: { id: true, name: true, type: true, startTime: true, endTime: true, configurationVersion: true } },
          _count: { select: { students: true, studentEnrollments: true } },
          classTeachers: { include: { teacher: { include: { user: { select: { name: true, email: true } } } } } },
        },
        orderBy: { name: "asc" },
      })
    );
    res.json({ success: true, data: sections });
  } catch (e) {
    logger.error({ err: e }, "List sections error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/sections
router.post("/sections", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    const { classId, name, capacity, shiftId } = req.body;
    if (!schoolId || !classId || !name) {
      res.status(400).json({ success: false, error: "schoolId, classId, and name are required" }); return;
    }

    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const cls = await tx.class.findFirst({ where: { id: String(classId), schoolId } });
      if (!cls) return { kind: "CLASS_NOT_FOUND" as const };

      if (shiftId) {
        const shiftCheck = await validateShiftForClass(tx, schoolId, cls.sessionId, cls.id, String(shiftId));
        if (!shiftCheck.valid) {
          return { kind: "SHIFT_INVALID" as const, status: shiftCheck.status, error: shiftCheck.error };
        }
      }

      const section = await tx.section.create({
        data: {
          classId: cls.id,
          name: String(name).trim(),
          capacity: capacity !== undefined && capacity !== null && capacity !== "" ? Number(capacity) : null,
          shiftId: shiftId ? String(shiftId) : null,
        },
        include: {
          shift: { select: { id: true, name: true, type: true, startTime: true, endTime: true } },
        },
      });
      return { kind: "OK" as const, data: section };
    });

    if (result.kind === "CLASS_NOT_FOUND") {
      res.status(404).json({ success: false, error: "Class not found in this school" });
      return;
    }
    if (result.kind === "SHIFT_INVALID") {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.status(201).json({ success: true, data: result.data });
  } catch (e: unknown) {
    const prismaErr = e as { code?: string };
    if (prismaErr.code === "P2002") {
      res.status(409).json({ success: false, error: "A section with this name already exists in this class" });
      return;
    }
    logger.error({ err: e }, "Create section error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PATCH /api/v1/academic/sections/:id
router.patch("/sections/:id", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sectionId = String(req.params.id);
    const { name, capacity, isActive, shiftId } = req.body;

    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.section.findFirst({
        where: { id: sectionId, class: { schoolId } },
        include: {
          class: { select: { id: true, sessionId: true } },
          _count: { select: { students: true } },
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };

      if (typeof capacity === "number" && capacity < existing._count.students) {
        return {
          kind: "CAPACITY_TOO_LOW" as const,
          error: `Capacity (${capacity}) cannot be lower than currently enrolled students (${existing._count.students})`,
        };
      }

      if (shiftId !== undefined && shiftId !== null && shiftId !== "") {
        const shiftCheck = await validateShiftForClass(
          tx,
          schoolId,
          existing.class.sessionId,
          existing.class.id,
          String(shiftId)
        );
        if (!shiftCheck.valid) {
          return { kind: "SHIFT_INVALID" as const, status: shiftCheck.status, error: shiftCheck.error };
        }
      }

      const updated = await tx.section.update({
        where: { id: existing.id },
        data: {
          ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
          ...(capacity !== undefined ? { capacity: capacity === null || capacity === "" ? null : Number(capacity) } : {}),
          ...(typeof isActive === "boolean" ? { isActive } : {}),
          ...(shiftId !== undefined ? { shiftId: shiftId ? String(shiftId) : null } : {}),
        },
        include: {
          shift: { select: { id: true, name: true, type: true, startTime: true, endTime: true } },
        },
      });
      return { kind: "OK" as const, data: updated };
    });

    if (result.kind === "NOT_FOUND") {
      res.status(404).json({ success: false, error: "Section not found in this school" });
      return;
    }
    if (result.kind === "CAPACITY_TOO_LOW") {
      res.status(409).json({ success: false, error: result.error });
      return;
    }
    if (result.kind === "SHIFT_INVALID") {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: result.data });
  } catch (e) {
    logger.error({ err: e }, "Update section error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/v1/academic/sections/:id/students — View enrolled students in a section
router.get("/sections/:id/students", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const sectionId = String(req.params.id);
    const data = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const section = await tx.section.findFirst({
        where: { id: sectionId, class: { schoolId } },
        include: { class: { select: { id: true, name: true, sessionId: true } } },
      });
      if (!section) return null;

      const students = await tx.student.findMany({
        where: { schoolId, sectionId: section.id, isActive: true },
        select: {
          id: true,
          admissionNo: true,
          rollNo: true,
          name: true,
          gender: true,
          isActive: true,
        },
        orderBy: [{ rollNo: "asc" }, { name: "asc" }],
      });
      return { section, students };
    });

    if (!data) {
      res.status(404).json({ success: false, error: "Section not found in this school" });
      return;
    }
    res.json({ success: true, data });
  } catch (e) {
    logger.error({ err: e }, "List section students error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/sections/bulk
router.post("/sections/bulk", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId;
    const { classId, sections } = req.body; // sections: [{name, capacity?}]
    if (!schoolId || !classId || !Array.isArray(sections)) {
      res.status(400).json({ success: false, error: "schoolId, classId, and sections array are required" }); return;
    }

    const created = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const cls = await tx.class.findFirst({ where: { id: String(classId), schoolId } });
      if (!cls) return null;
      return tx.section.createMany({
        data: sections.map((s: { name: string; capacity?: number }) => ({
          classId: cls.id, name: String(s.name).trim(), capacity: s.capacity || null,
        })),
        skipDuplicates: true,
      });
    });

    if (!created) {
      res.status(404).json({ success: false, error: "Class not found in this school" });
      return;
    }
    res.status(201).json({ success: true, data: { count: created.count } });
  } catch (e) {
    logger.error({ err: e }, "Bulk create sections error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── CLASS TEACHERS ───

// POST /api/academic/class-teachers
router.post("/class-teachers", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const { sectionId, teacherId, isPrimary } = req.body;
    if (!sectionId || !teacherId) {
      res.status(400).json({ success: false, error: "sectionId and teacherId are required" }); return;
    }

    const ct = await prisma.classTeacher.create({
      data: { sectionId, teacherId, isPrimary: isPrimary || false },
      include: { teacher: { include: { user: { select: { name: true } } } }, section: true },
    });
    res.status(201).json({ success: true, data: ct });
  } catch (e) {
    logger.error({ err: e }, "Assign class teacher error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/academic/class-teachers/:sectionId
router.get("/class-teachers/:sectionId", authenticate, requireTeacherOrAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const teachers = await prisma.classTeacher.findMany({
      where: { sectionId: req.params.sectionId as string },
      include: { teacher: { include: { user: { select: { name: true, email: true, avatar: true } } } } },
    });
    res.json({ success: true, data: teachers });
  } catch (e) {
    logger.error({ err: e }, "Get class teachers error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// DELETE /api/academic/class-teachers/:id
router.delete("/class-teachers/:id", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    await prisma.classTeacher.delete({ where: { id: req.params.id as string } });
    res.json({ success: true, data: { message: "Class teacher removed" } });
  } catch (e) {
    logger.error({ err: e }, "Remove class teacher error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── STUDENT ACADEMIC PROMOTION ───

// GET /api/v1/academic/promote/evaluate/:studentId — Evaluate promotion eligibility
router.get("/promote/evaluate/:studentId", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId!;
    const studentId = req.params.studentId as string;

    if (req.query.minPassMarks !== undefined || req.query.requireAllPassed !== undefined) {
      res.status(400).json({
        success: false,
        error: "Client-side promotion policy overrides are not allowed; use /api/v1/academic/promotion-policy.",
      });
      return;
    }

    if (!schoolId) {
      res.status(400).json({ success: false, error: "School ID required" });
      return;
    }

    const evaluation = await evaluateStudentForPromotion(schoolId, studentId);

    res.json({ success: true, data: evaluation });
  } catch (e: unknown) {
    const errorObj = e as { status?: number; message?: string };
    if (errorObj.status === 404) {
      res.status(404).json({ success: false, error: errorObj.message });
      return;
    }
    logger.error({ err: e }, "Evaluate student promotion error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

const updatePromotionPolicySchema = z.object({
  schoolId: z.string().min(1).optional(),
  curriculum: z.string().trim().min(1).max(64).optional(),
  minimumPassingPercentage: z.number().min(0).max(100),
  requireAllSubjectsPassed: z.boolean(),
  requirePublishedResults: z.boolean().optional(),
});

const promotionPreviewSchema = z.object({
  schoolId: z.string().min(1).optional(),
  sourceSessionId: z.string().min(1),
  sourceClassId: z.string().min(1),
  sourceSectionId: z.string().min(1).optional(),
  sourceShiftId: z.string().min(1).optional(),
  targetSessionId: z.string().min(1).optional(),
  targetClassId: z.string().min(1).optional(),
  targetSectionId: z.string().min(1).optional(),
  targetShiftId: z.string().min(1).optional(),
  retainedTargetClassId: z.string().min(1).optional(),
  retainedTargetSectionId: z.string().min(1).optional(),
  retainedTargetShiftId: z.string().min(1).optional(),
  items: z
    .array(
      z.object({
        studentId: z.string().min(1),
        outcome: z.enum(["PROMOTED", "RETAINED", "GRADUATED", "TRANSFERRED", "WITHDRAWN"]).optional(),
        proposedRollNo: z.string().trim().max(32).optional(),
        targetClassId: z.string().min(1).optional(),
        targetSectionId: z.string().min(1).optional(),
        targetShiftId: z.string().min(1).optional(),
      })
    )
    .optional(),
});

const promotionExecuteSchema = promotionPreviewSchema.extend({
  items: z
    .array(
      z.object({
        studentId: z.string().min(1),
        outcome: z.enum(["PROMOTED", "RETAINED", "GRADUATED", "TRANSFERRED", "WITHDRAWN"]).optional(),
        proposedRollNo: z.string().trim().max(32).optional(),
        targetClassId: z.string().min(1).optional(),
        targetSectionId: z.string().min(1).optional(),
        targetShiftId: z.string().min(1).optional(),
      })
    )
    .min(1),
  force: z.boolean().optional(),
  overrideReason: z.string().trim().max(500).optional(),
  approverId: z.string().min(1).optional(),
  remarks: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

// GET /api/v1/academic/promotion-policy
router.get("/promotion-policy", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId!;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }
    const curriculum = typeof req.query.curriculum === "string" ? req.query.curriculum : "DEFAULT";
    const policy = await getActivePromotionPolicy(schoolId, curriculum);
    res.json({ success: true, data: policy });
  } catch (e) {
    logger.error({ err: e }, "Get promotion policy error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PUT /api/v1/academic/promotion-policy
router.put("/promotion-policy", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = updatePromotionPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || "Invalid policy payload" });
      return;
    }
    const schoolId = req.user!.role === "SUPER_ADMIN" ? parsed.data.schoolId : req.user!.schoolId!;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const policy = await updatePromotionPolicy({
      schoolId,
      curriculum: parsed.data.curriculum,
      minimumPassingPercentage: parsed.data.minimumPassingPercentage,
      requireAllSubjectsPassed: parsed.data.requireAllSubjectsPassed,
      requirePublishedResults: parsed.data.requirePublishedResults,
      approvedById: req.user!.id,
    });
    res.json({ success: true, data: policy });
  } catch (e) {
    logger.error({ err: e }, "Update promotion policy error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/promote/preview
router.post("/promote/preview", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = promotionPreviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || "Invalid preview payload" });
      return;
    }
    const schoolId = req.user!.role === "SUPER_ADMIN" ? parsed.data.schoolId : req.user!.schoolId!;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const preview = await previewAcademicPromotionBatch({
      ...parsed.data,
      schoolId,
    });
    res.json({ success: true, data: preview });
  } catch (e: unknown) {
    const errObj = e as { status?: number; message?: string };
    if (errObj.status && errObj.status >= 400 && errObj.status < 500) {
      res.status(errObj.status).json({ success: false, error: errObj.message });
      return;
    }
    logger.error({ err: e }, "Promotion preview error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/promote/execute
router.post("/promote/execute", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    if (req.body.force !== undefined && typeof req.body.force !== "boolean") {
      res.status(400).json({ success: false, error: "force must be a strict boolean" });
      return;
    }
    const parsed = promotionExecuteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || "Invalid promotion execute payload" });
      return;
    }
    const schoolId = req.user!.role === "SUPER_ADMIN" ? parsed.data.schoolId : req.user!.schoolId!;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }

    const result = await executeAcademicPromotionBatch({
      ...parsed.data,
      schoolId,
      promotedById: req.user!.id,
    });
    res.status(result.idempotentReplay ? 200 : 201).json({ success: true, data: result.batch, idempotentReplay: result.idempotentReplay });
  } catch (e: unknown) {
    const errObj = e as { status?: number; message?: string; code?: string };
    if (errObj.status && errObj.status >= 400 && errObj.status < 500) {
      res.status(errObj.status).json({ success: false, error: errObj.message });
      return;
    }
    if (errObj.code === "P2002") {
      res.status(409).json({ success: false, error: "Concurrent or duplicate enrollment conflict detected; batch rolled back." });
      return;
    }
    logger.error({ err: e }, "Promotion execute error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/v1/academic/promote/batches
router.get("/promote/batches", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId!;
    if (!schoolId) { res.status(400).json({ success: false, error: "School ID required" }); return; }
    const batches = await listPromotionBatches(schoolId);
    res.json({ success: true, data: batches });
  } catch (e) {
    logger.error({ err: e }, "List promotion batches error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/academic/promote — Batch promote students with prerequisite checks
router.post("/promote", authenticate, requireAcademicAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    if (req.body.force !== undefined && typeof req.body.force !== "boolean") {
      res.status(400).json({ success: false, error: "force must be a strict boolean" });
      return;
    }
    const schoolId = req.user!.role === "SUPER_ADMIN" ? req.body.schoolId : req.user!.schoolId!;
    const { studentIds, targetClassId, targetSectionId, criteria, force, remarks, approverId } = req.body;

    if (criteria !== undefined) {
      res.status(400).json({
        success: false,
        error: "Client-side promotion criteria overrides are not allowed; use /api/v1/academic/promotion-policy.",
      });
      return;
    }

    if (!schoolId) {
      res.status(400).json({ success: false, error: "School ID required" });
      return;
    }

    if (!studentIds?.length || !targetClassId || !targetSectionId) {
      res.status(400).json({
        success: false,
        error: "studentIds (array), targetClassId, and targetSectionId are required"
      });
      return;
    }

    const result = await promoteStudentsBatch({
      schoolId,
      studentIds,
      targetClassId,
      targetSectionId,
      force: force === true,
      remarks,
      promotedById: req.user!.id,
      approverId: typeof approverId === "string" ? approverId : undefined,
    });

    res.status(200).json(result);
  } catch (e: unknown) {
    const errorObj = e as { status?: number; message?: string };
    if (errorObj.status && errorObj.status >= 400 && errorObj.status < 500) {
      res.status(errorObj.status).json({ success: false, error: errorObj.message });
      return;
    }
    logger.error({ err: e }, "Batch promotion error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ─── CONFIGURABLE ASSESSMENT PROFILES & SCALES (Phase 3 Enhancement) ───

// GET /api/v1/academic/assessment-profiles
router.get("/assessment-profiles", authenticate, requireTeacherOrAdmin(), requireSchoolAccess(), async (req: AuthRequest, res: Response) => {
  try {
    const profiles: AssessmentProfile[] = [
      DEFAULT_CBSE_PROFILE,
      DEFAULT_ICSE_PROFILE,
      {
        name: "State Board Secondary",
        board: "STATE_BOARD",
        gradingScale: STATE_BOARD_GRADING_SCALE,
        passingRules: {
          minOverallPercentage: 35.0,
          minSubjectPercentage: 35.0,
          maxCompartmentAllowed: 2,
          allowGraceMarks: 5,
        },
      },
      {
        name: "International Baccalaureate (IB)",
        board: "IB",
        gradingScale: IB_GRADING_SCALE,
        passingRules: {
          minOverallPercentage: 40.0,
          minSubjectPercentage: 40.0,
          maxCompartmentAllowed: 0,
          allowGraceMarks: 0,
        },
      },
    ];

    res.json({ success: true, data: profiles });
  } catch (e) {
    logger.error({ err: e }, "Get assessment profiles error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/v1/academic/grading-scales
router.get("/grading-scales", authenticate, requireTeacherOrAdmin(), async (_req: AuthRequest, res: Response) => {
  res.json({
    success: true,
    data: {
      CBSE: CBSE_GRADING_SCALE,
      ICSE: ICSE_GRADING_SCALE,
      STATE_BOARD: STATE_BOARD_GRADING_SCALE,
      GPA_4: GPA_4_GRADING_SCALE,
      IB: IB_GRADING_SCALE,
    },
  });
});

export default router;
