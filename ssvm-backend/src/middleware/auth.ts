import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import * as argon2 from "argon2";
import prisma, { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { verifyAccessToken, isTokenExpiredError, AccessTokenPayload } from "../lib/tokens";
import { jwtVerificationTotal, wrongPortalDenialsTotal } from "./metrics";
import { setAuthenticatedSchoolContext } from "./school-context.middleware";
import { getAuthPrisma } from "../lib/authPrisma";
import { SupportSessionService } from "../services/support-session.service";
import { canUseAssignedRole, hasStaffRequestPermission, permissionForRequest } from "../lib/role-permissions";
import { ModuleRegistryService } from "../services/module-registry.service";

// ═══════════════════════════════════════════
// Types
// ═══════════════════════════════════════════

export interface AuthRequest extends Request {
  user?: {
    id: string;
    userId?: string;
    studentId?: string;
    email: string;
    name: string;
    role: string;
    isActive: boolean;
    avatar: string | null;
    phone: string | null;
    schoolId: string | null;
    branchId: string | null;
    permissionGroupId?: string | null;
    permissionGroup?: { id: string; name: string; permissions: string[]; isActive: boolean; schoolId: string | null } | null;
    aud?: "PLATFORM" | "SCHOOL";
    mfaVerified?: boolean;
    impersonated?: boolean;
    originalUserId?: string;
  };
}

// Re-export TokenPayload for backward compat
export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  schoolId?: string;
  aud?: "PLATFORM" | "SCHOOL";
}

// ═══════════════════════════════════════════
// Password Helpers
// ═══════════════════════════════════════════

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536, // 64 MB
    timeCost: 3,
    parallelism: 4
  });
}

export async function verifyPassword(password: string, hashed: string, userMeta?: { id: string; type: "USER" | "STUDENT" }): Promise<boolean> {
  let isValid: boolean;
  let needsRehash: boolean;

  // Detect legacy bcrypt hash
  if (hashed.startsWith("$2a$") || hashed.startsWith("$2b$") || hashed.startsWith("$2y$")) {
    isValid = await bcrypt.compare(password, hashed);
    needsRehash = true;
  } else {
    // Argon2 verification
    isValid = await argon2.verify(hashed, password);
    needsRehash = argon2.needsRehash(hashed);
  }

  // Graceful upgrade on successful login
  if (isValid && needsRehash && userMeta) {
    const newHash = await hashPassword(password);
    try {
      const authDb = getAuthPrisma();
      if (userMeta.type === "USER") {
        await authDb.user.update({ where: { id: userMeta.id }, data: { passwordHash: newHash } });
      } else if (userMeta.type === "STUDENT") {
        await authDb.student.update({ where: { id: userMeta.id }, data: { password: newHash } });
      }
      logger.info({ userId: userMeta.id, type: userMeta.type }, "Upgraded password hash to Argon2id");
    } catch (err) {
      logger.warn({ err, userId: userMeta.id }, "Failed to upgrade password hash");
    }
  }

  return isValid;
}

// ═══════════════════════════════════════════
// Legacy JWT helpers (kept for backward compat)
// ═══════════════════════════════════════════

import jwt from "jsonwebtoken";
import { getEnv } from "../config/env";

export function signToken(payload: TokenPayload): string {
  const env = getEnv();
  // Issuance-time default for legacy/test callers. Authentication itself never
  // falls back to the user's role: the signed aud claim is authoritative.
  const aud = payload.aud || (payload.role === "SUPER_ADMIN" ? "PLATFORM" : "SCHOOL");
  return jwt.sign({ ...payload, aud }, env.ACCESS_TOKEN_PRIVATE_KEY, { algorithm: "RS256", expiresIn: env.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions["expiresIn"] });
}

