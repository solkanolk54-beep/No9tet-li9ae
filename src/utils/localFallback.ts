import { filterYouthHouses } from '../data/youthHouses';
import type {
  CreateEventPayload,
  EventAttendee,
  EventCategory,
  EventDetail,
  EventItem,
  NearbyEventsResponse,
  PublicUser,
  ReportReason,
  RsvpResponse,
  RsvpStatus,
  YouthHouse,
  YouthHouseRegion,
} from '../shared/types';
import { buildRealisticSeedSlot } from './categories';
import {
  generateEventSlug,
  haversineDistanceKm,
  isValidCoordinates,
  roundCoord,
} from './geo';

const STORAGE_KEY = 'nuqtat_liqa_static_store_v1';
const AUTO_HIDE_THRESHOLD = 5;

interface LocalUser extends PublicUser {
  identifier: string;
}

interface LocalRsvp {
  eventId: string;
  userId: string;
  status: 'going' | 'declined';
  rsvpAt: string;
}

interface LocalReport {
  eventId: string;
  userId: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
}

interface LocalStoreData {
  users: LocalUser[];
  events: EventItem[];
  rsvps: LocalRsvp[];
  reports: LocalReport[];
  currentUserId: string | null;
  cacheVersion: number;
}

interface PendingOtp {
  identifier: string;
  code: string;
  displayName?: string;
  expiresAt: number;
}

const pendingOtps = new Map<string, PendingOtp>();

function normalizeIdentifier(raw: string): string {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const trimmed = ascii.trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : trimmed.replace(/\s+/g, '');
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ن';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

function buildInitialData(): LocalStoreData {
  const now = Date.now();
  const hoursFromNow = (h: number) => new Date(now + h * 3600_000).toISOString();

  const users: LocalUser[] = [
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

  const events: EventItem[] = [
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
      description: 'مناقشة مفتوحة لكتاب الشهر وسط المساحات الخضراء، الحضور متاح للجميع.',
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
      description: 'عروض سريعة مدتها 10 دقائق لمشاريع جانبية، ثم جلسة نقاش مفتوحة حول الأداء وتجربة المستخدم.',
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
      description: 'جولة مشي لمدة ساعة بين المسارات الغابية مع توقف لالتقاط صور الغروب بالهاتف أو الكاميرا.',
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

  const rsvps: LocalRsvp[] = [
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_1', status: 'going', rsvpAt: hoursFromNow(-2) },
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_2', status: 'going', rsvpAt: hoursFromNow(-1.5) },
    { eventId: 'evt_seed_coffee', userId: 'usr_seed_3', status: 'going', rsvpAt: hoursFromNow(-1) },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_3', status: 'going', rsvpAt: hoursFromNow(-2) },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_1', status: 'going', rsvpAt: hoursFromNow(-1.8) },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_4', status: 'going', rsvpAt: hoursFromNow(-1.5) },
    { eventId: 'evt_seed_sports', userId: 'usr_seed_5', status: 'going', rsvpAt: hoursFromNow(-1.2) },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_2', status: 'going', rsvpAt: hoursFromNow(-1.5) },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_1', status: 'going', rsvpAt: hoursFromNow(-1.4) },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_4', status: 'going', rsvpAt: hoursFromNow(-1.3) },
    { eventId: 'evt_seed_culture', userId: 'usr_seed_5', status: 'going', rsvpAt: hoursFromNow(-1.2) },
    { eventId: 'evt_seed_tech', userId: 'usr_seed_4', status: 'going', rsvpAt: hoursFromNow(-1) },
    { eventId: 'evt_seed_tech', userId: 'usr_seed_1', status: 'going', rsvpAt: hoursFromNow(-0.8) },
    { eventId: 'evt_seed_outdoors', userId: 'usr_seed_5', status: 'going', rsvpAt: hoursFromNow(-0.5) },
    { eventId: 'evt_seed_outdoors', userId: 'usr_seed_2', status: 'going', rsvpAt: hoursFromNow(-0.4) },
  ];

  return { users, events, rsvps, reports: [], currentUserId: null, cacheVersion: 1 };
}

let memoryStore: LocalStoreData | null = null;

function loadStore(): LocalStoreData {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as LocalStoreData;
      }
    } catch {
      // ignore parse/storage errors
    }
  }
  if (!memoryStore) {
    memoryStore = buildInitialData();
  }
  saveStore(memoryStore);
  return memoryStore;
}

function saveStore(data: LocalStoreData): void {
  memoryStore = data;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota/private mode errors
    }
  }
}

function toPublicUser(user: LocalUser): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    avatarInitials: user.avatarInitials,
    createdAt: user.createdAt,
  };
}

function getCurrentUser(data: LocalStoreData): PublicUser | null {
  if (!data.currentUserId) return null;
  const user = data.users.find((u) => u.id === data.currentUserId);
  return user ? toPublicUser(user) : null;
}

function getRsvpStatus(data: LocalStoreData, eventId: string, userId?: string | null): RsvpStatus {
  if (!userId) return null;
  const row = data.rsvps.find((r) => r.eventId === eventId && r.userId === userId);
  return row ? row.status : null;
}

