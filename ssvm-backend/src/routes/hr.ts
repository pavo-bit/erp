import { Router, Response } from "express";
import prisma, { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { AuthRequest, authenticate, requireHRAdmin, requireRole, requireTeacherOrAdmin } from "../middleware/auth";
import { parsePaginationParams, paginatedQuery } from "../lib/paginate";
import payrollRoutes from "./payroll";
import staffAttendanceRoutes from "./staff-attendance";

const router = Router();

// New employee-wide payroll engine; the old fixed-salary mock generator is retired.
router.use("/payroll", payrollRoutes);
router.use("/staff-attendance", staffAttendanceRoutes);

// Legacy teacher payslips remain read-only for records created before the new payroll engine.
router.get("/salaries/:id/payslip", authenticate, requireRole("ERP_ADMIN", "HR", "ACCOUNTANT", "TEACHER"), async (req: AuthRequest, res: Response) => {
  try {
    const salary = await prisma.salary.findUnique({
      where: { id: String(req.params.id) },
      include: { teacher: { include: { user: { select: { id: true, name: true, email: true } } } }, school: { select: { name: true, address: true } } },
    });
    if (!salary) return void res.status(404).send("Payslip not found.");
    const isPayrollOperator = ["ERP_ADMIN", "HR", "ACCOUNTANT"].includes(req.user!.role);
    if (!isPayrollOperator) {
      const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.id } });
      if (!teacher || teacher.id !== salary.teacherId) return void res.status(403).send("You can only view your own payslips.");
    }
    const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
    const html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Legacy payslip</title></head><body><h1>" +
      escape(salary.school.name) + "</h1><h2>" + escape(salary.month + "/" + salary.year) + "</h2><p>" +
      escape(salary.teacher.user.name) + "</p><p>Basic: ₹" + Number(salary.basicPay).toFixed(2) +
      "</p><p>Allowances: ₹" + Number(salary.allowances).toFixed(2) + "</p><p>Deductions: ₹" +
      Number(salary.deductions).toFixed(2) + "</p><strong>Net: ₹" + Number(salary.netPay).toFixed(2) +
      "</strong></body></html>";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (error) {
    logger.error({ err: error }, "Legacy payslip read failed");
    res.status(500).send("Unable to load payslip.");
  }
});

router.get("/payslips/:teacherId", authenticate, requireRole("ERP_ADMIN", "HR", "ACCOUNTANT", "TEACHER"), async (req: AuthRequest, res: Response) => {
  try {
    const teacherId = String(req.params.teacherId);
    const teacher = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { id: true, userId: true, schoolId: true } });
    if (!teacher) return void res.status(404).json({ success: false, error: "Employee not found" });
    const isPayrollOperator = ["ERP_ADMIN", "HR", "ACCOUNTANT"].includes(req.user!.role);
    if (!isPayrollOperator && teacher.userId !== req.user!.id) {
      return void res.status(403).json({ success: false, error: "Can only view your own payslips" });
    }
    const records = await prisma.salary.findMany({
      where: { teacherId, schoolId: teacher.schoolId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    res.json({ success: true, data: records });
  } catch (error) {
    logger.error({ err: error }, "Legacy payslip list failed");
    res.status(500).json({ success: false, error: "Unable to load legacy payslips" });
  }
});

// ═══════════════════════════════
// LEAVE MANAGEMENT
// ═══════════════════════════════

// GET /api/hr/leaves — Leave requests list
router.get("/leaves", authenticate, requireTeacherOrAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    let where: Record<string, unknown> = {};

    if (req.user!.role === "TEACHER") {
      // Teachers see only their own
      const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.id } });
      if (!teacher) { res.status(404).json({ success: false, error: "Teacher profile not found" }); return; }
      where = { requesterId: teacher.id };
    } else {
      // Admin sees school's leaves
      const schoolId = req.user!.role === "SUPER_ADMIN" ? (req.query.schoolId as string) : req.user!.schoolId;
      if (schoolId) {
        where = { requester: { schoolId } };
      }
    }

    const { status } = req.query;
    const paginationParams = parsePaginationParams(req.query, ['createdAt', 'startDate']);
    if (status) where.status = status;

    const result = await paginatedQuery(
      prisma.leaveRequest,
      where,
      { requester: { include: { user: { select: { name: true } } } } },
      paginationParams
    );
    res.json(result);
  } catch (e) {
    logger.error({ err: e }, "List leaves error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/hr/leaves — Teacher: apply leave
router.post("/leaves", authenticate, requireTeacherOrAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const { leaveType, startDate, endDate, reason } = req.body;

    let requesterId: string;
    if (req.user!.role === "TEACHER") {
      const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.id } });
      if (!teacher) { res.status(404).json({ success: false, error: "Teacher profile not found" }); return; }
      requesterId = teacher.id;
    } else {
      requesterId = req.body.requesterId;
    }

    if (!requesterId || !leaveType || !startDate || !endDate || !reason) {
      res.status(400).json({ success: false, error: "All fields required" }); return;
    }

    const leave = await prisma.leaveRequest.create({
      data: {
        requesterId,
        leaveType,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        reason,
      },
    });
    res.status(201).json({ success: true, data: leave });
  } catch (e) {
    logger.error({ err: e }, "Apply leave error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PUT /api/hr/leaves/:id — Admin: approve/reject
router.put("/leaves/:id", authenticate, requireHRAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const { status, approverRemarks } = req.body;
    if (!["APPROVED", "REJECTED"].includes(status)) {
      res.status(400).json({ success: false, error: "Status must be APPROVED or REJECTED" }); return;
    }

    const leave = await prisma.leaveRequest.update({
      where: { id: req.params.id as string },
      data: { status, approvedById: req.user!.id, approverRemarks },
    });
    res.json({ success: true, data: leave });
  } catch (e) {
    logger.error({ err: e }, "Update leave error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

export default router;
