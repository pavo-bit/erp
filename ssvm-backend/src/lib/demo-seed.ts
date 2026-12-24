import { PrismaClient, Role } from "@prisma/client";
import { hashPassword } from "../middleware/auth";
import { seedDefaultChartOfAccounts } from "./chartOfAccounts";
import { ModuleRegistryService } from "../services/module-registry.service";

export const DEMO_STAFF_CONFIG = {
  employeeId: "SSVM-DEMO-STAFF-001",
  email: "demo.staff@ssvmdemo.local",
  name: "SSVM Demo Staff Administrator",
  schoolCode: "SSVM-DEMO",
  schoolName: "SSVM Demo School",
  passwordPlain: "SSVM@Demo2026!",
} as const;

/**
 * Deterministic, idempotent non-production demo school + ERP_ADMIN staff seed.
 * Strictly refuses to execute in NODE_ENV=production or without ENABLE_DEMO_ACCOUNTS=true.
 */
export async function seedDemoStaffAccount(prisma: PrismaClient) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SECURITY ABORT: Demo account seeding is strictly prohibited when NODE_ENV=production.");
  }
  if (process.env.ENABLE_DEMO_ACCOUNTS !== "true") {
    throw new Error("Demo account seeding is disabled. Set ENABLE_DEMO_ACCOUNTS=true in non-production environments to enable.");
  }

  const demoSchool = await prisma.school.upsert({
    where: { code: DEMO_STAFF_CONFIG.schoolCode },
    update: {
      name: DEMO_STAFF_CONFIG.schoolName,
      isActive: true,
      status: "ACTIVE",
    },
    create: {
      code: DEMO_STAFF_CONFIG.schoolCode,
      name: DEMO_STAFF_CONFIG.schoolName,
      email: "admin@ssvmdemo.local",
      phone: "9800000001",
      address: "Demo Campus, SSVM Institutional Sandbox",
      isActive: true,
      status: "ACTIVE",
    },
  });

  // Enable all school-level modules for the demo school
  await ModuleRegistryService.setSchoolModules(
    demoSchool.id,
    {
      ACADEMICS: true,
      EXAMS: true,
      FINANCE: true,
      ATTENDANCE: true,
      TRANSPORT: true,
      HOSTEL: true,
      LIBRARY: true,
      HR_PAYROLL: true,
      INVENTORY: true,
      COMMUNICATIONS: true,
      BIOMETRIC_ATTENDANCE: true,
    },
    "DEMO_SEED"
  );

  // Ensure an active academic session and chart of accounts exist for demo workflows
  const existingSession = await prisma.academicSession.findFirst({
    where: { schoolId: demoSchool.id, isCurrent: true },
  });
  if (!existingSession) {
    await prisma.academicSession.upsert({
      where: { schoolId_name: { schoolId: demoSchool.id, name: "2026-2027" } },
      update: { isCurrent: true, status: "ACTIVE" },
      create: {
        schoolId: demoSchool.id,
        name: "2026-2027",
        startDate: new Date("2026-04-01"),
        endDate: new Date("2027-03-31"),
        isCurrent: true,
        status: "ACTIVE",
      },
    });
  }

  await seedDefaultChartOfAccounts(prisma, demoSchool.id);

  const passwordHash = await hashPassword(DEMO_STAFF_CONFIG.passwordPlain);

  const demoUser = await prisma.user.upsert({
    where: { email: DEMO_STAFF_CONFIG.email },
    update: {
      name: DEMO_STAFF_CONFIG.name,
      employeeId: DEMO_STAFF_CONFIG.employeeId,
      role: Role.ERP_ADMIN,
      schoolId: demoSchool.id,
      passwordHash,
      isActive: true,
      mustChangePassword: false,
      deletedAt: null,
    },
    create: {
      email: DEMO_STAFF_CONFIG.email,
      name: DEMO_STAFF_CONFIG.name,
      employeeId: DEMO_STAFF_CONFIG.employeeId,
      role: Role.ERP_ADMIN,
      schoolId: demoSchool.id,
      passwordHash,
      isActive: true,
      mustChangePassword: false,
    },
  });

  // Ensure associated staff/teacher record exists with matching employeeId
  await prisma.teacher.upsert({
    where: { userId: demoUser.id },
    update: {
      schoolId: demoSchool.id,
      employeeId: DEMO_STAFF_CONFIG.employeeId,
      designation: "Staff Administrator",
    },
    create: {
      schoolId: demoSchool.id,
      userId: demoUser.id,
      employeeId: DEMO_STAFF_CONFIG.employeeId,
      designation: "Staff Administrator",
      qualification: "M.Ed / ERP Admin",
    },
  });

  return { school: demoSchool, user: demoUser };
}
