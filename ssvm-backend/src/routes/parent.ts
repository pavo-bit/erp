import { Router, Request, Response } from "express";
import prisma from "../lib/prisma";
import { authenticate } from "../middleware/auth";

const router = Router();

interface GuardianStudent { id: string; }
interface GuardianRecord { students?: GuardianStudent[]; }

router.get("/children/:studentId/summary", authenticate, async (req: Request, res: Response) => {
  try {
    const user = (req as { user?: { id: string; role: string; schoolId?: string | null } }).user;
    if (!user) return res.status(401).json({ success: false, error: "Unauthorized" });

    const studentId = req.params.studentId;
    const sid = studentId as string;
    const schoolId = user.schoolId;

    // Verify guardian ownership
    if (user.role === "PARENT") {
      const guardian = await prisma.guardian.findFirst({
        where: { userId: user.id, schoolId: schoolId ?? undefined },
        include: { students: { select: { id: true } } },
      }) as GuardianRecord | null;
      const allowed = guardian?.students?.some((s: GuardianStudent) => s.id === sid) ?? false;
      if (!allowed) {
        return res.status(403).json({ success: false, error: "Access denied to this child" });
      }
    } else if (user.role !== "SUPER_ADMIN" && user.role !== "ERP_ADMIN") {
      return res.status(403).json({ success: false, error: "Forbidden" });
    }

    const student = await prisma.student.findFirst({
      where: { id: sid, schoolId: schoolId ?? undefined },
      select: { id: true, name: true, admissionNo: true },
    });
    if (!student) {
      return res.status(404).json({ success: false, error: "Student not found" });
    }

    // Attendance rate (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const attendanceRecords = await prisma.attendance.findMany({
      where: { studentId: sid, schoolId: schoolId ?? undefined, date: { gte: thirtyDaysAgo } },
      select: { status: true },
    }) as { status: string }[];
    const total = attendanceRecords.length;
    const present = attendanceRecords.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
    const attendanceRate = total > 0 ? Math.round((present / total) * 100) : null;

    // Pending fees
    const invoices = await prisma.invoice.findMany({
      where: { studentId: sid, schoolId: schoolId ?? undefined, status: { in: ["PENDING", "OVERDUE", "PARTIAL"] } },
      select: { remainingAmount: true, amount: true },
    }) as { remainingAmount: unknown; amount: unknown }[];
    const pendingFees = invoices.reduce((sum: number, inv) => sum + Number(inv.remainingAmount ?? inv.amount ?? 0), 0);

    // Pending assignments count
    const pendingAssignmentsCount = await prisma.assignmentSubmission.count({
      where: { studentId: sid, status: { in: ["PENDING", "SUBMITTED"] } },
    }).catch(() => 0);

    // Latest result
    const latestMark = await prisma.studentMark.findFirst({
      where: {
        studentId: sid,
        examSubject: {
          exam: { schoolId: schoolId ?? undefined, isPublished: true, isArchived: false },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const latestExamSubject = latestMark
      ? await prisma.examSubject.findUnique({
          where: { id: latestMark.examSubjectId },
          select: { exam: { select: { name: true } } },
        })
      : null;
    const latestResult = latestMark
      ? { score: latestMark.marksObtained, examTitle: latestExamSubject?.exam.name ?? null }
      : null;

    const recentAttendances = await prisma.attendance.findMany({
      where: { studentId: sid, schoolId: schoolId ?? undefined },
      orderBy: { date: "desc" },
      take: 5,
      select: { date: true, status: true },
    }) as { date: Date; status: string }[];

    const upcomingDues = await prisma.invoice.findMany({
      where: { studentId: sid, schoolId: schoolId ?? undefined, status: { in: ["PENDING", "OVERDUE", "PARTIAL"] } },
      orderBy: { dueDate: "asc" },
      take: 5,
      select: { id: true, amount: true, remainingAmount: true, dueDate: true, status: true },
    });

    res.json({
      success: true,
      data: {
        student,
        attendanceRate,
        pendingFees,
        pendingAssignmentsCount,
        latestResult,
        recentAttendances,
        upcomingDues,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Server error";
    res.status(500).json({ success: false, error: msg });
  }
});


// Parent-scoped published results. Only marks belonging to a linked child and
// exams explicitly published by the school are returned.
router.get("/children/:studentId/results", authenticate, async (req: Request, res: Response) => {
  try {
    const user = (req as { user?: { id: string; role: string; schoolId?: string | null } }).user;
    if (!user) return res.status(401).json({ success: false, error: "Unauthorized" });
    const studentId = req.params.studentId as string;
    const schoolId = user.schoolId;
    if (user.role === "PARENT") {
      const guardian = await prisma.guardian.findFirst({
        where: { userId: user.id, schoolId: schoolId ?? undefined },
        include: { students: { select: { id: true } } },
      });
      if (!guardian?.students.some((child) => child.id === studentId)) {
        return res.status(403).json({ success: false, error: "Access denied to this child" });
      }
    } else if (user.role !== "SUPER_ADMIN" && user.role !== "ERP_ADMIN") {
      return res.status(403).json({ success: false, error: "Forbidden" });
    }

    const marks = await prisma.studentMark.findMany({
      where: {
        studentId,
        examSubject: { exam: { schoolId: schoolId ?? undefined, isPublished: true, isArchived: false } },
      },
      include: {
        examSubject: {
          include: {
            exam: { select: { id: true, name: true, startDate: true, endDate: true } },
            subject: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: marks });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Server error";
    res.status(500).json({ success: false, error: message });
  }
});

// Parent-scoped timetable for one linked child.
router.get("/children/:studentId/timetable", authenticate, async (req: Request, res: Response) => {
  try {
    const user = (req as { user?: { id: string; role: string; schoolId?: string | null } }).user;
    if (!user) return res.status(401).json({ success: false, error: "Unauthorized" });
    const studentId = req.params.studentId as string;
    const schoolId = user.schoolId;
    if (user.role === "PARENT") {
      const guardian = await prisma.guardian.findFirst({
        where: { userId: user.id, schoolId: schoolId ?? undefined },
        include: { students: { select: { id: true } } },
      });
      if (!guardian?.students.some((child) => child.id === studentId)) {
        return res.status(403).json({ success: false, error: "Access denied to this child" });
      }
    } else if (user.role !== "SUPER_ADMIN" && user.role !== "ERP_ADMIN") {
      return res.status(403).json({ success: false, error: "Forbidden" });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: schoolId ?? undefined },
      select: { id: true, sectionId: true },
    });
    if (!student) return res.status(404).json({ success: false, error: "Student not found" });
    if (!student.sectionId) return res.json({ success: true, data: [] });

    const timetable = await prisma.timetable.findMany({
      where: { schoolId: schoolId ?? undefined, sectionId: student.sectionId },
      include: {
        slots: {
          orderBy: { period: "asc" },
          include: {
            teacherSubjectAssignment: {
              include: {
                subject: { select: { name: true } },
                teacher: { include: { user: { select: { name: true } } } },
              },
            },
          },
        },
      },
      orderBy: { day: "asc" },
    });
    res.json({ success: true, data: timetable });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Server error";
    res.status(500).json({ success: false, error: message });
  }
});

export default router;