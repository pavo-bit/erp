import "../db/env-setup";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";

describe("Phase 3 — Academic-Year Promotion & Authoritative StudentEnrollment", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let schoolAId: string;
  let schoolBId: string;
  let adminAToken: string;
  let adminAId: string;
  let approverAId: string;
  let teacherAToken: string;
  let adminBToken: string;

  let sess1Id: string;
  let sess2Id: string;
  let class1Id: string;
  let sec1Id: string;
  let retainedClass2Id: string;
  let retainedSec2Id: string;
  let class2Id: string;
  let sec2Id: string;
  let shift2Id: string;
  let schoolBSessId: string;

  let stPromotedId: string;
  let stRetainedId: string;
  let stGraduatedId: string;
  let stDraftOnlyId: string;

  beforeAll(async () => {
    const [schoolA, schoolB] = await Promise.all([createTestSchool(), createTestSchool()]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const [adminA, approverA, teacherA, adminB] = await Promise.all([
      createTestUser(Role.ERP_ADMIN, schoolAId),
      createTestUser(Role.ERP_ADMIN, schoolAId),
      createTestUser(Role.TEACHER, schoolAId),
      createTestUser(Role.ERP_ADMIN, schoolBId),
    ]);
    adminAToken = adminA.token;
    adminAId = adminA.user.id;
    approverAId = approverA.user.id;
    teacherAToken = teacherA.token;
    adminBToken = adminB.token;

    const sess1 = await db.academicSession.create({
      data: {
        schoolId: schoolAId,
        name: "2025-2026",
        startDate: new Date("2025-04-01"),
        endDate: new Date("2026-03-31"),
        isCurrent: false,
      },
    });
    sess1Id = sess1.id;

    const sess2 = await db.academicSession.create({
      data: {
        schoolId: schoolAId,
        name: "2026-2027",
        startDate: new Date("2026-04-01"),
        endDate: new Date("2027-03-31"),
        isCurrent: true,
      },
    });
    sess2Id = sess2.id;

    const sessB = await db.academicSession.create({
      data: {
        schoolId: schoolBId,
        name: "2026-2027-B",
        startDate: new Date("2026-04-01"),
        endDate: new Date("2027-03-31"),
        isCurrent: true,
      },
    });
    schoolBSessId = sessB.id;

    const shift2 = await db.schoolShift.create({
      data: {
        schoolId: schoolAId,
        sessionId: sess2Id,
        name: "Morning 2026",
        type: "MORNING",
        startTime: "07:30",
        endTime: "12:30",
        configurationVersion: 2,
      },
    });
    shift2Id = shift2.id;

    const c1 = await db.class.create({ data: { schoolId: schoolAId, sessionId: sess1Id, name: "Class 5", sortOrder: 5 } });
    class1Id = c1.id;
    const s1 = await db.section.create({ data: { classId: class1Id, name: "A" } });
    sec1Id = s1.id;

    // Target-session equivalent Class 5 + Section A for retained students in sess2Id
    const rc2 = await db.class.create({ data: { schoolId: schoolAId, sessionId: sess2Id, name: "Class 5", sortOrder: 5 } });
    retainedClass2Id = rc2.id;
    const rs2 = await db.section.create({ data: { classId: retainedClass2Id, name: "A", shiftId: shift2Id } });
    retainedSec2Id = rs2.id;

    const c2 = await db.class.create({ data: { schoolId: schoolAId, sessionId: sess2Id, name: "Class 6", sortOrder: 6 } });
    class2Id = c2.id;
    const s2 = await db.section.create({ data: { classId: class2Id, name: "A", shiftId: shift2Id } });
    sec2Id = s2.id;

    const ts = Date.now();
    const [st1, st2, st3, st4] = await Promise.all([
      db.student.create({ data: { schoolId: schoolAId, sectionId: sec1Id, admissionNo: `P1-${ts}`, rollNo: "101", name: "Promoted LowAtt" } }),
      db.student.create({ data: { schoolId: schoolAId, sectionId: sec1Id, admissionNo: `P2-${ts}`, rollNo: "102", name: "Retained Fail" } }),
      db.student.create({ data: { schoolId: schoolAId, sectionId: sec1Id, admissionNo: `P3-${ts}`, rollNo: "103", name: "Graduated Student" } }),
      db.student.create({ data: { schoolId: schoolAId, sectionId: sec1Id, admissionNo: `P4-${ts}`, rollNo: "104", name: "Draft Exam Student" } }),
    ]);
    stPromotedId = st1.id;
    stRetainedId = st2.id;
    stGraduatedId = st3.id;
    stDraftOnlyId = st4.id;

    await db.studentEnrollment.createMany({
      data: [
        { schoolId: schoolAId, studentId: stPromotedId, sessionId: sess1Id, classId: class1Id, sectionId: sec1Id, rollNo: "101", status: "ACTIVE" },
        { schoolId: schoolAId, studentId: stRetainedId, sessionId: sess1Id, classId: class1Id, sectionId: sec1Id, rollNo: "102", status: "ACTIVE" },
        { schoolId: schoolAId, studentId: stGraduatedId, sessionId: sess1Id, classId: class1Id, sectionId: sec1Id, rollNo: "103", status: "ACTIVE" },
        { schoolId: schoolAId, studentId: stDraftOnlyId, sessionId: sess1Id, classId: class1Id, sectionId: sec1Id, rollNo: "104", status: "ACTIVE" },
      ],
    });

    const subj = await db.subject.create({ data: { schoolId: schoolAId, name: `Math-${ts}`, code: `M${ts}` } });
    const pubExam = await db.exam.create({
      data: { schoolId: schoolAId, classId: class1Id, name: `Annual-${ts}`, isPublished: true },
    });
    const pubEs = await db.examSubject.create({
      data: { examId: pubExam.id, subjectId: subj.id, maxMarks: 100, passMarks: 33 },
    });

    await db.studentMark.createMany({
      data: [
        { studentId: stPromotedId, examSubjectId: pubEs.id, marksObtained: 82 },
        { studentId: stRetainedId, examSubjectId: pubEs.id, marksObtained: 15 },
        { studentId: stGraduatedId, examSubjectId: pubEs.id, marksObtained: 91 },
      ],
    });

    // Draft exam ONLY for stDraftOnlyId (must NOT count toward eligibility)
    const draftExam = await db.exam.create({
      data: { schoolId: schoolAId, classId: class1Id, name: `Draft-${ts}`, isPublished: false },
    });
    const draftEs = await db.examSubject.create({
      data: { examId: draftExam.id, subjectId: subj.id, maxMarks: 100, passMarks: 33 },
    });
    await db.studentMark.create({
      data: { studentId: stDraftOnlyId, examSubjectId: draftEs.id, marksObtained: 95 },
    });

    // Low attendance (20%) for stPromotedId; stGraduatedId has 0 attendance records
    const attRows = [];
    for (let i = 0; i < 10; i++) {
      const d = new Date("2025-09-01");
      d.setDate(d.getDate() + i);
      attRows.push({
        schoolId: schoolAId,
        studentId: stPromotedId,
        sectionId: sec1Id,
        date: d,
        status: i < 2 ? ("PRESENT" as const) : ("ABSENT" as const),
      });
    }
    await db.attendance.createMany({ data: attRows });
  });

  it("excludes unpublished draft exams, ignores low/missing attendance in preview, and rejects invalid inputs", async () => {
    const previewRes = await request(app)
      .post("/api/v1/academic/promote/preview")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        sourceSectionId: sec1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        targetShiftId: shift2Id,
      });

    expect(previewRes.status).toBe(200);
    const items = previewRes.body.data.items as Array<{
      studentId: string;
      eligible: boolean;
      hasPublishedResults: boolean;
      attendanceStatus: string;
    }>;

    const p1 = items.find((i) => i.studentId === stPromotedId)!;
    expect(p1.eligible).toBe(true);
    expect(p1.attendanceStatus).toBe("20%");

    const p2 = items.find((i) => i.studentId === stRetainedId)!;
    expect(p2.eligible).toBe(false);

    const p3 = items.find((i) => i.studentId === stGraduatedId)!;
    expect(p3.eligible).toBe(true);
    expect(p3.attendanceStatus).toBe("No attendance data");

    const p4 = items.find((i) => i.studentId === stDraftOnlyId)!;
    expect(p4.hasPublishedResults).toBe(false);
    expect(p4.eligible).toBe(false);

    // Reject unauthorized role (TEACHER)
    const teacherRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${teacherAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        items: [{ studentId: stPromotedId, outcome: "PROMOTED" }],
      });
    expect(teacherRes.status).toBe(403);

    // Reject string "false" for strict boolean force
    const badForceRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        force: "false",
        items: [{ studentId: stPromotedId, outcome: "PROMOTED" }],
      });
    expect(badForceRes.status).toBe(400);

    // Reject self-approval on force: true
    const selfForceRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        force: true,
        overrideReason: "Self approval attempt",
        approverId: adminAId,
        items: [{ studentId: stRetainedId, outcome: "PROMOTED" }],
      });
    expect(selfForceRes.status).toBe(403);

    // Reject retained student pointing to source-session section/class in target session
    const badRetainedMappingRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        retainedTargetClassId: class1Id,
        retainedTargetSectionId: sec1Id,
        items: [{ studentId: stRetainedId, outcome: "RETAINED" }],
      });
    expect(badRetainedMappingRes.status).toBe(400);

    // Reject force: true without overrideReason
    const missingReasonRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        force: true,
        items: [{ studentId: stRetainedId, outcome: "PROMOTED" }],
      });
    expect(missingReasonRes.status).toBe(400);

    // Reject cross-school target session
    const crossSchoolRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        targetSessionId: schoolBSessId,
        items: [{ studentId: stPromotedId, outcome: "PROMOTED" }],
      });
    expect(crossSchoolRes.status).toBe(404);

    // Cross-school caller blocked
    const crossAdminRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        items: [{ studentId: stPromotedId, outcome: "PROMOTED" }],
      });
    expect(crossAdminRes.status).toBe(404);
  });

  it("rolls back entire batch on duplicate roll number, then executes authoritative StudentEnrollment transitions idempotently", async () => {
    // 1. Duplicate roll number in batch triggers rollback (no partial commits)
    const dupRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        targetShiftId: shift2Id,
        items: [
          { studentId: stPromotedId, outcome: "PROMOTED", proposedRollNo: "1" },
          { studentId: stGraduatedId, outcome: "PROMOTED", proposedRollNo: "1" },
        ],
      });
    expect(dupRes.status).toBe(409);

    const stillActive = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stPromotedId, sessionId: sess1Id } },
    });
    expect(stillActive?.status).toBe("ACTIVE");

    // 2. Valid execution: stPromotedId -> PROMOTED, stRetainedId -> RETAINED, stGraduatedId -> GRADUATED
    const idempotencyKey = `year-end-${Date.now()}`;
    const execRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        sourceSectionId: sec1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        targetShiftId: shift2Id,
        idempotencyKey,
        remarks: "Annual transition 2025->2026",
        items: [
          { studentId: stPromotedId, outcome: "PROMOTED", proposedRollNo: "1" },
          { studentId: stRetainedId, outcome: "RETAINED" },
          { studentId: stGraduatedId, outcome: "GRADUATED" },
        ],
      });

    expect(execRes.status).toBe(201);
    expect(execRes.body.data.promotedCount).toBe(1);
    expect(execRes.body.data.retainedCount).toBe(1);
    expect(execRes.body.data.graduatedCount).toBe(1);

    // Verify historical + new StudentEnrollment for stPromotedId
    const oldEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stPromotedId, sessionId: sess1Id } },
    });
    expect(oldEnr?.status).toBe("PROMOTED");
    expect(oldEnr?.endDate).not.toBeNull();

    const newEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stPromotedId, sessionId: sess2Id } },
    });
    expect(newEnr?.status).toBe("ACTIVE");
    expect(newEnr?.classId).toBe(class2Id);
    expect(newEnr?.sectionId).toBe(sec2Id);
    expect(newEnr?.shiftId).toBe(shift2Id);
    expect(newEnr?.shiftVersion).toBe(2);
    expect(newEnr?.rollNo).toBe("1");

    // Verify retained student placed in target-session Class 5 (NOT source-session class1Id/sec1Id!)
    const retainedOldEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stRetainedId, sessionId: sess1Id } },
    });
    expect(retainedOldEnr?.status).toBe("COMPLETED");
    expect(retainedOldEnr?.endDate).not.toBeNull();

    const retainedNewEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stRetainedId, sessionId: sess2Id } },
    });
    expect(retainedNewEnr?.status).toBe("ACTIVE");
    expect(retainedNewEnr?.classId).toBe(retainedClass2Id);
    expect(retainedNewEnr?.classId).not.toBe(class1Id);
    expect(retainedNewEnr?.sectionId).toBe(retainedSec2Id);
    expect(retainedNewEnr?.sectionId).not.toBe(sec1Id);
    expect(retainedNewEnr?.shiftId).toBe(shift2Id);
    expect(retainedNewEnr?.shiftVersion).toBe(2);

    const retainedStudent = await db.student.findUnique({ where: { id: stRetainedId } });
    expect(retainedStudent?.sectionId).toBe(retainedSec2Id);

    // Verify stDraftOnlyId can be force-promoted only with independent approverId
    const forcedExecRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        targetShiftId: shift2Id,
        force: true,
        overrideReason: "Verified independent academic board approval",
        approverId: approverAId,
        items: [{ studentId: stDraftOnlyId, outcome: "PROMOTED", proposedRollNo: "2" }],
      });
    expect(forcedExecRes.status).toBe(201);
    expect(forcedExecRes.body.data.approverId).toBe(approverAId);
    expect(forcedExecRes.body.data.actorId).toBe(adminAId);

    // Verify stGraduatedId completed without target-class enrollment
    const gradEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stGraduatedId, sessionId: sess1Id } },
    });
    expect(gradEnr?.status).toBe("COMPLETED");
    const gradTargetEnr = await db.studentEnrollment.findUnique({
      where: { studentId_sessionId: { studentId: stGraduatedId, sessionId: sess2Id } },
    });
    expect(gradTargetEnr).toBeNull();

    // 3. Idempotent replay returns existing batch without duplicating enrollments
    const replayRes = await request(app)
      .post("/api/v1/academic/promote/execute")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({
        sourceSessionId: sess1Id,
        sourceClassId: class1Id,
        targetSessionId: sess2Id,
        targetClassId: class2Id,
        targetSectionId: sec2Id,
        idempotencyKey,
        items: [{ studentId: stPromotedId, outcome: "PROMOTED", proposedRollNo: "1" }],
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(replayRes.body.data.id).toBe(execRes.body.data.id);
  });
});
