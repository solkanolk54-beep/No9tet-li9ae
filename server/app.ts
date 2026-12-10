import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { EventCategory, ReportReason, YouthHouseRegion } from '../src/shared/types';
import { filterYouthHouses } from '../src/data/youthHouses';
import { isValidCoordinates, roundCoord } from '../src/utils/geo';
import {
  clearSessionCookie,
  OtpManager,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  SlidingWindowRateLimiter,
  verifyCsrfProtection,
  verifySessionToken,
  type AuthenticatedRequest,
} from './auth';
import { DomainError, EventPlatformStore } from './store';

export interface AppOptions {
  store?: EventPlatformStore;
  exposeDevOtpHint?: boolean;
}

export function createApiApp(options: AppOptions = {}) {
  const store = options.store ?? new EventPlatformStore('data/nuqtat-liqa.json');
  const otpManager = new OtpManager();
  const otpRateLimiter = new SlidingWindowRateLimiter(60_000, 10);
  const mutationRateLimiter = new SlidingWindowRateLimiter(60_000, 30);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Prevent caching of any /api/* endpoint
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Extract user strictly from HttpOnly session cookie (never from body)
  app.use('/api', (req: AuthenticatedRequest, _res, next) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const verified = verifySessionToken(token);
    if (!verified) {
      req.currentUser = null;
    } else {
      req.currentUser =
        store.getUserById(verified.userId) ??
        (verified.displayName
          ? {
              id: verified.userId,
              displayName: verified.displayName,
              avatarInitials: verified.avatarInitials || verified.displayName.slice(0, 2),
              createdAt: new Date().toISOString(),
            }
          : null);
    }
    next();
  });

  app.use('/api', verifyCsrfProtection);

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'يرجى تسجيل الدخول برمز التحقق للمتابعة',
      });
      return;
    }
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      cache: store.spatialCache.getStats(),
    });
  });

  // Auth routes
  app.post('/api/auth/request-otp', (req: AuthenticatedRequest, res: Response) => {
    const ipKey = req.ip || 'unknown';
    const rl = otpRateLimiter.consume(`otp:${ipKey}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل طلب رمز جديد`,
      });
      return;
    }

    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

    if (identifier.length < 4 || identifier.length > 120) {
      res.status(400).json({
        error: 'INVALID_IDENTIFIER',
        message: 'يرجى إدخال رقم جوال أو بريد إلكتروني صحيح',
      });
      return;
    }

    const challenge = otpManager.issue(identifier, displayName);
    const shouldExposeHint =
      options.exposeDevOtpHint ?? process.env.OTP_DELIVERY_MODE !== 'external';

    res.json({
      ok: true,
      identifier: challenge.identifier,
      expiresInSeconds: challenge.expiresInSeconds,
      challengeToken: challenge.challengeToken,
      ...(shouldExposeHint ? { devOtpHint: challenge.code } : {}),
    });
  });

  app.post('/api/auth/verify-otp', (req: AuthenticatedRequest, res: Response) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : undefined;
    const challengeToken =
      typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : undefined;

    if (!identifier.trim() || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({
        error: 'INVALID_OTP_FORMAT',
        message: 'أدخل رمز التحقق المكون من 6 أرقام',
      });
      return;
    }

    const result = otpManager.verify(identifier, code, challengeToken);
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        message: result.message,
      });
      return;
    }

    const user = store.findOrCreateUser(
      result.identifier,
      displayName?.trim() || result.displayName
    );
    setSessionCookie(res, user, req);
    res.json({ user });
  });

  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    if (!req.currentUser) {
      res.status(200).json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: req.currentUser });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // Spatial search endpoint (mirrors FastAPI /api/events/nearby contract)
  app.get('/api/events/nearby', (req: AuthenticatedRequest, res: Response) => {
    const latRaw = Number(req.query.lat ?? 36.7538);
    const lngRaw = Number(req.query.lng ?? 3.0588);
    const radiusRaw = Number(req.query.radius ?? 25);
    const categoryRaw = (typeof req.query.category === 'string' ? req.query.category : 'all') as
      | EventCategory
      | 'all';

    if (!isValidCoordinates(latRaw, lngRaw)) {
      res.status(400).json({
        error: 'INVALID_COORDINATES',
        message: 'إحداثيات البحث غير صالحة',
      });
      return;
    }

    const latitude = roundCoord(latRaw);
    const longitude = roundCoord(lngRaw);
    const radiusKm = Number.isFinite(radiusRaw)
      ? Math.min(200, Math.max(1, radiusRaw))
      : 25;

    const result = store.getNearbyEvents({
      latitude,
      longitude,
      radiusKm,
      category: categoryRaw,
      userId: req.currentUser?.id ?? null,
    });

    res.setHeader('X-Cache', result.cacheStatus);
    res.setHeader('X-Cache-Version', String(result.cacheVersion));
    res.json({
      events: result.events,
      cacheStatus: result.cacheStatus,
      cacheVersion: result.cacheVersion,
      center: { latitude, longitude },
      radiusKm,
    });
  });

  app.get('/api/youth-houses', (req: Request, res: Response) => {
    const region = (typeof req.query.region === 'string' ? req.query.region : 'all') as
      | YouthHouseRegion
      | 'all';
    const wilayaCode = typeof req.query.wilaya === 'string' ? req.query.wilaya : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const youthHouses = filterYouthHouses({
      region,
      wilayaCode,
      query,
      centerLat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
      centerLng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
    });

    res.json({ youthHouses, total: youthHouses.length });
  });

  app.get('/api/events/mine', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const events = store.getUserEvents(req.currentUser!.id);
    res.json({ events });
  });

  app.get('/api/events/by-slug/:slug', (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const detail = store.getEventBySlug(slug, req.currentUser?.id ?? null);
    if (!detail) {
      res.status(404).json({
        error: 'EVENT_NOT_FOUND',
        message: 'الفعالية المطلوبة غير موجودة أو تم إخفاؤها',
      });
      return;
    }
    res.json({ event: detail });
  });

  app.post('/api/events', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rl = mutationRateLimiter.consume(`create:${req.currentUser!.id}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: `تم تجاوز الحد المسموح، حاول بعد ${rl.retryAfterSec} ثانية`,
      });
      return;
    }

    try {
      const maxAtt =
        req.body?.maxAttendees === null || req.body?.maxAttendees === undefined || req.body?.maxAttendees === ''
          ? null
          : Number(req.body.maxAttendees);

      const created = store.createEvent(
        {
          title: String(req.body?.title || ''),
          description: String(req.body?.description || ''),
          category: req.body?.category as EventCategory,
          latitude: Number(req.body?.latitude),
          longitude: Number(req.body?.longitude),
          locationLabel: String(req.body?.locationLabel || ''),
          startsAt: String(req.body?.startsAt || ''),
          maxAttendees: maxAtt,
        },
        req.currentUser!
      );

      res.status(201).json({ event: created });
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'حدث خطأ غير متوقع' });
    }
  });

  app.post('/api/events/:id/rsvp', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const status = req.body?.status as 'going' | 'declined';
      const result = await store.setRsvp(String(req.params.id), req.currentUser!, status);
      res.json(result);
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'تعذر تحديث حالة الحضور' });
    }
  });

  app.post('/api/events/:id/report', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rl = mutationRateLimiter.consume(`report:${req.currentUser!.id}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إرسال بلاغ جديد`,
      });
      return;
    }

    try {
      const result = await store.reportEvent({
        eventId: String(req.params.id),
        user: req.currentUser!,
        reason: req.body?.reason as ReportReason,
        details: typeof req.body?.details === 'string' ? req.body.details : '',
      });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'تعذر إرسال البلاغ' });
    }
  });

  // Ensure unknown /api/* routes and middleware errors always return JSON instead of HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'API_NOT_FOUND',
      message: 'نقطة الاتصال المطلوبة غير موجودة',
    });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status === 400 || status === 413) {
      res.status(status).json({
        error: 'BAD_REQUEST',
        message: 'تعذر قراءة بيانات الطلب، تأكد من المدخلات وأعد المحاولة',
      });
      return;
    }
    console.error('Unhandled /api error:', err);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'حدث خطأ مؤقت في الخادم، يرجى المحاولة مرة أخرى',
    });
  });

  return { app, store, otpManager };
}