export function verifyToken(token: string): TokenPayload | null {
  const env = getEnv();
  try {
    const payload = jwt.verify(token, env.ACCESS_TOKEN_PUBLIC_KEY, { algorithms: ["RS256"] }) as TokenPayload;
    jwtVerificationTotal.labels({ algorithm: "RS256" }).inc();
    return payload;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError && env.ACCESS_TOKEN_SECRET) {
      try {
        const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET, { algorithms: ["HS256"] }) as TokenPayload;
        jwtVerificationTotal.labels({ algorithm: "HS256" }).inc();
        return payload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

// ═══════════════════════════════════════════
// Auth Middleware (Dual-Token Support)
// ═══════════════════════════════════════════

/**
 * Normalize a request path for audience classification. Express exposes the full
 * path in originalUrl; strip the query string and hash before matching.
 */
function normalizeRequestPath(path: string): string {
  return path.split("?")[0].split("#")[0];
}

/**
 * Platform-owned API surfaces. Everything else is a school-audience route.
 * Path ownership is a server-side contract, never derived from a client header.
 *
 * Note: `/schools` collection endpoints and per-school platform management
 * endpoints are platform-owned even though they live under the `/schools`
 * mount. The school-audience `/schools/me/*` and `/schools/:id/onboarding`
 * endpoints are handled separately.
 */
function isPlatformAudiencePath(path: string): boolean {
  const normalized = normalizeRequestPath(path);
  if (/\/platform(\/|$)|\/saas(\/|$)|\/super-admin(\/|$)/.test(normalized)) {
    return true;
  }
  if (/\/admin\/(audit|backups|queues|billing)(\/|$)/.test(normalized)) {
    return true;
  }
  if (/\/schools\/me(\/|$)/.test(normalized)) {
    return false;
  }
  if (/\/schools\/?$/.test(normalized)) {
    return true;
  }
  if (/\/schools\/[^/]+\/?$/.test(normalized)) {
    return true;
  }
  if (/\/schools\/[^/]+\/(modules|setup|stats)(\/|$)/.test(normalized)) {
    return true;
  }
  return false;
}

/**
 * Endpoints intentionally served to both audiences. Route-level authorization
 * (requireRole / tenant checks) still applies after authentication.
 */
function isDualAudiencePath(path: string): boolean {
  const normalized = normalizeRequestPath(path);
  return (
    /\/auth\/me(\/|$)/.test(normalized) ||
    /\/shfi(\/|$)/.test(normalized) ||
    /\/search(\/|$)/.test(normalized) ||
    /\/sessions(\/|$)/.test(normalized) ||
    /\/admin\/governance-workflows(\/|$)/.test(normalized) ||
    /\/finance\/governance(\/|$)/.test(normalized) ||
    /\/schools\/[^/]+\/onboarding(\/|$)/.test(normalized)
  );
}

/**
 * Primary authentication middleware (Audience-Separated Cookie Architecture).
 * Reads:
 *   - On PLATFORM routes: "platform_access_token" cookie
 *   - On SCHOOL routes: "school_access_token" cookie
 *   - Authorization: Bearer header (any route, verified against aud claim)
 *
 * If a caller attempts to use only the opposite portal's cookie, rejects with 403 WRONG_PORTAL
 * and increments ssvm_wrong_portal_denials_total.
 * Legacy "auth_token" cookie is permanently deleted.
 */
export async function authenticate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const portalHeader = req.headers["x-portal"] ? String(req.headers["x-portal"]).toLowerCase() : undefined;
  const referer = req.headers.referer || req.headers.origin || "";

  const requestPath = req.originalUrl || req.baseUrl || "";
  const isPlatformRoute = isPlatformAudiencePath(requestPath);
  const isDualAudienceRoute = isDualAudiencePath(requestPath);

  const expectedAudience: "PLATFORM" | "SCHOOL" = isPlatformRoute ? "PLATFORM" : "SCHOOL";

  // Auth middleware reads only the cookie of the route's audience. The dual-audience
  // /auth/me endpoint may use the portal hint to choose which cookie to read.
  let cookieAudience: "PLATFORM" | "SCHOOL" | undefined;
  if (isDualAudienceRoute) {
    const portalPrefersPlatform =
      portalHeader === "super-admin" ||
      portalHeader === "platform" ||
      referer.includes(":3001") ||
      referer.includes("super-admin");
    if (portalPrefersPlatform) {
      cookieAudience = "PLATFORM";
    } else if (req.cookies?.school_access_token) {
      cookieAudience = "SCHOOL";
    } else if (req.cookies?.platform_access_token) {
      cookieAudience = "PLATFORM";
    }
  } else {
    cookieAudience = expectedAudience;
  }

  const audienceCookie =
    cookieAudience === "PLATFORM"
      ? req.cookies?.platform_access_token
      : cookieAudience === "SCHOOL"
        ? req.cookies?.school_access_token
        : undefined;

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : undefined;

  const token: string | undefined = audienceCookie || bearerToken;

  if (!token) {
    // Cross-cookie check: did caller provide ONLY the opposite portal's cookie?
    const crossCookie = isPlatformRoute
      ? req.cookies?.school_access_token
      : req.cookies?.platform_access_token;

    if (crossCookie && !isDualAudienceRoute) {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: "WRONG_PORTAL",
        code: "WRONG_PORTAL",
        message: `Forbidden — cross-portal cookie mismatch. Route requires ${expectedAudience} credentials.`,
      });
      return;
    }

    // Legacy generic access_token cookies are intentionally not accepted.
    res.status(401).json({ success: false, error: "Unauthorized — please log in" });
    return;
  }

  // Try new access token verification first
  let payload: AccessTokenPayload | TokenPayload | null = verifyAccessToken(token);

  // Fallback to legacy JWT verification for backward compat
  if (!payload) {
    payload = verifyToken(token);
  }

  if (!payload) {
    // Check if it's specifically an expiration error (not malformed)
    if (isTokenExpiredError(token)) {
      res.setHeader("X-Token-Expired", "true");
      res.status(401).json({ success: false, error: "Token expired", code: "TOKEN_EXPIRED" });
    } else {
      res.status(401).json({ success: false, error: "Invalid or expired token" });
    }
    return;
  }

  try {
    const { isTokenBlocklisted } = await import("../lib/redis");

    // Use jti if available (new tokens), fallback to full token hash for legacy
    let blocklistKey: string;
    if ("jti" in payload && payload.jti) {
      blocklistKey = payload.jti as string;
    } else {
      const { hashToken } = await import("../lib/tokens");
      blocklistKey = hashToken(token);
    }

    if (await isTokenBlocklisted(blocklistKey)) {
      res.status(401).json({ success: false, error: "Token has been revoked" });
      return;
    }

    const userId = (payload as any).userId || (payload as any).id || (payload as any).sub;
    const authDb = getAuthPrisma();

    let user: AuthRequest["user"] | null = null;

    if (payload.role === "STUDENT") {
      const student = await authDb.student.findUnique({
        where: { userId: userId },
        select: {
          id: true, admissionNo: true, name: true,
          isActive: true, schoolId: true
        }
      });
      if (student) {
        user = {
          id: student.id,
          userId: userId,
          studentId: student.id,
          email: student.admissionNo || "",
          name: student.name,
          role: "STUDENT",
          isActive: student.isActive,
          schoolId: student.schoolId,
          avatar: null,
          phone: null,
          branchId: null
        };
      }
    } else {
      user = await authDb.user.findUnique({
        where: { id: userId },
        select: {
          id: true, email: true, name: true, role: true,
          isActive: true, avatar: true, phone: true,
          schoolId: true, branchId: true,
          permissionGroupId: true,
          permissionGroup: { select: { id: true, name: true, permissions: true, isActive: true, schoolId: true } },
        },
      });
    }

    if (!user || !user.isActive) {
      res.status(401).json({ success: false, error: "Account not found or deactivated" });
      return;
    }

    // Assigned staff permissions are bound to a server-side session. A password
    // reset deactivates every session; a later login must create a fresh sid.
    if (user.permissionGroupId && !("impersonated" in payload && payload.impersonated === true)) {
      const sessionId = "sid" in payload && typeof payload.sid === "string" ? payload.sid : null;
      if (!sessionId) {
        res.status(401).json({ success: false, error: "Staff session is invalid. Please sign in again.", code: "SESSION_REVOKED" });
        return;
      }
      const activeSession = user.schoolId
        ? await runWithTenantDatabaseTransaction(user.schoolId, async (tx) =>
          tx.userSession.findUnique({
            where: { sessionId },
            select: { userId: true, isActive: true, expiresAt: true },
          }),
        )
        : await authDb.userSession.findUnique({
          where: { sessionId },
          select: { userId: true, isActive: true, expiresAt: true },
        });
      if (!activeSession || activeSession.userId !== userId || !activeSession.isActive || activeSession.expiresAt <= new Date()) {
        res.status(401).json({ success: false, error: "Staff session has been revoked. Please sign in again.", code: "SESSION_REVOKED" });
        return;
      }
    }

    // Phase 2C: Enforce mustChangePassword
    const userWithPasswordPolicy = await authDb.user.findUnique({
      where: { id: userId },
      select: { mustChangePassword: true }
    });

    if (payload.schoolId && payload.schoolId !== user.schoolId && user.role !== "SUPER_ADMIN") {
      res.status(403).json({ success: false, error: "Token schoolId mismatch. Invalid token." });
      return;
    }

    if (!payload.schoolId && user.schoolId && user.role !== "SUPER_ADMIN") {
      res.status(401).json({ success: false, error: "Token missing schoolId. Invalid token." });
      return;
    }

    if (userWithPasswordPolicy?.mustChangePassword && req.path !== '/change-password' && req.path !== '/me' && !req.path.includes('/logout')) {
      res.status(403).json({
        success: false,
        error: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before continuing.'
      });
      return;
    }

    const audClaim = ("aud" in payload ? payload.aud : undefined) as "PLATFORM" | "SCHOOL" | undefined;
    const mfaVerifiedClaim = "mfaVerified" in payload ? (payload as AccessTokenPayload).mfaVerified : undefined;

    if (payload.role === "SUPPORT_READONLY") {
      const supportPayload = payload as AccessTokenPayload;
      const safeMethods = ["GET", "HEAD", "OPTIONS"];
      const supportSession = supportPayload.sid
        ? await SupportSessionService.getSession(supportPayload.sid)
        : null;

      // A support token is a distinct, school-scoped principal. Never rebuild it
      // with the database user's SUPER_ADMIN role. Until shared durable storage is
      // available, absence of the issuing process's live session fails closed.
      if (
        isPlatformRoute ||
        user.role !== "SUPER_ADMIN" ||
        audClaim !== "SCHOOL" ||
        !supportPayload.sid ||
        !supportPayload.jti ||
        !supportPayload.schoolId ||
        !supportSession ||
        supportSession.status !== "ACTIVE" ||
        supportSession.expiresAt.getTime() <= Date.now() ||
        supportSession.superAdminId !== user.id ||
        supportSession.schoolId !== supportPayload.schoolId ||
        supportSession.jti !== supportPayload.jti
      ) {
        res.status(401).json({
          success: false,
          error: "Support session is invalid, expired, revoked, or unavailable",
          code: "SUPPORT_SESSION_INVALID",
        });
        return;
      }

      req.user = {
        ...user,
        role: "SUPPORT_READONLY",
        schoolId: supportSession.schoolId,
        aud: "SCHOOL",
        mfaVerified: mfaVerifiedClaim,
        impersonated: true,
        originalUserId: user.id,
      };

      // Read-only is enforced centrally, even for routes that lack a role guard.
      if (!safeMethods.includes(req.method.toUpperCase())) {
        res.status(403).json({
          success: false,
          error: "Support sessions are read-only",
          code: "SUPPORT_READ_ONLY",
        });
        return;
      }
    } else if ('impersonated' in payload && payload.impersonated) {
      req.user = {
        ...user,
        aud: audClaim,
        mfaVerified: mfaVerifiedClaim,
        impersonated: true,
        originalUserId: payload.originalUserId
      };
    } else {
      req.user = {
        ...user,
        aud: audClaim,
        mfaVerified: mfaVerifiedClaim,
      };
    }

    // Every request made by an assigned staff role is checked against the
    // current role definition. Unknown endpoints fail closed.
    if (req.user?.role === "CUSTOM_STAFF" && !req.user.permissionGroupId) {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: "Forbidden — custom staff account requires an active permission group",
        code: "ROLE_PERMISSION_DENIED",
      });
      return;
    }
    if (req.user?.permissionGroupId) {
      const group = req.user.permissionGroup;
      const path = req.originalUrl || req.path;
      const normalizedPath = path.split("?")[0].toLowerCase();
      const authLifecyclePath = [
        "/api/v1/auth/me", "/api/v1/auth/logout", "/api/v1/auth/refresh",
        "/api/v1/auth/change-password", "/api/v1/auth/forgot-password", "/api/v1/auth/set-password",
      ].includes(normalizedPath);
      const twoFactorLifecyclePath = normalizedPath === "/api/v1/2fa/validate" || normalizedPath === "/api/v1/2fa/verify";
      const schoolModuleEntitlementPath = normalizedPath === "/api/v1/schools/me/modules";
      const isAllowedLifecycle = authLifecyclePath || twoFactorLifecyclePath || schoolModuleEntitlementPath;
      const requiresPermission = permissionForRequest(path, req.method) !== null;
      if (!group || !group.isActive || group.schoolId !== req.user.schoolId ||
        (!isAllowedLifecycle && (!requiresPermission || !hasStaffRequestPermission(group.permissions, path, req.method)))) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({ success: false, error: "Forbidden — assigned role does not permit this action", code: "ROLE_PERMISSION_DENIED" });
        return;
      }
    }
    // The validated "aud" claim must match the route's audience. There is no
    // role-based fallback: a platform principal is not a school principal.
    if (isDualAudienceRoute) {
      if (req.user?.aud !== "PLATFORM" && req.user?.aud !== "SCHOOL") {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "WRONG_PORTAL",
          code: "WRONG_PORTAL",
          message: "Forbidden — token has no valid audience claim",
        });
        return;
      }
      if (cookieAudience && req.user.aud !== cookieAudience) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "WRONG_PORTAL",
          code: "WRONG_PORTAL",
          message: `Forbidden — invalid audience. Expected ${cookieAudience} credentials`,
        });
        return;
      }
      if (portalHeader === "erp-admin" && req.user.aud !== "SCHOOL") {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "WRONG_PORTAL",
          code: "WRONG_PORTAL",
          message: "Forbidden — invalid audience. Expected SCHOOL credentials",
        });
        return;
      }
      if ((portalHeader === "super-admin" || portalHeader === "platform") && req.user.aud !== "PLATFORM") {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "WRONG_PORTAL",
          code: "WRONG_PORTAL",
          message: "Forbidden — invalid audience. Expected PLATFORM credentials",
        });
        return;
      }
    } else if (req.user?.aud !== expectedAudience) {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: "WRONG_PORTAL",
        code: "WRONG_PORTAL",
        message: `Forbidden — invalid audience. Expected ${expectedAudience} credentials`,
      });
      return;
    }

    setAuthenticatedSchoolContext({
      id: req.user!.id,
      schoolId: req.user!.schoolId,
      role: req.user!.role,
      impersonated: req.user?.impersonated,
      originalUserId: req.user?.originalUserId,
    });

    // Central fail-closed gate for authenticated school API requests, including deep links.
    const requiredModule = ModuleRegistryService.getModuleForRoute(req.originalUrl || req.path);
    if (requiredModule && req.user?.schoolId) {
      const enabled = await ModuleRegistryService.isModuleEnabled(req.user.schoolId, requiredModule);
      if (!enabled) {
        wrongPortalDenialsTotal.inc();
        res.status(403).json({
          success: false,
          error: "Module Disabled",
          code: "MODULE_DISABLED",
          module: requiredModule,
          message: `The ${requiredModule} module is disabled for this school. Contact your platform administrator.`,
        });
        return;
      }
    }

    next();
  } catch (err) {
    logger.error({ err }, "Auth middleware DB error");
    res.status(500).json({ success: false, error: "Auth check failed" });
  }
}

