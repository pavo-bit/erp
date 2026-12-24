import { PrismaClient } from "@prisma/client";
import { verifySync } from "otplib";

let authPrismaClient: PrismaClient | null = null;

function buildExtendedAuthPrisma(baseClient: PrismaClient): PrismaClient {
  return baseClient.$extends({
    query: {
      user: {
        async findMany({ args, query }) {
          const phoneFilter = args.where?.phone as { in?: string[] } | undefined;
          if (args.where?.role === "PARENT" && Array.isArray(phoneFilter?.in)) {
            const rows = await baseClient.$queryRawUnsafe<
              Array<{ auth_find_parent_users_by_phones: unknown }>
            >(
              `SELECT auth_find_parent_users_by_phones($1::text[]) AS auth_find_parent_users_by_phones`,
              phoneFilter.in
            );
            return (
              rows[0]?.auth_find_parent_users_by_phones as
                | Awaited<ReturnType<typeof query>>
                | undefined
            ) ?? [];
          }
          if (typeof args.where?.employeeId === "string") {
            const rows = await baseClient.$queryRawUnsafe<
              Array<{ auth_find_staff_users_by_employee_id: unknown }>
            >(
              `SELECT auth_find_staff_users_by_employee_id($1::text) AS auth_find_staff_users_by_employee_id`,
              args.where.employeeId
            );
            return (
              rows[0]?.auth_find_staff_users_by_employee_id as
                | Awaited<ReturnType<typeof query>>
                | undefined
            ) ?? [];
          }
          return query(args);
        },
        async findUnique({ args, query }) {
          if (args.where?.email || args.where?.id) {
            const lookup = args.where.email
              ? await baseClient.$queryRawUnsafe<Array<{ user_record: Record<string, unknown> | null }>>(
                  `SELECT auth_find_user_by_email($1) AS user_record`,
                  args.where.email
                )
              : await baseClient.$queryRawUnsafe<Array<{ user_record: Record<string, unknown> | null }>>(
                  `SELECT auth_find_user_by_id($1) AS user_record`,
                  args.where.id
                );
            const userRecord = lookup[0]?.user_record;
            if (!userRecord || typeof userRecord.id !== "string") return null;

            // User and group data are returned by separate audited SECURITY DEFINER
            // lookups; ssvm_auth never receives direct table access.
            const roleRows = await baseClient.$queryRawUnsafe<
              Array<{ auth_find_user_permission_group: Record<string, unknown> | null }>
            >(
              `SELECT auth_find_user_permission_group($1) AS auth_find_user_permission_group`,
              userRecord.id
            );
            return {
              ...userRecord,
              ...(roleRows[0]?.auth_find_user_permission_group ?? {}),
            } as Awaited<ReturnType<typeof query>>;
          }
          return query(args);
        },
        async findFirst({ args, query }) {
          if (args.where?.schoolId && args.where?.role === "ERP_ADMIN") {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_school_admin: any }>>(
              `SELECT auth_find_school_admin($1) AS auth_find_school_admin`,
              args.where.schoolId as string
            );
            return rows[0]?.auth_find_school_admin || null;
          }
          return query(args);
        },
        async update({ args, query }) {
          if (args.data?.passwordHash) {
            await baseClient.$executeRawUnsafe(
              `SELECT auth_update_password_hash($1, 'USER', $2)`,
              args.where.id,
              args.data.passwordHash as string
            );
            return { id: args.where.id } as any;
          }
          if (args.data?.lastLogin) {
            const lastLogin = args.data.lastLogin instanceof Date
              ? args.data.lastLogin.toISOString()
              : args.data.lastLogin;
            await baseClient.$executeRawUnsafe(
              `SELECT auth_update_user_last_login($1, $2::timestamptz)`,
              args.where.id,
              lastLogin
            );
            return { id: args.where.id } as any;
          }
          return query(args);
        },
      },
      student: {
        async findUnique({ args, query }) {
          if (args.where?.userId) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_student_by_user_id: any }>>(
              `SELECT auth_find_student_by_user_id($1) AS auth_find_student_by_user_id`,
              args.where.userId
            );
            return rows[0]?.auth_find_student_by_user_id || null;
          }
          if (args.where?.id) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_student_by_id: any }>>(
              `SELECT auth_find_student_by_id($1) AS auth_find_student_by_id`,
              args.where.id
            );
            return rows[0]?.auth_find_student_by_id || null;
          }
          return query(args);
        },
        async findMany({ args, query }) {
          if (args.where?.admissionNo) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_student_by_admission: any }>>(
              `SELECT auth_find_student_by_admission($1, $2) AS auth_find_student_by_admission`,
              args.where.admissionNo as string,
              (args.where.schoolId as string) || null
            );
            return (rows[0]?.auth_find_student_by_admission as any[]) || [];
          }
          return query(args);
        },
        async update({ args, query }) {
          if (args.data?.password) {
            await baseClient.$executeRawUnsafe(
              `SELECT auth_update_password_hash($1, 'STUDENT', $2)`,
              args.where.id,
              args.data.password as string
            );
            return { id: args.where.id } as any;
          }
          return query(args);
        },
      },
      school: {
        async findUnique({ args, query }) {
          if (args.where?.code) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_school_by_code: any }>>(
              `SELECT auth_find_school_by_code($1) AS auth_find_school_by_code`,
              args.where.code as string
            );
            return rows[0]?.auth_find_school_by_code || null;
          }
          return query(args);
        },
      },
      refreshToken: {
        async create({ args, query }) {
          const { token, userId, expiresAt, ipAddress, userAgent } = args.data as any;
          const rows = await baseClient.$queryRawUnsafe<Array<{ auth_create_refresh_token: any }>>(
            `SELECT auth_create_refresh_token($1::text, $2::text, $3::timestamptz, $4::text, $5::text) AS auth_create_refresh_token`,
            token,
            userId,
            expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
            ipAddress || null,
            userAgent || null
          );
          return rows[0]?.auth_create_refresh_token || null;
        },
        async findUnique({ args, query }) {
          if (args.where?.token) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_refresh_token: any }>>(
              `SELECT auth_find_refresh_token($1::text) AS auth_find_refresh_token`,
              args.where.token
            );
            return rows[0]?.auth_find_refresh_token || null;
          }
          return query(args);
        },
        async update({ args, query }) {
          if (args.data?.revokedAt) {
            await baseClient.$executeRawUnsafe(
              `SELECT auth_revoke_refresh_token($1::text)`,
              args.where.id
            );
            return { id: args.where.id } as any;
          }
          return query(args);
        },
        async updateMany({ args, query }) {
          if (args.where?.userId) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_revoke_user_tokens: number }>>(
              `SELECT auth_revoke_user_tokens($1::text) AS auth_revoke_user_tokens`,
              args.where.userId as string
            );
            return { count: rows[0]?.auth_revoke_user_tokens || 0 };
          }
          return query(args);
        },
      },
      userSession: {
        async findFirst({ args, query }) {
          const userId = args.where?.userId as string;
          const fingerprint = args.where?.deviceFingerprint as string;
          if (userId && fingerprint) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_session: any }>>(
              `SELECT auth_find_session($1::text, $2::text) AS auth_find_session`,
              userId,
              fingerprint
            );
            return rows[0]?.auth_find_session || null;
          }
          return query(args);
        },
        async findMany({ args, query }) {
          if (args.where?.userId) {
            const rows = await baseClient.$queryRawUnsafe<Array<{ auth_find_active_sessions: any }>>(
              `SELECT auth_find_active_sessions($1::text) AS auth_find_active_sessions`,
              args.where.userId as string
            );
            const sessions = rows[0]?.auth_find_active_sessions || [];
            return Array.isArray(sessions) ? sessions : [];
          }
          return query(args);
        },
        async create({ args, query }) {
          const { userId, sessionId, refreshFamily, deviceFingerprint, ipAddress, expiresAt } = args.data as any;
          const rows = await baseClient.$queryRawUnsafe<Array<{ auth_create_session: any }>>(
            `SELECT auth_create_session($1::text, $2::text, $3::text, $4::text, $5::text, $6::timestamptz) AS auth_create_session`,
            userId,
            sessionId,
            refreshFamily || null,
            deviceFingerprint || null,
            ipAddress || null,
            expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt
          );
          return rows[0]?.auth_create_session || null;
        },
        async update({ args, query }) {
          const { refreshFamily, ipAddress, expiresAt } = args.data as any;
          await baseClient.$executeRawUnsafe(
            `SELECT auth_update_session($1::text, $2::text, $3::text, $4::timestamptz)`,
            args.where.id,
            refreshFamily || null,
            ipAddress || null,
            expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt
          );
          return { id: args.where.id } as any;
        },
        async updateMany({ args, query }) {
          if (args.where?.id && Array.isArray((args.where.id as any)?.in)) {
            const ids = (args.where.id as any).in as string[];
            await baseClient.$executeRawUnsafe(
              `SELECT auth_deactivate_sessions($1::text[])`,
              ids
            );
            return { count: ids.length };
          }
          const userId = args.where?.userId as string;
          const exceptSessionId = (args.where?.sessionId as any)?.not as string;
          if (userId) {
            await baseClient.$executeRawUnsafe(
              `SELECT auth_revoke_all_sessions($1::text, $2::text)`,
              userId,
              exceptSessionId || null
            );
            return { count: 1 };
          }
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
}

