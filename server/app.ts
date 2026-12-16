import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MILA_DEFAULT_CENTER } from '../src/data/milaVenues';
import { filterYouthHouses } from '../src/data/youthHouses';
import type {
  AvailableSlotId,
  EventCategory,
  InterestCategory,
  MeetupFormat,
  MeetupVibe,
  ReportReason,
  VenueType,
  YouthHouseRegion,
} from '../src/shared/types';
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
  const mutationRateLimiter = new SlidingWindowRateLimiter(60_000, 40);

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
              city: 'ميلة',
              interests: ['focus_study', 'projects_skills'],
              availableSlots: ['fri_afternoon', 'sat_morning'],
              prefersBuddyOnFirstVisit: false,
              quietMode: false,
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

  // Calm Preferences & Onboarding
  app.put('/api/users/me/calm-preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = store.updateCalmPreferences(req.currentUser!.id, {
        city: typeof req.body?.city === 'string' ? req.body.city : undefined,
        interests: Array.isArray(req.body?.interests)
          ? (req.body.interests as InterestCategory[])
          : undefined,
        availableSlots: Array.isArray(req.body?.availableSlots)
          ? (req.body.availableSlots as AvailableSlotId[])
          : undefined,
        prefersBuddyOnFirstVisit:
          typeof req.body?.prefersBuddyOnFirstVisit === 'boolean'
            ? req.body.prefersBuddyOnFirstVisit
            : undefined,
        quietMode:
          typeof req.body?.quietMode === 'boolean' ? req.body.quietMode : undefined,
      });
      setSessionCookie(res, updated, req);
      res.json({ user: updated });
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'تعذر حفظ التفضيلات' });
    }
  });

  // Calm Notification Feed
  app.get('/api/notifications/calm', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const data = store.getCalmNotifications(req.currentUser!.id);
    res.json(data);
  });

  // Physical Venues (Mila curated + 69 Wilayas Youth Houses)
  app.get('/api/venues', (req: Request, res: Response) => {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const venueType = (typeof req.query.type === 'string' ? req.query.type : 'all') as
      | VenueType
      | 'all';
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const venues = store.getVenues({
      city,
      venueType,
      query,
      centerLat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
      centerLng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
    });
    res.json({ venues, total: venues.length });
  });

  // Primary Meetups Endpoint: GET /api/meetups?city=mila&format=...&near_lat=...&near_lng=...&radius_km=25
  app.get('/api/meetups', (req: AuthenticatedRequest, res: Response) => {
    const latRaw =
      req.query.near_lat !== undefined
        ? Number(req.query.near_lat)
        : req.query.lat !== undefined
        ? Number(req.query.lat)
        : MILA_DEFAULT_CENTER.latitude;
    const lngRaw =
      req.query.near_lng !== undefined
        ? Number(req.query.near_lng)
        : req.query.lng !== undefined
        ? Number(req.query.lng)
        : MILA_DEFAULT_CENTER.longitude;
    const radiusRaw =
      req.query.radius_km !== undefined
        ? Number(req.query.radius_km)
        : req.query.radius !== undefined
        ? Number(req.query.radius)
        : 50;

    if (!isValidCoordinates(latRaw, lngRaw)) {
      res.status(400).json({ error: 'INVALID_COORDINATES', message: 'إحداثيات البحث غير صالحة' });
      return;
    }

    const latitude = roundCoord(latRaw);
    const longitude = roundCoord(lngRaw);
    const radiusKm = Number.isFinite(radiusRaw) ? Math.min(3000, Math.max(1, radiusRaw)) : 50;

    const result = store.getMeetups({
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      format: (typeof req.query.format === 'string' ? req.query.format : 'all') as MeetupFormat | 'all',
      category: (typeof req.query.category === 'string' ? req.query.category : 'all') as
        | EventCategory
        | 'all',
      vibe: (typeof req.query.vibe === 'string' ? req.query.vibe : 'all') as MeetupVibe | 'all',
      time: (typeof req.query.time === 'string' ? req.query.time : 'all') as 'all' | 'today' | 'week',
      nearLat: latitude,
      nearLng: longitude,
      radiusKm,
      userId: req.currentUser?.id ?? null,
    });

    res.setHeader('X-Cache', result.cacheStatus);
    res.setHeader('X-Cache-Version', String(result.cacheVersion));
    res.json({
      meetups: result.meetups,
      events: result.meetups,
      cacheStatus: result.cacheStatus,
      cacheVersion: result.cacheVersion,
      center: { latitude, longitude },
      radiusKm,
    });
  });

  app.get('/api/meetups/mine', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const meetups = store.getUserMeetups(req.currentUser!.id);
    res.json({ meetups, events: meetups });
  });

  app.get('/api/meetups/by-slug/:slug', (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const detail = store.getMeetupBySlug(slug, req.currentUser?.id ?? null);
    if (!detail) {
      res.status(404).json({
        error: 'EVENT_NOT_FOUND',
        message: 'اللقاء المطلوب غير موجود أو تم إخفاؤه',
      });
      return;
    }
    res.json({ meetup: detail, event: detail });
  });

  app.post('/api/meetups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rl = mutationRateLimiter.consume(`create:${req.currentUser!.id}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: `تم تجاوز الحد المسموح، حاول بعد ${rl.retryAfterSec} ثانية`,
      });
      return;
    }

    try {
      const created = store.createMeetup(
        {
          singleTopic: String(req.body?.singleTopic ?? req.body?.title ?? ''),
          formatType: (req.body?.formatType || 'coffee_focus') as MeetupFormat,
          vibeTag: req.body?.vibeTag as MeetupVibe | undefined,
          venueId: typeof req.body?.venueId === 'string' ? req.body.venueId : undefined,
          venueName: typeof req.body?.venueName === 'string' ? req.body.venueName : undefined,
          venueType: req.body?.venueType as VenueType | undefined,
          city: typeof req.body?.city === 'string' ? req.body.city : undefined,
          latitude: Number(req.body?.latitude),
          longitude: Number(req.body?.longitude),
          locationLabel: String(req.body?.locationLabel || ''),
          startsAt: String(req.body?.startsAt || ''),
          durationMinutes: Number(req.body?.durationMinutes ?? 90),
          maxCapacity: Number(req.body?.maxCapacity ?? req.body?.maxAttendees ?? 12),
          welcomeNote: String(req.body?.welcomeNote ?? req.body?.description ?? ''),
          focusPrompt: typeof req.body?.focusPrompt === 'string' ? req.body.focusPrompt : undefined,
          seriesTitle: typeof req.body?.seriesTitle === 'string' ? req.body.seriesTitle : null,
          seriesWeek: req.body?.seriesWeek ? Number(req.body.seriesWeek) : null,
          learnActionSplit: Boolean(req.body?.learnActionSplit),
          agenda: Array.isArray(req.body?.agenda) ? req.body.agenda : undefined,
        },
        req.currentUser!
      );

      res.status(201).json({ meetup: created, event: created });
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'حدث خطأ غير متوقع' });
    }
  });

  app.post('/api/meetups/:id/rsvp', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await store.setRsvp(String(req.params.id), req.currentUser!, {
        status: (req.body?.status || 'going') as 'going' | 'declined',
        needsWelcomeBuddy: Boolean(req.body?.needsWelcomeBuddy),
        preSessionGoal:
          typeof req.body?.preSessionGoal === 'string' ? req.body.preSessionGoal : '',
      });
      res.json(result);
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'تعذر تحديث حالة الحضور' });
    }
  });

  app.patch('/api/meetups/:id/commitment', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await store.saveCommitment(String(req.params.id), req.currentUser!, {
        postSessionStep: String(req.body?.postSessionStep || ''),
        vibeRating:
          req.body?.vibeRating !== undefined && req.body?.vibeRating !== null
            ? Number(req.body.vibeRating)
            : undefined,
        keyTakeaway: typeof req.body?.keyTakeaway === 'string' ? req.body.keyTakeaway : undefined,
        recommendedResource:
          typeof req.body?.recommendedResource === 'string'
            ? req.body.recommendedResource
            : undefined,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'تعذر حفظ خطوة الأسبوع' });
    }
  });

  // Legacy /api/events/* routes preserved for seamless backward compatibility
  app.get('/api/events/nearby', (req: AuthenticatedRequest, res: Response) => {
    const latRaw = Number(req.query.lat ?? MILA_DEFAULT_CENTER.latitude);
    const lngRaw = Number(req.query.lng ?? MILA_DEFAULT_CENTER.longitude);
    const radiusRaw = Number(req.query.radius ?? 50);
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
      ? Math.min(800, Math.max(1, radiusRaw))
      : 50;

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
      meetups: result.events,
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
    res.json({ events, meetups: events });
  });

  app.get('/api/events/by-slug/:slug', (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const detail = store.getEventBySlug(slug, req.currentUser?.id ?? null);
    if (!detail) {
      res.status(404).json({
        error: 'EVENT_NOT_FOUND',
        message: 'اللقاء المطلوب غير موجود أو تم إخفاؤه',
      });
      return;
    }
    res.json({ event: detail, meetup: detail });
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

      res.status(201).json({ event: created, meetup: created });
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
      const result = await store.setRsvp(String(req.params.id), req.currentUser!, {
        status,
        needsWelcomeBuddy: Boolean(req.body?.needsWelcomeBuddy),
        preSessionGoal:
          typeof req.body?.preSessionGoal === 'string' ? req.body.preSessionGoal : '',
      });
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