// ═══════════════════════════════════════════
// Role Guards
// ═══════════════════════════════════════════

export function requireRole(...roles: string[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Not authenticated" });
      return;
    }

    // Support principals may satisfy school-role guards only for safe reads.
    // They never receive SUPER_ADMIN role semantics or write access.
    const supportReadOnlyAllowed =
      req.user.role === "SUPPORT_READONLY" &&
      ["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase()) &&
      roles.some((role) => role !== "SUPER_ADMIN" && role !== "SUPPORT_READONLY");

    // An assigned custom staff role takes precedence over legacy enum grants.
    // Direct-role-only guards are intentionally not unlockable by a permission group.
    if (req.user.permissionGroupId) {
      const group = req.user.permissionGroup;
      if (
        group &&
        group.isActive &&
        (!group.schoolId || group.schoolId === req.user.schoolId) &&
        canUseAssignedRole(group.permissions, roles, req.user.role, req.originalUrl || req.path, req.method)
      ) {
        next();
        return;
      }
      wrongPortalDenialsTotal.inc();
      res.status(403).json({ success: false, error: "Forbidden — assigned role does not permit this action", code: "ROLE_PERMISSION_DENIED" });
      return;
    }

    // Direct role match or SUPER_ADMIN platform override for legacy accounts.
    if (supportReadOnlyAllowed || req.user.role === "SUPER_ADMIN" || roles.includes(req.user.role)) {
      next();
      return;
    }

    wrongPortalDenialsTotal.inc();
    res.status(403).json({ success: false, error: "Forbidden — insufficient permissions" });
  };
}

