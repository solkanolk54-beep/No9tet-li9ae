import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALL_VENUES,
  filterVenues,
  MILA_DEFAULT_CENTER,
  MILA_VENUES,
  normalizeCityName,
} from '../src/data/milaVenues';
import { buildRegionalSeedMeetups, REGIONAL_SEED_HOSTS } from '../src/data/seedMeetups';
import type {
  AvailableSlotId,
  CalmNotificationItem,
  CommitmentPayload,
  CommitmentResponse,
  CreateEventPayload,
  CreateMeetupPayload,
  EventCategory,
  InterestCategory,
  MeetupAgendaBlock,
  MeetupAttendee,
  MeetupDetail,
  MeetupFormat,
  MeetupItem,
  MeetupRsvpInput,
  MeetupStatus,
  MeetupVibe,
  PublicUser,
  ReportReason,
  RsvpResponse,
  RsvpStatus,
  SessionSummaryItem,
  UserCalmPreferences,
  VenueItem,
  VenueType,
} from '../src/shared/types';
import { buildCalmNotificationsFeed } from '../src/utils/calmNotifications';
import {
  buildRealisticSeedSlot,
  formatToLegacyCategory,
  getAlgiersDayNumber,
  legacyCategoryToFormat,
  legacyCategoryToFormats,
  MEETUP_FORMAT_MAP,
} from '../src/utils/categories';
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
  city: string;
  interests: InterestCategory[];
  availableSlots: AvailableSlotId[];
  prefersBuddyOnFirstVisit: boolean;
  quietMode: boolean;
  lastSmartMatchAt?: string | null;
  createdAt: string;
}

export interface StoredMeetup {
  id: string;
  slug: string;
  venueId: string;
  venueName: string;
  venueType: VenueType;
  city: string;
  quietLevel: number;
  seriesId: string | null;
  seriesTitle: string | null;
  seriesWeek: number | null;
  learnActionSplit: boolean;
  singleTopic: string;
  formatType: MeetupFormat;
  vibeTag: MeetupVibe;
  latitude: number;
  longitude: number;
  locationLabel: string;
  startsAt: string;
  durationMinutes: number;
  maxCapacity: number;
  goingCount: number;
  welcomeNote: string;
  focusPrompt: string;
  agenda: MeetupAgendaBlock[];
  status: MeetupStatus;
  reportCount: number;
  isHidden: boolean;
  hostId: string;
  hostName: string;
  createdAt: string;
}

export interface StoredRsvp {
  meetupId: string;
  userId: string;
  status: 'going' | 'declined';
  needsWelcomeBuddy: boolean;
  preSessionGoal: string;
  postSessionStep: string;
  vibeRating: number | null;
  attended: boolean;
  rsvpAt: string;
  commitmentLoggedAt?: string | null;
}

export interface StoredSummary {
  id: string;
  meetupId: string;
  authorId: string;
  authorName: string;
  keyTakeaway: string;
  recommendedResource: string;
  approvedPhotoUrl: string | null;
  createdAt: string;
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
  schemaVersion: number;
  users: StoredUser[];
  venues: VenueItem[];
  meetups: StoredMeetup[];
  rsvps: StoredRsvp[];
  summaries: StoredSummary[];
  notifications: CalmNotificationItem[];
  reports: StoredReport[];
}

export const SCHEMA_VERSION = 4;
export const AUTO_HIDE_REPORT_THRESHOLD = 5;

const VALID_FORMATS: MeetupFormat[] = [
  'coffee_focus',
  'evening_coffee',
  'tech_talk',
  'build_dev',
  'idea_to_step',
  'memory_place',
  'sports_activity',
  'open_talk',
];
const VALID_VIBES: MeetupVibe[] = ['quiet_focus', 'active_discussion', 'hands_on'];
const VALID_INTERESTS: InterestCategory[] = [
  'focus_study',
  'projects_skills',
  'sports_movement',
  'culture_community',
];
const VALID_SLOTS: AvailableSlotId[] = [
  'fri_morning',
  'fri_afternoon',
  'sat_morning',
  'sat_afternoon',
  'sun_evening',
  'tue_evening',
  'thu_evening',
];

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

/**
 * Finds the next occurrence of an Algerian weekend/weekday hour slot (0=Sun..6=Sat)
 * strictly in the future so smart-match & realistic schedule tests stay grounded.
 */
function buildUpcomingDaySlot(
  algiersWeekday: number,
  hour24: number,
  minute: 0 | 30,
  nowMs: number
): string {
  const ALGERIA_OFFSET_MS = 60 * 60_000;
  const algeriaNow = new Date(nowMs + ALGERIA_OFFSET_MS);
  const currentDay = algeriaNow.getUTCDay();
  const deltaDays = (algiersWeekday - currentDay + 7) % 7;
  return buildRealisticSeedSlot(deltaDays, hour24, minute, nowMs);
}

