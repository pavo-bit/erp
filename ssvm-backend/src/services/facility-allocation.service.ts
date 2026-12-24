import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import { createAuditLog } from "../lib/audit";

function makeError(message: string, status: number, code?: string): Error & { status?: number; code?: string } {
  const err = new Error(message) as Error & { status?: number; code?: string };
  err.status = status;
  if (code) err.code = code;
  return err;
}

export async function listFacilityQueue(schoolId: string, facilityType: "TRANSPORT" | "HOSTEL", status?: string) {
  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.facilityRequest.findMany({
      where: {
        schoolId,
        facilityType,
        ...(status ? { status } : { status: { in: ["REQUESTED", "PENDING_REVIEW", "APPROVED"] } }),
      },
      include: {
        student: { select: { id: true, name: true, admissionNo: true, gender: true, sectionId: true } },
      },
      orderBy: { createdAt: "asc" },
    })
  );
}

export async function allocateTransportCapacitySafe(params: {
  schoolId: string;
  studentId: string;
  stopId: string;
  requestId?: string;
  monthCycle?: string;
  actorId: string;
}) {
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const student = await tx.student.findFirst({
      where: { id: params.studentId, schoolId: params.schoolId, isActive: true },
    });
    if (!student) throw makeError("Student not found in this school", 404);

    const stop = await tx.transportStop.findFirst({
      where: { id: params.stopId, route: { schoolId: params.schoolId } },
      include: { route: { include: { vehicle: true } } },
    });
    if (!stop) throw makeError("Transport stop not found in this school", 404);

    // Lock vehicle row to prevent concurrent over-allocation
    if (stop.route.vehicleId) {
      const lockedVehicles = await tx.$queryRaw<Array<{ id: string; capacity: number; status: string }>>`
        SELECT "id", "capacity", "status"
        FROM "transport_vehicles"
        WHERE "id" = ${stop.route.vehicleId} AND "schoolId" = ${params.schoolId}
        FOR UPDATE
      `;
      const vehicle = lockedVehicles[0];
      if (!vehicle || vehicle.status !== "ACTIVE") {
        throw makeError("Assigned transport vehicle is inactive or unavailable", 409, "VEHICLE_UNAVAILABLE");
      }

      const activeCount = await tx.transportAllocation.count({
        where: {
          schoolId: params.schoolId,
          status: "ACTIVE",
          stop: { route: { vehicleId: vehicle.id } },
          studentId: { not: params.studentId },
        },
      });
      if (activeCount >= vehicle.capacity) {
        throw makeError(
          `Vehicle capacity (${vehicle.capacity}) reached; cannot allocate additional student.`,
          409,
          "CAPACITY_EXCEEDED"
        );
      }
    }

    // End any existing active transport allocation (reallocation)
    await tx.transportAllocation.updateMany({
      where: { schoolId: params.schoolId, studentId: params.studentId, status: "ACTIVE" },
      data: { status: "REALLOCATED" },
    });

    const allocation = await tx.transportAllocation.create({
      data: {
        schoolId: params.schoolId,
        studentId: params.studentId,
        stopId: stop.id,
        monthCycle: params.monthCycle || null,
        status: "ACTIVE",
      },
      include: {
        stop: { include: { route: true } },
      },
    });

    if (params.requestId) {
      const reqRecord = await tx.facilityRequest.findFirst({
        where: { id: params.requestId, schoolId: params.schoolId, facilityType: "TRANSPORT" },
      });
      if (!reqRecord) throw makeError("Transport facility request not found", 404);
      await tx.facilityRequest.update({
        where: { id: reqRecord.id },
        data: {
          status: "ALLOCATED",
          reviewedById: params.actorId,
          reviewedAt: new Date(),
        },
      });
    }

    await createAuditLog({
      data: {
        schoolId: params.schoolId,
        userId: params.actorId,
        action: "TRANSPORT_ALLOCATED",
        entity: "TransportAllocation",
        entityId: allocation.id,
        details: JSON.stringify({ studentId: params.studentId, stopId: stop.id, requestId: params.requestId || null }),
      },
    });

    return allocation;
  });
}

export async function cancelTransportAllocation(params: {
  schoolId: string;
  allocationId: string;
  actorId: string;
  requestId?: string;
}) {
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const existing = await tx.transportAllocation.findFirst({
      where: { id: params.allocationId, schoolId: params.schoolId },
    });
    if (!existing) throw makeError("Transport allocation not found in this school", 404);

    const updated = await tx.transportAllocation.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
    });

    if (params.requestId) {
      await tx.facilityRequest.updateMany({
        where: { id: params.requestId, schoolId: params.schoolId, facilityType: "TRANSPORT" },
        data: { status: "CANCELLED", reviewedById: params.actorId, reviewedAt: new Date() },
      });
    }
    return updated;
  });
}

export async function getStudentTransportHistory(schoolId: string, studentId: string) {
  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.transportAllocation.findMany({
      where: { schoolId, studentId },
      include: { stop: { include: { route: { include: { vehicle: true } } } } },
      orderBy: { createdAt: "desc" },
    })
  );
}

