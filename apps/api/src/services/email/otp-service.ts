import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { db, id, nowIso } from "../../db/index.js";
import { emailService } from "./email-service.js";
import { isValidEmailAddress } from "./email-validation.js";

export const OTP_PURPOSES = [
  "email_verification",
  "login",
  "password_reset",
  "sensitive_action",
] as const;

export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const OTP_EXPIRY_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_ACCOUNT_WINDOW_LIMIT = 5;
const OTP_IP_WINDOW_LIMIT = 15;
const OTP_RATE_WINDOW_MINUTES = 15;

const PURPOSE_LABELS: Record<OtpPurpose, string> = {
  email_verification: "Email Address Verification",
  login: "Account Sign-In Verification",
  password_reset: "Password Reset Verification",
  sensitive_action: "Security Confirmation",
};

function getOtpHmacSecret(): string {
  return (
    process.env.OTP_HMAC_SECRET ||
    process.env.JWT_SECRET ||
    "sentricore-otp-development-secret-change-me"
  );
}

export function hashOtpCode(email: string, purpose: OtpPurpose, code: string): string {
  return createHmac("sha256", getOtpHmacSecret())
    .update(`${email.trim().toLowerCase()}:${purpose}:${code.trim()}`)
    .digest("hex");
}

function constantTimeHashEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "utf8");
    const bb = Buffer.from(b, "utf8");
    return ba.length === bb.length && timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export function generateSixDigitOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function issueEmailOtp(input: {
  email: string;
  purpose: OtpPurpose;
  userId?: string | null;
  organizationId?: string | null;
  recipientName?: string | null;
  ipAddress?: string | null;
  dataScope?: string | null;
}): Promise<{
  issued: boolean;
  cooldownRemainingSeconds?: number;
  rateLimited?: boolean;
  emailStatus?: string;
  devOtp?: string;
}> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    throw new Error("Invalid email address");
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const cooldownCutoff = new Date(nowMs - OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();
  const windowCutoff = new Date(nowMs - OTP_RATE_WINDOW_MINUTES * 60 * 1000).toISOString();

  // Check active cooldown for same email + purpose
  const recent = (await db
    .prepare(
      `SELECT id, last_sent_at FROM email_otps
       WHERE LOWER(email) = ? AND purpose = ? AND last_sent_at > ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(email, input.purpose, cooldownCutoff)) as { id: string; last_sent_at: string } | undefined;

  if (recent) {
    const elapsedSec = Math.floor((nowMs - new Date(recent.last_sent_at).getTime()) / 1000);
    const remaining = Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - elapsedSec);
    return {
      issued: false,
      cooldownRemainingSeconds: remaining,
    };
  }

  // Per-email + purpose rate cap in rolling window
  const accountCount = (await db
    .prepare(
      `SELECT COUNT(*)::int AS c FROM email_otps
       WHERE LOWER(email) = ? AND purpose = ? AND created_at > ?`,
    )
    .get(email, input.purpose, windowCutoff)) as { c: number } | undefined;
  if ((accountCount?.c || 0) >= OTP_ACCOUNT_WINDOW_LIMIT) {
    return { issued: false, rateLimited: true };
  }

  // Per-IP rate cap in rolling window
  if (input.ipAddress) {
    const ipCount = (await db
      .prepare(
        `SELECT COUNT(*)::int AS c FROM email_otps
         WHERE ip_address = ? AND created_at > ?`,
      )
      .get(input.ipAddress, windowCutoff)) as { c: number } | undefined;
    if ((ipCount?.c || 0) >= OTP_IP_WINDOW_LIMIT) {
      return { issued: false, rateLimited: true };
    }
  }

  const otpCode = generateSixDigitOtp();
  const codeHash = hashOtpCode(email, input.purpose, otpCode);
  const expiresAt = new Date(nowMs + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
  const otpId = id("otp_");

  await db.transaction(async () => {
    // Invalidate any prior unconsumed OTPs for same email & purpose
    await db
      .prepare(
        `UPDATE email_otps
         SET consumed_at = ?
         WHERE LOWER(email) = ? AND purpose = ? AND consumed_at IS NULL`,
      )
      .run(now, email, input.purpose);

    await db
      .prepare(
        `INSERT INTO email_otps
         (id, organization_id, user_id, email, purpose, code_hash, attempt_count, max_attempts, ip_address, expires_at, last_sent_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      )
      .run(
        otpId,
        input.organizationId ?? null,
        input.userId ?? null,
        email,
        input.purpose,
        codeHash,
        OTP_MAX_ATTEMPTS,
        input.ipAddress ?? null,
        expiresAt,
        now,
        now,
      );
  })();

  const sendResult = await emailService.sendTemplatedEmail({
    organizationId: input.organizationId,
    userId: input.userId,
    category: "otp_verification",
    templateKey: "otp_verification",
    to: email,
    recipientName: input.recipientName || email,
    idempotencyKey: `otp:${otpId}`,
    dataScope: input.dataScope,
    metadata: {
      otpId,
      purpose: input.purpose,
    },
    variables: {
      recipientName: input.recipientName || email,
      recipientEmail: email,
      otpCode,
      purposeLabel: PURPOSE_LABELS[input.purpose],
      expiresInMinutes: String(OTP_EXPIRY_MINUTES),
      securityWarning:
        "Never share this code with anyone, including SentriCore staff or supervisors. Our team will never ask for your OTP.",
    },
  });

  const isNonProdTest = process.env.NODE_ENV !== "production" && process.env.VITEST === "true";
  return {
    issued: true,
    emailStatus: sendResult.status,
    ...(isNonProdTest ? { devOtp: otpCode } : {}),
  };
}