export function requireSuperAdmin() {
  return requireRole("SUPER_ADMIN");
}

export function requireAudience(requiredAudience: "PLATFORM" | "SCHOOL") {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Not authenticated" });
      return;
    }
    const tokenAud = req.user.aud;
    if (tokenAud !== requiredAudience) {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: "WRONG_PORTAL",
        code: "WRONG_PORTAL",
        message: `Forbidden — invalid audience. Expected ${requiredAudience}`,
      });
      return;
    }
    next();
  };
}

export function requireAdmin() {
  return requireRole("ERP_ADMIN");
}

// Direct role guard: does NOT honor JIT delegation. Use for sensitive
// operations (user management, finance reversal) that must not be unlocked
// by a delegation grant.
export function requireDirectRole(...roles: string[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Not authenticated" });
      return;
    }
    if (roles.includes(req.user.role)) {
      next();
      return;
    }
    wrongPortalDenialsTotal.inc();
    res.status(403).json({ success: false, error: "Forbidden — insufficient permissions" });
  };
}

export function requireTeacherOrAdmin() {
  return requireRole("ERP_ADMIN", "TEACHER");
}

export function requireFinanceAdmin() {
  return requireRole("ERP_ADMIN", "ACCOUNTANT");
}

export function requireContentAdmin() {
  return requireRole("ERP_ADMIN", "WEBSITE_ADMIN");
}

