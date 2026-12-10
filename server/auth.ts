import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser } from '../src/shared/types';

export const SESSION_COOKIE_NAME = 'nl_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 5 * 60 * 1000;

let fallbackSecret: string | null = null;
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.VERCEL_DEPLOYMENT_ID) {
    return crypto
      .createHmac('sha256', process.env.VERCEL_PROJECT_ID || 'nuqtat-liqa-vercel')
      .update(process.env.VERCEL_DEPLOYMENT_ID)
      .digest('hex');
  }
  if (!fallbackSecret) {
    fallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSecret;
}

export function createSessionToken(
  userId: string,
  displayName?: string,
  avatarInitials?: string
): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      ...(displayName ? { dn: displayName } : {}),
      ...(avatarInitials ? { ai: avatarInitials } : {}),
      exp,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { userId: string; displayName?: string; avatarInitials?: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      dn?: string;
      ai?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return {
      userId: parsed.uid,
      displayName: typeof parsed.dn === 'string' ? parsed.dn : undefined,
      avatarInitials: typeof parsed.ai === 'string' ? parsed.ai : undefined,
    };
  } catch {
    return null;
  }
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return false;
  if (req.secure) return true;
  const proto = req.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(
  res: Response,
  user: string | PublicUser,
  req?: Request
): void {
  const userId = typeof user === 'string' ? user : user.id;
  const displayName = typeof user === 'string' ? undefined : user.displayName;
  const avatarInitials = typeof user === 'string' ? undefined : user.avatarInitials;
  const token = createSessionToken(userId, displayName, avatarInitials);
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; ${attrs}`
  );
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${attrs}`
  );
}

export interface OtpChallenge {
  identifier: string;
  code: string;
  displayName?: string;
  expiresAt: number;
  attempts: number;
}

export class OtpManager {
  private challenges = new Map<string, OtpChallenge>();

  normalizeIdentifier(raw: string): string {
    const asciiDigits = raw
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    const trimmed = asciiDigits.trim().toLowerCase();
    return trimmed.includes('@') ? trimmed : trimmed.replace(/\s+/g, '');
  }

  private createChallengeToken(identifier: string, code: string, displayName?: string, expiresAt?: number): string {
    const codeHash = crypto.createHash('sha256').update(`${identifier}:${code}`).digest('hex');
    const payload = Buffer.from(
      JSON.stringify({
        id: identifier,
        ch: codeHash,
        ...(displayName ? { dn: displayName } : {}),
        exp: expiresAt ?? Date.now() + OTP_TTL_MS,
      }),
      'utf8'
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  private verifyChallengeToken(
    token: string | undefined,
    identifier: string,
    codeInput: string
  ): { ok: true; identifier: string; displayName?: string } | { ok: false; status: number; error: string; message: string } | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, providedSig] = parts;
    if (!payload || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        id?: string;
        ch?: string;
        dn?: string;
        exp?: number;
      };
      if (!parsed.id || !parsed.ch || !parsed.exp || parsed.id !== identifier) {
        return null;
      }
      if (Date.now() > parsed.exp) {
        return {
          ok: false,
          status: 400,
          error: 'OTP_EXPIRED',
          message: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد',
        };
      }
      const expectedHash = crypto.createHash('sha256').update(`${identifier}:${codeInput.trim()}`).digest('hex');
      const hA = Buffer.from(expectedHash, 'utf8');
      const hB = Buffer.from(parsed.ch, 'utf8');
      if (hA.length !== hB.length || !crypto.timingSafeEqual(hA, hB)) {
        return {
          ok: false,
          status: 401,
          error: 'INVALID_OTP',
          message: 'رمز التحقق غير صحيح، تأكد من الأرقام الستة',
        };
      }
      return {
        ok: true,
        identifier,
        displayName: parsed.dn,
      };
    } catch {
      return null;
    }
  }

  issue(
    rawIdentifier: string,
    displayName?: string
  ): { identifier: string; code: string; expiresInSeconds: number; challengeToken: string } {
    const identifier = this.normalizeIdentifier(rawIdentifier);
    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + OTP_TTL_MS;
    const cleanDisplayName = displayName?.trim() || undefined;
    this.challenges.set(identifier, {
      identifier,
      code,
      displayName: cleanDisplayName,
      expiresAt,
      attempts: 0,
    });
    return {
      identifier,
      code,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      challengeToken: this.createChallengeToken(identifier, code, cleanDisplayName, expiresAt),
    };
  }

  verify(
    rawIdentifier: string,
    codeInput: string,
    challengeToken?: string
  ): { ok: true; identifier: string; displayName?: string } | { ok: false; status: number; error: string; message: string } {
    const identifier = this.normalizeIdentifier(rawIdentifier);
    const entry = this.challenges.get(identifier);
    if (!entry) {
      const stateless = this.verifyChallengeToken(challengeToken, identifier, codeInput);
      if (stateless) {
        return stateless;
      }
      return {
        ok: false,
        status: 400,
        error: 'OTP_NOT_FOUND',
        message: 'لم يتم طلب رمز تحقق لهذا الحساب أو انتهت صلاحيته',
      };
    }
    if (Date.now() > entry.expiresAt) {
      this.challenges.delete(identifier);
      return {
        ok: false,
        status: 400,
        error: 'OTP_EXPIRED',
        message: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد',
      };
    }
    entry.attempts += 1;
    if (entry.attempts > 5) {
      this.challenges.delete(identifier);
      return {
        ok: false,
        status: 429,
        error: 'OTP_TOO_MANY_ATTEMPTS',
        message: 'تم تجاوز عدد المحاولات المسموح، اطلب رمزاً جديداً',
      };
    }

    const cleanInput = codeInput.trim();
    const a = Buffer.from(cleanInput, 'utf8');
    const b = Buffer.from(entry.code, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return {
        ok: false,
        status: 401,
        error: 'INVALID_OTP',
        message: 'رمز التحقق غير صحيح، تأكد من الأرقام الستة',
      };
    }

    this.challenges.delete(identifier);
    return {
      ok: true,
      identifier,
      displayName: entry.displayName,
    };
  }
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number
  ) {}

  consume(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((t) => t > windowStart);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterSec };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export interface AuthenticatedRequest extends Request {
  currentUser?: PublicUser | null;
}

export function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    next();
    return;
  }

  const xRequestedWith = req.get('x-requested-with');
  if (xRequestedWith === 'XMLHttpRequest') {
    next();
    return;
  }

  const origin = req.get('origin');
  const forwardedHost = req.get('x-forwarded-host');
  const rawHost = forwardedHost || req.get('host');
  const host = rawHost ? rawHost.split(',')[0].trim() : '';
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }

  // Allow non-browser test clients that explicitly omit Origin when no cookie is present,
  // but reject cross-origin browser requests carrying cookies without matching host/header.
  if (!origin && !req.cookies?.[SESSION_COOKIE_NAME]) {
    next();
    return;
  }

  res.status(403).json({
    error: 'CSRF_VALIDATION_FAILED',
    message: 'تعذر التحقق من مصدر الطلب',
  });
}