export async function verifyEmailOtp(input: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<{
  verified: boolean;
  reason?: string;
  remainingAttempts?: number;
  userId?: string | null;
  otpId?: string;
}> {
  const email = input.email.trim().toLowerCase();
  const code = input.code.trim();
  if (!/^\d{6}$/.test(code)) {
    return { verified: false, reason: "Invalid verification code format" };
  }

  const now = nowIso();
  const row = (await db
    .prepare(
      `SELECT id, user_id, code_hash, attempt_count, max_attempts, expires_at, consumed_at, locked_at
       FROM email_otps
       WHERE LOWER(email) = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(email, input.purpose)) as
    | {
        id: string;
        user_id: string | null;
        code_hash: string;
        attempt_count: number;
        max_attempts: number;
        expires_at: string;
        consumed_at: string | null;
        locked_at: string | null;
      }
    | undefined;

  if (!row) {
    return { verified: false, reason: "No active verification code found" };
  }

  if (row.locked_at || Number(row.attempt_count) >= Number(row.max_attempts || OTP_MAX_ATTEMPTS)) {
    return { verified: false, reason: "Too many invalid attempts. Request a new code.", remainingAttempts: 0 };
  }

  if (row.expires_at <= now) {
    return { verified: false, reason: "Verification code has expired" };
  }

  const candidateHash = hashOtpCode(email, input.purpose, code);
  if (!constantTimeHashEqual(candidateHash, row.code_hash)) {
    const nextAttempts = Number(row.attempt_count) + 1;
    const lockNow = nextAttempts >= Number(row.max_attempts || OTP_MAX_ATTEMPTS) ? now : null;
    await db
      .prepare(
        `UPDATE email_otps
         SET attempt_count = ?, locked_at = COALESCE(locked_at, ?)
         WHERE id = ? AND consumed_at IS NULL`,
      )
      .run(nextAttempts, lockNow, row.id);

    const remaining = Math.max(0, Number(row.max_attempts || OTP_MAX_ATTEMPTS) - nextAttempts);
    return {
      verified: false,
      reason: remaining === 0 ? "Maximum verification attempts exceeded. Request a new code." : "Invalid verification code",
      remainingAttempts: remaining,
    };
  }

  // Atomic single-use consumption prevents concurrent replay
  const consumed = (await db
    .prepare(
      `UPDATE email_otps
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND locked_at IS NULL AND expires_at > ?
       RETURNING id, user_id`,
    )
    .get(now, row.id, now)) as { id: string; user_id: string | null } | undefined;

  if (!consumed) {
    return { verified: false, reason: "Verification code has already been used or expired" };
  }

  return {
    verified: true,
    otpId: consumed.id,
    userId: consumed.user_id,
  };
}
