import { Router, Response } from "express";
import crypto from "crypto";
import prisma, { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { AuthRequest, authenticate, requireSuperAdmin, requireAllowedIp, hashPassword } from "../middleware/auth";
import { ModuleRegistryService } from "../services/module-registry.service";
import { seedDefaultChartOfAccounts } from "../lib/chartOfAccounts";
import { SupportSessionService } from "../services/support-session.service";

const router = Router();

// GET /api/schools — Super Admin: list all schools
router.get("/", authenticate, requireSuperAdmin(), async (_req: AuthRequest, res: Response) => {
  try {
    const schools = await prisma.school.findMany({
      include: {
        subscription: true,
        branches: true,
        _count: { select: { students: true, teachers: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: schools });
  } catch (e) {
    logger.error({ err: e }, "List schools error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

/**
 * GET /api/v1/schools/chain-monitoring
 * Live tenant data feed for the explicitly tagged demo school group.
 */
router.get("/chain-monitoring", authenticate, requireSuperAdmin(), async (_req: AuthRequest, res: Response) => {
  try {
    const groups = await prisma.schoolGroup.findMany({
      where: { name: { startsWith: "DEMO_CHAIN:" } },
      include: {
        schools: {
          orderBy: { name: "asc" },
          include: { _count: { select: { students: true, teachers: true, invoices: true } } },
        },
      },
      orderBy: { name: "asc" },
    });

    const data = await Promise.all(groups.map(async (group) => ({
      id: group.id,
      name: group.name,
      schools: await Promise.all(group.schools.map(async (school) => {
        const [attendanceCount, pendingInvoiceCount, parentCount, demoAdmin, modules, lastAttendance] = await Promise.all([
          prisma.attendance.count({ where: { schoolId: school.id } }),
          prisma.invoice.count({ where: { schoolId: school.id, status: { in: ["PENDING", "PARTIAL", "OVERDUE"] } } }),
          prisma.user.count({ where: { schoolId: school.id, role: "PARENT", email: { startsWith: "demo.parent." } } }),
          prisma.user.findFirst({ where: { schoolId: school.id, role: "ERP_ADMIN", email: { startsWith: "demo.erpadmin." } }, select: { email: true } }),
          ModuleRegistryService.getSchoolEntitlements(school.id),
          prisma.attendance.findFirst({ where: { schoolId: school.id }, orderBy: { date: "desc" }, select: { date: true } }),
        ]);
        return {
          id: school.id,
          name: school.name,
          code: school.code,
          status: school.status,
          isActive: school.isActive,
          tenantState: school.tenantState,
          updatedAt: school.updatedAt,
          erpAdminEmail: demoAdmin?.email ?? null,
          stats: {
            students: school._count.students,
            teachers: school._count.teachers,
            parents: parentCount,
            invoices: school._count.invoices,
            pendingInvoices: pendingInvoiceCount,
            attendanceRecords: attendanceCount,
          },
          lastAttendanceAt: lastAttendance?.date ?? null,
          modules: modules.map((entry) => ({
            code: entry.module.code,
            name: entry.module.name,
            enabled: entry.isEnabled,
            isCore: entry.module.isCore,
            operationalState: entry.operationalState ?? (entry.isEnabled ? "ACTIVE" : "DISABLED"),
          })),
        };
      })),
    })));

    res.json({
      success: true,
      data: {
        demoSeedEnabled: process.env.NODE_ENV !== "production" && process.env.ALLOW_DEMO_SEED === "true",
        generatedAt: new Date().toISOString(),
        groups: data,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Demo chain monitoring error");
    res.status(500).json({ success: false, error: "Unable to load demo chain monitoring data" });
  }
});

/**
 * POST /api/v1/schools/demo-chain
 * Idempotently provision three isolated demo tenants and their sample records.
 * This endpoint is deliberately unavailable in production.
 */
router.post("/demo-chain", authenticate, requireSuperAdmin(), requireAllowedIp(), async (req: AuthRequest, res: Response) => {
  if (process.env.NODE_ENV === "production" || process.env.ALLOW_DEMO_SEED !== "true") {
    res.status(403).json({
      success: false,
      error: "Demo chain provisioning is disabled. Enable ALLOW_DEMO_SEED=true only in a non-production environment.",
      code: "DEMO_SEED_DISABLED",
    });
    return;
  }
  const demoParentPassword = process.env.DEMO_PARENT_PASSWORD;
  const demoErpAdminPassword = process.env.DEMO_ERP_ADMIN_PASSWORD;
  if (!demoParentPassword || demoParentPassword.length < 16 ||
      !demoErpAdminPassword || demoErpAdminPassword.length < 16) {
    res.status(400).json({
      success: false,
      error: "Set DEMO_PARENT_PASSWORD and DEMO_ERP_ADMIN_PASSWORD to separate non-production-only passwords of at least 16 characters.",
      code: "DEMO_ACCOUNT_PASSWORDS_REQUIRED",
    });
    return;
  }

  const demoGroupName = "DEMO_CHAIN:SSVM_DEMO_NETWORK";
  const campuses = [
    { suffix: "01", code: "SSVM-DEMO-CHAIN-01", name: "SSVM Demo Chain — Central Campus", city: "Bargarh", state: "Odisha", modules: ["TRANSPORT", "LIBRARY", "INVENTORY"] },
    { suffix: "02", code: "SSVM-DEMO-CHAIN-02", name: "SSVM Demo Chain — Secondary Campus", city: "Sambalpur", state: "Odisha", modules: ["HOSTEL", "EXAMS", "BIOMETRIC_ATTENDANCE"] },
    { suffix: "03", code: "SSVM-DEMO-CHAIN-03", name: "SSVM Demo Chain — Residential Campus", city: "Jharsuguda", state: "Odisha", modules: ["HOSTEL", "LIBRARY", "TRANSPORT"] },
  ] as const;

  try {
    // Check all reserved school codes before creating the demo group or any records.
    const existingGroup = await prisma.schoolGroup.findFirst({ where: { name: demoGroupName } });
    const existingCampuses = await Promise.all(campuses.map((campus) =>
      prisma.school.findUnique({ where: { code: campus.code }, select: { id: true, code: true, schoolGroupId: true } })
    ));
    const conflictingSchool = existingCampuses.find((school) =>
      school && (!existingGroup || school.schoolGroupId !== existingGroup.id)
    );
    if (conflictingSchool) {
      res.status(409).json({
        success: false,
        error: `The reserved demo code ${conflictingSchool.code} is already owned by a school outside the demo group. No demo records were changed.`,
        code: "DEMO_SCHOOL_CODE_CONFLICT",
      });
      return;
    }

    const [demoParentPasswordHash, demoErpAdminPasswordHash] = await Promise.all([
      hashPassword(demoParentPassword),
      hashPassword(demoErpAdminPassword),
    ]);
    const group = existingGroup || await prisma.schoolGroup.create({ data: { name: demoGroupName } });

    const provisioned = [];
    for (const campus of campuses) {
      let school = await prisma.school.findUnique({ where: { code: campus.code } });
      if (school && school.schoolGroupId !== group.id) {
        res.status(409).json({
          success: false,
          error: `The code ${campus.code} is already owned by a school outside the demo group. No records were changed for that school.`,
          code: "DEMO_SCHOOL_CODE_CONFLICT",
        });
        return;
      }
      if (!school) {
        school = await prisma.school.create({
          data: {
            name: campus.name,
            code: campus.code,
            city: campus.city,
            state: campus.state,
            address: "DEMO DATA ONLY — not a production institution",
            email: `demo-${campus.suffix.toLowerCase()}@ssvm-demo.invalid`,
            status: "ACTIVE",
            tenantState: "ACTIVE",
            isActive: true,
            onboardingDone: true,
            schoolGroupId: group.id,
          },
        });
      }

      await seedDefaultChartOfAccounts(prisma, school.id);
      const erpAdminEmail = `demo.erpadmin.${campus.suffix}@ssvm-demo.invalid`;

      await runWithTenantDatabaseTransaction(school.id, async (tx) => {
        await tx.user.upsert({
          where: { email: erpAdminEmail },
          update: {
            passwordHash: demoErpAdminPasswordHash,
            role: "ERP_ADMIN",
            schoolId: school.id,
            isActive: true,
          },
          create: {
            email: erpAdminEmail,
            passwordHash: demoErpAdminPasswordHash,
            name: `Demo ERP Admin — Campus ${campus.suffix}`,
            role: "ERP_ADMIN",
            schoolId: school.id,
            isActive: true,
          },
        });

        const session = await tx.academicSession.upsert({
          where: { schoolId_name: { schoolId: school.id, name: "DEMO-2026-2027" } },
          update: { isCurrent: true },
          create: {
            schoolId: school.id,
            name: "DEMO-2026-2027",
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2027-03-31T23:59:59.000Z"),
            isCurrent: true,
          },
        });

        const classNames = ["5", "8", "10"];
        const sections = [];
        for (let index = 0; index < classNames.length; index += 1) {
          const cls = await tx.class.upsert({
            where: { schoolId_sessionId_name: { schoolId: school.id, sessionId: session.id, name: classNames[index] } },
            update: {},
            create: { schoolId: school.id, sessionId: session.id, name: classNames[index], sortOrder: index + 1 },
          });
          const section = await tx.section.upsert({
            where: { classId_name: { classId: cls.id, name: "A" } },
            update: { capacity: 40 },
            create: { classId: cls.id, name: "A", capacity: 40 },
          });
          sections.push({ classId: cls.id, sectionId: section.id, className: cls.name });
        }

        const teacherUsers = [];
        for (let teacherIndex = 1; teacherIndex <= 4; teacherIndex += 1) {
          const email = `demo.teacher.${campus.suffix}.${teacherIndex}@ssvm-demo.invalid`;
          const passwordHash = await hashPassword(crypto.randomBytes(32).toString("base64url"));
          const user = await tx.user.upsert({
            where: { email },
            update: { name: `Demo Teacher ${teacherIndex} — Campus ${campus.suffix}`, isActive: true },
            create: {
              email,
              passwordHash,
              name: `Demo Teacher ${teacherIndex} — Campus ${campus.suffix}`,
              role: "TEACHER",
              schoolId: school.id,
              isActive: true,
            },
          });
          await tx.teacher.upsert({
            where: { userId: user.id },
            update: { isActive: true, schoolId: school.id },
            create: {
              userId: user.id,
              schoolId: school.id,
              employeeId: `DEMO-${campus.suffix}-EMP-${teacherIndex.toString().padStart(3, "0")}`,
              designation: teacherIndex === 1 ? "Senior Teacher" : "Subject Teacher",
              subjects: teacherIndex % 2 === 0 ? "Mathematics, Science" : "English, Social Studies",
              isActive: true,
            },
          });
          teacherUsers.push(user);
        }

        const students = [];
        for (let studentIndex = 1; studentIndex <= 18; studentIndex += 1) {
          const section = sections[Math.floor((studentIndex - 1) / 6)];
          const guardianId = `demo-chain-${campus.suffix}-guardian-${studentIndex.toString().padStart(3, "0")}`;
          const guardianPhone = `90000${campus.suffix}${studentIndex.toString().padStart(3, "0")}`;
          const parentEmail = `demo.parent.${campus.suffix}.${studentIndex.toString().padStart(3, "0")}@ssvm-demo.invalid`;
          const parentUser = await tx.user.upsert({
            where: { email: parentEmail },
            update: {
              phone: guardianPhone,
              passwordHash: demoParentPasswordHash,
              role: "PARENT",
              schoolId: school.id,
              isActive: true,
            },
            create: {
              email: parentEmail,
              phone: guardianPhone,
              passwordHash: demoParentPasswordHash,
              name: `Demo Parent ${campus.suffix}-${studentIndex.toString().padStart(3, "0")}`,
              role: "PARENT",
              schoolId: school.id,
              isActive: true,
            },
          });
          await tx.guardian.upsert({
            where: { id: guardianId },
            update: {
              userId: parentUser.id,
              primaryName: parentUser.name,
              primaryPhone: guardianPhone,
              schoolId: school.id,
            },
            create: {
              id: guardianId,
              userId: parentUser.id,
              schoolId: school.id,
              primaryName: parentUser.name,
              primaryPhone: guardianPhone,
              primaryRelation: studentIndex % 2 === 0 ? "Mother" : "Father",
            },
          });
          const studentId = `demo-chain-${campus.suffix}-student-${studentIndex.toString().padStart(3, "0")}`;
          const student = await tx.student.upsert({
            where: { id: studentId },
            update: {
              schoolId: school.id,
              sectionId: section.sectionId,
              guardianId,
              name: `Demo Student ${campus.suffix}-${studentIndex.toString().padStart(3, "0")}`,
              isActive: true,
            },
            create: {
              id: studentId,
              schoolId: school.id,
              sectionId: section.sectionId,
              guardianId,
              rollNo: studentIndex.toString().padStart(2, "0"),
              admissionNo: `DEMO-${campus.suffix}-ADM-${studentIndex.toString().padStart(3, "0")}`,
              name: `Demo Student ${campus.suffix}-${studentIndex.toString().padStart(3, "0")}`,
              isActive: true,
            },
          });
          students.push(student);
        }

        const today = new Date();
        const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
        for (let dayOffset = 0; dayOffset < 10; dayOffset += 1) {
          const date = new Date(todayUtc);
          date.setUTCDate(date.getUTCDate() - dayOffset);
          for (const student of students) {
            const dayCode = student.id.charCodeAt(student.id.length - 1) + dayOffset;
            await tx.attendance.upsert({
              where: { studentId_date: { studentId: student.id, date } },
              update: { status: dayCode % 9 === 0 ? "ABSENT" : "PRESENT" },
              create: {
                studentId: student.id,
                schoolId: school.id,
                sectionId: student.sectionId,
                date,
                status: dayCode % 9 === 0 ? "ABSENT" : "PRESENT",
              },
            });
          }
        }

        for (let index = 0; index < students.length; index += 1) {
          const receiptNo = `DEMO-${campus.suffix}-INV-${(index + 1).toString().padStart(3, "0")}`;
          const amount = index % 3 === 0 ? "4800.00" : "5200.00";
          const paid = index % 4 === 0 ? amount : "0.00";
          await tx.invoice.upsert({
            where: { schoolId_receiptNo: { schoolId: school.id, receiptNo } },
            update: {},
            create: {
              schoolId: school.id,
              studentId: students[index].id,
              amount,
              amountPaid: paid,
              remainingAmount: (Number(amount) - Number(paid)).toFixed(2),
              status: paid === amount ? "PAID" : "PENDING",
              dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              receiptNo,
              description: "DEMO DATA ONLY — sample tuition invoice",
            },
          });
        }

        await tx.notice.upsert({
          where: { id: `demo-chain-${campus.suffix}-notice-001` },
          update: { status: "PUBLISHED" },
          create: {
            id: `demo-chain-${campus.suffix}-notice-001`,
            schoolId: school.id,
            title: `Demo campus update — ${campus.name}`,
            content: "This is synthetic demo content for Super Admin and Parent App integration validation. It is not a real school circular.",
            category: "DEMO",
            status: "PUBLISHED",
            authorId: teacherUsers[0].id,
          },
        });
      });

      for (const moduleCode of campus.modules) {
        const entitlement = await ModuleRegistryService.setSchoolEntitlement(school.id, moduleCode, true, req.user?.id || "SUPER_ADMIN");
        if (!entitlement.success) {
          throw new Error(entitlement.errors?.join("; ") || `Unable to enable demo module ${moduleCode}`);
        }
      }

      provisioned.push({
        id: school.id,
        code: school.code,
        name: school.name,
        schoolGroupId: group.id,
        erpAdminEmail,
      });
    }

    logger.info({ groupId: group.id, schoolIds: provisioned.map((school) => school.id) }, "Demo school chain provisioned");
    res.status(201).json({
      success: true,
      message: "Three isolated demo schools have been provisioned or refreshed.",
      data: {
        groupId: group.id,
        groupName: group.name,
        schools: provisioned,
        label: "DEMO DATA ONLY",
        parentLogin: {
          identifierPattern: "90000 + two-digit campus suffix + three-digit student sequence",
          passwordConfiguredByEnvironment: true,
        },
        erpAdminPasswordConfiguredByEnvironment: true,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Demo chain provisioning error");
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : "Demo chain provisioning failed" });
  }
});

// GET /api/v1/schools/me/modules — Get current school's entitled and active modules
router.get("/me/modules", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) {
      res.status(400).json({ success: false, error: "School context required" });
      return;
    }

    const entitlements = await ModuleRegistryService.getSchoolEntitlements(schoolId);
    const registry = ModuleRegistryService.getAllModules();

    res.json({
      success: true,
      data: {
        schoolId,
        modules: entitlements,
        registry,
      },
    });
  } catch (e: unknown) {
    logger.error({ err: e }, "Get school modules error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/v1/schools/me/support-session — Check active platform support session
router.get("/me/support-session", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) {
      res.status(400).json({ success: false, error: "School context required" });
      return;
    }

    const session = await SupportSessionService.getActiveSessionForSchool(schoolId);
    res.json({
      success: true,
      data: {
        active: Boolean(session),
        session: session
          ? {
              id: session.id,
              reason: session.reason,
              startedAt: session.createdAt,
              expiresAt: session.expiresAt,
              superAdminEmail: session.superAdminEmail,
              status: session.status,
            }
          : null,
      },
    });
  } catch (err: unknown) {
    logger.error({ err }, "Get school active support session error");
    res.status(503).json({
      success: false,
      error: "Support-session state is temporarily unavailable",
      code: "SUPPORT_SESSION_STORE_UNAVAILABLE",
    });
  }
});

// GET /api/v1/schools/:id/modules — Super Admin: Get specific school's module entitlements
router.get("/:id/modules", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, code: true, status: true },
    });
    if (!school) {
      res.status(404).json({ success: false, error: "School not found" });
      return;
    }

    const entitlements = await ModuleRegistryService.getSchoolEntitlements(schoolId);
    const registry = ModuleRegistryService.getAllModules();

    res.json({
      success: true,
      data: {
        schoolId,
        school,
        modules: entitlements,
        registry,
      },
    });
  } catch (e: unknown) {
    logger.error({ err: e, schoolId: req.params.id }, "Get target school modules error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PATCH /api/v1/schools/:id/modules/:moduleCode — Super Admin: Update school module entitlement
router.patch("/:id/modules/:moduleCode", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    const moduleCode = req.params.moduleCode as string;
    const { enabled } = req.body;

    if (typeof enabled !== "boolean") {
      res.status(400).json({ success: false, error: "Field 'enabled' (boolean) is required in request body" });
      return;
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      res.status(404).json({ success: false, error: "School not found" });
      return;
    }

    const modDef = ModuleRegistryService.getModuleDefinition(moduleCode);
    if (!modDef) {
      res.status(404).json({ success: false, error: `Module '${moduleCode}' not recognized in Central Registry` });
      return;
    }

    if (modDef.isCore && !enabled) {
      res.status(400).json({ success: false, error: `Core module '${modDef.name}' cannot be disabled` });
      return;
    }

    const result = await ModuleRegistryService.setSchoolEntitlement(
      schoolId,
      modDef.code,
      enabled,
      req.user?.id || "SUPER_ADMIN"
    );

    if (!result.success) {
      res.status(400).json({ success: false, error: result.errors?.join("; ") || "Failed to update module entitlement" });
      return;
    }

    const updatedEntitlements = await ModuleRegistryService.getSchoolEntitlements(schoolId);
    const updatedModule = updatedEntitlements.find((m) => m.module.code.toUpperCase() === modDef.code.toUpperCase());

    res.json({
      success: true,
      message: `Module ${modDef.code} successfully ${enabled ? "enabled" : "disabled"} for ${school.name}`,
      data: {
        schoolId,
        module: updatedModule,
        modules: updatedEntitlements,
      },
    });
  } catch (e: unknown) {
    logger.error({ err: e, schoolId: req.params.id, moduleCode: req.params.moduleCode }, "Patch school module error");
    res.status(500).json({ success: false, error: (e as Error).message || "Server error" });
  }
});

// GET /api/schools/:id — Get school details
router.get("/:id", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const school = await prisma.school.findUnique({
      where: { id: req.params.id as string },
      include: {
        subscription: true,
        branches: true,
        _count: { select: { students: true, teachers: true, invoices: true, exams: true, admissions: true } },
      },
    });
    if (!school) { res.status(404).json({ success: false, error: "School not found" }); return; }
    res.json({ success: true, data: school });
  } catch (e) {
    logger.error({ err: e }, "Get school error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/schools — Create new school
router.post("/", authenticate, requireSuperAdmin(), requireAllowedIp(), async (req: AuthRequest, res: Response) => {
  try {
    const { name, code, address, city, state, phone, email, website } = req.body;
    if (!name || !code) {
      res.status(400).json({ success: false, error: "Name and code are required" }); return;
    }
    const existing = await prisma.school.findUnique({ where: { code } });
    if (existing) { res.status(409).json({ success: false, error: "School code already exists" }); return; }

    const school = await prisma.school.create({
      data: { name, code, address, city, state, phone, email, website },
    });
    await seedDefaultChartOfAccounts(prisma, school.id);
    logger.info({ schoolId: school.id }, "School created");
    res.status(201).json({ success: true, data: school });
  } catch (e) {
    logger.error({ err: e }, "Create school error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/schools/:id/setup — Onboarding wizard for new school
router.post("/:id/setup", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    const { academicSession, classes, feeCategories } = req.body;

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) { res.status(404).json({ success: false, error: "School not found" }); return; }
    if (school.onboardingDone) { res.status(400).json({ success: false, error: "School already setup" }); return; }

    await prisma.$transaction(async (tx) => {
      // 1. Create Academic Session
      const session = await tx.academicSession.create({
        data: {
          schoolId,
          name: academicSession.name,
          startDate: new Date(academicSession.startDate),
          endDate: new Date(academicSession.endDate),
          isCurrent: true,
        }
      });

      // 2. Create Classes & Sections
      if (classes && Array.isArray(classes)) {
        for (let i = 0; i < classes.length; i++) {
          const cls = classes[i];
          await tx.class.create({
            data: {
              schoolId,
              sessionId: session.id,
              name: cls.name,
              sortOrder: i,
              sections: {
                create: (cls.sections || ["A"]).map((sec: string) => ({ name: sec }))
              }
            }
          });
        }
      }

      // 3. Create Fee Categories
      if (feeCategories && Array.isArray(feeCategories)) {
        for (const cat of feeCategories) {
          await tx.feeCategory.create({
            data: { schoolId, name: cat }
          });
        }
      }

      // 4. Mark Onboarding Done
      await tx.school.update({
        where: { id: schoolId },
        data: { onboardingDone: true }
      });

      // 5. Update Onboarding Progress
      await tx.onboardingProgress.upsert({
        where: { schoolId },
        update: {
          academicSetupCompleted: true,
          classesSectionsCompleted: true,
          feeStructureSetup: true,
        },
        create: {
          schoolId,
          academicSetupCompleted: true,
          classesSectionsCompleted: true,
          feeStructureSetup: true,
        }
      });
    });

    res.json({ success: true, message: "School setup completed successfully" });
  } catch (e) {
    logger.error({ err: e }, "School setup error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PUT /api/schools/:id — Update school
router.put("/:id", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const { name, address, city, state, phone, email, website, isActive } = req.body;
    const school = await prisma.school.update({
      where: { id: req.params.id as string },
      data: { name, address, city, state, phone, email, website, isActive },
    });
    res.json({ success: true, data: school });
  } catch (e) {
    logger.error({ err: e }, "Update school error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});


// GET /api/schools/:id/onboarding — Get school onboarding progress
router.get("/:id/onboarding", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    
    // Authorization: SUPER_ADMIN or ERP_ADMIN of that school
    if (req.user!.role !== "SUPER_ADMIN" && req.user!.schoolId !== schoolId) {
      res.status(403).json({ success: false, error: "Forbidden" }); return;
    }

    let progress = await prisma.onboardingProgress.findUnique({
      where: { schoolId },
    });

    if (!progress) {
      // Create default if missing
      progress = await prisma.onboardingProgress.create({
        data: { schoolId }
      });
    }

    res.json({ success: true, data: progress });
  } catch (e) {
    logger.error({ err: e }, "Get onboarding progress error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// PUT /api/schools/:id/onboarding — Update onboarding progress flags
router.put("/:id/onboarding", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    
    if (req.user!.role !== "SUPER_ADMIN" && req.user!.schoolId !== schoolId) {
      res.status(403).json({ success: false, error: "Forbidden" }); return;
    }

    const { profileCompleted, academicSetupCompleted, classesSectionsCompleted, teachersAdded, studentsImported, feeStructureSetup } = req.body;

    const progress = await prisma.onboardingProgress.upsert({
      where: { schoolId },
      update: {
        profileCompleted: profileCompleted ?? undefined,
        academicSetupCompleted: academicSetupCompleted ?? undefined,
        classesSectionsCompleted: classesSectionsCompleted ?? undefined,
        teachersAdded: teachersAdded ?? undefined,
        studentsImported: studentsImported ?? undefined,
        feeStructureSetup: feeStructureSetup ?? undefined,
      },
      create: {
        schoolId,
        profileCompleted: profileCompleted || false,
        academicSetupCompleted: academicSetupCompleted || false,
        classesSectionsCompleted: classesSectionsCompleted || false,
        teachersAdded: teachersAdded || false,
        studentsImported: studentsImported || false,
        feeStructureSetup: feeStructureSetup || false,
      }
    });

    res.json({ success: true, data: progress });
  } catch (e) {
    logger.error({ err: e }, "Update onboarding progress error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// DELETE /api/schools/:id — Deactivate school
router.delete("/:id", authenticate, requireSuperAdmin(), requireAllowedIp(), async (req: AuthRequest, res: Response) => {
  try {
    await prisma.school.update({
      where: { id: req.params.id as string },
      data: { isActive: false },
    });
    res.json({ success: true, data: { message: "School deactivated" } });
  } catch (e) {
    logger.error({ err: e }, "Delete school error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// GET /api/schools/:id/stats — School analytics
router.get("/:id/stats", authenticate, requireSuperAdmin(), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.params.id as string;
    const [studentCount, teacherCount, feeStats, admissionCount] = await Promise.all([
      prisma.student.count({ where: { schoolId, isActive: true } }),
      prisma.teacher.count({ where: { schoolId, isActive: true } }),
      prisma.invoice.groupBy({ by: ["status"], where: { schoolId }, _sum: { amount: true, amountPaid: true }, _count: true }),
      prisma.admission.count({ where: { schoolId, status: "PENDING" } }),
    ]);

    const totalCollected = feeStats.reduce((s, f) => s + Number(f._sum.amountPaid || 0), 0);
    const totalPending = feeStats.filter(f => f.status !== "PAID").reduce((s, f) => s + (Number(f._sum.amount || 0) - Number(f._sum.amountPaid || 0)), 0);

    res.json({
      success: true,
      data: { studentCount, teacherCount, totalCollected, totalPending, pendingAdmissions: admissionCount },
    });
  } catch (e) {
    logger.error({ err: e }, "School stats error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

export default router;
