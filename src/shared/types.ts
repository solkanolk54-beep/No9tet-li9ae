export type EventCategory =
  | 'coffee'
  | 'sports'
  | 'culture'
  | 'tech'
  | 'outdoors';

export type RsvpStatus = 'going' | 'declined' | null;

export type ReportReason =
  | 'spam'
  | 'inappropriate'
  | 'misleading_location'
  | 'safety'
  | 'other';

export interface PublicUser {
  id: string;
  displayName: string;
  avatarInitials: string;
  createdAt: string;
}

export interface EventAttendee {
  id: string;
  displayName: string;
  avatarInitials: string;
  rsvpAt: string;
}

export interface EventItem {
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
  distanceKm?: number;
  userRsvpStatus?: RsvpStatus;
}

export interface EventDetail extends EventItem {
  attendees: EventAttendee[];
  userHasReported?: boolean;
}

export interface NearbyEventsResponse {
  events: EventItem[];
  cacheStatus: 'HIT' | 'MISS';
  cacheVersion: number;
  center: {
    latitude: number;
    longitude: number;
  };
  radiusKm: number;
}

export interface CreateEventPayload {
  title: string;
  description: string;
  category: EventCategory;
  latitude: number;
  longitude: number;
  locationLabel: string;
  startsAt: string;
  maxAttendees: number | null;
}

export interface RsvpResponse {
  eventId: string;
  goingCount: number;
  maxAttendees: number | null;
  userRsvpStatus: RsvpStatus;
  attendees: EventAttendee[];
}

export type YouthHouseRegion = 'center' | 'east' | 'west' | 'highlands' | 'south';

export interface YouthHouse {
  id: string;
  wilayaCode: string;
  wilayaName: string;
  name: string;
  region: YouthHouseRegion;
  latitude: number;
  longitude: number;
  address: string;
  activities: string[];
  distanceKm?: number;
}

