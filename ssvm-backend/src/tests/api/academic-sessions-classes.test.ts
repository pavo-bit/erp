import "../db/env-setup";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";

describe("Phase 2 — Academic Sessions, Classes, Sections & Shifts", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let schoolAId: string;
  let schoolBId: string;
  let adminAToken: string;
  let adminBToken: string;

  beforeAll(async () => {
    const [schoolA, schoolB] = await Promise.all([createTestSchool(), createTestSchool()]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const [adminA, adminB] = await Promise.all([
      createTestUser(Role.ERP_ADMIN, schoolAId),
      createTestUser(Role.ERP_ADMIN, schoolBId),
    ]);
    adminAToken = adminA.token;
    adminBToken = adminB.token;
  });

  it("creates, edits, atomically activates, and closes academic sessions without leaving multiple current sessions", async () => {
    const s1 = await request(app)
      .post("/api/v1/academic/sessions")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ name: "2025-2026", startDate: "2025-04-01", endDate: "2026-03-31", isCurrent: true });
    expect(s1.status).toBe(201);
    expect(s1.body.data.isCurrent).toBe(true);

    const s2 = await request(app)
      .post("/api/v1/academic/sessions")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", isCurrent: false });
    expect(s2.status).toBe(201);
    expect(s2.body.data.isCurrent).toBe(false);

    // Edit session 2
    const editRes = await request(app)
      .patch(`/api/v1/academic/sessions/${s2.body.data.id}`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ name: "2026-2027 (Updated)" });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.name).toBe("2026-2027 (Updated)");

    // Atomically activate session 2
    const actRes = await request(app)
      .post(`/api/v1/academic/sessions/${s2.body.data.id}/activate`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.isCurrent).toBe(true);

    const currentRows = await db.academicSession.findMany({
      where: { schoolId: schoolAId, isCurrent: true },
    });
    expect(currentRows).toHaveLength(1);
    expect(currentRows[0].id).toBe(s2.body.data.id);

    // Cannot close current session
    const closeCurrent = await request(app)
      .post(`/api/v1/academic/sessions/${s2.body.data.id}/close`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(closeCurrent.status).toBe(409);

    // Can close previous non-current session 1
    const closeOld = await request(app)
      .post(`/api/v1/academic/sessions/${s1.body.data.id}/close`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(closeOld.status).toBe(200);
    expect(closeOld.body.data.status).toBe("CLOSED");
  });

  it("manages classes, sections, shift validation, capacity guards, and blocks cross-school access", async () => {
    const sessionA = await db.academicSession.create({
      data: {
        schoolId: schoolAId,
        name: `2027-2028-${Date.now()}`,
        startDate: new Date("2027-04-01"),
        endDate: new Date("2028-03-31"),
        isCurrent: false,
      },
    });

    const shiftA = await db.schoolShift.create({
      data: {
        schoolId: schoolAId,
        sessionId: sessionA.id,
        name: "Morning Shift",
        type: "MORNING",
        startTime: "07:30",
        endTime: "12:30",
        isActive: true,
      },
    });

    const shiftB = await db.schoolShift.create({
      data: {
        schoolId: schoolBId,
        name: "School B Shift",
        type: "DAY",
        startTime: "09:00",
        endTime: "15:00",
        isActive: true,
      },
    });

    // Cross-school class creation in School A's session is rejected
    const crossClass = await request(app)
      .post("/api/v1/academic/classes")
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ sessionId: sessionA.id, name: "Hijacked Class" });
    expect(crossClass.status).toBe(404);

    // Create class in School A
    const clsRes = await request(app)
      .post("/api/v1/academic/classes")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ sessionId: sessionA.id, name: "Class 10", sortOrder: 10 });
    expect(clsRes.status).toBe(201);
    const classId = clsRes.body.data.id;

    // Cross-school section creation with School B admin rejected
    const crossSec = await request(app)
      .post("/api/v1/academic/sections")
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ classId, name: "A" });
    expect(crossSec.status).toBe(404);

    // Cross-school shift on School A section rejected
    const badShiftSec = await request(app)
      .post("/api/v1/academic/sections")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ classId, name: "A", shiftId: shiftB.id });
    expect(badShiftSec.status).toBe(400);

    // Valid section with School A shift
    const secRes = await request(app)
      .post("/api/v1/academic/sections")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ classId, name: "A", capacity: 30, shiftId: shiftA.id });
    expect(secRes.status).toBe(201);
    expect(secRes.body.data.shiftId).toBe(shiftA.id);
    const sectionId = secRes.body.data.id;

    // Enroll two students and verify capacity cannot be lowered below 2
    await db.student.createMany({
      data: [
        { schoolId: schoolAId, sectionId, rollNo: "1", admissionNo: `ADM-S1-${Date.now()}`, name: "Student One" },
        { schoolId: schoolAId, sectionId, rollNo: "2", admissionNo: `ADM-S2-${Date.now()}`, name: "Student Two" },
      ],
    });

    const lowCapRes = await request(app)
      .patch(`/api/v1/academic/sections/${sectionId}`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ capacity: 1 });
    expect(lowCapRes.status).toBe(409);

    const studentsRes = await request(app)
      .get(`/api/v1/academic/sections/${sectionId}/students`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(studentsRes.status).toBe(200);
    expect(studentsRes.body.data.students).toHaveLength(2);

    // Cross-school student list denied
    const crossStudents = await request(app)
      .get(`/api/v1/academic/sections/${sectionId}/students`)
      .set("Authorization", `Bearer ${adminBToken}`);
    expect(crossStudents.status).toBe(404);
  });
});
