import type {
  CalmNotificationItem,
  CommitmentPayload,
  CommitmentResponse,
  CreateEventPayload,
  CreateMeetupPayload,
  EventCategory,
  EventDetail,
  EventItem,
  MeetupDetail,
  MeetupFormat,
  MeetupItem,
  MeetupRsvpInput,
  MeetupVibe,
  NearbyMeetupsResponse,
  PublicUser,
  ReportReason,
  RsvpResponse,
  UserCalmPreferences,
  VenueItem,
  VenueType,
  YouthHouse,
  YouthHouseRegion,
} from '../shared/types';
import { localFallbackApi, LocalFallbackError } from './localFallback';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

class BackendUnavailableError extends Error {}

let preferStaticFallback = false;

async function performFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(url, init);
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      await new Promise((r) => setTimeout(r, 350));
      return await fetch(url, init);
    }
    return res;
  } catch (err) {
    await new Promise((r) => setTimeout(r, 350));
    try {
      return await fetch(url, init);
    } catch {
      throw new ApiError(
        0,
        'NETWORK_ERROR',
        err instanceof Error && err.message
          ? 'تعذر الاتصال بالخادم، تحقق من اتصال الإنترنت وأعد المحاولة'
          : 'تعذر الاتصال بالخادم'
      );
    }
  }
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (preferStaticFallback) {
    throw new BackendUnavailableError();
  }

  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  const res = await performFetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });

  const rawText = await res.text().catch(() => '');
  let data: Record<string, unknown> = {};
  let parsedAsJson = false;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
        parsedAsJson = true;
      }
    } catch {
      data = {};
    }
  }

  if (res.status === 404 && (!parsedAsJson || typeof data.error !== 'string')) {
    preferStaticFallback = true;
    throw new BackendUnavailableError();
  }

  if (!res.ok) {
    const fallbackMessage =
      res.status >= 500
        ? `الخدمة غير متاحة مؤقتاً (${res.status})، يرجى إعادة المحاولة`
        : `تعذر إتمام الطلب (${res.status})`;
    throw new ApiError(
      res.status,
      typeof data.error === 'string' ? data.error : 'API_ERROR',
      typeof data.message === 'string' ? data.message : fallbackMessage
    );
  }

  return data as T;
}

async function withStaticFallback<T>(remote: () => Promise<T>, local: () => T): Promise<T> {
  try {
    return await remote();
  } catch (err) {
    if (err instanceof BackendUnavailableError) {
      try {
        return local();
      } catch (localErr) {
        if (localErr instanceof LocalFallbackError) {
          throw new ApiError(localErr.status, localErr.code, localErr.message);
        }
        throw localErr;
      }
    }
    throw err;
  }
}

