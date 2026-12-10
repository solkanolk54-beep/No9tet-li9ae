import type {
  CreateEventPayload,
  EventCategory,
  EventDetail,
  EventItem,
  NearbyEventsResponse,
  PublicUser,
  ReportReason,
  RsvpResponse,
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

  // Detect static hosting (e.g. static Vercel/Netlify/GitHub Pages without /api server)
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
        return apiFetch<NearbyEventsResponse>(`/api/events/nearby?${qs.toString()}`);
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
      () => localFallbackApi.submitRsvp(eventId, status)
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
