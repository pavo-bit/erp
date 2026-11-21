import { getTrustedPrisma } from "../lib/trustedPrisma";
import logger from "../lib/logger";

// ═══════════════════════════════════════════
// Expired Token Cleanup Job
// ═══════════════════════════════════════════

/**
 * Deletes expired and revoked refresh tokens from the database.
 * Runs on server startup and every 24 hours.
 */
export async function cleanupExpiredTokens(): Promise<void> {
  try {
    const prisma = getTrustedPrisma("SESSION_MANAGEMENT");
    let count = 0;
    try {
      const rows = await prisma.$queryRaw<Array<{ cleanup_expired_refresh_tokens: number }>>`
        SELECT cleanup_expired_refresh_tokens();
      `;
      count = rows[0]?.cleanup_expired_refresh_tokens ?? 0;
    } catch {
      const res = await prisma.refreshToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: new Date() } },
            { revokedAt: { not: null }, createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
          ],
        },
      });
      count = res.count;
    }

    if (count > 0) {
      logger.info({ deleted: count }, "Cleaned up expired/revoked refresh tokens");
    }
  } catch (err) {
    logger.error({ err }, "Failed to cleanup expired tokens");
  }
}

/**
 * Deletes expired and used OTPs older than 1 hour.
 */
export async function cleanupExpiredOTPs(): Promise<void> {
  try {
    const prisma = getTrustedPrisma("SESSION_MANAGEMENT");
    let count = 0;
    try {
      const rows = await prisma.$queryRaw<Array<{ cleanup_expired_otps: number }>>`
        SELECT cleanup_expired_otps();
      `;
      count = rows[0]?.cleanup_expired_otps ?? 0;
    } catch {
      const res = await prisma.oTP.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: new Date() }, createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
            { verified: true, createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
          ],
        },
      });
      count = res.count;
    }

    if (count > 0) {
      logger.info({ deleted: count }, "Cleaned up expired/verified OTPs");
    }
  } catch (err) {
    logger.error({ err }, "Failed to cleanup expired OTPs");
  }
}

let cleanupInterval: ReturnType<typeof setInterval> | null = null;

/**
 * Start the cleanup scheduler. Runs immediately then every 24 hours.
 */
export function startTokenCleanupScheduler(): void {
  // Run immediately on startup
  cleanupExpiredTokens();
  cleanupExpiredOTPs();

  // Then every 24 hours
  cleanupInterval = setInterval(() => {
    cleanupExpiredTokens();
    cleanupExpiredOTPs();
  }, 24 * 60 * 60 * 1000);

  logger.info("Token cleanup scheduler started (runs every 24h)");
}

/**
 * Stop the cleanup scheduler (for graceful shutdown).
 */
export function stopTokenCleanupScheduler(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
    logger.info("Token cleanup scheduler stopped");
  }
}
