import { describe, it, expect, beforeAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma } from "../helpers/testApp";
import { getTrustedPrisma } from "../../lib/trustedPrisma";
import { SchoolFactory, UserFactory } from "../helpers/factories";
import { cleanupExpiredTokens, cleanupExpiredOTPs } from "../../jobs/cleanupTokens";

describe("Phase 5: Least-Privilege Trusted Token & OTP Cleanup Security Definer Functions", () => {
  const fixturePrisma = getTestPrisma();
  let trustedPrisma: PrismaClient;

  beforeAll(async () => {
    trustedPrisma = getTrustedPrisma("SESSION_MANAGEMENT");
  });

  it("proves ssvm_trusted runs as unprivileged role (NOSUPERUSER, NOBYPASSRLS)", async () => {
    const rows = await trustedPrisma.$queryRawUnsafe<
      Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
    >("SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user");

    expect(rows).toHaveLength(1);
    expect(rows[0].current_user).toBe("ssvm_trusted");
    expect(rows[0].rolsuper).toBe(false);
    expect(rows[0].rolbypassrls).toBe(false);
  });

  it("DENIES ssvm_trusted direct DELETE on refresh_tokens table", async () => {
    await expect(
      trustedPrisma.$executeRawUnsafe("DELETE FROM refresh_tokens WHERE id = 'unauthorized_attempt'")
    ).rejects.toThrow(/permission denied/i);
  });

  it("DENIES ssvm_trusted direct DELETE on otps table", async () => {
    await expect(
      trustedPrisma.$executeRawUnsafe("DELETE FROM otps WHERE id = 'unauthorized_attempt'")
    ).rejects.toThrow(/permission denied/i);
  });

  it("ALLOWS ssvm_trusted to execute cleanup_expired_refresh_tokens() SECURITY DEFINER function", async () => {
    // Seed expired token using fixture builder
    const school = await fixturePrisma.school.create({ data: SchoolFactory.build() });
    const user = await fixturePrisma.user.create({
      data: UserFactory.build({ schoolId: school.id, role: "TEACHER" }),
    });

    const expiredToken = await fixturePrisma.refreshToken.create({
      data: {
        token: `expired_test_token_${Date.now()}`,
        userId: user.id,
        expiresAt: new Date(Date.now() - 3600000), // Expired 1 hour ago
      },
    });

    const rows = await trustedPrisma.$queryRawUnsafe<Array<{ cleanup_expired_refresh_tokens: number }>>(
      "SELECT cleanup_expired_refresh_tokens() AS cleanup_expired_refresh_tokens"
    );

    expect(rows).toBeDefined();
    expect(rows[0]?.cleanup_expired_refresh_tokens).toBeGreaterThanOrEqual(1);

    // Verify token was deleted
    const found = await fixturePrisma.refreshToken.findUnique({
      where: { id: expiredToken.id },
    });
    expect(found).toBeNull();
  });

  it("ALLOWS ssvm_trusted to execute cleanup_expired_otps() SECURITY DEFINER function", async () => {
    const expiredOtp = await fixturePrisma.oTP.create({
      data: {
        phone: "9876543210",
        code: "999999",
        expiresAt: new Date(Date.now() - 7200000), // Expired 2 hours ago
        createdAt: new Date(Date.now() - 7200000),
        verified: false,
      },
    });

    const rows = await trustedPrisma.$queryRawUnsafe<Array<{ cleanup_expired_otps: number }>>(
      "SELECT cleanup_expired_otps() AS cleanup_expired_otps"
    );

    expect(rows).toBeDefined();
    expect(rows[0]?.cleanup_expired_otps).toBeGreaterThanOrEqual(1);

    const found = await fixturePrisma.oTP.findUnique({
      where: { id: expiredOtp.id },
    });
    expect(found).toBeNull();
  });

  it("executes cleanup jobs via cleanupTokens scheduler without throwing", async () => {
    await expect(cleanupExpiredTokens()).resolves.not.toThrow();
    await expect(cleanupExpiredOTPs()).resolves.not.toThrow();
  });
});
