import "../db/env-setup";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";
import {
  recordGuardianMatchReview,
  resolveOrCreateGuardianWithSignals,
} from "../../services/guardian-identity.service";

describe("Phase 4 — Guardian Multi-Signal Review & Private Document Lifecycle", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let schoolAId: string;
  let schoolBId: string;
  let adminAToken: string;
  let adminBToken: string;
  let studentAId: string;
  let tempDocRoot: string;
  let prevDocDir: string | undefined;

  beforeAll(async () => {
    prevDocDir = process.env.PRIVATE_DOCUMENTS_DIR;
    tempDocRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ssvm-doc-lifecycle-"));
    process.env.PRIVATE_DOCUMENTS_DIR = tempDocRoot;

    const [schoolA, schoolB] = await Promise.all([createTestSchool(), createTestSchool()]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const [adminA, adminB] = await Promise.all([
      createTestUser(Role.ERP_ADMIN, schoolAId),
      createTestUser(Role.ERP_ADMIN, schoolBId),
    ]);
    adminAToken = adminA.token;
    adminBToken = adminB.token;

    const student = await db.student.create({
      data: {
        schoolId: schoolAId,
        admissionNo: `DOC-ADM-${Date.now()}`,
        rollNo: "1",
        name: "Document Test Student",
      },
    });
    studentAId = student.id;
  });

  afterAll(() => {
    if (prevDocDir === undefined) {
      delete process.env.PRIVATE_DOCUMENTS_DIR;
    } else {
      process.env.PRIVATE_DOCUMENTS_DIR = prevDocDir;
    }
    if (tempDocRoot && fs.existsSync(tempDocRoot)) {
      fs.rmSync(tempDocRoot, { recursive: true, force: true });
    }
  });

  it("detects ambiguous phone-only guardian matches without silent linking and supports staff review", async () => {
    const phone = `98${String(Date.now()).slice(-8)}`;

    const first = await runWithTenantDatabaseTransaction(schoolAId, async (tx) =>
      resolveOrCreateGuardianWithSignals(tx, schoolAId, {
        name: "Ramesh Kumar",
        primaryPhone: phone,
        primaryEmail: "ramesh@example.com",
      })
    );
    expect(first.ambiguous).toBe(false);

    // Same name + same phone -> reuses existing guardian
    const sibling = await runWithTenantDatabaseTransaction(schoolAId, async (tx) =>
      resolveOrCreateGuardianWithSignals(tx, schoolAId, {
        name: "Ramesh Kumar",
        primaryPhone: phone,
        primaryEmail: "ramesh@example.com",
      })
    );
    expect(sibling.ambiguous).toBe(false);
    expect(sibling.guardianId).toBe(first.guardianId);

    // Different name + same phone -> creates distinct guardian + flags ambiguity
    const unrelated = await runWithTenantDatabaseTransaction(schoolAId, async (tx) => {
      const res = await resolveOrCreateGuardianWithSignals(tx, schoolAId, {
        name: "Suresh Sharma",
        primaryPhone: phone,
        primaryEmail: "suresh@example.com",
      });
      if (res.ambiguous && res.candidateGuardianId && res.signals) {
        await recordGuardianMatchReview(tx, {
          schoolId: schoolAId,
          studentId: studentAId,
          newGuardianId: res.guardianId,
          candidateGuardianId: res.candidateGuardianId,
          matchedPhone: phone,
          signals: res.signals,
        });
      }
      return res;
    });

    expect(unrelated.ambiguous).toBe(true);
    expect(unrelated.guardianId).not.toBe(first.guardianId);

    const listRes = await request(app)
      .get("/api/v1/guardians/match-reviews?status=PENDING_REVIEW")
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
    const reviewId = listRes.body.data[0].id;

    // Cross-school staff cannot resolve School A's review
    const crossResolve = await request(app)
      .post(`/api/v1/guardians/match-reviews/${reviewId}/resolve`)
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ decision: "KEEP_SEPARATE" });
    expect(crossResolve.status).toBe(404);

    // School A staff resolves review
    const resolveRes = await request(app)
      .post(`/api/v1/guardians/match-reviews/${reviewId}/resolve`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ decision: "KEEP_SEPARATE", resolutionNote: "Confirmed unrelated families" });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe("KEPT_SEPARATE");
  });

  it("enforces MIME/signature validation, private storage, SHA-256 checksum, reject, re-upload, verify, and tenant isolation", async () => {
    // 1. Reject forged PDF signature
    const badSig = await request(app)
      .post("/api/v1/documents/records/upload")
      .set("Authorization", `Bearer ${adminAToken}`)
      .field("ownerType", "STUDENT")
      .field("ownerId", studentAId)
      .field("category", "BIRTH_CERTIFICATE")
      .attach("file", Buffer.from("NOT_A_PDF_FILE"), { filename: "fake.pdf", contentType: "application/pdf" });
    expect(badSig.status).toBe(400);

    // 2. Upload valid PDF
    const pdfV1 = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");
    const up1 = await request(app)
      .post("/api/v1/documents/records/upload")
      .set("Authorization", `Bearer ${adminAToken}`)
      .field("ownerType", "STUDENT")
      .field("ownerId", studentAId)
      .field("category", "BIRTH_CERTIFICATE")
      .field("title", "Birth Certificate v1")
      .attach("file", pdfV1, { filename: "birth_v1.pdf", contentType: "application/pdf" });

    expect(up1.status).toBe(201);
    expect(up1.body.data.verificationStatus).toBe("VERIFICATION_PENDING");
    expect(up1.body.data.checksumSha256).toHaveLength(64);
    expect(up1.body.data.fileUrl).toBe("");
    expect(up1.body.data.storageKey).toContain(`schools/${schoolAId}/documents/`);
    const doc1Id = up1.body.data.id;

    // 3. Reject with reason
    const rejRes = await request(app)
      .post(`/api/v1/documents/records/${doc1Id}/reject`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ reason: "Blurry scan, please re-upload" });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.verificationStatus).toBe("REJECTED");
    expect(rejRes.body.data.rejectionReason).toBe("Blurry scan, please re-upload");

    // 4. Re-upload v2
    const pdfV2 = Buffer.from("%PDF-1.4\n1 0 obj\n<< /V 2 >>\nendobj\ntrailer\n<<>>\n%%EOF");
    const up2 = await request(app)
      .post("/api/v1/documents/records/upload")
      .set("Authorization", `Bearer ${adminAToken}`)
      .field("ownerType", "STUDENT")
      .field("ownerId", studentAId)
      .field("category", "BIRTH_CERTIFICATE")
      .field("title", "Birth Certificate v2")
      .field("previousDocumentId", doc1Id)
      .attach("file", pdfV2, { filename: "birth_v2.pdf", contentType: "application/pdf" });
    expect(up2.status).toBe(201);
    expect(up2.body.data.verificationStatus).toBe("REUPLOADED");
    expect(up2.body.data.previousDocumentId).toBe(doc1Id);
    const doc2Id = up2.body.data.id;

    // 5. Verify v2
    const verRes = await request(app)
      .post(`/api/v1/documents/records/${doc2Id}/verify`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(verRes.status).toBe(200);
    expect(verRes.body.data.verificationStatus).toBe("VERIFIED");

    // 6. Download private document (School A allowed, School B denied)
    const dlA = await request(app)
      .get(`/api/v1/documents/records/${doc2Id}/download`)
      .set("Authorization", `Bearer ${adminAToken}`);
    expect(dlA.status).toBe(200);
    expect(Buffer.from(dlA.body).equals(pdfV2)).toBe(true);

    const dlB = await request(app)
      .get(`/api/v1/documents/records/${doc2Id}/download`)
      .set("Authorization", `Bearer ${adminBToken}`);
    expect(dlB.status).toBe(404);
  });
});
