import { Router, Request, Response } from "express";
const { authenticator } = require("otplib");
import * as QRCode from "qrcode";
import prisma from "../lib/prisma";
import { getAuthPrisma } from "../lib/authPrisma";
import logger from "../lib/logger";
import { AuthRequest, authenticate } from "../middleware/auth";
import { z } from "zod";
import { validate } from "../middleware/validate";
import crypto from "crypto";
import { encryptTotpSecret, decryptTotpSecret, hashRecoveryCode, verifyRecoveryCodeHash, isEncryptedTotpSecret } from "../lib/totp-crypto";
import { increment2FAAttempts, reset2FAAttempts, markTotpCodeUsed } from "../lib/redis";

const router = Router();

const verifySchema = z.object({
  token: z.string().length(6),
});

const disableSchema = z.object({
  token: z.string().min(6).max(16),
});

const validateLoginSchema = z.object({
  pendingToken: z.string(),
  token: z.string().min(6).max(16),
});

// Setup 2FA (Generate Secret and QR Code)
router.post("/setup", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });

    if (user?.twoFactorEnabled) {
      res.status(400).json({ success: false, error: "2FA is already enabled" }); return;
    }

    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user!.email, "SSVM College Square", secret);

    const qrCodeUrl = await QRCode.toDataURL(otpauth);

    // Store encrypted pending secret. 2FA is not enabled until verified.
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { twoFactorSecret: encryptTotpSecret(secret), twoFactorEnabled: false, twoFactorBackupCodes: null },
    });

    res.json({
      success: true,
      data: {
        secret,
        qrCodeUrl,
        message: "Scan the QR code with your authenticator app and verify to complete setup."
      }
    });
  } catch (e) {
    logger.error({ err: e }, "Setup 2FA error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// Verify and Enable 2FA
router.post("/verify-setup", authenticate, validate(verifySchema), async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.body;
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });

    if (!user || !user.twoFactorSecret) {
      res.status(400).json({ success: false, error: "2FA setup not initiated" }); return;
    }
    if (user.twoFactorEnabled) {
      res.status(400).json({ success: false, error: "2FA is already enabled" }); return;
    }

    let secret: string;
    try {
      secret = decryptTotpSecret(user.twoFactorSecret);
    } catch (e) {
      logger.error({ err: e }, "Failed to decrypt TOTP secret");
      res.status(500).json({ success: false, error: "Server error" }); return;
    }

    const isValid = authenticator.verify({ token, secret });
    if (!isValid) {
      res.status(400).json({ success: false, error: "Invalid authenticator token" }); return;
    }

    // Generate 10 one-time recovery codes (raw returned once; stored hashed).
    const recoveryCodes = Array.from({ length: 10 }, () => crypto.randomBytes(5).toString("hex"));
    const hashedCodes = recoveryCodes.map(hashRecoveryCode);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorBackupCodes: JSON.stringify(hashedCodes),
      },
    });

    res.json({
      success: true,
      data: {
        backupCodes: recoveryCodes,
        message: "Two-Factor Authentication has been enabled successfully. Save your backup codes!"
      }
    });
  } catch (e) {
    logger.error({ err: e }, "Verify 2FA setup error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// Disable 2FA
router.post("/disable", authenticate, validate(disableSchema as any), async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.body;
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });

    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      res.status(400).json({ success: false, error: "2FA is not enabled" }); return;
    }

    let secret: string;
    try {
      secret = decryptTotpSecret(user.twoFactorSecret);
    } catch (e) {
      res.status(500).json({ success: false, error: "Server error" }); return;
    }

    const isValidTotp = token.length === 6 && authenticator.verify({ token, secret });

    let isValidRecovery = false;
    if (!isValidTotp && user.twoFactorBackupCodes) {
      let hashes: string[] = [];
      try { hashes = JSON.parse(user.twoFactorBackupCodes); } catch {}
      isValidRecovery = hashes.some((h) => verifyRecoveryCodeHash(token, h));
    }

    if (!isValidTotp && !isValidRecovery) {
      res.status(400).json({ success: false, error: "Invalid authenticator token" }); return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
      },
    });

    res.json({ success: true, message: "Two-Factor Authentication disabled" });
  } catch (e) {
    logger.error({ err: e }, "Disable 2FA error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// Regenerate recovery codes (requires valid TOTP)
router.post("/regenerate-recovery-codes", authenticate, validate(verifySchema), async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.body;
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });

    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      res.status(400).json({ success: false, error: "2FA is not enabled" }); return;
    }

    let secret: string;
    try { secret = decryptTotpSecret(user.twoFactorSecret); } catch (e) {
      res.status(500).json({ success: false, error: "Server error" }); return;
    }

    if (!authenticator.verify({ token, secret })) {
      res.status(400).json({ success: false, error: "Invalid authenticator token" }); return;
    }

    const recoveryCodes = Array.from({ length: 10 }, () => crypto.randomBytes(5).toString("hex"));
    const hashedCodes = recoveryCodes.map(hashRecoveryCode);

    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorBackupCodes: JSON.stringify(hashedCodes) },
    });

    res.json({ success: true, data: { backupCodes: recoveryCodes, message: "Recovery codes regenerated. Previous codes are invalid." } });
  } catch (e) {
    logger.error({ err: e }, "Regenerate recovery codes error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

// Validate 2FA (Second step of login)
import { verify2FAPendingToken } from "../lib/tokens";
import { issueTokenPair } from "./auth";

router.post("/validate", validate(validateLoginSchema), async (req: Request, res: Response) => {
  try {
    const { pendingToken, token } = req.body;

    const payload = verify2FAPendingToken(pendingToken);
    if (!payload) {
      res.status(401).json({ success: false, error: "Invalid or expired pending token" }); return;
    }

    const authDb = getAuthPrisma();
    const user = await authDb.user.findUnique({
      where: { id: payload.userId },
      include: { guardian: { include: { students: true } }, permissionGroup: { select: { id: true, name: true, roleKey: true, permissions: true, isSystemRole: true, isActive: true } } },
    });
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      res.status(400).json({ success: false, error: "2FA is not enabled for this user" }); return;
    }

    // 2FA Rate Limiter (5 attempts / 5 mins)
    const attempts = await increment2FAAttempts(user.id);
    if (attempts > 5) {
      const { logSecurityEvent } = await import("../lib/audit");
      await logSecurityEvent({
        userId: user.id,
        eventType: "FAILED_2FA_LIMIT",
        severity: "HIGH",
        ipAddress: typeof req.ip === "string" ? req.ip : undefined,
        metadata: { attempts }
      });
      res.status(429).json({ success: false, error: "Too many failed attempts. Try again in 5 minutes." });
      return;
    }

    let secret: string;
    try {
      secret = decryptTotpSecret(user.twoFactorSecret);
    } catch (e) {
      logger.error({ err: e }, "Failed to decrypt TOTP secret");
      res.status(500).json({ success: false, error: "Server error" }); return;
    }

    let isValid = false;
    let usedRecoveryCode = false;

    // Check TOTP token first
    if (token.length === 6 && /^\d{6}$/.test(token)) {
      isValid = authenticator.verify({ token, secret });
      if (isValid) {
        const fresh = await markTotpCodeUsed(user.id, token);
        if (!fresh) {
          isValid = false; // replay
        }
      }
    }

    // If TOTP failed, check recovery code
    if (!isValid && user.twoFactorBackupCodes) {
      let backupHashes: string[] = [];
      try { backupHashes = JSON.parse(user.twoFactorBackupCodes); } catch {}

      const matchingIndex = backupHashes.findIndex((h) => verifyRecoveryCodeHash(token, h));
      if (matchingIndex !== -1) {
        // Atomic consumption: update only if stored value unchanged
        const previousJson = user.twoFactorBackupCodes;
        const remainingHashes = backupHashes.filter((_, i) => i !== matchingIndex);
        const newJson = JSON.stringify(remainingHashes);

        const updated = await prisma.user.updateMany({
          where: { id: user.id, twoFactorBackupCodes: previousJson },
          data: { twoFactorBackupCodes: newJson },
        });

        if (updated.count === 1) {
          isValid = true;
          usedRecoveryCode = true;
        } else {
          isValid = false; // concurrent consumption
        }
      }
    }

    if (!isValid) {
      const { logSecurityEvent } = await import("../lib/audit");
      await logSecurityEvent({
        userId: user.id,
        eventType: "FAILED_2FA",
        severity: "HIGH",
        ipAddress: typeof req.ip === "string" ? req.ip : undefined,
        metadata: { attempts }
      });
      res.status(401).json({ success: false, error: "Invalid authenticator token or backup code" }); return;
    }

    await reset2FAAttempts(user.id);

    // Issue access + refresh token pair with appropriate audience and explicit MFA claim
    const audience = user.role === "SUPER_ADMIN" ? "PLATFORM" : "SCHOOL";
    await issueTokenPair(res, user, req, { audience, mfaVerified: true });

    const { passwordHash: _, twoFactorSecret, twoFactorBackupCodes, ...userWithoutPw } = user as any;
    logger.info({ userId: user.id, role: user.role, recoveryCode: usedRecoveryCode }, "User logged in with 2FA");
    res.json({ success: true, data: { user: userWithoutPw } });
  } catch (e) {
    logger.error({ err: e }, "Validate 2FA error");
    res.status(500).json({ success: false, error: "Server error" });
  }
});

export default router;