function buildSeedData(): DatabaseSnapshot {
  const now = Date.now();

  const users: StoredUser[] = [
    {
      id: 'usr_seed_1',
      identifier: 'amine@nuqtatliqa.dz',
      displayName: 'أمين بن علي',
      avatarInitials: 'أب',
      city: 'ميلة',
      interests: ['focus_study', 'projects_skills'],
      availableSlots: ['fri_afternoon', 'sat_morning'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 5).toISOString(),
    },
    {
      id: 'usr_seed_2',
      identifier: 'sarah@nuqtatliqa.dz',
      displayName: 'سارة بوزيدي',
      avatarInitials: 'سب',
      city: 'ميلة',
      interests: ['culture_community', 'focus_study'],
      availableSlots: ['sat_morning', 'thu_evening'],
      prefersBuddyOnFirstVisit: true,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 4).toISOString(),
    },
    {
      id: 'usr_seed_3',
      identifier: 'karim@nuqtatliqa.dz',
      displayName: 'كريم منصوري',
      avatarInitials: 'كم',
      city: 'ميلة',
      interests: ['projects_skills', 'sports_movement'],
      availableSlots: ['fri_afternoon', 'tue_evening'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 3).toISOString(),
    },
    {
      id: 'usr_seed_4',
      identifier: 'yasmine@nuqtatliqa.dz',
      displayName: 'ياسمين بلقاسم',
      avatarInitials: 'يب',
      city: 'ميلة',
      interests: ['projects_skills', 'focus_study'],
      availableSlots: ['sat_afternoon', 'sun_evening'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 2).toISOString(),
    },
    {
      id: 'usr_seed_5',
      identifier: 'youcef@nuqtatliqa.dz',
      displayName: 'يوسف مرابط',
      avatarInitials: 'يم',
      city: 'ميلة',
      interests: ['sports_movement', 'culture_community'],
      availableSlots: ['fri_morning', 'sat_afternoon'],
      prefersBuddyOnFirstVisit: true,
      quietMode: false,
      createdAt: new Date(now - 86400_000).toISOString(),
    },
  ];

  const tplCoffee = MEETUP_FORMAT_MAP.coffee_focus;
  const tplEveningCoffee = MEETUP_FORMAT_MAP.evening_coffee;
  const tplTechTalk = MEETUP_FORMAT_MAP.tech_talk;
  const tplBuildDev = MEETUP_FORMAT_MAP.build_dev;
  const tplIdea = MEETUP_FORMAT_MAP.idea_to_step;
  const tplMemory = MEETUP_FORMAT_MAP.memory_place;
  const tplSports = MEETUP_FORMAT_MAP.sports_activity;
  const tplOpen = MEETUP_FORMAT_MAP.open_talk;

  const meetups: StoredMeetup[] = [
    {
      id: 'mtp_mila_coffee_1',
      slug: 'mila-coffee-focus-deep-work-101',
      venueId: 'ven_mila_cafe_sour',
      venueName: 'مقهى السور الهادئ',
      venueType: 'cafe',
      city: 'ميلة',
      quietLevel: 5,
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      singleTopic: 'ساعة تركيز بدون هاتف: إنجاز مهمة أسبوعية مؤجلة',
      formatType: 'coffee_focus',
      vibeTag: 'quiet_focus',
      latitude: 36.4491,
      longitude: 6.2618,
      locationLabel: 'مقهى السور الهادئ — قرب السور البيزنطي، ميلة',
      startsAt: buildUpcomingDaySlot(5, 16, 30, now), // Friday afternoon slot
      durationMinutes: 90,
      maxCapacity: 10,
      goingCount: 4,
      welcomeNote:
        'جلسة صامتة مريحة للطلبة والمستقلين. ضع هاتفك جانباً لـ 45 دقيقة وشارك خطوتك الصغيرة في النهاية.',
      focusPrompt: tplCoffee.focusPrompt,
      agenda: tplCoffee.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_1',
      hostName: 'أمين بن علي',
      createdAt: new Date(now - 7200_000).toISOString(),
    },
    {
      id: 'mtp_mila_evening_coffee_6',
      slug: 'mila-evening-coffee-freelance-606',
      venueId: 'ven_mila_cafe_qoba',
      venueName: 'فضاء القبة للقراءة والقهوة',
      venueType: 'cafe',
      city: 'ميلة',
      quietLevel: 5,
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      singleTopic: 'قهوة مسائية: تعارف وتبادل تجارب العمل الحر بميلة',
      formatType: 'evening_coffee',
      vibeTag: 'active_discussion',
      latitude: 36.4519,
      longitude: 6.2591,
      locationLabel: 'فضاء القبة للقراءة والقهوة — ميلة القديمة',
      startsAt: buildRealisticSeedSlot(0, 19, 30, now),
      durationMinutes: 90,
      maxCapacity: 12,
      goingCount: 4,
      welcomeNote: tplEveningCoffee.defaultWelcomeNote,
      focusPrompt: tplEveningCoffee.focusPrompt,
      agenda: tplEveningCoffee.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_1',
      hostName: 'أمين بن علي',
      createdAt: new Date(now - 6800_000).toISOString(),
    },
    {
      id: 'mtp_mila_tech_talk_7',
      slug: 'mila-tech-talk-local-apps-ai-707',
      venueId: 'ven_mila_yh_43',
      venueName: 'دار الشباب علي بن نوار — ميلة',
      venueType: 'youth_center',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: true,
      singleTopic: 'حوار تقني حول تطوير التطبيقات المحلية والذكاء الاصطناعي',
      formatType: 'tech_talk',
      vibeTag: 'active_discussion',
      latitude: 36.4508,
      longitude: 6.2652,
      locationLabel: 'دار الشباب علي بن نوار — قاعة الإعلام الآلي، ميلة',
      startsAt: buildRealisticSeedSlot(1, 17, 30, now),
      durationMinutes: 90,
      maxCapacity: 20,
      goingCount: 6,
      welcomeNote: tplTechTalk.defaultWelcomeNote,
      focusPrompt: tplTechTalk.focusPrompt,
      agenda: tplTechTalk.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_3',
      hostName: 'كريم منصوري',
      createdAt: new Date(now - 6100_000).toISOString(),
    },
    {
      id: 'mtp_mila_build_dev_8',
      slug: 'mila-build-dev-web-sprint-808',
      venueId: 'ven_mila_yh_43',
      venueName: 'دار الشباب علي بن نوار — ميلة',
      venueType: 'youth_center',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: 'ser_mila_mvp_4w',
      seriesTitle: 'من فكرة إلى نموذج أولي (سلسلة 4 أسابيع)',
      seriesWeek: 2,
      learnActionSplit: true,
      singleTopic: 'بناء وتطوير: إطلاق واجهة موقع خدمة محلية في 90 دقيقة',
      formatType: 'build_dev',
      vibeTag: 'hands_on',
      latitude: 36.4498,
      longitude: 6.2636,
      locationLabel: 'دار الشباب علي بن نوار — فضاء الابتكار، ميلة',
      startsAt: buildRealisticSeedSlot(2, 14, 30, now),
      durationMinutes: 90,
      maxCapacity: 14,
      goingCount: 3,
      welcomeNote: tplBuildDev.defaultWelcomeNote,
      focusPrompt: tplBuildDev.focusPrompt,
      agenda: tplBuildDev.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_4',
      hostName: 'ياسمين بلقاسم',
      createdAt: new Date(now - 5800_000).toISOString(),
    },
    {
      id: 'mtp_mila_idea_2',
      slug: 'mila-idea-to-prototype-week1-202',
      venueId: 'ven_mila_yh_43',
      venueName: 'دار الشباب علي بن نوار — ميلة',
      venueType: 'youth_center',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: 'ser_mila_mvp_4w',
      seriesTitle: 'من فكرة إلى نموذج أولي (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: true,
      singleTopic: 'تحويل فكرة مشروع محلي إلى نموذج أولي خلال 7 أيام',
      formatType: 'idea_to_step',
      vibeTag: 'hands_on',
      latitude: 36.4503,
      longitude: 6.2644,
      locationLabel: 'دار الشباب علي بن نوار — وسط ميلة',
      startsAt: buildUpcomingDaySlot(6, 10, 0, now), // Saturday morning slot
      durationMinutes: 90,
      maxCapacity: 14,
      goingCount: 5,
      welcomeNote:
        'أحضر دفتر ملاحظات وفكرة واحدة فقط. سنخصص 30د للتعلم و30د لتطبيق خطوة عملية فورية.',
      focusPrompt: tplIdea.focusPrompt,
      agenda: tplIdea.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_4',
      hostName: 'ياسمين بلقاسم',
      createdAt: new Date(now - 5400_000).toISOString(),
    },
    {
      id: 'mtp_mila_memory_3',
      slug: 'mila-memory-and-place-11dec-303',
      venueId: 'ven_mila_culture_mili',
      venueName: 'دار الثقافة مبارك الميلي',
      venueType: 'cultural_hall',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: 'ser_mila_cities_4w',
      seriesTitle: 'نادي القراءة والمدن (سلسلة 4 أسابيع)',
      seriesWeek: 2,
      learnActionSplit: false,
      singleTopic: 'ذاكرة 11 ديسمبر في ميلة: كيف نبادر لأثر محلي اليوم؟',
      formatType: 'memory_place',
      vibeTag: 'active_discussion',
      latitude: 36.4535,
      longitude: 6.2692,
      locationLabel: 'دار الثقافة مبارك الميلي — ميلة',
      startsAt: buildRealisticSeedSlot(1, 17, 0, now),
      durationMinutes: 90,
      maxCapacity: 16,
      goingCount: 6,
      welcomeNote: 'لقاء مفتوح لكل شاب مهتم بتاريخ المدينة وتحويل الذاكرة إلى عمل مدني هادئ.',
      focusPrompt: tplMemory.focusPrompt,
      agenda: tplMemory.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_2',
      hostName: 'سارة بوزيدي',
      createdAt: new Date(now - 4200_000).toISOString(),
    },
    {
      id: 'mtp_mila_walk_4',
      slug: 'mila-beniharoun-walk-and-focus-404',
      venueId: 'ven_mila_open_beniharoun',
      venueName: 'ممشى وحديقة بني هارون',
      venueType: 'open_space',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: 'ser_mila_walk_4w',
      seriesTitle: 'مشي وتركيز (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: true,
      singleTopic: 'رياضة ومشي هادئ بدون سماعات في ممشى بني هارون',
      formatType: 'sports_activity',
      vibeTag: 'active_discussion',
      latitude: 36.4628,
      longitude: 6.2785,
      locationLabel: 'ممشى سد بني هارون — ميلة',
      startsAt: buildRealisticSeedSlot(2, 16, 30, now),
      durationMinutes: 60,
      maxCapacity: 12,
      goingCount: 3,
      welcomeNote: tplSports.defaultWelcomeNote,
      focusPrompt: tplSports.focusPrompt,
      agenda: tplSports.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_5',
      hostName: 'يوسف مرابط',
      createdAt: new Date(now - 2400_000).toISOString(),
    },
    {
      id: 'mtp_mila_outdoors_9',
      slug: 'mila-outdoors-monthly-plan-909',
      venueId: 'ven_mila_open_beniharoun',
      venueName: 'ممشى وحديقة بني هارون',
      venueType: 'open_space',
      city: 'ميلة',
      quietLevel: 4,
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      singleTopic: 'خرجة في الطبيعة وتخطيط أسبوع خالٍ من التشتيت',
      formatType: 'open_talk',
      vibeTag: 'active_discussion',
      latitude: 36.4612,
      longitude: 6.2752,
      locationLabel: 'حديقة بني هارون — ميلة',
      startsAt: buildRealisticSeedSlot(3, 15, 30, now),
      durationMinutes: 90,
      maxCapacity: 15,
      goingCount: 2,
      welcomeNote: tplOpen.defaultWelcomeNote,
      focusPrompt: tplOpen.focusPrompt,
      agenda: tplOpen.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_5',
      hostName: 'يوسف مرابط',
      createdAt: new Date(now - 1800_000).toISOString(),
    },
    {
      id: 'mtp_mila_reading_5',
      slug: 'mila-library-reading-circle-505',
      venueId: 'ven_mila_library',
      venueName: 'المكتبة الرئيسية للمطالعة العمومية — ميلة',
      venueType: 'cultural_hall',
      city: 'ميلة',
      quietLevel: 5,
      seriesId: 'ser_mila_cities_4w',
      seriesTitle: 'نادي القراءة والمدن (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: false,
      singleTopic: 'قراءة صامتة لكتاب «العمل العميق» وتلخيص قاعدة واحدة',
      formatType: 'coffee_focus',
      vibeTag: 'quiet_focus',
      latitude: 36.4472,
      longitude: 6.2564,
      locationLabel: 'المكتبة الرئيسية للمطالعة — حي 11 ديسمبر، ميلة',
      startsAt: buildRealisticSeedSlot(0, 18, 0, now),
      durationMinutes: 90,
      maxCapacity: 8,
      goingCount: 8, // Full capacity example (8 / 8)
      welcomeNote: 'جلسة مطالعة هادئة. أحضر كتابك الورقي وابتعد عن الإشعارات لمدة ساعة ونصف.',
      focusPrompt: tplCoffee.focusPrompt,
      agenda: tplCoffee.agenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_2',
      hostName: 'سارة بوزيدي',
      createdAt: new Date(now - 1200_000).toISOString(),
    },
    ...buildRegionalSeedMeetups(now),
  ];

  const rsvps: StoredRsvp[] = [
    {
      meetupId: 'mtp_mila_coffee_1',
      userId: 'usr_seed_1',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'إنهاء مراجعة فصلين دون فتح الهاتف',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 7000_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_coffee_1',
      userId: 'usr_seed_2',
      status: 'going',
      needsWelcomeBuddy: true,
      preSessionGoal: 'كتابة مسودة مقال تقني في 45 دقيقة',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 6200_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_coffee_1',
      userId: 'usr_seed_3',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'ترتيب خطة مشروع تخرج',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 5600_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_coffee_1',
      userId: 'usr_seed_4',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'تصميم واجهة أولية في صمت',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 5000_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_4',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'مساعدة 3 شباب على صياغة MVP واضح',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 5200_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_1',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'رسم خريطة مستخدمي خدمة توصيل محلية بميلة',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4800_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_3',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'تقديم خبرتي في تطوير الويب لفكرة محلية',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4600_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_2',
      status: 'going',
      needsWelcomeBuddy: true,
      preSessionGoal: 'اختبار فكرة دليل الحرفيين في ميلة',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4300_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_5',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'التشبيك مع مصمم واجهات',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4100_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_2',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'صياغة مسودة مبادرة توثيق المعالم التاريخية بميلة',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4000_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_1',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 3800_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_3',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 3700_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_4',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 3600_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_5',
      status: 'going',
      needsWelcomeBuddy: true,
      preSessionGoal: 'التعرف على تاريخ الحي القديم',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 3500_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_6',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 3400_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_walk_4',
      userId: 'usr_seed_5',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: 'تحديد ساعة يومية خالية من التصفح العشوائي',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 2200_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_walk_4',
      userId: 'usr_seed_1',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 2100_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_walk_4',
      userId: 'usr_seed_3',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 2000_000).toISOString(),
    },
    // Full reading session (8/8)
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      meetupId: 'mtp_mila_reading_5',
      userId: `usr_seed_${n}`,
      status: 'going' as const,
      needsWelcomeBuddy: false,
      preSessionGoal: n === 2 ? 'تلخيص قاعدة العمل العميق الأولى' : '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 1000_000 - n * 60_000).toISOString(),
    })),
  ];

  // Add extra seed profiles for users 6..8 so attendees list always has full names
  users.push(
    {
      id: 'usr_seed_6',
      identifier: 'nadia@nuqtatliqa.dz',
      displayName: 'نادية رحماني',
      avatarInitials: 'نر',
      city: 'ميلة',
      interests: ['culture_community'],
      availableSlots: ['fri_afternoon'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000).toISOString(),
    },
    {
      id: 'usr_seed_7',
      identifier: 'bilal@nuqtatliqa.dz',
      displayName: 'بلال شريف',
      avatarInitials: 'بش',
      city: 'ميلة',
      interests: ['focus_study'],
      availableSlots: ['sat_morning'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000).toISOString(),
    },
    {
      id: 'usr_seed_8',
      identifier: 'ines@nuqtatliqa.dz',
      displayName: 'إيناس قاسمي',
      avatarInitials: 'إق',
      city: 'ميلة',
      interests: ['focus_study'],
      availableSlots: ['sat_morning'],
      prefersBuddyOnFirstVisit: false,
      quietMode: false,
      createdAt: new Date(now - 86400_000).toISOString(),
    },
    ...REGIONAL_SEED_HOSTS.map((h) => ({
      ...h,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 2).toISOString(),
    }))
  );

  const summaries: StoredSummary[] = [
    {
      id: 'sum_seed_1',
      meetupId: 'mtp_mila_coffee_1',
      authorId: 'usr_seed_1',
      authorName: 'أمين بن علي',
      keyTakeaway: 'قاعدة الـ 45 دقيقة بدون هاتف تضاعف الإنجاز مقارنة بساعتين مع الإشعارات.',
      recommendedResource: 'كتاب العمل العميق (Deep Work) — كال نيوبورت',
      approvedPhotoUrl: null,
      createdAt: new Date(now - 3600_000).toISOString(),
    },
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    users,
    venues: [...ALL_VENUES],
    meetups,
    rsvps,
    summaries,
    notifications: [],
    reports: [],
  };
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

    let loadedData: Partial<DatabaseSnapshot> | null = null;
    for (const candidate of candidatePaths) {
      if (fs.existsSync(candidate)) {
        try {
          const raw = fs.readFileSync(candidate, 'utf8');
          loadedData = JSON.parse(raw) as Partial<DatabaseSnapshot>;
          this.activePersistPath = candidate;
          break;
        } catch {
          // Try next candidate or seed fresh
        }
      }
    }

    if (loadedData && loadedData.schemaVersion === SCHEMA_VERSION && Array.isArray(loadedData.meetups)) {
      this.data = {
        schemaVersion: SCHEMA_VERSION,
        users: loadedData.users ?? [],
        venues: loadedData.venues?.length ? loadedData.venues : [...ALL_VENUES],
        meetups: loadedData.meetups,
        rsvps: loadedData.rsvps ?? [],
        summaries: loadedData.summaries ?? [],
        notifications: loadedData.notifications ?? [],
        reports: loadedData.reports ?? [],
      };
    } else {
      // Fresh seed or upgrade from legacy v1 schema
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
   * Simulates PostgreSQL row-level locking (`BEGIN ... SELECT ... FOR UPDATE ... COMMIT`)
   * per meetupId so concurrent RSVP requests cannot exceed maxCapacity.
   */
  private async withEventLock<T>(meetupId: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.eventLocks.get(meetupId) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.eventLocks.set(meetupId, tail);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.eventLocks.get(meetupId) === tail) {
        this.eventLocks.delete(meetupId);
      }
    }
  }

  toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      displayName: user.displayName,
      avatarInitials: user.avatarInitials,
      city: user.city || 'ميلة',
      interests: user.interests || ['focus_study', 'projects_skills'],
      availableSlots: user.availableSlots || ['fri_afternoon', 'sat_morning'],
      prefersBuddyOnFirstVisit: Boolean(user.prefersBuddyOnFirstVisit),
      quietMode: Boolean(user.quietMode),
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
        city: 'ميلة',
        interests: ['focus_study', 'projects_skills'],
        availableSlots: ['fri_afternoon', 'sat_morning'],
        prefersBuddyOnFirstVisit: false,
        quietMode: false,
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

  updateCalmPreferences(userId: string, prefs: Partial<UserCalmPreferences>): PublicUser {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      throw new DomainError(404, 'USER_NOT_FOUND', 'حساب المستخدم غير موجود');
    }

    if (typeof prefs.city === 'string') {
      const cleanCity = prefs.city.trim();
      if (cleanCity.length < 2 || cleanCity.length > 60) {
        throw new DomainError(400, 'INVALID_CITY', 'يرجى اختيار مدينة أو ولاية صالحة');
      }
      user.city = cleanCity;
    }

    if (Array.isArray(prefs.interests)) {
      const filtered = prefs.interests.filter((i): i is InterestCategory =>
        VALID_INTERESTS.includes(i)
      );
      if (filtered.length === 0 || filtered.length > 4) {
        throw new DomainError(400, 'INVALID_INTERESTS', 'اختر اهتماماً واحداً على الأقل (حد أقصى 4)');
      }
      user.interests = Array.from(new Set(filtered));
    }

    if (Array.isArray(prefs.availableSlots)) {
      const filteredSlots = prefs.availableSlots.filter((s): s is AvailableSlotId =>
        VALID_SLOTS.includes(s)
      );
      user.availableSlots = Array.from(new Set(filteredSlots)).slice(0, 14);
    }

    if (typeof prefs.prefersBuddyOnFirstVisit === 'boolean') {
      user.prefersBuddyOnFirstVisit = prefs.prefersBuddyOnFirstVisit;
    }

    if (typeof prefs.quietMode === 'boolean') {
      user.quietMode = prefs.quietMode;
    }

    this.flush();
    return this.toPublicUser(user);
  }

  private getUserRsvpRow(meetupId: string, userId?: string | null): StoredRsvp | null {
    if (!userId) return null;
    return this.data.rsvps.find((r) => r.meetupId === meetupId && r.userId === userId) ?? null;
  }

  private getAttendees(meetupId: string): MeetupAttendee[] {
    return this.data.rsvps
      .filter((r) => r.meetupId === meetupId && r.status === 'going')
      .sort((a, b) => new Date(b.rsvpAt).getTime() - new Date(a.rsvpAt).getTime())
      .map((r) => {
        const u = this.data.users.find((usr) => usr.id === r.userId);
        return {
          id: r.userId,
          displayName: u?.displayName || 'مشارك',
          avatarInitials: u?.avatarInitials || 'م',
          rsvpAt: r.rsvpAt,
          needsWelcomeBuddy: r.needsWelcomeBuddy,
          preSessionGoal: r.preSessionGoal || undefined,
          postSessionStep: r.postSessionStep || undefined,
        };
      });
  }

  private hydrateMeetup(m: StoredMeetup, userId?: string | null, distanceKm?: number): MeetupItem {
    const rsvpRow = this.getUserRsvpRow(m.id, userId);
    const buddyRequestsCount = this.data.rsvps.filter(
      (r) => r.meetupId === m.id && r.status === 'going' && r.needsWelcomeBuddy
    ).length;

    return {
      ...m,
      title: m.singleTopic,
      description: m.welcomeNote,
      category: formatToLegacyCategory(m.formatType),
      maxAttendees: m.maxCapacity,
      spotsLeft: Math.max(0, m.maxCapacity - m.goingCount),
      distanceKm,
      userRsvpStatus: rsvpRow ? rsvpRow.status : null,
      userNeedsWelcomeBuddy: rsvpRow?.needsWelcomeBuddy ?? false,
      userPreSessionGoal: rsvpRow?.preSessionGoal ?? '',
      userPostSessionStep: rsvpRow?.postSessionStep ?? '',
      userVibeRating: rsvpRow?.vibeRating ?? null,
      buddyRequestsCount,
    };
  }

  getMeetups(params: {
    city?: string;
    format?: MeetupFormat | 'all';
    vibe?: MeetupVibe | 'all';
    time?: 'all' | 'today' | 'week';
    nearLat?: number;
    nearLng?: number;
    radiusKm?: number;
    category?: EventCategory | 'all';
    userId?: string | null;
  }): {
    meetups: MeetupItem[];
    cacheStatus: 'HIT' | 'MISS';
    cacheVersion: number;
  } {
    const lat = params.nearLat ?? MILA_DEFAULT_CENTER.latitude;
    const lng = params.nearLng ?? MILA_DEFAULT_CENTER.longitude;
    const radiusKm = params.radiusKm ?? 50;
    const formatFilter: MeetupFormat | 'all' =
      params.format && params.format !== 'all' ? params.format : 'all';
    const categoryFormats: MeetupFormat[] | null =
      formatFilter === 'all' && params.category && params.category !== 'all'
        ? legacyCategoryToFormats(params.category)
        : null;

    const queryKey = {
      latitude: roundCoord(lat),
      longitude: roundCoord(lng),
      radiusKm,
      category: `${params.city || 'all'}:${formatFilter}:${params.category || 'all'}:${params.vibe || 'all'}:${params.time || 'all'}`,
    };

    const cached = this.spatialCache.get(queryKey);
    let baseList: MeetupItem[];
    let cacheStatus: 'HIT' | 'MISS';

    if (cached.hit && cached.events) {
      baseList = cached.events;
      cacheStatus = 'HIT';
    } else {
      cacheStatus = 'MISS';
      const nowMs = Date.now();
      const todayNum = getAlgiersDayNumber(nowMs);
      const cityQuery = normalizeCityName(params.city || '').toLowerCase();

      baseList = this.data.meetups
        .filter((m) => !m.isHidden && m.status !== 'cancelled')
        .filter((m) => {
          if (!cityQuery || cityQuery === 'all' || cityQuery === 'الكل') return true;
          return m.city.toLowerCase().includes(cityQuery) || m.locationLabel.toLowerCase().includes(cityQuery);
        })
        .filter((m) => formatFilter === 'all' || m.formatType === formatFilter)
        .filter((m) => !categoryFormats || categoryFormats.includes(m.formatType))
        .filter((m) => !params.vibe || params.vibe === 'all' || m.vibeTag === params.vibe)
        .filter((m) => {
          if (!params.time || params.time === 'all') return true;
          const mMs = Date.parse(m.startsAt);
          if (params.time === 'today') {
            return getAlgiersDayNumber(mMs) === todayNum;
          }
          if (params.time === 'week') {
            return mMs >= nowMs - 3600_000 && mMs <= nowMs + 7 * 86_400_000;
          }
          return true;
        })
        .map((m) => {
          const distanceKm = haversineDistanceKm(lat, lng, m.latitude, m.longitude);
          return this.hydrateMeetup(m, null, distanceKm);
        })
        .filter((m) => (m.distanceKm ?? 0) <= radiusKm)
        .sort((a, b) => {
          const distDiff = (a.distanceKm ?? 0) - (b.distanceKm ?? 0);
          if (Math.abs(distDiff) > 0.5) return distDiff;
          return Date.parse(a.startsAt) - Date.parse(b.startsAt);
        });

      this.spatialCache.set(queryKey, baseList);
    }

    const hydrated = baseList.map((m) => {
      const stored = this.data.meetups.find((row) => row.id === m.id);
      return stored ? this.hydrateMeetup(stored, params.userId, m.distanceKm) : m;
    });

    return {
      meetups: hydrated,
      cacheStatus,
      cacheVersion: cached.version,
    };
  }

  // Backward-compatible wrapper
  getNearbyEvents(params: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    category?: EventCategory | 'all';
    userId?: string | null;
  }) {
    const res = this.getMeetups({
      nearLat: params.latitude,
      nearLng: params.longitude,
      radiusKm: params.radiusKm,
      category: params.category,
      userId: params.userId,
    });
    return {
      events: res.meetups,
      cacheStatus: res.cacheStatus,
      cacheVersion: res.cacheVersion,
    };
  }

  getUserMeetups(userId: string): MeetupItem[] {
    return this.data.meetups
      .filter((m) => !m.isHidden)
      .filter(
        (m) =>
          m.hostId === userId ||
          this.data.rsvps.some((r) => r.meetupId === m.id && r.userId === userId && r.status === 'going')
      )
      .map((m) => this.hydrateMeetup(m, userId))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  }

  getUserEvents(userId: string): MeetupItem[] {
    return this.getUserMeetups(userId);
  }

  getMeetupBySlug(slug: string, userId?: string | null): MeetupDetail | null {
    const meetup = this.data.meetups.find((m) => m.slug === slug && !m.isHidden);
    if (!meetup) return null;

    const attendees = this.getAttendees(meetup.id);
    const summaries: SessionSummaryItem[] = this.data.summaries
      .filter((s) => s.meetupId === meetup.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const userHasReported = userId
      ? this.data.reports.some((rep) => rep.eventId === meetup.id && rep.userId === userId)
      : false;

    return {
      ...this.hydrateMeetup(meetup, userId),
      attendees,
      summaries,
      userHasReported,
    };
  }

  getEventBySlug(slug: string, userId?: string | null): MeetupDetail | null {
    return this.getMeetupBySlug(slug, userId);
  }

  getVenues(params: {
    city?: string;
    venueType?: VenueType | 'all';
    query?: string;
    centerLat?: number;
    centerLng?: number;
    limit?: number;
  }): VenueItem[] {
    return filterVenues(params);
  }

  createMeetup(payload: CreateMeetupPayload, user: PublicUser): MeetupDetail {
    const singleTopic = payload.singleTopic?.trim() || '';
    if (singleTopic.length < 3 || singleTopic.length > 90) {
      throw new DomainError(
        400,
        'INVALID_TOPIC',
        'يجب أن يدور اللقاء حول موضوع واحد واضح بين 3 و90 حرفاً'
      );
    }

    if (!isValidCoordinates(payload.latitude, payload.longitude)) {
      throw new DomainError(400, 'INVALID_COORDINATES', 'الإحداثيات الجغرافية غير صالحة');
    }

    if (!VALID_FORMATS.includes(payload.formatType)) {
      throw new DomainError(400, 'INVALID_FORMAT', 'صيغة اللقاء غير صالحة');
    }

    const template = MEETUP_FORMAT_MAP[payload.formatType];
    const vibeTag = payload.vibeTag || template.defaultVibe;
    if (!VALID_VIBES.includes(vibeTag)) {
      throw new DomainError(400, 'INVALID_VIBE', 'طابع الجلسة غير صالح');
    }

    const durationMinutes = Number(payload.durationMinutes ?? 90);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 180) {
      throw new DomainError(
        400,
        'INVALID_DURATION',
        'مدة اللقاء يجب أن تكون بين 30 و180 دقيقة'
      );
    }

    const maxCapacity = Number(payload.maxCapacity);
    if (!Number.isInteger(maxCapacity) || maxCapacity < 4 || maxCapacity > 50) {
      throw new DomainError(
        400,
        'INVALID_CAPACITY',
        'سعة المجموعة يجب أن تكون بين 4 و50 مشاركاً للحفاظ على التركيز'
      );
    }

    const startsDate = new Date(payload.startsAt);
    if (Number.isNaN(startsDate.getTime())) {
      throw new DomainError(400, 'INVALID_DATE', 'تاريخ ووقت اللقاء غير صالح');
    }
    if (startsDate.getTime() <= Date.now()) {
      throw new DomainError(
        400,
        'PAST_DATE',
        'يجب تحديد موعد مستقبلي للقاء (بعد الوقت الحالي)'
      );
    }

    const matchedVenue =
      (payload.venueId && this.data.venues.find((v) => v.id === payload.venueId)) ||
      MILA_VENUES.find((v) => v.venueType === (payload.venueType || template.recommendedVenueType));

    const venueId = matchedVenue?.id || `ven_custom_${crypto.randomUUID().slice(0, 8)}`;
    const venueName =
      payload.venueName?.trim() ||
      matchedVenue?.name ||
      payload.locationLabel?.trim() ||
      'فضاء لقاء مختار';
    const venueType: VenueType = payload.venueType || matchedVenue?.venueType || template.recommendedVenueType;
    const city = payload.city?.trim() || matchedVenue?.city || user.city || 'ميلة';
    const quietLevel = matchedVenue?.quietLevel ?? 4;
    const locationLabel = payload.locationLabel?.trim() || `${venueName} — ${city}`;
    const welcomeNote = (payload.welcomeNote || template.defaultWelcomeNote).trim().slice(0, 400);
    const focusPrompt = (payload.focusPrompt || template.focusPrompt).trim().slice(0, 180);

    const learnActionSplit = Boolean(payload.learnActionSplit);
    const defaultAgenda: MeetupAgendaBlock[] = learnActionSplit
      ? [
          {
            timeRange: '00–30 د',
            title: 'تعلّم ونقاش مركّز',
            detail: 'طرح الموضوع الواحد وفهمه بعمق مع الأمثلة.',
          },
          {
            timeRange: '30–60 د',
            title: 'تطبيق فوري وتحدٍ عملي',
            detail: 'تنفيذ أول جزء ملموس خلال الجلسة بمرافقة المجموعة.',
          },
          ...template.agenda.slice(-1),
        ]
      : template.agenda;

    const seriesTitle = payload.seriesTitle?.trim() || null;
    const seriesId = seriesTitle ? `ser_${crypto.createHash('md5').update(seriesTitle).digest('hex').slice(0, 8)}` : null;
    const seriesWeek = seriesTitle ? Math.min(4, Math.max(1, Number(payload.seriesWeek || 1))) : null;

    const id = `mtp_${crypto.randomUUID().slice(0, 12)}`;
    const slug = generateEventSlug(singleTopic);
    const nowIso = new Date().toISOString();

    const newMeetup: StoredMeetup = {
      id,
      slug,
      venueId,
      venueName,
      venueType,
      city,
      quietLevel,
      seriesId,
      seriesTitle,
      seriesWeek,
      learnActionSplit,
      singleTopic,
      formatType: payload.formatType,
      vibeTag,
      latitude: roundCoord(payload.latitude),
      longitude: roundCoord(payload.longitude),
      locationLabel,
      startsAt: startsDate.toISOString(),
      durationMinutes,
      maxCapacity,
      goingCount: 1,
      welcomeNote,
      focusPrompt,
      agenda: payload.agenda?.length ? payload.agenda : defaultAgenda,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: user.id,
      hostName: user.displayName,
      createdAt: nowIso,
    };

    this.data.meetups.push(newMeetup);
    this.data.rsvps.push({
      meetupId: id,
      userId: user.id,
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: nowIso,
    });

    this.flush();
    this.spatialCache.invalidate();

    return {
      ...this.hydrateMeetup(newMeetup, user.id),
      attendees: this.getAttendees(id),
      summaries: [],
      userHasReported: false,
    };
  }

  // Backward-compatible wrapper mapping legacy CreateEventPayload -> createMeetup
  createEvent(payload: CreateEventPayload, user: PublicUser): MeetupDetail {
    const formatType = legacyCategoryToFormat(payload.category);
    const maxCap = payload.maxAttendees === null ? 12 : payload.maxAttendees;
    return this.createMeetup(
      {
        singleTopic: payload.title,
        formatType,
        latitude: payload.latitude,
        longitude: payload.longitude,
        locationLabel: payload.locationLabel,
        startsAt: payload.startsAt,
        durationMinutes: 90,
        maxCapacity: maxCap,
        welcomeNote: payload.description || MEETUP_FORMAT_MAP[formatType].defaultWelcomeNote,
      },
      user
    );
  }

  async setRsvp(
    meetupId: string,
    user: PublicUser,
    input: 'going' | 'declined' | MeetupRsvpInput
  ): Promise<RsvpResponse> {
    const status = typeof input === 'string' ? input : input.status;
    const needsWelcomeBuddy = typeof input === 'object' ? Boolean(input.needsWelcomeBuddy) : false;
    const preSessionGoal =
      typeof input === 'object' && typeof input.preSessionGoal === 'string'
        ? input.preSessionGoal.trim().slice(0, 200)
        : '';

    if (status !== 'going' && status !== 'declined') {
      throw new DomainError(400, 'INVALID_STATUS', 'حالة الحضور غير صالحة');
    }

    return this.withEventLock(meetupId, async () => {
      const meetup = this.data.meetups.find((m) => m.id === meetupId && !m.isHidden);
      if (!meetup) {
        throw new DomainError(404, 'EVENT_NOT_FOUND', 'اللقاء غير موجود أو تم إخفاؤه');
      }
      if (meetup.status === 'cancelled') {
        throw new DomainError(400, 'MEETUP_CANCELLED', 'تم إلغاء هذا اللقاء');
      }

      const existing = this.data.rsvps.find(
        (r) => r.meetupId === meetupId && r.userId === user.id
      );

      let buddyAlertCreated = false;
      const nowIso = new Date().toISOString();

      if (status === 'going') {
        const currentGoingCount = this.data.rsvps.filter(
          (r) => r.meetupId === meetupId && r.status === 'going'
        ).length;

        if (existing?.status !== 'going' && currentGoingCount >= meetup.maxCapacity) {
          throw new DomainError(
            409,
            'CAPACITY_REACHED',
            'عذراً، اكتمل العدد الأقصى للمشاركين في هذا اللقاء'
          );
        }

        if (existing) {
          existing.status = 'going';
          existing.needsWelcomeBuddy = needsWelcomeBuddy;
          if (preSessionGoal) existing.preSessionGoal = preSessionGoal;
          existing.rsvpAt = nowIso;
        } else {
          this.data.rsvps.push({
            meetupId,
            userId: user.id,
            status: 'going',
            needsWelcomeBuddy,
            preSessionGoal,
            postSessionStep: '',
            vibeRating: null,
            attended: false,
            rsvpAt: nowIso,
          });
        }

        if (needsWelcomeBuddy && meetup.hostId !== user.id) {
          buddyAlertCreated = true;
          this.data.notifications.push({
            id: `notif_buddy_${crypto.randomUUID().slice(0, 8)}`,
            userId: meetup.hostId,
            type: 'host_buddy_alert',
            meetupId: meetup.id,
            meetupSlug: meetup.slug,
            meetupTopic: meetup.singleTopic,
            title: 'طلب رفيق استقبال (أول 5 دقائق)',
            body: `طلب ${user.displayName} استقبالاً ترحيبياً في أول 5 دقائق عند الوصول إلى «${meetup.venueName}».`,
            scheduledFor: nowIso,
            read: false,
            createdAt: nowIso,
          });
        }
      } else {
        if (existing) {
          existing.status = 'declined';
          existing.needsWelcomeBuddy = false;
          existing.rsvpAt = nowIso;
        } else {
          this.data.rsvps.push({
            meetupId,
            userId: user.id,
            status: 'declined',
            needsWelcomeBuddy: false,
            preSessionGoal: '',
            postSessionStep: '',
            vibeRating: null,
            attended: false,
            rsvpAt: nowIso,
          });
        }
      }

      meetup.goingCount = this.data.rsvps.filter(
        (r) => r.meetupId === meetupId && r.status === 'going'
      ).length;

      this.flush();
      this.spatialCache.invalidate();

      return {
        meetupId,
        eventId: meetupId,
        goingCount: meetup.goingCount,
        spotsLeft: Math.max(0, meetup.maxCapacity - meetup.goingCount),
        maxCapacity: meetup.maxCapacity,
        maxAttendees: meetup.maxCapacity,
        userRsvpStatus: status,
        needsWelcomeBuddy: status === 'going' ? needsWelcomeBuddy : false,
        preSessionGoal,
        attendees: this.getAttendees(meetupId),
        buddyAlertCreated,
      };
    });
  }

  async saveCommitment(
    meetupId: string,
    user: PublicUser,
    payload: CommitmentPayload
  ): Promise<CommitmentResponse> {
    const step = payload.postSessionStep?.trim() || '';
    if (step.length < 3 || step.length > 240) {
      throw new DomainError(
        400,
        'INVALID_STEP',
        'اكتب خطوتك الصغيرة للأسبوع القادم في جملة واضحة (3 إلى 240 حرفاً)'
      );
    }

    let vibeRating: number | null = null;
    if (payload.vibeRating !== undefined && payload.vibeRating !== null) {
      const r = Number(payload.vibeRating);
      if (!Number.isInteger(r) || r < 1 || r > 5) {
        throw new DomainError(400, 'INVALID_RATING', 'تقييم الأجواء يجب أن يكون من 1 إلى 5');
      }
      vibeRating = r;
    }

    return this.withEventLock(meetupId, async () => {
      const meetup = this.data.meetups.find((m) => m.id === meetupId && !m.isHidden);
      if (!meetup) {
        throw new DomainError(404, 'EVENT_NOT_FOUND', 'اللقاء غير موجود');
      }

      let rsvp = this.data.rsvps.find((r) => r.meetupId === meetupId && r.userId === user.id);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (!rsvp || rsvp.status !== 'going') {
        throw new DomainError(
          403,
          'RSVP_REQUIRED',
          'أكد حضورك في اللقاء أولاً لتتمكن من تسجيل خطوتك الأسبوعية'
        );
      }

      rsvp.postSessionStep = step;
      rsvp.vibeRating = vibeRating;
      rsvp.attended = true;
      rsvp.commitmentLoggedAt = nowIso;

      let summary: SessionSummaryItem | null = null;
      const takeaway = payload.keyTakeaway?.trim() || '';
      const resource = payload.recommendedResource?.trim().slice(0, 180) || '';
      if (takeaway.length >= 3) {
        summary = {
          id: `sum_${crypto.randomUUID().slice(0, 10)}`,
          meetupId,
          authorId: user.id,
          authorName: user.displayName,
          keyTakeaway: takeaway.slice(0, 300),
          recommendedResource: resource,
          approvedPhotoUrl: null,
          createdAt: nowIso,
        };
        this.data.summaries.push(summary);
      }

      // Schedule a calm 4-day follow-up check-in notification
      const checkinScheduledFor = new Date(nowMs + 4 * 86_400_000).toISOString();
      this.data.notifications = this.data.notifications.filter(
        (n) => !(n.userId === user.id && n.meetupId === meetupId && n.type === 'weekly_step_checkin')
      );
      this.data.notifications.push({
        id: `notif_step_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        type: 'weekly_step_checkin',
        meetupId: meetup.id,
        meetupSlug: meetup.slug,
        meetupTopic: meetup.singleTopic,
        title: 'مراجعة خطوتك الصغيرة (بعد 4 أيام)',
        body: `خطوتك المسجلة من «${meetup.singleTopic}»: ${step}`,
        scheduledFor: checkinScheduledFor,
        read: false,
        createdAt: nowIso,
      });

      this.flush();
      return {
        meetupId,
        postSessionStep: step,
        vibeRating,
        summary,
        checkinScheduledFor,
      };
    });
  }

  getCalmNotifications(userId: string, nowMs = Date.now()): {
    notifications: CalmNotificationItem[];
    quietMode: boolean;
  } {
    const storedUser = this.data.users.find((u) => u.id === userId);
    const user = storedUser
      ? this.toPublicUser(storedUser)
      : {
          id: userId,
          displayName: 'عضو',
          avatarInitials: 'ع',
          city: 'ميلة',
          interests: ['focus_study', 'projects_skills'] as InterestCategory[],
          availableSlots: ['fri_afternoon', 'sat_morning'] as AvailableSlotId[],
          prefersBuddyOnFirstVisit: false,
          quietMode: false,
          createdAt: new Date(nowMs).toISOString(),
        };

    const allMeetups = this.data.meetups
      .filter((m) => !m.isHidden)
      .map((m) => this.hydrateMeetup(m, userId));

    const persisted = this.data.notifications.filter((n) => n.userId === userId);

    const notifications = buildCalmNotificationsFeed({
      user,
      meetups: allMeetups,
      persistedNotifications: persisted,
      lastSmartMatchAt: storedUser?.lastSmartMatchAt ?? null,
      nowMs,
    });

    return {
      notifications,
      quietMode: user.quietMode,
    };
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
      const meetup = this.data.meetups.find((e) => e.id === params.eventId);
      if (!meetup) {
        throw new DomainError(404, 'EVENT_NOT_FOUND', 'اللقاء غير موجود');
      }

      const duplicate = this.data.reports.find(
        (r) => r.eventId === params.eventId && r.userId === params.user.id
      );
      if (duplicate) {
        throw new DomainError(
          409,
          'DUPLICATE_REPORT',
          'لقد أبلغت عن هذا اللقاء مسبقاً'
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

      meetup.reportCount = this.data.reports.filter((r) => r.eventId === params.eventId).length;
      if (meetup.reportCount >= AUTO_HIDE_REPORT_THRESHOLD) {
        meetup.isHidden = true;
        this.spatialCache.invalidate();
      }

      this.flush();
      return {
        reportCount: meetup.reportCount,
        isHidden: meetup.isHidden,
      };
    });
  }
}
