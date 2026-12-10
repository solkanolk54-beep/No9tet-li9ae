import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CreateEventPayload,
  EventAttendee,
  EventCategory,
  EventDetail,
  EventItem,
  PublicUser,
  ReportReason,
  RsvpResponse,
  RsvpStatus,
} from '../src/shared/types';
import { buildRealisticSeedSlot } from '../src/utils/categories';
import {
  generateEventSlug,
  haversineDistanceKm,
  isValidCoordinates,
  roundCoord,
} from '../src/utils/geo';
import { VersionedSpatialCache } from './spatialCache';

export interface StoredUser {
  id: string;
  identifier: string;
  displayName: string;
  avatarInitials: string;
  createdAt: string;
}

export interface StoredEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: EventCategory;
  latitude: number;
  longitude: number;
  locationLabel: string;
  startsAt: string;
  maxAttendees: number | null;
  goingCount: number;
  reportCount: number;
  isHidden: boolean;
  hostId: string;
  hostName: string;
  createdAt: string;
}

export interface StoredRsvp {
  eventId: string;
  userId: string;
  status: 'going' | 'declined';
  rsvpAt: string;
}

export interface StoredReport {
  id: string;
  eventId: string;
  userId: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
}

interface DatabaseSnapshot {
  users: StoredUser[];
  events: StoredEvent[];
  rsvps: StoredRsvp[];
  reports: StoredReport[];
}

export const AUTO_HIDE_REPORT_THRESHOLD = 5;

export class DomainError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ن';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