export async function allocateHostelCapacitySafe(params: {
  schoolId: string;
  studentId: string;
  roomId: string;
  requestId?: string;
  startDate?: Date;
  actorId: string;
}) {
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const student = await tx.student.findFirst({
      where: { id: params.studentId, schoolId: params.schoolId, isActive: true },
    });
    if (!student) throw makeError("Student not found in this school", 404);

    // Lock HostelRoom row to prevent concurrent bed over-allocation
    const lockedRooms = await tx.$queryRaw<Array<{ id: string; capacity: number; gender: string; status: string }>>`
      SELECT "id", "capacity", "gender", "status"
      FROM "hostel_rooms"
      WHERE "id" = ${params.roomId} AND "schoolId" = ${params.schoolId}
      FOR UPDATE
    `;
    const room = lockedRooms[0];
    if (!room) throw makeError("Hostel room not found in this school", 404);
    if (room.status === "MAINTENANCE") {
      throw makeError("Hostel room is currently under maintenance", 409, "ROOM_UNAVAILABLE");
    }

    // Gender compatibility check if both are specified
    const roomGender = (room.gender || "").toUpperCase();
    const studentGender = (student.gender || "").toUpperCase();
    if (
      roomGender &&
      roomGender !== "MIXED" &&
      roomGender !== "COED" &&
      studentGender &&
      !roomGender.startsWith(studentGender[0])
    ) {
      throw makeError(
        `Student gender (${student.gender}) is incompatible with room gender (${room.gender}).`,
        409,
        "GENDER_MISMATCH"
      );
    }

    const activeOccupants = await tx.hostelAllocation.count({
      where: {
        schoolId: params.schoolId,
        roomId: room.id,
        status: "ACTIVE",
        studentId: { not: params.studentId },
      },
    });
    if (activeOccupants >= room.capacity) {
      throw makeError(
        `Hostel room capacity (${room.capacity}) reached; cannot allocate additional student.`,
        409,
        "CAPACITY_EXCEEDED"
      );
    }

    const now = params.startDate || new Date();
    // End any previous active allocation (room transfer)
    await tx.hostelAllocation.updateMany({
      where: { schoolId: params.schoolId, studentId: params.studentId, status: "ACTIVE" },
      data: { status: "TRANSFERRED", endDate: now },
    });

    const allocation = await tx.hostelAllocation.create({
      data: {
        schoolId: params.schoolId,
        studentId: params.studentId,
        roomId: room.id,
        startDate: now,
        status: "ACTIVE",
      },
      include: { room: true },
    });

    const newActiveCount = activeOccupants + 1;
    await tx.hostelRoom.update({
      where: { id: room.id },
      data: { status: newActiveCount >= room.capacity ? "OCCUPIED" : "AVAILABLE" },
    });

    if (params.requestId) {
      const reqRecord = await tx.facilityRequest.findFirst({
        where: { id: params.requestId, schoolId: params.schoolId, facilityType: "HOSTEL" },
      });
      if (!reqRecord) throw makeError("Hostel facility request not found", 404);
      await tx.facilityRequest.update({
        where: { id: reqRecord.id },
        data: {
          status: "ALLOCATED",
          reviewedById: params.actorId,
          reviewedAt: new Date(),
        },
      });
    }

    await createAuditLog({
      data: {
        schoolId: params.schoolId,
        userId: params.actorId,
        action: "HOSTEL_ALLOCATED",
        entity: "HostelAllocation",
        entityId: allocation.id,
        details: JSON.stringify({ studentId: params.studentId, roomId: room.id, requestId: params.requestId || null }),
      },
    });

    return allocation;
  });
}

export async function checkoutHostelAllocation(params: {
  schoolId: string;
  allocationId: string;
  status: "CHECKED_OUT" | "CANCELLED";
  actorId: string;
}) {
  return runWithTenantDatabaseTransaction(params.schoolId, async (tx) => {
    const existing = await tx.hostelAllocation.findFirst({
      where: { id: params.allocationId, schoolId: params.schoolId },
    });
    if (!existing) throw makeError("Hostel allocation not found in this school", 404);

    const updated = await tx.hostelAllocation.update({
      where: { id: existing.id },
      data: { status: params.status, endDate: new Date() },
    });

    const remaining = await tx.hostelAllocation.count({
      where: { schoolId: params.schoolId, roomId: existing.roomId, status: "ACTIVE" },
    });
    const room = await tx.hostelRoom.findUnique({ where: { id: existing.roomId } });
    if (room && remaining < room.capacity && room.status === "OCCUPIED") {
      await tx.hostelRoom.update({
        where: { id: room.id },
        data: { status: "AVAILABLE" },
      });
    }
    return updated;
  });
}

export async function getStudentHostelHistory(schoolId: string, studentId: string) {
  return runWithTenantDatabaseTransaction(schoolId, async (tx) =>
    tx.hostelAllocation.findMany({
      where: { schoolId, studentId },
      include: { room: true },
      orderBy: { startDate: "desc" },
    })
  );
}
