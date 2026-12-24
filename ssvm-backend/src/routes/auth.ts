import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { runWithTrustedDatabaseTransaction, runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { AuthRequest, authenticate, requireRole, hashPassword, verifyPassword } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { loginSchema, registerSchema } from "../validators/schemas";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  generate2FAPendingToken,
  verify2FAPendingToken,
  hashToken,
  getAccessTokenCookieOptions,
  getRefreshTokenCookieOptions,
} from "../lib/tokens";
import { getEnv } from "../config/env";
import crypto from "crypto";
import { injectCsrfToken } from "../middleware/csrf";
import { logAuthEvent } from "../lib/authEventLogger";
import { alumniRegisterLimiter } from "../middleware/rateLimiter";
import { verifyTurnstile, spamQualityValidation, PublicFormRequest } from "../middleware/turnstile";
import { incrementFailedLogins, resetFailedLogins, getFailedLogins } from "../lib/redis";
import { enqueueNotification } from "../jobs/queue";
import { getAuthPrisma } from "../lib/authPrisma";
import { mailService } from "../services/mail.service";
import { requiresAdminAssistedPasswordReset } from "../lib/role-permissions";
import { accountLockoutsTotal, wrongPortalDenialsTotal } from "../middleware/metrics";

const router = Router();

// ═══════════════════════════════════════════
// Helper: Clear all auth cookies across audiences
// ═══════════════════════════════════════════

function clearAllAuthCookies(res: Response): void {
  const env = getEnv();
  const isSecure = env.NODE_ENV === "production" && (env.FRONTEND_URL?.startsWith("https") ?? false);
  const clearOptions = { httpOnly: true, secure: isSecure, sameSite: "lax" as const };

  res.clearCookie("platform_access_token", { ...clearOptions, path: "/" });
  res.clearCookie("platform_refresh_token", { ...clearOptions, path: "/api/auth" });
  res.clearCookie("platform_refresh_token", { ...clearOptions, path: "/api/v1/auth" });
  res.clearCookie("school_access_token", { ...clearOptions, path: "/" });
  res.clearCookie("school_refresh_token", { ...clearOptions, path: "/api/auth" });
  res.clearCookie("school_refresh_token", { ...clearOptions, path: "/api/v1/auth" });
  res.clearCookie("access_token", { ...clearOptions, path: "/" });
  res.clearCookie("refresh_token", { ...clearOptions, path: "/api/auth" });
  res.clearCookie("refresh_token", { ...clearOptions, path: "/api/v1/auth" });
  res.clearCookie("auth_token", { ...clearOptions, path: "/" });
}

// ═══════════════════════════════════════════
// Helper: Issue token pair and set cookies
// ═══════════════════════════════════════════

export async function issueTokenPair(
  res: Response,
  user: { id: string; email: string; role: string; name: string; schoolId?: string | null; branchId?: string | null },
  req: { ip?: string; headers: Record<string, unknown> },
  options?: { family?: string; replacedBy?: string; audience?: "PLATFORM" | "SCHOOL"; mfaVerified?: boolean }
): Promise<void> {
  // We will generate the access token later after session is resolved

  // Generate refresh token (7d)
  const { token: refreshToken, jti } = generateRefreshToken(user.id);
  const tokenHash = hashToken(refreshToken);

  // Parse expiry for DB storage
  const env = getEnv();
  const expiryMatch = env.REFRESH_TOKEN_EXPIRES_IN.match(/^(\d+)([smhd])$/);
  let expiryMs = 30 * 24 * 60 * 60 * 1000; // default 30d
  if (expiryMatch) {
    const val = parseInt(expiryMatch[1], 10);
    const unit = expiryMatch[2];
    if (unit === "s") expiryMs = val * 1000;
    else if (unit === "m") expiryMs = val * 60 * 1000;
    else if (unit === "h") expiryMs = val * 3600 * 1000;
    else if (unit === "d") expiryMs = val * 86400 * 1000;
  }

  const ipAddress = typeof req.ip === "string" ? req.ip : undefined;
  const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 500) : undefined;
  const deviceFingerprint = typeof req.headers["x-device-fingerprint"] === "string" 
      ? req.headers["x-device-fingerprint"] 
      : crypto.createHash('sha256').update(`${ipAddress || ''}-${userAgent || ''}`).digest('hex');
  const family = options?.family || crypto.randomUUID();

  // Store refresh token hash in DB
  const authDb = getAuthPrisma();
  await authDb.refreshToken.create({
    data: {
      token: tokenHash,
      userId: user.id,
      expiresAt: new Date(Date.now() + expiryMs),
      ipAddress,
      userAgent,
    },
  });

  // Track session and Concurrency Limits
  const absoluteExpiryMs = 90 * 24 * 60 * 60 * 1000; // 90 days
  let sessionId = crypto.randomUUID() as string;

  const existingSession = await authDb.userSession.findFirst({
    where: { userId: user.id, deviceFingerprint, isActive: true, expiresAt: { gt: new Date() } }
  });
  
  if (existingSession) {
    sessionId = existingSession.sessionId;
    await authDb.userSession.update({
      where: { id: existingSession.id },
      data: { lastSeen: new Date(), ipAddress, isActive: true, refreshFamily: family, expiresAt: new Date(Date.now() + absoluteExpiryMs) }
    });
  } else {
    await authDb.userSession.create({
      data: { userId: user.id, sessionId, refreshFamily: family, deviceFingerprint, ipAddress, lastSeen: new Date(), isActive: true, expiresAt: new Date(Date.now() + absoluteExpiryMs) }
    });
  }

  // Enforce Session Concurrency Limits
  let maxSessions = 3; // Default
  if (user.role === "STUDENT") maxSessions = 3;
  else if (user.role === "PARENT" || user.role === "GUARDIAN") maxSessions = 5;
  else if (user.role === "TEACHER") maxSessions = 5;
  else if (["ADMIN", "ERP_ADMIN", "SUPER_ADMIN", "WEBSITE_ADMIN"].includes(user.role)) maxSessions = 10;

  const activeSessions = await authDb.userSession.findMany({
    where: { userId: user.id, isActive: true },
    orderBy: { lastSeen: 'asc' }
  });

  if (activeSessions.length > maxSessions) {
    const sessionsToRevoke = activeSessions.slice(0, activeSessions.length - maxSessions);
    await authDb.userSession.updateMany({
      where: { id: { in: sessionsToRevoke.map(s => s.id) } },
      data: { isActive: false }
    });
  }

  const audience: "PLATFORM" | "SCHOOL" = options?.audience || (user.role === "SUPER_ADMIN" ? "PLATFORM" : "SCHOOL");

  // Generate access token (15m) with real aud claim
  const { token: accessToken, jti: accessJti } = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    schoolId: user.schoolId,
    branchId: user.branchId,
    sid: sessionId,
    aud: audience,
    mfaVerified: options?.mfaVerified === true,
  });

  // Audience-separated cookie architecture: only audience-scoped cookies are issued.
  // Generic access_token and refresh_token cookies are deprecated and not issued.
  if (audience === "PLATFORM") {
    res.cookie("platform_access_token", accessToken, getAccessTokenCookieOptions());
    res.cookie("platform_refresh_token", refreshToken, getRefreshTokenCookieOptions());
  } else {
    res.cookie("school_access_token", accessToken, getAccessTokenCookieOptions());
    res.cookie("school_refresh_token", refreshToken, getRefreshTokenCookieOptions());
  }

  // NOTE: Legacy auth_token and generic access_token cookies are permanently omitted/deleted
}