function buildSeedData(): DatabaseSnapshot {
  const now = Date.now();

  const users: StoredUser[] = [
    {
      id: 'usr_seed_1',
      identifier: 'amine@nuqtatliqa.dz',
      displayName: 'أمين بن علي',
      avatarInitials: 'أب',
      createdAt: new Date(now - 86400_000 * 5).toISOString(),
    },
    {
      id: 'usr_seed_2',
      identifier: 'sarah@nuqtatliqa.dz',
      displayName: 'سارة بوزيدي',
      avatarInitials: 'سب',
      createdAt: new Date(now - 86400_000 * 4).toISOString(),
    },
    {
      id: 'usr_seed_3',
      identifier: 'karim@nuqtatliqa.dz',
      displayName: 'كريم منصوري',
      avatarInitials: 'كم',
      createdAt: new Date(now - 86400_000 * 3).toISOString(),
    },
    {
      id: 'usr_seed_4',
      identifier: 'yasmine@nuqtatliqa.dz',
      displayName: 'ياسمين بلقاسم',
      avatarInitials: 'يب',
      createdAt: new Date(now - 86400_000 * 2).toISOString(),
    },
    {
      id: 'usr_seed_5',
      identifier: 'youcef@nuqtatliqa.dz',
      displayName: 'يوسف مرابط',
      avatarInitials: 'يم',
      createdAt: new Date(now - 86400_000).toISOString(),
    },
  ];

  const events: StoredEvent[] = [
    {
      id: 'evt_seed_coffee',
      slug: 'specialty-coffee-hydra-101',
      title: 'جلسة قهوة مختصة وتعارف تقني',
      description:
        'تجمع ودي لعشاق القهوة والمطورين في العاصمة لتبادل التجارب حول مشاريع المنتجات الرقمية في أجواء هادئة.',
      category: 'coffee',
      latitude: 36.7485,
      longitude: 3.0472,
      locationLabel: 'حي حيدرة — قرب ساحة رياض الفتح',
      startsAt: buildRealisticSeedSlot(0, 17, 30, now),
      maxAttendees: 8,
      goingCount: 3,
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_1',
      hostName: 'أمين بن علي',
      createdAt: new Date(now - 7200_000).toISOString(),
    },
    {
      id: 'evt_seed_sports',
      slug: 'sablettes-evening-run-202',
      title: 'جري مسائي خفيف على كورنيش الصابلات',
      description:
        'مسافة 5 كم بوتيرة مريحة تناسب الجميع، مع استراحة شاي وإطلالة على خليج الجزائر بعد التمرين.',
      category: 'sports',
      latitude: 36.7406,
      longitude: 3.0954,
      locationLabel: 'منتزه الصابلات — الواجهة البحرية',
      startsAt: buildRealisticSeedSlot(1, 18, 0, now),
      maxAttendees: 12,
      goingCount: 4,
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_3',
      hostName: 'كريم منصوري',
      createdAt: new Date(now - 5400_000).toISOString(),
    },
    {
      id: 'evt_seed_culture',
      slug: 'reading-club-hamma-303',
      title: 'نادي قراءة: أدب المدن والعمارة',
      description:
        'مناقشة مفتوحة لكتاب الشهر وسط المساحات الخضراء، الحضور متاح للجميع.',
      category: 'culture',
      latitude: 36.7478,
      longitude: 3.0762,
      locationLabel: 'حديقة التجارب الحامة — الممشى الرئيسي',
      startsAt: buildRealisticSeedSlot(1, 10, 30, now),
      maxAttendees: 4,
      goingCount: 4,
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_2',
      hostName: 'سارة بوزيدي',
      createdAt: new Date(now - 3600_000).toISOString(),
    },
    {
      id: 'evt_seed_tech',
      slug: 'ai-builders-meetup-algiers-404',
      title: 'لقاء بناة التطبيقات والواجهات التفاعلية',
      description:
        'عروض سريعة مدتها 10 دقائق لمشاريع جانبية، ثم جلسة نقاش مفتوحة حول الأداء وتجربة المستخدم.',
      category: 'tech',
      latitude: 36.7718,
      longitude: 3.0588,
      locationLabel: 'الجزائر الوسطى — محيط البريد المركزي',
      startsAt: buildRealisticSeedSlot(2, 19, 0, now),
      maxAttendees: 10,
      goingCount: 2,
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_4',
      hostName: 'ياسمين بلقاسم',
      createdAt: new Date(now - 1800_000).toISOString(),
    },
    {
      id: 'evt_seed_outdoors',
      slug: 'bainem-forest-sunset-walk-505',
      title: 'مشي الغروب وتصوير فوتوغرافي',
      description:
        'جولة مشي لمدة ساعة بين المسارات الغابية مع توقف لالتقاط صور الغروب بالهاتف أو الكاميرا.',
      category: 'outdoors',
      latitude: 36.7945,
      longitude: 2.9712,
      locationLabel: 'غابة باينام — المسار العلوي',
      startsAt: buildRealisticSeedSlot(3, 16, 30, now),
      maxAttendees: 6,
      goingCount: 2,
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_5',
      hostName: 'يوسف مرابط',
      createdAt: new Date(now - 900_000).toISOString(),
    },
  ];

  const rsvps: StoredRsvp[] = [
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_1', status: 'going', rsvpAt: new Date(now - 7000_000).toISOString() },
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_2', status: 'going', rsvpAt: new Date(now - 6500_000).toISOString() },
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_3', status: 'going', rsvpAt: new Date(now - 6000_000).toISOString() },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_3', status: 'going', rsvpAt: new Date(now - 5200_000).toISOString() },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_1', status: 'going', rsvpAt: new Date(now - 4900_000).toISOString() },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_4', status: 'going', rsvpAt: new Date(now - 4700_000).toISOString() },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_5', status: 'going', rsvpAt: new Date(now - 4500_000).toISOString() },
    // Full capacity event (4 / 4)
    { eventId: 'evt_seed_culture', userId: 'usr_seed_2', status: 'going', rsvpAt: new Date(now - 3500_000).toISOString() },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_1', status: 'going', rsvpAt: new Date(now - 3400_000).toISOString() },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_4', status: 'going', rsvpAt: new Date(now - 3300_000).toISOString() },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_5', status: 'going', rsvpAt: new Date(now - 3200_000).toISOString() },
    { eventId: 'evt_seed_tech', userId: 'usr_seed_4', status: 'going', rsvpAt: new Date(now - 1700_000).toISOString() },
    { eventId: 'evt_seed_tech', userId: 'usr_seed_1', status: 'going', rsvpAt: new Date(now - 1600_000).toISOString() },
    { eventId: 'evt_seed_outdoors', userId: 'usr_seed_5', status: 'going', rsvpAt: new Date(now - 800_000).toISOString() },
    { eventId: 'evt_seed_outdoors', userId: 'usr_seed_2', status: 'going', rsvpAt: new Date(now - 700_000).toISOString() },
  ];

  return { users, events, rsvps, reports: [] };
}

export class EventPlatformStore {
  private data: DatabaseSnapshot;
  private eventLocks = new Map<string, Promise<void>>();
  public readonly spatialCache = new VersionedSpatialCache(60_000);