function getAttendees(data: LocalStoreData, eventId: string): EventAttendee[] {
  return data.rsvps
    .filter((r) => r.eventId === eventId && r.status === 'going')
    .sort((a, b) => new Date(b.rsvpAt).getTime() - new Date(a.rsvpAt).getTime())
    .map((r) => {
      const u = data.users.find((usr) => usr.id === r.userId);
      return {
        id: r.userId,
        displayName: u?.displayName || 'مشارك',
        avatarInitials: u?.avatarInitials || 'م',
        rsvpAt: r.rsvpAt,
      };
    });
}

export class LocalFallbackError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export const localFallbackApi = {
  getMe(): { user: PublicUser | null } {
    const data = loadStore();
    return { user: getCurrentUser(data) };
  },

  requestOtp(identifier: string, displayName?: string) {
    const cleanId = normalizeIdentifier(identifier);
    if (cleanId.length < 4 || cleanId.length > 120) {
      throw new LocalFallbackError(400, 'INVALID_IDENTIFIER', 'يرجى إدخال رقم جوال أو بريد إلكتروني صحيح');
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pendingOtps.set(cleanId, {
      identifier: cleanId,
      code,
      displayName: displayName?.trim() || undefined,
      expiresAt: Date.now() + 5 * 60_000,
    });
    return {
      ok: true,
      identifier: cleanId,
      expiresInSeconds: 300,
      devOtpHint: code,
    };
  },

  verifyOtp(identifier: string, code: string, displayName?: string): { user: PublicUser } {
    const cleanId = normalizeIdentifier(identifier);
    const cleanCode = code.trim();
    if (!cleanId || !/^\d{6}$/.test(cleanCode)) {
      throw new LocalFallbackError(400, 'INVALID_OTP_FORMAT', 'أدخل رمز التحقق المكون من 6 أرقام');
    }

    const entry = pendingOtps.get(cleanId);
    if (!entry) {
      throw new LocalFallbackError(400, 'OTP_NOT_FOUND', 'لم يتم طلب رمز تحقق لهذا الحساب أو انتهت صلاحيته');
    }
    if (Date.now() > entry.expiresAt) {
      pendingOtps.delete(cleanId);
      throw new LocalFallbackError(400, 'OTP_EXPIRED', 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد');
    }
    if (entry.code !== cleanCode) {
      throw new LocalFallbackError(401, 'INVALID_OTP', 'رمز التحقق غير صحيح، تأكد من الأرقام الستة');
    }
    pendingOtps.delete(cleanId);

    const data = loadStore();
    const resolvedName = displayName?.trim() || entry.displayName;
    let user = data.users.find((u) => u.identifier === cleanId);
    if (!user) {
      const derivedName =
        resolvedName || (cleanId.includes('@') ? cleanId.split('@')[0] : `عضو ${cleanId.slice(-4)}`);
      user = {
        id: `usr_${Math.random().toString(36).slice(2, 12)}`,
        identifier: cleanId,
        displayName: derivedName,
        avatarInitials: getInitials(derivedName),
        createdAt: new Date().toISOString(),
      };
      data.users.push(user);
    } else if (resolvedName && resolvedName.length >= 2) {
      user.displayName = resolvedName;
      user.avatarInitials = getInitials(resolvedName);
    }
    data.currentUserId = user.id;
    saveStore(data);
    return { user: toPublicUser(user) };
  },

  logout(): { ok: boolean } {
    const data = loadStore();
    data.currentUserId = null;
    saveStore(data);
    return { ok: true };
  },

  getNearbyEvents(params: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    category: EventCategory | 'all';
  }): NearbyEventsResponse {
    const data = loadStore();
    const events = data.events
      .filter((e) => !e.isHidden)
      .filter((e) => params.category === 'all' || e.category === params.category)
      .map((e) => ({
        ...e,
        distanceKm: haversineDistanceKm(params.latitude, params.longitude, e.latitude, e.longitude),
        userRsvpStatus: getRsvpStatus(data, e.id, data.currentUserId),
      }))
      .filter((e) => (e.distanceKm ?? 0) <= params.radiusKm)
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

    return {
      events,
      cacheStatus: 'MISS',
      cacheVersion: data.cacheVersion,
      center: { latitude: roundCoord(params.latitude), longitude: roundCoord(params.longitude) },
      radiusKm: params.radiusKm,
    };
  },

  getMyEvents(): { events: EventItem[] } {
    const data = loadStore();
    if (!data.currentUserId) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const events = data.events
      .filter((e) => !e.isHidden)
      .filter(
        (e) =>
          e.hostId === data.currentUserId ||
          data.rsvps.some((r) => r.eventId === e.id && r.userId === data.currentUserId && r.status === 'going')
      )
      .map((e) => ({
        ...e,
        userRsvpStatus: getRsvpStatus(data, e.id, data.currentUserId),
      }));
    return { events };
  },

  getEventBySlug(slug: string): { event: EventDetail } {
    const data = loadStore();
    const ev = data.events.find((e) => e.slug === slug && !e.isHidden);
    if (!ev) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'الفعالية المطلوبة غير موجودة أو تم إخفاؤها');
    }
    return {
      event: {
        ...ev,
        userRsvpStatus: getRsvpStatus(data, ev.id, data.currentUserId),
        attendees: getAttendees(data, ev.id),
        userHasReported: data.currentUserId
          ? data.reports.some((r) => r.eventId === ev.id && r.userId === data.currentUserId)
          : false,
      },
    };
  },

  createEvent(payload: CreateEventPayload): { event: EventDetail } {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const title = payload.title?.trim();
    if (!title || title.length < 3 || title.length > 100) {
      throw new LocalFallbackError(400, 'INVALID_TITLE', 'يجب أن يكون عنوان الفعالية بين 3 و100 حرف');
    }
    if (!isValidCoordinates(payload.latitude, payload.longitude)) {
      throw new LocalFallbackError(400, 'INVALID_COORDINATES', 'الإحداثيات الجغرافية غير صالحة');
    }

    const id = `evt_${Math.random().toString(36).slice(2, 12)}`;
    const nowIso = new Date().toISOString();
    const newEvent: EventItem = {
      id,
      slug: generateEventSlug(title),
      title,
      description: payload.description?.trim() || '',
      category: payload.category,
      latitude: roundCoord(payload.latitude),
      longitude: roundCoord(payload.longitude),
      locationLabel: payload.locationLabel?.trim() || 'موقع محدد على الخريطة',
      startsAt: new Date(payload.startsAt).toISOString(),
      maxAttendees: payload.maxAttendees,
      goingCount: 1,
      reportCount: 0,
      isHidden: false,
      hostId: user.id,
      hostName: user.displayName,
      createdAt: nowIso,
    };
    data.events.push(newEvent);
    data.rsvps.push({ eventId: id, userId: user.id, status: 'going', rsvpAt: nowIso });
    data.cacheVersion += 1;
    saveStore(data);
    return {
      event: {
        ...newEvent,
        userRsvpStatus: 'going',
        attendees: getAttendees(data, id),
        userHasReported: false,
      },
    };
  },

  submitRsvp(eventId: string, status: 'going' | 'declined'): RsvpResponse {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const ev = data.events.find((e) => e.id === eventId && !e.isHidden);
    if (!ev) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'الفعالية غير موجودة أو تم إخفاؤها');
    }
    const existing = data.rsvps.find((r) => r.eventId === eventId && r.userId === user.id);
    if (status === 'going' && existing?.status !== 'going') {
      const currentCount = data.rsvps.filter((r) => r.eventId === eventId && r.status === 'going').length;
      if (ev.maxAttendees !== null && currentCount >= ev.maxAttendees) {
        throw new LocalFallbackError(409, 'CAPACITY_REACHED', 'عذراً، اكتمل العدد الأقصى للمشاركين في هذه الفعالية');
      }
    }
    const nowIso = new Date().toISOString();
    if (existing) {
      existing.status = status;
      existing.rsvpAt = nowIso;
    } else {
      data.rsvps.push({ eventId, userId: user.id, status, rsvpAt: nowIso });
    }
    ev.goingCount = data.rsvps.filter((r) => r.eventId === eventId && r.status === 'going').length;
    data.cacheVersion += 1;
    saveStore(data);
    return {
      eventId,
      goingCount: ev.goingCount,
      maxAttendees: ev.maxAttendees,
      userRsvpStatus: status,
      attendees: getAttendees(data, eventId),
    };
  },

  reportEvent(eventId: string, reason: ReportReason, details?: string) {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const ev = data.events.find((e) => e.id === eventId);
    if (!ev) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'الفعالية غير موجودة');
    }
    if (data.reports.some((r) => r.eventId === eventId && r.userId === user.id)) {
      throw new LocalFallbackError(409, 'DUPLICATE_REPORT', 'لقد أبلغت عن هذه الفعالية مسبقاً');
    }
    data.reports.push({
      eventId,
      userId: user.id,
      reason,
      details: (details || '').trim().slice(0, 400),
      createdAt: new Date().toISOString(),
    });
    ev.reportCount = data.reports.filter((r) => r.eventId === eventId).length;
    if (ev.reportCount >= AUTO_HIDE_THRESHOLD) {
      ev.isHidden = true;
    }
    saveStore(data);
    return { reportCount: ev.reportCount, isHidden: ev.isHidden };
  },

  getYouthHouses(params: {
    region?: YouthHouseRegion | 'all';
    wilaya?: string;
    q?: string;
    latitude?: number;
    longitude?: number;
  } = {}): { youthHouses: YouthHouse[]; total: number } {
    const youthHouses = filterYouthHouses({
      region: params.region || 'all',
      wilayaCode: params.wilaya || 'all',
      query: params.q || '',
      centerLat: params.latitude,
      centerLng: params.longitude,
    });
    return { youthHouses, total: youthHouses.length };
  },
};