export function requireHRAdmin() {
  return requireRole("ERP_ADMIN", "HR", "ACCOUNTANT");
}

export function requireAcademicAdmin() {
  return requireRole("ERP_ADMIN");
}

export function requireOperationsAdmin(...roles: string[]) {
  return requireRole("ERP_ADMIN", ...roles);
}

export function requireLibraryAdmin() {
  return requireRole("ERP_ADMIN", "LIBRARIAN");
}

export function requireAdmissionsAdmin() {
  return requireRole("ERP_ADMIN", "RECEPTIONIST");
}

export function requireCommunicationsAdmin() {
  return requireRole("ERP_ADMIN", "RECEPTIONIST", "HR");
}

// ═══════════════════════════════════════════
// School Scope Guard
// ═══════════════════════════════════════════

export function requireSchoolAccess() {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Not authenticated" });
      return;
    }
    if (req.user.role === "SUPER_ADMIN") {
      next();
      return;
    }
    if (!req.user.schoolId) {
      res.status(403).json({ success: false, error: "No school assigned to your account" });
      return;
    }
    const requestedSchoolId = req.params.schoolId || req.query.schoolId || req.body?.schoolId;
    if (requestedSchoolId && requestedSchoolId !== req.user.schoolId) {
      res.status(403).json({ success: false, error: "You can only access your own school's data" });
      return;
    }
    next();
  };
}