// ═══════════════════════════════════════════
// POST /api/v1/auth/login
// ═══════════════════════════════════════════

router.post("/login", validate(loginSchema), async (req: AuthRequest, res: Response) => {
  try {
    const { email: loginIdentifier, password, portal } = req.body;
    const authDb = getAuthPrisma();
    const isEmailLogin = loginIdentifier.includes("@");
    const isPhoneLogin = !isEmailLogin && portal === "parent-portal";
    const isEmployeeIdLogin = !isEmailLogin && portal !== "parent-portal";
    const phoneDigits = isPhoneLogin ? loginIdentifier.replace(/\D/g, "") : "";
    const normalizedPhone = phoneDigits.length === 10
      ? phoneDigits
      : phoneDigits.length === 11 && phoneDigits.startsWith("0")
        ? phoneDigits.slice(1)
        : phoneDigits.length === 12 && phoneDigits.startsWith("91")
          ? phoneDigits.slice(2)
          : "";
    const auditIdentifier = isPhoneLogin
      ? `mobile-****${normalizedPhone.slice(-4)}`
      : isEmployeeIdLogin
        ? `emp-${loginIdentifier.trim()}`
        : loginIdentifier;
    const parentInclude = {
      guardian: { include: { students: true } },
      alumni: true,
      permissionGroup: { select: { id: true, name: true, roleKey: true, permissions: true, isSystemRole: true, isActive: true, schoolId: true } },
    };
    let user: any = null;

    if (isPhoneLogin) {
      // Phone sign-in is intentionally limited to the Parent Portal.
      // The exact phone must resolve to one parent account; shared/ambiguous numbers fail closed.
      if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
        res.status(401).json({ success: false, error: "Invalid credentials" });
        return;
      }

      const groupedPhone = `${normalizedPhone.slice(0, 5)} ${normalizedPhone.slice(5)}`;
      const phoneCandidates = [...new Set([
        loginIdentifier.trim(),
        normalizedPhone,
        `0${normalizedPhone}`,
        `91${normalizedPhone}`,
        `+91${normalizedPhone}`,
        `+91 ${normalizedPhone}`,
        `+91-${normalizedPhone}`,
        groupedPhone,
        `+91 ${groupedPhone}`,
        `+91-${normalizedPhone.slice(0, 5)}-${normalizedPhone.slice(5)}`,
      ])];

      // ssvm_auth cannot read users or guardians directly. This lookup is
      // handled by a narrowly scoped SECURITY DEFINER function in authPrisma.
      const userMatches = await authDb.user.findMany({
        where: { role: "PARENT", phone: { in: phoneCandidates }, deletedAt: null },
        include: parentInclude,
      });

      const matchedParents = new Map<string, (typeof userMatches)[number]>();
      for (const match of userMatches) matchedParents.set(match.id, match);
      if (matchedParents.size === 1) {
        user = Array.from(matchedParents.values())[0];
      }
    } else if (isEmployeeIdLogin) {
      const empId = loginIdentifier.trim();
      if (empId.length >= 2) {
        const empMatches = await authDb.user.findMany({
          where: { employeeId: empId, deletedAt: null },
          include: parentInclude,
        });
        if (empMatches.length === 1) {
          user = empMatches[0];
        }
      }
    } else {
      user = await authDb.user.findUnique({
        where: { email: loginIdentifier },
        include: parentInclude,
      });
    }

    if (!user) {
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", req, success: false, failReason: "user_not_found", metadata: { identifier: auditIdentifier } });
      res.status(401).json({ success: false, error: "Invalid credentials" });
      return;
    }
    // Share one lockout counter across a parent's email and mobile sign-in identifiers.
    const lockoutKey = user.email;

    if (portal === "parent-portal" && user.role !== "PARENT") {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({ success: false, error: "This account is not authorised for the Parent App" });
      return;
    }

    if (portal === "erp-admin") {
      const allowedDashboardRole = user.role === "ERP_ADMIN" ||
        (["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER", "CUSTOM_STAFF"].includes(user.role) &&
          Boolean(user.permissionGroupId) &&
          Boolean(user.permissionGroup?.isActive) &&
          user.permissionGroup?.schoolId === user.schoolId);
      if (!allowedDashboardRole) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({ success: false, error: "This account is not assigned to an ERP dashboard role" });
        return;
      }
    }
    if (portal === "staff-app") {
      if (["SUPER_ADMIN", "PARENT", "STUDENT", "ALUMNI"].includes(user.role)) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "WRONG_PORTAL",
          code: "WRONG_PORTAL",
          message: "This account is not authorised for the Staff App",
        });
        return;
      }
      if (
        user.role === "CUSTOM_STAFF" &&
        (!user.permissionGroupId ||
          !user.permissionGroup?.isActive ||
          user.permissionGroup?.schoolId !== user.schoolId)
      ) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({ success: false, error: "This staff account has no active permission group" });
        return;
      }
    }
    if (!user.isActive) {
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: user.id, schoolId: user.schoolId || undefined, req, success: false, failReason: "account_disabled", metadata: { identifier: auditIdentifier } });
      res.status(403).json({ success: false, error: "Account deactivated" });
      return;
    }

    // Validate portal parameter and determine audience (Block M Task 2)
    const platformPortals = ["super-admin", "platform", "saas-frontend"];
    const schoolPortals = ["erp-admin", "staff-app", "teacher-portal", "student-portal", "parent-portal", "payment-portal", "school"];
    let audience: "PLATFORM" | "SCHOOL" = user.role === "SUPER_ADMIN" ? "PLATFORM" : "SCHOOL";

    if (portal) {
      const normalizedPortal = String(portal).trim().toLowerCase();
      if (platformPortals.includes(normalizedPortal)) {
        if (user.role !== "SUPER_ADMIN") {
          wrongPortalDenialsTotal.inc();
          res.status(403).json({
            success: false,
            error: "WRONG_PORTAL",
            code: "WRONG_PORTAL",
            message: "School accounts cannot log into the platform portal",
          });
          return;
        }
        audience = "PLATFORM";
      } else if (schoolPortals.includes(normalizedPortal)) {
        audience = "SCHOOL";
      } else {
        res.status(400).json({
          success: false,
          error: "INVALID_PORTAL",
          code: "INVALID_PORTAL",
          message: `Invalid portal '${portal}'. Expected one of: ${[...platformPortals, ...schoolPortals].join(", ")}`,
        });
        return;
      }
    }

    const priorFailedAttempts = await getFailedLogins(lockoutKey);
    if (priorFailedAttempts >= 5) {
      res.status(429).json({ success: false, error: "Too many failed login attempts. Please try again later." });
      return;
    }

    const valid = await verifyPassword(password, (user as any).passwordHash, { id: user.id, type: "USER" });
    if (!valid) {
      logger.warn({ identifier: auditIdentifier }, "Failed login attempt");
      const attempts = await incrementFailedLogins(lockoutKey);
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: user.id, schoolId: user.schoolId || undefined, req, success: false, failReason: "invalid_credentials", metadata: { identifier: auditIdentifier, attempts } });
      
      if (attempts >= 5) {
        accountLockoutsTotal.inc();
        // Lockout! Notify ERP_ADMIN
        const admin = await authDb.user.findFirst({ where: { schoolId: user.schoolId, role: "ERP_ADMIN", isActive: true } });
        if (admin) {
          await enqueueNotification({
            logId: `lockout-${user.id}-${Date.now()}`,
            channel: "EMAIL",
            to: admin.email,
            subject: "SECURITY ALERT: Account Lockout",
            content: `The account ${auditIdentifier} has been locked out after 5 failed login attempts. IP: ${req.ip}`,
          });
        }
        res.status(429).json({ success: false, error: "Too many failed login attempts. Please try again later." });
        return;
      }
      
      res.status(401).json({ success: false, error: "Invalid credentials" });
      return;
    }

    await resetFailedLogins(lockoutKey);

    // Update lastLogin timestamp
    await authDb.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date() },
    });

    const { passwordHash: _, ...userWithoutPw } = user as any;

    if (user.twoFactorEnabled) {
      // Issue a short-lived pending token just for 2FA validation
      const pendingToken = generate2FAPendingToken(user.id);
      res.json({ 
        success: true, 
        data: { requires2FA: true, pendingToken, message: "Two-Factor Authentication required" } 
      });
      return;
    }

    // Issue access + refresh token pair
    await issueTokenPair(res, user, req, { audience });

    await logAuthEvent(prisma, { eventType: "LOGIN_SUCCESS", userId: user.id, schoolId: user.schoolId || undefined, req, success: true });
    logger.info({ userId: user.id, role: user.role }, "User logged in");
    res.json({ success: true, data: { user: userWithoutPw } });
  } catch (e) {
    logger.error({ err: e }, "Login error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/v1/auth/student/login
// ═══════════════════════════════════════════

router.post("/student/login", async (req: AuthRequest, res: Response) => {
  try {
    const { admissionNo, schoolCode } = req.body;
    const password = req.body.password;

    if (!admissionNo || !password) {
      res.status(400).json({ success: false, error: "Admission number and password required" });
      return;
    }

    const authDb = getAuthPrisma();

    let schoolId: string | undefined = req.body.schoolId;
    if (!schoolId && schoolCode) {
      const school = await authDb.school.findUnique({ where: { code: schoolCode } });
      if (!school) {
        res.status(401).json({ success: false, error: "Invalid school code" });
        return;
      }
      schoolId = school.id;
    }

    const matchingStudents = await authDb.student.findMany({
      where: {
        admissionNo,
        ...(schoolId ? { schoolId } : {}),
      },
      include: { school: true, user: true },
      take: 2,
    });

    if (matchingStudents.length === 0) { 
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", req, success: false, failReason: "user_not_found", metadata: { admissionNo, schoolCode } });
      res.status(401).json({ success: false, error: "Invalid admission number" }); 
      return; 
    }

    if (!schoolId && matchingStudents.length > 1) {
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", req, success: false, failReason: "ambiguous_school", metadata: { admissionNo } });
      res.status(401).json({ success: false, error: "Multiple students found with this admission number across schools. Please specify schoolCode." });
      return;
    }

    const student = matchingStudents[0];

    if (schoolId && student.schoolId !== schoolId) {
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: student.id, schoolId: student.schoolId, req, success: false, failReason: "wrong_school", metadata: { admissionNo, schoolCode } });
      res.status(401).json({ success: false, error: "Student does not belong to specified school" });
      return;
    }

    if (!student.isActive) { 
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: student.id, schoolId: student.schoolId, req, success: false, failReason: "account_disabled", metadata: { admissionNo } });
      res.status(403).json({ success: false, error: "Student account deactivated" }); 
      return; 
    }

    // Student must have an existing linked User record in the same school (never create on the fly)
    if (!student.userId || !student.user || student.user.schoolId !== student.schoolId) {
      logger.warn({ studentId: student.id, admissionNo }, "Student account not linked to an active user");
      res.status(401).json({ success: false, error: "Student account not linked to an active user" });
      return;
    }

    // passwordHash must never be ""
    const hashToVerify = student.password || student.user.passwordHash;
    if (!hashToVerify || hashToVerify === "") { 
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: student.id, schoolId: student.schoolId, req, success: false, failReason: "invalid_credentials", metadata: { admissionNo } });
      res.status(401).json({ success: false, error: "Password not set for this student" }); 
      return; 
    }

    const valid = await verifyPassword(password, hashToVerify, { id: student.id, type: "STUDENT" });
    if (!valid) {
      logger.warn({ admissionNo }, "Failed student login attempt");
      await logAuthEvent(prisma, { eventType: "LOGIN_FAILURE", userId: student.id, schoolId: student.schoolId, req, success: false, failReason: "invalid_credentials", metadata: { admissionNo } });
      res.status(401).json({ success: false, error: "Invalid credentials" });
      return;
    }

    // Issue tokens using standard process
    await issueTokenPair(res, {
      id: student.userId,
      email: student.user.email || student.admissionNo || "",
      role: "STUDENT",
      name: student.name,
      schoolId: student.schoolId,
      studentId: student.id, // Add studentId to payload
    } as any, req);

    const { password: _, ...studentWithoutPw } = student;
    logger.info({ studentId: student.id }, "Student logged in via Payment Portal");
    await logAuthEvent(prisma, { eventType: "LOGIN_SUCCESS", userId: student.id, schoolId: student.schoolId, req, success: true });
    res.json({ success: true, data: { user: { ...studentWithoutPw, role: "STUDENT" } } });
  } catch (e) {
    logger.error({ err: e }, "Student login error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/v1/auth/refresh — Token Rotation
// ═══════════════════════════════════════════

router.post("/refresh", async (req: AuthRequest, res: Response) => {
  try {
    const isPlatform = Boolean(req.cookies?.platform_refresh_token);
    const refreshTokenCookie =
      req.cookies?.platform_refresh_token ||
      req.cookies?.school_refresh_token;

    if (!refreshTokenCookie) {
      res.status(401).json({ success: false, error: "No refresh token provided" });
      return;
    }

    // Verify JWT structure
    const payload = verifyRefreshToken(refreshTokenCookie);
    if (!payload) {
      await logAuthEvent(prisma, { eventType: "TOKEN_REFRESH_FAILURE", req, success: false, failReason: "invalid_jwt" });
      res.status(401).json({ success: false, error: "Invalid refresh token" });
      return;
    }

    // Look up the hashed token in DB
    const tokenHash = hashToken(refreshTokenCookie);
    const authDb = getAuthPrisma();
    const storedToken = await authDb.refreshToken.findUnique({
      where: { token: tokenHash },
      include: { user: { select: { id: true, email: true, name: true, role: true, isActive: true, schoolId: true, branchId: true } } },
    });

    if (!storedToken) {
      await logAuthEvent(prisma, { eventType: "TOKEN_REFRESH_FAILURE", req, success: false, failReason: "token_not_found_in_db" });
      res.status(401).json({ success: false, error: "Invalid refresh token" });
      return;
    }

    // Reuse Attack Detection
    if (storedToken.revokedAt) {
      logger.warn({ userId: payload.userId }, "Refresh token reuse detected — revoking all user tokens");
      await authDb.refreshToken.updateMany({
        where: { userId: storedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      // Also log SystemLog (not securityAuditLog)
      const { logSecurityEvent } = await import("../lib/audit");
      await logSecurityEvent({
        userId: storedToken.userId,
        eventType: "REFRESH_TOKEN_REUSE",
        severity: "CRITICAL",
        ipAddress: typeof req.ip === "string" ? req.ip : undefined,
        metadata: { tokenHash }
      });
      // Invalidate the sessions for this family/user
      await authDb.userSession.updateMany({
        where: { userId: storedToken.userId },
        data: { isActive: false }
      });
      await logAuthEvent(prisma, { eventType: "SUSPICIOUS_REUSE", userId: storedToken.userId, req, success: false, failReason: "family_reuse_detected" });

      res.status(401).json({ success: false, error: "Invalid refresh token — please log in again" });
      return;
    }

    // Check if expired
    if (storedToken.expiresAt < new Date()) {
      await logAuthEvent(prisma, { eventType: "TOKEN_REFRESH_FAILURE", userId: storedToken.userId, req, success: false, failReason: "token_expired" });
      res.status(401).json({ success: false, error: "Refresh token expired — please log in again" });
      return;
    }

    // Check user is still active
    if (!storedToken.user || !(storedToken.user as any).isActive) {
      await logAuthEvent(prisma, { eventType: "TOKEN_REFRESH_FAILURE", userId: storedToken.userId, req, success: false, failReason: "account_disabled" });
      res.status(401).json({ success: false, error: "Account deactivated" });
      return;
    }

    // ─── Token Rotation ───
    // 1. Revoke old refresh token
    const newFamilyTag = `rotated_${crypto.randomUUID()}`;
    await authDb.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    // The refresh cookie name is the audience contract; never re-derive it
    // from the user's role.
    const refreshAudience: "PLATFORM" | "SCHOOL" = isPlatform ? "PLATFORM" : "SCHOOL";
    // 2. Issue new token pair
    await issueTokenPair(res, storedToken.user as any, req, { audience: refreshAudience });

    logger.info({ userId: storedToken.userId }, "Token refreshed");
    await logAuthEvent(prisma, { eventType: "TOKEN_REFRESH", userId: storedToken.userId, req, success: true });
    res.json({ success: true, data: { message: "Token refreshed" } });
  } catch (e) {
    logger.error({ err: e }, "Token refresh error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/v1/auth/logout — Server-Side Revocation
// ═══════════════════════════════════════════

router.post("/logout", async (req: AuthRequest, res: Response) => {
  try {
    const refreshTokenCookies = [
      req.cookies?.platform_refresh_token,
      req.cookies?.school_refresh_token,
    ].filter((value): value is string => typeof value === "string" && value.length > 0);
    const accessTokenCookies = [
      req.cookies?.platform_access_token,
      req.cookies?.school_access_token,
    ].filter((value): value is string => typeof value === "string" && value.length > 0);

    // Revoke every audience's refresh token in DB
    for (const refreshTokenCookie of refreshTokenCookies) {
      const tokenHash = hashToken(refreshTokenCookie);
      await prisma.refreshToken.updateMany({
        where: { token: tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    // Blocklist current access tokens and retrieve Session ID
    const { blocklistAccessToken } = await import("../lib/redis");
    let sid: string | null = null;

    for (const accessTokenCookie of accessTokenCookies) {
      const { verifyAccessToken } = await import("../lib/tokens");
      const payload = verifyAccessToken(accessTokenCookie);
      if (payload && "jti" in payload) {
        await blocklistAccessToken(payload.jti as string);
        if ("sid" in payload) sid = payload.sid as string;
      } else {
        await blocklistAccessToken(hashToken(accessTokenCookie));
      }
    }

    // Deactivate UserSession
    if (sid) {
      await prisma.userSession.updateMany({
        where: { sessionId: sid },
        data: { isActive: false }
      });
    }

    // Clear ALL auth cookies across audiences
    clearAllAuthCookies(res);

    if (accessTokenCookies.length > 0) {
      // Decode user context from token if possible for the log
      const { verifyAccessToken } = await import("../lib/tokens");
      const payload = verifyAccessToken(accessTokenCookies[0]);
      if (payload && typeof payload === 'object' && 'userId' in payload) {
        await logAuthEvent(prisma, { eventType: "LOGOUT", userId: payload.userId as string, req, success: true });
      } else {
        await logAuthEvent(prisma, { eventType: "LOGOUT", req, success: true });
      }
    } else {
      await logAuthEvent(prisma, { eventType: "LOGOUT", req, success: true });
    }

    res.json({ success: true, data: { message: "Logged out successfully" } });
  } catch (e) {
    logger.error({ err: e }, "Logout error");
    // Still clear cookies even on DB error
    clearAllAuthCookies(res);
    res.json({ success: true, data: { message: "Logged out" } });
  }
});

// ═══════════════════════════════════════════
// POST /api/auth/logout/all — Revoke All Sessions
// ═══════════════════════════════════════════

router.post("/logout/all", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await prisma.refreshToken.updateMany({
      where: { userId: req.user!.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await prisma.userSession.updateMany({
      where: { userId: req.user!.id, isActive: true },
      data: { isActive: false }
    });

    clearAllAuthCookies(res);

    logger.info({ userId: req.user!.id, revokedCount: result.count }, "All sessions revoked");
    res.json({ success: true, data: { message: `${result.count} session(s) revoked` } });
  } catch (e) {
    logger.error({ err: e }, "Logout all error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// GET /api/auth/sessions — List Active Sessions
// ═══════════════════════════════════════════

router.get("/sessions", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sessions = await prisma.userSession.findMany({
      where: { userId: req.user!.id, isActive: true },
      select: {
        sessionId: true,
        deviceName: true,
        browser: true,
        os: true,
        ipAddress: true,
        country: true,
        city: true,
        lastSeen: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { lastSeen: "desc" },
    });

    res.json({ success: true, data: sessions });
  } catch (e) {
    logger.error({ err: e }, "List sessions error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// DELETE /api/auth/sessions/:sessionId — Revoke Specific Session
// ═══════════════════════════════════════════

router.delete("/sessions/:sessionId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId } = req.params;

    const result = await prisma.userSession.updateMany({
      where: { sessionId: sessionId as string, userId: req.user!.id, isActive: true },
      data: { isActive: false },
    });

    if (result.count === 0) {
      res.status(404).json({ success: false, error: "Session not found or already inactive" });
      return;
    }

    res.json({ success: true, data: { message: "Session revoked" } });
  } catch (e) {
    logger.error({ err: e }, "Revoke session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/auth/revoke-session — ERP Admin Forced Logout
// ═══════════════════════════════════════════

router.post("/revoke-session", authenticate, requireRole("SUPER_ADMIN", "ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.body;
    if (!userId) {
      res.status(400).json({ success: false, error: "User ID is required" });
      return;
    }

    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    logger.info({ adminId: req.user!.id, targetUserId: userId }, "Admin force-revoked user sessions");
    res.json({ success: true, data: { message: "All sessions revoked for user" } });
  } catch (e) {
    logger.error({ err: e }, "Force revoke session error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/auth/alumni/register (public)
// ═══════════════════════════════════════════

router.post("/alumni/register", alumniRegisterLimiter, verifyTurnstile, spamQualityValidation, async (req: PublicFormRequest, res: Response) => {
  try {
    if (req.spamSuspected) {
      return res.status(201).json({ success: true, message: "Registration successful" });
    }

    const { email, password, name, phone, batch, currentRole, company } = req.body;

    if (!email || !password || !name) {
      res.status(400).json({ success: false, error: "Email, password, and name are required" });
      return;
    }

    const emailLower = email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email: emailLower } });
    if (existing) { res.status(409).json({ success: false, error: "Email already registered" }); return; }

    const hashed = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email: emailLower,
        passwordHash: hashed,
        name,
        role: "ALUMNI",
        phone: phone || null,
        alumni: {
          create: {
            batch: batch || "",
            currentRole: currentRole || null,
            company: company || null,
          }
        }
      },
      include: { alumni: true }
    });

    // Issue token pair
    await issueTokenPair(res, user, req);

    const { passwordHash: _, ...userWithoutPw } = user as any;
    logger.info({ userId: user.id, role: user.role }, "New Alumni registered");
    res.status(201).json({ success: true, data: { user: userWithoutPw } });
  } catch (e) {
    logger.error({ err: e }, "Alumni register error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/auth/register (admin only)
// ═══════════════════════════════════════════

router.post("/register", authenticate, requireRole("ADMIN"), validate(registerSchema), async (req: AuthRequest, res: Response) => {
  try {
    const { email, password, name, role, phone, ...profileData } = req.body;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) { res.status(409).json({ success: false, error: "Email already registered" }); return; }

    const hashed = await hashPassword(password);

    // For STUDENT role, create Student directly with SequenceCounter and password setup token
    if (role === "STUDENT") {
      const schoolId = req.user!.schoolId!;
      let finalAdmissionNo = profileData.admissionNo;
      if (!finalAdmissionNo) {
        const currentYear = new Date().getFullYear();
        const counterKey = `ADMISSION_${currentYear}`;
        const counter = await prisma.sequenceCounter.upsert({
          where: { schoolId_key: { schoolId, key: counterKey } },
          update: { currentValue: { increment: 1 } },
          create: { schoolId, key: counterKey, currentValue: 1 },
        });
        finalAdmissionNo = `ADM-${currentYear}-${String(counter.currentValue).padStart(4, "0")}`;
      }

      const cleanAdNo = finalAdmissionNo.toLowerCase().replace(/[^a-z0-9]/g, "");
      const isFictionalOrEmpty = (e?: string | null) => !e || !e.trim() || e.includes("@student.ssvm");
      let invitationRecipient: string | null = null;
      if (!isFictionalOrEmpty(email)) {
        invitationRecipient = email.trim();
      } else if (!isFictionalOrEmpty(profileData?.guardianEmail)) {
        invitationRecipient = profileData.guardianEmail.trim();
      }

      const studentEmail = !isFictionalOrEmpty(email)
        ? email.trim()
        : `${cleanAdNo}_${schoolId.slice(-6)}@student.ssvm`;
      const unusableSecret = crypto.randomBytes(32).toString("hex");
      const hashedStudentPw = await hashPassword(unusableSecret);

      const user = await prisma.user.create({
        data: {
          schoolId,
          email: studentEmail,
          name,
          passwordHash: hashedStudentPw,
          role: "STUDENT",
          mustChangePassword: true,
          phone: phone || null,
          isActive: true,
        },
      });

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      // passwordSetupToken requires tenant transaction for RLS
      await runWithTenantDatabaseTransaction(schoolId, async (tx: any) => {
        await tx.passwordSetupToken.create({
          data: {
            schoolId,
            userId: user.id,
            tokenHash,
            expiresAt,
            createdBy: req.user!.id,
          },
        });
      });

      const setupLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/set-password?token=${rawToken}`;

      const student = await prisma.student.create({
        data: {
          schoolId,
          userId: user.id,
          name,
          rollNo: profileData.rollNo || "",
          admissionNo: finalAdmissionNo,
          password: hashedStudentPw,
          sectionId: profileData.sectionId || null,
        },
        select: {
          id: true,
          schoolId: true,
          name: true,
          rollNo: true,
          admissionNo: true,
          sectionId: true,
          userId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (invitationRecipient) {
        try {
          await mailService.sendPasswordSetupEmail(invitationRecipient, setupLink);
        } catch (mailErr) {
          logger.warn({ mailErr, recipient: invitationRecipient }, "Failed to send student password setup email");
        }
      }

      logger.info({ studentId: student.id, createdBy: req.user!.id }, "Student registered directly");
      res.status(201).json({ success: true, data: student });
      return;
    }

    const user = await prisma.user.create({
      data: {
        email, passwordHash: hashed, name, role, phone: phone || null,
        schoolId: req.user!.schoolId || undefined,
        ...(role === "PARENT" && req.user!.schoolId ? { guardian: { create: { schoolId: req.user!.schoolId!, primaryName: profileData.primaryName || name, primaryPhone: profileData.primaryPhone || phone || "0000000000" } } } : {}),
        ...(role === "ALUMNI" ? { alumni: { create: { batch: profileData.batch || "", currentRole: profileData.currentRole || null, company: profileData.company || null, achievement: profileData.achievement || null } } } : {}),
      },
      include: { alumni: true },
    });
    const { passwordHash: _, ...safe } = user as any;
    logger.info({ userId: user.id, role: user.role, createdBy: req.user!.id }, "User registered");
    res.status(201).json({ success: true, data: safe });
  } catch (e) {
    logger.error({ err: e }, "Register error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// GET /api/auth/me
// ═══════════════════════════════════════════

router.get("/me", authenticate, injectCsrfToken, async (req: AuthRequest, res: Response) => {
  try {
    const authDb = getAuthPrisma();
    if (req.user!.role === "STUDENT") {
      const student = await authDb.student.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true, admissionNo: true, name: true,
          isActive: true, createdAt: true,
          schoolId: true
        }
      });
      if (!student) { res.status(404).json({ success: false, error: "Student not found" }); return; }
      res.json({ success: true, data: { ...student, role: "STUDENT" } });
      return;
    }

    const user = await authDb.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true, email: true, name: true, role: true, phone: true,
        avatar: true, isActive: true, lastLogin: true, createdAt: true, mustChangePassword: true,
        permissionGroupId: true,
        permissionGroup: { select: { id: true, name: true, roleKey: true, permissions: true, isSystemRole: true, isActive: true } },
        guardian: { include: { students: true } },
        alumni: true,
      },
    });
    if (!user) { res.status(404).json({ success: false, error: "User not found" }); return; }
    let schoolName: string | null = null;
    let employeeId: string | null = null;
    const resolvedSchoolId = req.user!.schoolId || null;
    if (resolvedSchoolId) {
      const ctx = await runWithTenantDatabaseTransaction(resolvedSchoolId, async (tx) => {
        const [sch, u] = await Promise.all([
          tx.school.findUnique({ where: { id: resolvedSchoolId }, select: { name: true } }),
          tx.user.findUnique({ where: { id: req.user!.id }, select: { employeeId: true } }),
        ]);
        return { schoolName: sch?.name ?? null, employeeId: u?.employeeId ?? null };
      });
      schoolName = ctx.schoolName;
      employeeId = ctx.employeeId;
    }
    res.json({ success: true, data: { ...user, schoolId: resolvedSchoolId, schoolName, employeeId } });
  } catch (e) {
    logger.error({ err: e }, "Me error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// GET /api/auth/events — Audit Log
// ═══════════════════════════════════════════

router.get("/events", authenticate, requireRole("SUPER_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const { userId, schoolId, eventType, from, to, page = "1", limit = "50" } = req.query;

    const where: any = {};
    if (userId) where.userId = String(userId);
    if (schoolId) where.schoolId = String(schoolId);
    if (eventType) where.eventType = String(eventType);
    
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(String(from));
      if (to) where.createdAt.lte = new Date(String(to));
    }

    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);

    const [events, total] = await Promise.all([
      prisma.auth_events.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
      }),
      prisma.auth_events.count({ where }),
    ]);

    res.json({
      success: true,
      data: events,
      pagination: {
        page: Number(page),
        limit: take,
        total,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (e) {
    logger.error({ err: e }, "Fetch auth events error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// ═══════════════════════════════════════════
// POST /api/auth/change-password — Force Password Change
// ═══════════════════════════════════════════

router.post("/change-password", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      res.status(400).json({ success: false, error: "Current and new passwords are required" });
      return;
    }

    // Validate new password strength (min 8 chars, 1 uppercase, 1 number, 1 special)
    const passwordRegex = /^(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      res.status(400).json({ 
        success: false, 
        error: "Password must be at least 8 characters with 1 uppercase, 1 number, and 1 special character" 
      });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      res.status(404).json({ success: false, error: "User not found" });
      return;
    }

    const validCurrent = await verifyPassword(currentPassword, user.passwordHash, { id: user.id, type: "USER" });
    if (!validCurrent) {
      res.status(401).json({ success: false, error: "Current password is incorrect" });
      return;
    }

    const hashedNew = await hashPassword(newPassword);

    // Update password and clear mustChangePassword flag
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashedNew,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, isRevoked: false },
      data: { revokedAt: new Date(), isRevoked: true },
    });
    await prisma.userSession.updateMany({
      where: { userId: user.id, isActive: true },
      data: { isActive: false },
    });

    // Invalidate current session's JTI in Redis (force re-login)
    const accessTokenCookies = [
      req.cookies?.platform_access_token,
      req.cookies?.school_access_token,
    ].filter((value): value is string => typeof value === "string" && value.length > 0);
    for (const accessTokenCookie of accessTokenCookies) {
      const { verifyAccessToken } = await import("../lib/tokens");
      const payload = verifyAccessToken(accessTokenCookie);
      if (payload && "jti" in payload) {
        const { blocklistAccessToken } = await import("../lib/redis");
        await blocklistAccessToken(payload.jti as string);
      }
    }

    // Clear cookies across audiences
    clearAllAuthCookies(res);

    logger.info({ userId: user.id }, "Password changed successfully");
    await logAuthEvent(prisma, { eventType: "PASSWORD_RESET_SUCCESS", userId: user.id, req, success: true });

    res.json({ success: true, data: { message: "Password changed successfully. Please log in again." } });
  } catch (e) {
    logger.error({ err: e }, "Change password error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/auth/forgot-password - Neutral password recovery request
router.post("/forgot-password", async (req: any, res: Response) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    // Neutral response regardless of account existence.
    if (!email) {
      res.json({ success: true, message: "If an account exists, a password setup link has been sent." });
      return;
    }

    const authDb = getAuthPrisma();
    const user = await authDb.user.findUnique({ where: { email } });
    if (user && user.schoolId && user.isActive && !requiresAdminAssistedPasswordReset(user.role, user.permissionGroupId)) {
      const schoolId = user.schoolId;
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await runWithTenantDatabaseTransaction(schoolId, async (tx: any) => {
        await tx.passwordSetupToken.updateMany({
          where: { userId: user.id, usedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.passwordSetupToken.create({
          data: { schoolId, userId: user.id, tokenHash, expiresAt, createdBy: "SELF_SERVICE" },
        });
        await tx.user.update({ where: { id: user.id }, data: { mustChangePassword: true, passwordChangedAt: new Date() } });
        await tx.userSession.updateMany({ where: { userId: user.id, isActive: true }, data: { isActive: false } });
        await tx.refreshToken.updateMany({ where: { userId: user.id, isRevoked: false }, data: { revokedAt: new Date(), isRevoked: true } });
      });

      const link = `${process.env.FRONTEND_URL || "http://localhost:3000"}/set-password?token=${rawToken}`;
      await mailService.sendPasswordSetupEmail(user.email, link);
    }

    res.json({ success: true, message: "If an account exists, a password setup link has been sent." });
  } catch (e) {
    logger.error({ err: e }, "Forgot password error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// POST /api/v1/auth/set-password - Public endpoint to consume a password setup token
router.post("/set-password", async (req: any, res: Response) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) {
      return res.status(400).json({ success: false, error: "token and password are required" });
    }
    const passwordPolicy = /^(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (typeof password !== "string" || !passwordPolicy.test(password)) {
      return res.status(400).json({ success: false, error: "Password must be at least 8 characters with one uppercase letter, one number and one special character" });
    }

    const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");

    // Cross-tenant lookup via SECURITY DEFINER helper (bypasses RLS).
    const rows = await prisma.$queryRawUnsafe<Array<{ auth_find_password_setup_token: any }>>(
      `SELECT auth_find_password_setup_token($1) AS auth_find_password_setup_token`,
      tokenHash
    );
    const record = rows[0]?.auth_find_password_setup_token;
    if (!record) {
      return res.status(400).json({ success: false, error: "Invalid token" });
    }
    if (record.revokedAt) {
      return res.status(400).json({ success: false, error: "Token revoked" });
    }
    if (record.usedAt) {
      return res.status(400).json({ success: false, error: "Token already used" });
    }
    const expiresAt = new Date(record.expiresAt.endsWith('Z') ? record.expiresAt : record.expiresAt + 'Z');
    if (expiresAt < new Date()) {
      return res.status(400).json({ success: false, error: "Token expired" });
    }

    const schoolId = record.schoolId;
    const userId = record.userId;

    await runWithTenantDatabaseTransaction(schoolId, async () => {
      const user = await prisma.user.findUnique({ where: { id: userId, schoolId } });
      if (!user) {
        throw new Error("INVALID_TOKEN");
      }
      const hashed = await hashPassword(password);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: hashed, mustChangePassword: false, passwordChangedAt: new Date() },
      });
      await prisma.passwordSetupToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
      await prisma.refreshToken.updateMany({ where: { userId: user.id, isRevoked: false }, data: { revokedAt: new Date(), isRevoked: true } });
      await prisma.userSession.updateMany({ where: { userId: user.id, isActive: true }, data: { isActive: false } });
    }).catch((e: any) => {
      if (e?.message === "INVALID_TOKEN") {
        res.status(400).json({ success: false, error: "Invalid token" });
      } else {
        throw e;
      }
    });

    if (res.headersSent) return;
    res.json({ success: true, message: "Password set successfully" });
  } catch (e) {
    logger.error({ err: e }, "Set password error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

export default router;