export const api = {
  getMe: () =>
    withStaticFallback(
      () => apiFetch<{ user: PublicUser | null }>('/api/auth/me'),
      () => localFallbackApi.getMe()
    ),

  requestOtp: (identifier: string, displayName?: string) =>
    withStaticFallback(
      () =>
        apiFetch<{
          ok: boolean;
          identifier: string;
          expiresInSeconds: number;
          challengeToken?: string;
          devOtpHint?: string;
        }>('/api/auth/request-otp', {
          method: 'POST',
          body: JSON.stringify({ identifier, displayName }),
        }),
      () => localFallbackApi.requestOtp(identifier, displayName)
    ),

  verifyOtp: (
    identifier: string,
    code: string,
    displayName?: string,
    challengeToken?: string
  ) =>
    withStaticFallback(
      () =>
        apiFetch<{ user: PublicUser }>('/api/auth/verify-otp', {
          method: 'POST',
          body: JSON.stringify({ identifier, code, displayName, challengeToken }),
        }),
      () => localFallbackApi.verifyOtp(identifier, code, displayName)
    ),

  logout: () =>
    withStaticFallback(
      () =>
        apiFetch<{ ok: boolean }>('/api/auth/logout', {
          method: 'POST',
        }),
      () => localFallbackApi.logout()
    ),

  updateCalmPreferences: (prefs: Partial<UserCalmPreferences>) =>
    withStaticFallback(
      () =>
        apiFetch<{ user: PublicUser }>('/api/users/me/calm-preferences', {
          method: 'PUT',
          body: JSON.stringify(prefs),
        }),
      () => localFallbackApi.updateCalmPreferences(prefs)
    ),

  getCalmNotifications: () =>
    withStaticFallback(
      () =>
        apiFetch<{ notifications: CalmNotificationItem[]; quietMode: boolean }>(
          '/api/notifications/calm'
        ),
      () => localFallbackApi.getCalmNotifications()
    ),

  getMeetups: (params: {
    city?: string;
    format?: MeetupFormat | 'all';
    category?: EventCategory | 'all';
    vibe?: MeetupVibe | 'all';
    time?: 'all' | 'today' | 'week';
    nearLat: number;
    nearLng: number;
    radiusKm: number;
  }) =>
    withStaticFallback(
      () => {
        const qs = new URLSearchParams({
          near_lat: String(params.nearLat),
          near_lng: String(params.nearLng),
          radius_km: String(params.radiusKm),
        });
        if (params.city) qs.set('city', params.city);
        if (params.format) qs.set('format', params.format);
        if (params.category) qs.set('category', params.category);
        if (params.vibe) qs.set('vibe', params.vibe);
        if (params.time) qs.set('time', params.time);
        return apiFetch<NearbyMeetupsResponse>(`/api/meetups?${qs.toString()}`);
      },
      () => localFallbackApi.getMeetups(params)
    ),

  getMyMeetups: () =>
    withStaticFallback(
      () => apiFetch<{ meetups: MeetupItem[]; events: MeetupItem[] }>('/api/meetups/mine'),
      () => localFallbackApi.getMyMeetups()
    ),

  getMeetupBySlug: (slug: string) =>
    withStaticFallback(
      () =>
        apiFetch<{ meetup: MeetupDetail; event: MeetupDetail }>(
          `/api/meetups/by-slug/${encodeURIComponent(slug)}`
        ),
      () => localFallbackApi.getMeetupBySlug(slug)
    ),

  createMeetup: (payload: CreateMeetupPayload) =>
    withStaticFallback(
      () =>
        apiFetch<{ meetup: MeetupDetail; event: MeetupDetail }>('/api/meetups', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localFallbackApi.createMeetup(payload)
    ),

  submitMeetupRsvp: (meetupId: string, input: MeetupRsvpInput) =>
    withStaticFallback(
      () =>
        apiFetch<RsvpResponse>(`/api/meetups/${encodeURIComponent(meetupId)}/rsvp`, {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => localFallbackApi.submitRsvp(meetupId, input)
    ),

  saveCommitment: (meetupId: string, payload: CommitmentPayload) =>
    withStaticFallback(
      () =>
        apiFetch<CommitmentResponse>(`/api/meetups/${encodeURIComponent(meetupId)}/commitment`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localFallbackApi.saveCommitment(meetupId, payload)
    ),

  getVenues: (params: {
    city?: string;
    type?: VenueType | 'all';
    q?: string;
    latitude?: number;
    longitude?: number;
  } = {}) =>
    withStaticFallback(
      () => {
        const qs = new URLSearchParams();
        if (params.city) qs.set('city', params.city);
        if (params.type) qs.set('type', params.type);
        if (params.q) qs.set('q', params.q);
        if (params.latitude !== undefined) qs.set('lat', String(params.latitude));
        if (params.longitude !== undefined) qs.set('lng', String(params.longitude));
        return apiFetch<{ venues: VenueItem[]; total: number }>(`/api/venues?${qs.toString()}`);
      },
      () => localFallbackApi.getVenues(params)
    ),

  // Legacy wrappers preserved
  getNearbyEvents: (params: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    category: EventCategory | 'all';
  }) =>
    withStaticFallback(
      () => {
        const qs = new URLSearchParams({
          lat: String(params.latitude),
          lng: String(params.longitude),
          radius: String(params.radiusKm),
          category: params.category,
        });
        return apiFetch<NearbyMeetupsResponse>(`/api/events/nearby?${qs.toString()}`);
      },
      () => localFallbackApi.getNearbyEvents(params)
    ),

  getMyEvents: () =>
    withStaticFallback(
      () => apiFetch<{ events: EventItem[] }>('/api/events/mine'),
      () => localFallbackApi.getMyEvents()
    ),

  getEventBySlug: (slug: string) =>
    withStaticFallback(
      () => apiFetch<{ event: EventDetail }>(`/api/events/by-slug/${encodeURIComponent(slug)}`),
      () => localFallbackApi.getEventBySlug(slug)
    ),

  createEvent: (payload: CreateEventPayload) =>
    withStaticFallback(
      () =>
        apiFetch<{ event: EventDetail }>('/api/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localFallbackApi.createEvent(payload)
    ),

  submitRsvp: (eventId: string, status: 'going' | 'declined') =>
    withStaticFallback(
      () =>
        apiFetch<RsvpResponse>(`/api/events/${encodeURIComponent(eventId)}/rsvp`, {
          method: 'POST',
          body: JSON.stringify({ status }),
        }),
      () => localFallbackApi.submitRsvp(eventId, { status })
    ),

  reportEvent: (eventId: string, reason: ReportReason, details?: string) =>
    withStaticFallback(
      () =>
        apiFetch<{ reportCount: number; isHidden: boolean }>(
          `/api/events/${encodeURIComponent(eventId)}/report`,
          {
            method: 'POST',
            body: JSON.stringify({ reason, details }),
          }
        ),
      () => localFallbackApi.reportEvent(eventId, reason, details)
    ),

  getYouthHouses: (params: {
    region?: YouthHouseRegion | 'all';
    wilaya?: string;
    q?: string;
    latitude?: number;
    longitude?: number;
  } = {}) =>
    withStaticFallback(
      () => {
        const qs = new URLSearchParams();
        if (params.region) qs.set('region', params.region);
        if (params.wilaya) qs.set('wilaya', params.wilaya);
        if (params.q) qs.set('q', params.q);
        if (params.latitude !== undefined) qs.set('lat', String(params.latitude));
        if (params.longitude !== undefined) qs.set('lng', String(params.longitude));
        return apiFetch<{ youthHouses: YouthHouse[]; total: number }>(
          `/api/youth-houses?${qs.toString()}`
        );
      },
      () => localFallbackApi.getYouthHouses(params)
    ),
};