// ═══════════════════════════════════════════
// Optional Auth
// ═══════════════════════════════════════════

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const requestPath = req.originalUrl || req.baseUrl || "";
  const isPlatformRoute = isPlatformAudiencePath(requestPath);
  const isDualAudienceRoute = isDualAudiencePath(requestPath);
  const expectedAudience: "PLATFORM" | "SCHOOL" = isPlatformRoute ? "PLATFORM" : "SCHOOL";
  const audienceCookie = isPlatformRoute
    ? req.cookies?.platform_access_token
    : req.cookies?.school_access_token;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
  const token = audienceCookie || bearerToken;

  if (!token) {
    next();
    return;
  }

  let payload: AccessTokenPayload | TokenPayload | null = verifyAccessToken(token);
  if (!payload) payload = verifyToken(token);
  const tokenAudience = payload && "aud" in payload ? payload.aud : undefined;
  if (!payload || (tokenAudience !== expectedAudience && !isDualAudienceRoute)) {
    next();
    return;
  }

  try {
    const userId = "userId" in payload ? payload.userId : (payload as AccessTokenPayload).userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, name: true, role: true,
        isActive: true, avatar: true, phone: true,
        schoolId: true, branchId: true,
      },
    });
    if (user && user.isActive) req.user = { ...user, aud: tokenAudience };
  } catch (err) {
    logger.warn({ err }, "Optional auth DB error - continuing without user");
  }

  next();
}

// ═══════════════════════════════════════════
// IP Allowlisting
// ═══════════════════════════════════════════

export function requireAllowedIp() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const clientIp = req.ip || req.headers["x-forwarded-for"]?.toString() || "";
    const allowedIps = (process.env.SUPER_ADMIN_ALLOWED_IPS || "").split(",").map(ip => ip.trim()).filter(Boolean);

    if (allowedIps.length === 0) {
      next(); // Fail open if not configured
      return;
    }

    if (allowedIps.includes(clientIp)) {
      next();
      return;
    }

    const authReq = req as AuthRequest;
    if (authReq.user) {
      const { logSecurityEvent } = await import("../lib/audit");
      await logSecurityEvent({
        userId: authReq.user.id,
        eventType: "UNAUTHORIZED_IP_ACCESS",
        severity: "HIGH",
        ipAddress: clientIp,
        metadata: { path: req.originalUrl }
      });
    }

    res.status(403).json({ success: false, error: "Access denied from this IP address" });
  };
}
