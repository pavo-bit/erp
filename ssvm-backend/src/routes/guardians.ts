import { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import prisma from "../lib/prisma";
import logger from "../lib/logger";

const router = Router();

async function findGuardianStudentIds(userId: string, schoolId?: string): Promise<string[]> {
  const guardian = await prisma.guardian.findFirst({ where: { userId, schoolId }, select: { id: true } });
  if (!guardian) return [];
  const [directStudents, linkedStudents] = await Promise.all([
    prisma.student.findMany({ where: { schoolId, guardianId: guardian.id }, select: { id: true } }),
    prisma.studentGuardian.findMany({ where: { schoolId, guardianId: guardian.id }, select: { studentId: true } }),
  ]);
  return [...new Set([...directStudents.map((student) => student.id), ...linkedStudents.map((link) => link.studentId)])];
}

// Middleware: All guardian endpoints require auth
router.use(authenticate);

/**
 * GET /api/v1/guardians/me/students
 * Fetch all students linked to the current logged-in guardian
 */
router.get("/me/students", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const schoolId = req.user!.schoolId || undefined;

    // First find the guardian profile
    const guardian = await prisma.guardian.findFirst({
      where: { userId, schoolId }
    });

    if (!guardian) return res.json({ success: true, data: [] });

    const students = await prisma.student.findMany({
      where: {
        schoolId,
        OR: [
          { guardianId: guardian.id },
          { guardians: { some: { guardianId: guardian.id, schoolId } } },
        ],
      },
      include: { sectionRef: { include: { class: true } } },
      orderBy: { name: "asc" },
    });

    res.json({ success: true, data: students });
  } catch (error: any) {
    logger.error({ err: error }, "Failed to fetch linked students");
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

/**
 * GET /api/v1/guardians/me/fees
 * Consolidated fee view for all linked students
 */
router.get("/me/fees", async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const schoolId = req.user!.schoolId || undefined;

    const guardian = await prisma.guardian.findFirst({
      where: { userId, schoolId }
    });

    if (!guardian) return res.json({ success: true, data: [] });
    const studentIds = await findGuardianStudentIds(userId, schoolId);
    if (studentIds.length === 0) return res.json({ success: true, data: [] });

    const invoices = await prisma.invoice.findMany({
      where: {
        studentId: { in: studentIds },
        schoolId,
        deletedAt: null,
        isVoided: false,
      },
      include: {
        student: { select: { id: true, name: true, admissionNo: true } },
        transactions: {
          where: { schoolId, status: "SUCCESS", deletedAt: null },
          orderBy: { paidAt: "desc" },
          select: {
            id: true,
            amountPaid: true,
            gateway: true,
            status: true,
            paidAt: true,
            receiptNo: true,
            createdAt: true,
          },
        },
        allocations: {
          where: { schoolId },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            paymentTransactionId: true,
            allocatedAmount: true,
            receipt: {
              select: {
                id: true,
                receiptNo: true,
                paymentMethod: true,
                paidAt: true,
                status: true,
                isCancelled: true,
              },
            },
          },
        },
      },
      orderBy: { dueDate: "asc" }
    });

    res.json({ success: true, data: invoices });
  } catch (error: any) {
    logger.error({ err: error }, "Failed to fetch consolidated fees");
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

export default router;