  private activePersistPath?: string;

  constructor(private readonly persistPath?: string) {
    this.activePersistPath = persistPath;
    const candidatePaths = persistPath
      ? [persistPath, path.join(os.tmpdir(), path.basename(persistPath))]
      : [];

    let loadedData: DatabaseSnapshot | null = null;
    for (const candidate of candidatePaths) {
      if (fs.existsSync(candidate)) {
        try {
          const raw = fs.readFileSync(candidate, 'utf8');
          loadedData = JSON.parse(raw) as DatabaseSnapshot;
          this.activePersistPath = candidate;
          break;
        } catch {
          // Try next candidate or seed fresh
        }
      }
    }

    if (loadedData) {
      this.data = loadedData;
    } else {
      this.data = buildSeedData();
      this.flush();
    }
  }

  private writeSnapshotFile(targetPath: string): void {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, targetPath);
  }

  private flush(): void {
    if (!this.activePersistPath) return;
    try {
      this.writeSnapshotFile(this.activePersistPath);
    } catch (err) {
      const fallbackPath = path.join(os.tmpdir(), path.basename(this.activePersistPath));
      if (this.activePersistPath !== fallbackPath) {
        try {
          this.writeSnapshotFile(fallbackPath);
          this.activePersistPath = fallbackPath;
          return;
        } catch (fallbackErr) {
          console.warn('Persist fallback failed, running in memory:', fallbackErr);
          this.activePersistPath = undefined;
          return;
        }
      }
      console.warn('Persist write failed, running in memory:', err);
      this.activePersistPath = undefined;
    }
  }

  /**
   * Simulates PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) per eventId
   * so concurrent RSVP mutations cannot race past maxAttendees.
   */
  private async withEventLock<T>(eventId: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.eventLocks.get(eventId) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.eventLocks.set(eventId, tail);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.eventLocks.get(eventId) === tail) {
        this.eventLocks.delete(eventId);
      }
    }
  }

  toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      displayName: user.displayName,
      avatarInitials: user.avatarInitials,
      createdAt: user.createdAt,
    };
  }

  findOrCreateUser(identifier: string, displayName?: string): PublicUser {
    const cleanId = identifier.trim().toLowerCase();
    let user = this.data.users.find((u) => u.identifier === cleanId);
    if (!user) {
      const derivedName =
        displayName?.trim() ||
        (cleanId.includes('@') ? cleanId.split('@')[0] : `عضو ${cleanId.slice(-4)}`);
      user = {
        id: `usr_${crypto.randomUUID().slice(0, 12)}`,
        identifier: cleanId,
        displayName: derivedName,
        avatarInitials: getInitials(derivedName),
        createdAt: new Date().toISOString(),
      };
      this.data.users.push(user);
      this.flush();
    } else if (displayName && displayName.trim().length >= 2) {
      user.displayName = displayName.trim();
      user.avatarInitials = getInitials(user.displayName);
      this.flush();
    }
    return this.toPublicUser(user);
  }

  getUserById(userId: string): PublicUser | null {
    const user = this.data.users.find((u) => u.id === userId);
    return user ? this.toPublicUser(user) : null;
  }

  private getUserRsvpStatus(eventId: string, userId?: string | null): RsvpStatus {
    if (!userId) return null;
    const row = this.data.rsvps.find((r) => r.eventId === eventId && r.userId === userId);
    return row ? row.status : null;
  }

  private getAttendees(eventId: string): EventAttendee[] {
    return this.data.rsvps
      .filter((r) => r.eventId === eventId && r.status === 'going')
      .sort((a, b) => new Date(b.rsvpAt).getTime() - new Date(a.rsvpAt).getTime())
      .map((r) => {
        const u = this.data.users.find((usr) => usr.id === r.userId);
        return {
          id: r.userId,
          displayName: u?.displayName || 'مشارك',
          avatarInitials: u?.avatarInitials || 'م',
          rsvpAt: r.rsvpAt,
        };
      });
  }

  getNearbyEvents(params: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    category?: EventCategory | 'all';
    userId?: string | null;
  }): {
    events: EventItem[];
    cacheStatus: 'HIT' | 'MISS';
    cacheVersion: number;
  } {
    const queryParams = {
      latitude: params.latitude,
      longitude: params.longitude,
      radiusKm: params.radiusKm,
      category: params.category || 'all',
    };

    const cached = this.spatialCache.get(queryParams);
    let baseEvents: EventItem[];
    let cacheStatus: 'HIT' | 'MISS';

    if (cached.hit && cached.events) {
      baseEvents = cached.events;
      cacheStatus = 'HIT';
    } else {
      cacheStatus = 'MISS';
      baseEvents = this.data.events
        .filter((e) => !e.isHidden)
        .filter((e) => !params.category || params.category === 'all' || e.category === params.category)
        .map((e) => {
          const distanceKm = haversineDistanceKm(
            params.latitude,
            params.longitude,
            e.latitude,
            e.longitude
          );
          return { ...e, distanceKm };
        })
        .filter((e) => (e.distanceKm ?? 0) <= params.radiusKm)
        .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

      this.spatialCache.set(queryParams, baseEvents);
    }

    // Attach caller-specific RSVP status dynamically without polluting shared spatial cache
    const eventsWithUserStatus = baseEvents.map((ev) => ({
      ...ev,
      userRsvpStatus: this.getUserRsvpStatus(ev.id, params.userId),
    }));

    return {
      events: eventsWithUserStatus,
      cacheStatus,
      cacheVersion: cached.version,
    };
  }

  getUserEvents(userId: string): EventItem[] {
    return this.data.events
      .filter((e) => !e.isHidden)
      .filter(
        (e) =>
          e.hostId === userId ||
          this.data.rsvps.some((r) => r.eventId === e.id && r.userId === userId && r.status === 'going')
      )
      .map((e) => ({
        ...e,
        userRsvpStatus: this.getUserRsvpStatus(e.id, userId),
      }))
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  }

  getEventBySlug(slug: string, userId?: string | null): EventDetail | null {
    const event = this.data.events.find((e) => e.slug === slug && !e.isHidden);
    if (!event) return null;

    const attendees = this.getAttendees(event.id);
    const userHasReported = userId
      ? this.data.reports.some((rep) => rep.eventId === event.id && rep.userId === userId)
      : false;

    return {
      ...event,
      userRsvpStatus: this.getUserRsvpStatus(event.id, userId),
      attendees,
      userHasReported,
    };
  }

  createEvent(payload: CreateEventPayload, user: PublicUser): EventDetail {
    const title = payload.title?.trim();
    const description = payload.description?.trim() || '';
    const locationLabel = payload.locationLabel?.trim() || 'موقع محدد على الخريطة';

    if (!title || title.length < 3 || title.length > 100) {
      throw new DomainError(400, 'INVALID_TITLE', 'يجب أن يكون عنوان الفعالية بين 3 و100 حرف');
    }
    if (!isValidCoordinates(payload.latitude, payload.longitude)) {
      throw new DomainError(400, 'INVALID_COORDINATES', 'الإحداثيات الجغرافية غير صالحة');
    }

    const validCategories: EventCategory[] = ['coffee', 'sports', 'culture', 'tech', 'outdoors'];
    if (!validCategories.includes(payload.category)) {
      throw new DomainError(400, 'INVALID_CATEGORY', 'فئة الفعالية غير صالحة');
    }

    if (
      payload.maxAttendees !== null &&
      (!Number.isInteger(payload.maxAttendees) || payload.maxAttendees < 2 || payload.maxAttendees > 500)
    ) {
      throw new DomainError(400, 'INVALID_CAPACITY', 'الحد الأقصى للمشاركين يجب أن يكون بين 2 و500');
    }

    const startsDate = new Date(payload.startsAt);
    if (Number.isNaN(startsDate.getTime())) {
      throw new DomainError(400, 'INVALID_DATE', 'تاريخ ووقت الفعالية غير صالح');
    }

    const id = `evt_${crypto.randomUUID().slice(0, 12)}`;
    const slug = generateEventSlug(title);
    const nowIso = new Date().toISOString();

    const newEvent: StoredEvent = {
      id,
      slug,
      title,
      description,
      category: payload.category,
      latitude: roundCoord(payload.latitude),
      longitude: roundCoord(payload.longitude),
      locationLabel,
      startsAt: startsDate.toISOString(),
      maxAttendees: payload.maxAttendees,
      goingCount: 1,
      reportCount: 0,
      isHidden: false,
      hostId: user.id,
      hostName: user.displayName,
      createdAt: nowIso,
    };

    this.data.events.push(newEvent);
    this.data.rsvps.push({
      eventId: id,
      userId: user.id,
      status: 'going',
      rsvpAt: nowIso,
    });
    this.flush();
    this.spatialCache.invalidate();

    return {
      ...newEvent,
      userRsvpStatus: 'going',
      attendees: this.getAttendees(id),
      userHasReported: false,
    };
  }

  async setRsvp(
    eventId: string,
    user: PublicUser,
    status: 'going' | 'declined'
  ): Promise<RsvpResponse> {
    if (status !== 'going' && status !== 'declined') {
      throw new DomainError(400, 'INVALID_STATUS', 'حالة الحضور غير صالحة');
    }

    return this.withEventLock(eventId, async () => {
      const event = this.data.events.find((e) => e.id === eventId && !e.isHidden);
      if (!event) {
        throw new DomainError(404, 'EVENT_NOT_FOUND', 'الفعالية غير موجودة أو تم إخفاؤها');
      }

      const existing = this.data.rsvps.find(
        (r) => r.eventId === eventId && r.userId === user.id
      );

      if (status === 'going') {
        if (existing?.status === 'going') {
          return {
            eventId,
            goingCount: event.goingCount,
            maxAttendees: event.maxAttendees,
            userRsvpStatus: 'going',
            attendees: this.getAttendees(eventId),
          };
        }

        const currentGoingCount = this.data.rsvps.filter(
          (r) => r.eventId === eventId && r.status === 'going'
        ).length;

        if (event.maxAttendees !== null && currentGoingCount >= event.maxAttendees) {
          throw new DomainError(
            409,
            'CAPACITY_REACHED',
            'عذراً، اكتمل العدد الأقصى للمشاركين في هذه الفعالية'
          );
        }

        const nowIso = new Date().toISOString();
        if (existing) {
          existing.status = 'going';
          existing.rsvpAt = nowIso;
        } else {
          this.data.rsvps.push({
            eventId,
            userId: user.id,
            status: 'going',
            rsvpAt: nowIso,
          });
        }
      } else {
        const nowIso = new Date().toISOString();
        if (existing) {
          existing.status = 'declined';
          existing.rsvpAt = nowIso;
        } else {
          this.data.rsvps.push({
            eventId,
            userId: user.id,
            status: 'declined',
            rsvpAt: nowIso,
          });
        }
      }

      event.goingCount = this.data.rsvps.filter(
        (r) => r.eventId === eventId && r.status === 'going'
      ).length;

      this.flush();
      this.spatialCache.invalidate();

      return {
        eventId,
        goingCount: event.goingCount,
        maxAttendees: event.maxAttendees,
        userRsvpStatus: status,
        attendees: this.getAttendees(eventId),
      };
    });
  }

  async reportEvent(params: {
    eventId: string;
    user: PublicUser;
    reason: ReportReason;
    details?: string;
  }): Promise<{ reportCount: number; isHidden: boolean }> {
    const validReasons: ReportReason[] = [
      'spam',
      'inappropriate',
      'misleading_location',
      'safety',
      'other',
    ];
    if (!validReasons.includes(params.reason)) {
      throw new DomainError(400, 'INVALID_REASON', 'سبب البلاغ غير صالح');
    }

    return this.withEventLock(params.eventId, async () => {
      const event = this.data.events.find((e) => e.id === params.eventId);
      if (!event) {
        throw new DomainError(404, 'EVENT_NOT_FOUND', 'الفعالية غير موجودة');
      }

      const duplicate = this.data.reports.find(
        (r) => r.eventId === params.eventId && r.userId === params.user.id
      );
      if (duplicate) {
        throw new DomainError(
          409,
          'DUPLICATE_REPORT',
          'لقد أبلغت عن هذه الفعالية مسبقاً'
        );
      }

      this.data.reports.push({
        id: `rep_${crypto.randomUUID().slice(0, 12)}`,
        eventId: params.eventId,
        userId: params.user.id,
        reason: params.reason,
        details: (params.details || '').trim().slice(0, 400),
        createdAt: new Date().toISOString(),
      });

      event.reportCount = this.data.reports.filter((r) => r.eventId === params.eventId).length;
      if (event.reportCount >= AUTO_HIDE_REPORT_THRESHOLD) {
        event.isHidden = true;
        this.spatialCache.invalidate();
      }

      this.flush();
      return {
        reportCount: event.reportCount,
        isHidden: event.isHidden,
      };
    });
  }
}
