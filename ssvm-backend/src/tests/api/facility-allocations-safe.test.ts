import "../db/env-setup";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";
import { ModuleRegistryService } from "../../services/module-registry.service";

describe("Phase 5 — Atomic Capacity-Safe Transport & Hostel Allocations", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let schoolAId: string;
  let schoolBId: string;
  let adminAToken: string;
  let adminBToken: string;

  let boy1Id: string;
  let boy2Id: string;
  let girl1Id: string;
  let stopId: string;
  let boysRoomId: string;
  let transportReqId: string;
  let hostelReqId: string;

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

    await ModuleRegistryService.setSchoolModules(schoolAId, { TRANSPORT: true, HOSTEL: true }, "TEST_SETUP");
    await ModuleRegistryService.setSchoolModules(schoolBId, { TRANSPORT: true, HOSTEL: true }, "TEST_SETUP");

    const ts = Date.now();
    const [b1, b2, g1] = await Promise.all([
      db.student.create({ data: { schoolId: schoolAId, admissionNo: `FAC-B1-${ts}`, rollNo: "1", name: "Boy One", gender: "MALE" } }),
      db.student.create({ data: { schoolId: schoolAId, admissionNo: `FAC-B2-${ts}`, rollNo: "2", name: "Boy Two", gender: "MALE" } }),
      db.student.create({ data: { schoolId: schoolAId, admissionNo: `FAC-G1-${ts}`, rollNo: "3", name: "Girl One", gender: "FEMALE" } }),
    ]);
    boy1Id = b1.id;
    boy2Id = b2.id;
    girl1Id = g1.id;

    const vehicle = await db.transportVehicle.create({
      data: { schoolId: schoolAId, registrationNumber: `OD02AB${String(ts).slice(-4)}`, vehicleType: "BUS", capacity: 1, status: "ACTIVE" },
    });
    const route = await db.transportRoute.create({
      data: { schoolId: schoolAId, name: `Route-${ts}`, vehicleId: vehicle.id },
    });
    const stop = await db.transportStop.create({
      data: { routeId: route.id, name: "Main Gate", fare: 500 },
    });
    stopId = stop.id;

    const room = await db.hostelRoom.create({
      data: { schoolId: schoolAId, building: "Block A", roomNumber: `101-${ts}`, capacity: 1, gender: "MALE", status: "AVAILABLE" },
    });
    boysRoomId = room.id;

    const [tReq, hReq] = await Promise.all([
      db.facilityRequest.create({ data: { schoolId: schoolAId, studentId: boy1Id, facilityType: "TRANSPORT", status: "REQUESTED" } }),
      db.facilityRequest.create({ data: { schoolId: schoolAId, studentId: boy1Id, facilityType: "HOSTEL", status: "REQUESTED" } }),
    ]);
    transportReqId = tReq.id;
    hostelReqId = hReq.id;
  });

  it("blocks status-only ALLOCATED transitions and enforces atomic vehicle capacity under concurrency", async () => {
    const fakeAlloc = await request(app)
      .patch(`/api/v1/admin/admissions/bulk/facilities/${transportReqId}/status`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ status: "ALLOCATED" });
    expect(fakeAlloc.status).toBe(400);

    const [res1, res2] = await Promise.all([
      request(app)
        .post("/api/v1/admin/transport/allocations/safe")
        .set("Authorization", `Bearer ${adminAToken}`)
        .send({ studentId: boy1Id, stopId, requestId: transportReqId }),
      request(app)
        .post("/api/v1/admin/transport/allocations/safe")
        .set("Authorization", `Bearer ${adminAToken}`)
        .send({ studentId: boy2Id, stopId }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const reqAfter = await db.facilityRequest.findUnique({ where: { id: transportReqId } });
    expect(["REQUESTED", "ALLOCATED"]).toContain(reqAfter?.status);
  });

  it("enforces hostel gender compatibility, atomic bed capacity, checkout, and cross-school isolation", async () => {
    // Gender mismatch rejected
    const girlAttempt = await request(app)
      .post("/api/v1/ancillary/hostel/allocations/safe")
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ studentId: girl1Id, roomId: boysRoomId });
    expect(girlAttempt.status).toBe(409);

    // Concurrent 1-bed allocation -> 1 succeeds, 1 gets 409 CAPACITY_EXCEEDED
    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/v1/ancillary/hostel/allocations/safe")
        .set("Authorization", `Bearer ${adminAToken}`)
        .send({ studentId: boy1Id, roomId: boysRoomId, requestId: hostelReqId }),
      request(app)
        .post("/api/v1/ancillary/hostel/allocations/safe")
        .set("Authorization", `Bearer ${adminAToken}`)
        .send({ studentId: boy2Id, roomId: boysRoomId }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const allocId = r1.status === 201 ? r1.body.data.id : r2.body.data.id;

    // Cross-school checkout denied
    const crossCheckout = await request(app)
      .post(`/api/v1/ancillary/hostel/allocations/${allocId}/checkout`)
      .set("Authorization", `Bearer ${adminBToken}`)
      .send({ status: "CHECKED_OUT" });
    expect(crossCheckout.status).toBe(404);

    // School A checkout frees room
    const checkout = await request(app)
      .post(`/api/v1/ancillary/hostel/allocations/${allocId}/checkout`)
      .set("Authorization", `Bearer ${adminAToken}`)
      .send({ status: "CHECKED_OUT" });
    expect(checkout.status).toBe(200);
    expect(checkout.body.data.status).toBe("CHECKED_OUT");
  });
});
