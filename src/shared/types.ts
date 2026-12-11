export type MeetupFormat =
  | 'coffee_focus'
  | 'evening_coffee'
  | 'tech_talk'
  | 'build_dev'
  | 'idea_to_step'
  | 'memory_place'
  | 'sports_activity'
  | 'open_talk';
export type MeetupVibe = 'quiet_focus' | 'active_discussion' | 'hands_on';
export type VenueType = 'youth_center' | 'cafe' | 'open_space' | 'cultural_hall';
export type MeetupStatus = 'upcoming' | 'ongoing' | 'completed' | 'cancelled';

export type InterestCategory =
  | 'focus_study'
  | 'projects_skills'
  | 'sports_movement'
  | 'culture_community';

export type AvailableSlotId =
  | 'fri_morning'
  | 'fri_afternoon'
  | 'sat_morning'
  | 'sat_afternoon'
  | 'sun_evening'
  | 'tue_evening'
  | 'thu_evening';

// Legacy category type kept for backwards compatibility with older endpoints/tests
export type EventCategory = 'coffee' | 'sports' | 'culture' | 'tech' | 'outdoors';

export type RsvpStatus = 'going' | 'declined' | null;

export type ReportReason =
  | 'spam'
  | 'inappropriate'
  | 'misleading_location'
  | 'safety'
  | 'other';

export interface UserCalmPreferences {
  city: string;
  interests: InterestCategory[];
  availableSlots: AvailableSlotId[];
  prefersBuddyOnFirstVisit: boolean;
  quietMode: boolean;
}

export interface PublicUser {
  id: string;
  displayName: string;
  avatarInitials: string;
  city: string;
  interests: InterestCategory[];
  availableSlots: AvailableSlotId[];
  prefersBuddyOnFirstVisit: boolean;
  quietMode: boolean;
  createdAt: string;
}

export interface VenueItem {
  id: string;
  name: string;
  city: string;
  venueType: VenueType;
  addressLabel: string;
  latitude: number;
  longitude: number;
  quietLevel: number; // 1..5
  distanceKm?: number;
  wilayaCode?: string;
}

export interface MeetupAgendaBlock {
  timeRange: string;
  title: string;
  detail: string;
}

export interface MeetupAttendee {
  id: string;
  displayName: string;
  avatarInitials: string;
  rsvpAt: string;
  needsWelcomeBuddy?: boolean;
  preSessionGoal?: string;
  postSessionStep?: string;
}

export interface SessionSummaryItem {
  id: string;
  meetupId: string;
  authorId: string;
  authorName: string;
  keyTakeaway: string;
  recommendedResource: string;
  approvedPhotoUrl: string | null;
  createdAt: string;
}

export interface MeetupItem {
  id: string;
  slug: string;
  venueId: string;
  venueName: string;
  venueType: VenueType;
  city: string;
  quietLevel: number;
  // Backward-compatible display/title fields mapped cleanly to singleTopic
  singleTopic: string;
  title: string;
  description: string;
  welcomeNote: string;
  focusPrompt: string;
  formatType: MeetupFormat;
  vibeTag: MeetupVibe;
  category: EventCategory;
  seriesId: string | null;
  seriesTitle: string | null;
  seriesWeek: number | null;
  learnActionSplit: boolean;
  agenda: MeetupAgendaBlock[];
  latitude: number;
  longitude: number;
  locationLabel: string;
  startsAt: string;
  durationMinutes: number;
  maxCapacity: number;
  maxAttendees: number | null;
  goingCount: number;
  spotsLeft: number;
  status: MeetupStatus;
  reportCount: number;
  isHidden: boolean;
  hostId: string;
  hostName: string;
  createdAt: string;
  distanceKm?: number;
  userRsvpStatus?: RsvpStatus;
  userNeedsWelcomeBuddy?: boolean;
  userPreSessionGoal?: string;
  userPostSessionStep?: string;
  userVibeRating?: number | null;
  buddyRequestsCount?: number;
}

export interface MeetupDetail extends MeetupItem {
  attendees: MeetupAttendee[];
  summaries: SessionSummaryItem[];
  userHasReported?: boolean;
}

// Legacy aliases so existing imports continue compiling smoothly
export type EventAttendee = MeetupAttendee;
export type EventItem = MeetupItem;
export type EventDetail = MeetupDetail;

export interface NearbyMeetupsResponse {
  meetups: MeetupItem[];
  events: MeetupItem[];
  cacheStatus: 'HIT' | 'MISS';
  cacheVersion: number;
  center: {
    latitude: number;
    longitude: number;
  };
  radiusKm: number;
}

export type NearbyEventsResponse = NearbyMeetupsResponse;

export interface CreateMeetupPayload {
  singleTopic: string;
  formatType: MeetupFormat;
  vibeTag?: MeetupVibe;
  venueId?: string;
  venueName?: string;
  venueType?: VenueType;
  city?: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
  startsAt: string;
  durationMinutes: number;
  maxCapacity: number;
  welcomeNote?: string;
  focusPrompt?: string;
  seriesTitle?: string | null;
  seriesWeek?: number | null;
  learnActionSplit?: boolean;
  agenda?: MeetupAgendaBlock[];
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

export interface MeetupRsvpInput {
  status: 'going' | 'declined';
  needsWelcomeBuddy?: boolean;
  preSessionGoal?: string;
}

export interface RsvpResponse {
  meetupId: string;
  eventId: string;
  goingCount: number;
  spotsLeft: number;
  maxCapacity: number;
  maxAttendees: number | null;
  userRsvpStatus: RsvpStatus;
  needsWelcomeBuddy: boolean;
  preSessionGoal: string;
  attendees: MeetupAttendee[];
  buddyAlertCreated?: boolean;
}

export interface CommitmentPayload {
  postSessionStep: string;
  vibeRating?: number;
  keyTakeaway?: string;
  recommendedResource?: string;
}

export interface CommitmentResponse {
  meetupId: string;
  postSessionStep: string;
  vibeRating: number | null;
  summary: SessionSummaryItem | null;
  checkinScheduledFor: string;
}

export type CalmNotificationType =
  | 'weekly_smart_match'
  | 'pre_meetup_focus'
  | 'weekly_step_checkin'
  | 'host_buddy_alert';

export interface CalmNotificationItem {
  id: string;
  userId: string;
  type: CalmNotificationType;
  meetupId: string;
  meetupSlug: string;
  meetupTopic: string;
  title: string;
  body: string;
  scheduledFor: string;
  read: boolean;
  createdAt: string;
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