export function getAuthPrisma(): PrismaClient {
  const url = process.env.DATABASE_URL_AUTH;
  if (!url) {
    throw new Error(
      "DATABASE_URL_AUTH environment variable is required for auth database connection."
    );
  }

  if (!authPrismaClient || (authPrismaClient as any)._activeUrl !== url) {
    const baseClient = new PrismaClient({
      datasources: { db: { url } },
    });
    authPrismaClient = buildExtendedAuthPrisma(baseClient);
    (authPrismaClient as any)._activeUrl = url;
    (authPrismaClient as any)._baseClient = baseClient;
  }
  return authPrismaClient;
}

export function resetAuthPrisma(): void {
  if (authPrismaClient && (authPrismaClient as any)._baseClient) {
    (authPrismaClient as any)._baseClient.$disconnect().catch(() => {});
  }
  authPrismaClient = null;
}

/**
 * Verify user TOTP MFA code for sensitive platform operations (e.g. support session authorization).
 * Encapsulates ssvm_auth database access within the authPrisma architectural boundary.
 */
export async function verifyUserMfaToken(
  email: string,
  mfaCode: string
): Promise<{ success: boolean; error?: string; code?: string }> {
  if (!mfaCode) {
    return {
      success: false,
      error: "MFA code is required for support session authorization",
      code: "MFA_REQUIRED",
    };
  }

  const authDb = getAuthPrisma();
  const user = await authDb.user.findUnique({
    where: { email },
  });

  if (!user) {
    return { success: false, error: "User not found", code: "USER_NOT_FOUND" };
  }

  // Privileged support access must fail closed unless the account has a
  // genuine enrolled TOTP factor. A numeric format check is not MFA.
  if (!user.twoFactorSecret) {
    return {
      success: false,
      error: "MFA enrollment is required before initiating a support session",
      code: "MFA_REQUIRED",
    };
  }

  let secret: string;
  try {
    const { decryptTotpSecret } = await import("./totp-crypto");
    secret = decryptTotpSecret(user.twoFactorSecret);
  } catch {
    return { success: false, error: "Failed to decrypt MFA secret", code: "MFA_VERIFICATION_ERROR" };
  }

  try {
    const verification = verifySync({ token: mfaCode, secret });
    if (!verification || !verification.valid) {
      return {
        success: false,
        error: "Invalid MFA verification code",
        code: "INVALID_MFA_CODE",
      };
    }
  } catch {
    return {
      success: false,
      error: "Failed to verify MFA code",
      code: "MFA_VERIFICATION_ERROR",
    };
  }

  return { success: true };
}

