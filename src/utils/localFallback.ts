import {
  filterVenues,
  MILA_DEFAULT_CENTER,
  MILA_VENUES,
  normalizeCityName,
} from '../data/milaVenues';
import { buildRegionalSeedMeetups, REGIONAL_SEED_HOSTS } from '../data/seedMeetups';
import { filterYouthHouses } from '../data/youthHouses';
import type {
  AvailableSlotId,
  CalmNotificationItem,
  CommitmentPayload,
  CommitmentResponse,
  CreateEventPayload,
  CreateMeetupPayload,
  EventCategory,
  EventDetail,
  EventItem,
  InterestCategory,
  MeetupAttendee,
  MeetupDetail,
  MeetupFormat,
  MeetupItem,
  MeetupRsvpInput,
  MeetupVibe,
  NearbyMeetupsResponse,
  PublicUser,
  ReportReason,
  RsvpResponse,
  RsvpStatus,
  SessionSummaryItem,
  UserCalmPreferences,
  VenueItem,
  VenueType,
  YouthHouse,
  YouthHouseRegion,
} from '../shared/types';
import { buildCalmNotificationsFeed } from './calmNotifications';
import {
  buildRealisticSeedSlot,
  formatToLegacyCategory,
  getAlgiersDayNumber,
  legacyCategoryToFormat,
  legacyCategoryToFormats,
  MEETUP_FORMAT_MAP,
} from './categories';
import {
  generateEventSlug,
  haversineDistanceKm,
  isValidCoordinates,
  roundCoord,
} from './geo';

const STORAGE_KEY = 'nuqtat_liqa_static_store_v4';
const AUTO_HIDE_THRESHOLD = 5;

interface LocalUser extends PublicUser {
  identifier: string;
}

interface LocalRsvp {
  meetupId: string;
  userId: string;
  status: 'going' | 'declined';
  needsWelcomeBuddy: boolean;
  preSessionGoal: string;
  postSessionStep: string;
  vibeRating: number | null;
  attended: boolean;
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
  meetups: MeetupItem[];
  rsvps: LocalRsvp[];
  summaries: SessionSummaryItem[];
  notifications: CalmNotificationItem[];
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
  const tplCoffee = MEETUP_FORMAT_MAP.coffee_focus;
  const tplEveningCoffee = MEETUP_FORMAT_MAP.evening_coffee;
  const tplTechTalk = MEETUP_FORMAT_MAP.tech_talk;
  const tplBuildDev = MEETUP_FORMAT_MAP.build_dev;
  const tplIdea = MEETUP_FORMAT_MAP.idea_to_step;
  const tplMemory = MEETUP_FORMAT_MAP.memory_place;
  const tplSports = MEETUP_FORMAT_MAP.sports_activity;
  const tplOpen = MEETUP_FORMAT_MAP.open_talk;

  const users: LocalUser[] = [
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
    ...REGIONAL_SEED_HOSTS.map((h) => ({
      ...h,
      quietMode: false,
      createdAt: new Date(now - 86400_000 * 2).toISOString(),
    })),
  ];

  const meetups: MeetupItem[] = [
    {
      id: 'mtp_mila_coffee_1',
      slug: 'mila-coffee-focus-deep-work-101',
      venueId: 'ven_mila_cafe_sour',
      venueName: 'مقهى السور الهادئ',
      venueType: 'cafe',
      city: 'ميلة',
      quietLevel: 5,
      singleTopic: 'ساعة تركيز بدون هاتف: إنجاز مهمة أسبوعية مؤجلة',
      title: 'ساعة تركيز بدون هاتف: إنجاز مهمة أسبوعية مؤجلة',
      description: tplCoffee.defaultWelcomeNote,
      welcomeNote: tplCoffee.defaultWelcomeNote,
      focusPrompt: tplCoffee.focusPrompt,
      formatType: 'coffee_focus',
      vibeTag: 'quiet_focus',
      category: 'coffee',
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      agenda: tplCoffee.agenda,
      latitude: 36.4491,
      longitude: 6.2618,
      locationLabel: 'مقهى السور الهادئ — قرب السور البيزنطي، ميلة',
      startsAt: buildRealisticSeedSlot(0, 17, 0, now),
      durationMinutes: 90,
      maxCapacity: 10,
      maxAttendees: 10,
      goingCount: 3,
      spotsLeft: 7,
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
      singleTopic: 'قهوة مسائية: تعارف وتبادل تجارب العمل الحر بميلة',
      title: 'قهوة مسائية: تعارف وتبادل تجارب العمل الحر بميلة',
      description: tplEveningCoffee.defaultWelcomeNote,
      welcomeNote: tplEveningCoffee.defaultWelcomeNote,
      focusPrompt: tplEveningCoffee.focusPrompt,
      formatType: 'evening_coffee',
      vibeTag: 'active_discussion',
      category: 'coffee',
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      agenda: tplEveningCoffee.agenda,
      latitude: 36.4519,
      longitude: 6.2591,
      locationLabel: 'فضاء القبة للقراءة والقهوة — ميلة القديمة',
      startsAt: buildRealisticSeedSlot(0, 19, 30, now),
      durationMinutes: 90,
      maxCapacity: 12,
      maxAttendees: 12,
      goingCount: 2,
      spotsLeft: 10,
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
      singleTopic: 'حوار تقني حول تطوير التطبيقات المحلية والذكاء الاصطناعي',
      title: 'حوار تقني حول تطوير التطبيقات المحلية والذكاء الاصطناعي',
      description: tplTechTalk.defaultWelcomeNote,
      welcomeNote: tplTechTalk.defaultWelcomeNote,
      focusPrompt: tplTechTalk.focusPrompt,
      formatType: 'tech_talk',
      vibeTag: 'active_discussion',
      category: 'tech',
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: true,
      agenda: tplTechTalk.agenda,
      latitude: 36.4508,
      longitude: 6.2652,
      locationLabel: 'دار الشباب علي بن نوار — قاعة الإعلام الآلي، ميلة',
      startsAt: buildRealisticSeedSlot(1, 17, 30, now),
      durationMinutes: 90,
      maxCapacity: 20,
      maxAttendees: 20,
      goingCount: 2,
      spotsLeft: 18,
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
      singleTopic: 'بناء وتطوير: إطلاق واجهة موقع خدمة محلية في 90 دقيقة',
      title: 'بناء وتطوير: إطلاق واجهة موقع خدمة محلية في 90 دقيقة',
      description: tplBuildDev.defaultWelcomeNote,
      welcomeNote: tplBuildDev.defaultWelcomeNote,
      focusPrompt: tplBuildDev.focusPrompt,
      formatType: 'build_dev',
      vibeTag: 'hands_on',
      category: 'tech',
      seriesId: 'ser_mila_mvp_4w',
      seriesTitle: 'من فكرة إلى نموذج أولي (سلسلة 4 أسابيع)',
      seriesWeek: 2,
      learnActionSplit: true,
      agenda: tplBuildDev.agenda,
      latitude: 36.4498,
      longitude: 6.2636,
      locationLabel: 'دار الشباب علي بن نوار — فضاء الابتكار، ميلة',
      startsAt: buildRealisticSeedSlot(2, 14, 30, now),
      durationMinutes: 90,
      maxCapacity: 14,
      maxAttendees: 14,
      goingCount: 2,
      spotsLeft: 12,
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
      singleTopic: 'تحويل فكرة مشروع محلي إلى نموذج أولي خلال 7 أيام',
      title: 'تحويل فكرة مشروع محلي إلى نموذج أولي خلال 7 أيام',
      description: tplIdea.defaultWelcomeNote,
      welcomeNote: tplIdea.defaultWelcomeNote,
      focusPrompt: tplIdea.focusPrompt,
      formatType: 'idea_to_step',
      vibeTag: 'hands_on',
      category: 'tech',
      seriesId: 'ser_mila_mvp_4w',
      seriesTitle: 'من فكرة إلى نموذج أولي (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: true,
      agenda: tplIdea.agenda,
      latitude: 36.4503,
      longitude: 6.2644,
      locationLabel: 'دار الشباب علي بن نوار — وسط ميلة',
      startsAt: buildRealisticSeedSlot(1, 10, 0, now),
      durationMinutes: 90,
      maxCapacity: 14,
      maxAttendees: 14,
      goingCount: 2,
      spotsLeft: 12,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_2',
      hostName: 'سارة بوزيدي',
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
      singleTopic: 'ذاكرة 11 ديسمبر في ميلة: كيف نبادر لأثر محلي اليوم؟',
      title: 'ذاكرة 11 ديسمبر في ميلة: كيف نبادر لأثر محلي اليوم؟',
      description: tplMemory.defaultWelcomeNote,
      welcomeNote: tplMemory.defaultWelcomeNote,
      focusPrompt: tplMemory.focusPrompt,
      formatType: 'memory_place',
      vibeTag: 'active_discussion',
      category: 'culture',
      seriesId: 'ser_mila_cities_4w',
      seriesTitle: 'نادي القراءة والمدن (سلسلة 4 أسابيع)',
      seriesWeek: 2,
      learnActionSplit: false,
      agenda: tplMemory.agenda,
      latitude: 36.4535,
      longitude: 6.2692,
      locationLabel: 'دار الثقافة مبارك الميلي — ميلة',
      startsAt: buildRealisticSeedSlot(1, 17, 0, now),
      durationMinutes: 90,
      maxCapacity: 16,
      maxAttendees: 16,
      goingCount: 2,
      spotsLeft: 14,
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
      singleTopic: 'رياضة ومشي هادئ بدون سماعات في ممشى بني هارون',
      title: 'رياضة ومشي هادئ بدون سماعات في ممشى بني هارون',
      description: tplSports.defaultWelcomeNote,
      welcomeNote: tplSports.defaultWelcomeNote,
      focusPrompt: tplSports.focusPrompt,
      formatType: 'sports_activity',
      vibeTag: 'active_discussion',
      category: 'sports',
      seriesId: 'ser_mila_walk_4w',
      seriesTitle: 'مشي وتركيز (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: true,
      agenda: tplSports.agenda,
      latitude: 36.4628,
      longitude: 6.2785,
      locationLabel: 'ممشى سد بني هارون — ميلة',
      startsAt: buildRealisticSeedSlot(2, 16, 30, now),
      durationMinutes: 60,
      maxCapacity: 12,
      maxAttendees: 12,
      goingCount: 2,
      spotsLeft: 10,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_3',
      hostName: 'كريم منصوري',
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
      singleTopic: 'خرجة في الطبيعة وتخطيط أسبوع خالٍ من التشتيت',
      title: 'خرجة في الطبيعة وتخطيط أسبوع خالٍ من التشتيت',
      description: tplOpen.defaultWelcomeNote,
      welcomeNote: tplOpen.defaultWelcomeNote,
      focusPrompt: tplOpen.focusPrompt,
      formatType: 'open_talk',
      vibeTag: 'active_discussion',
      category: 'outdoors',
      seriesId: null,
      seriesTitle: null,
      seriesWeek: null,
      learnActionSplit: false,
      agenda: tplOpen.agenda,
      latitude: 36.4612,
      longitude: 6.2752,
      locationLabel: 'حديقة بني هارون — ميلة',
      startsAt: buildRealisticSeedSlot(3, 15, 30, now),
      durationMinutes: 90,
      maxCapacity: 15,
      maxAttendees: 15,
      goingCount: 1,
      spotsLeft: 14,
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
      singleTopic: 'قراءة صامتة لكتاب «العمل العميق» وتلخيص قاعدة واحدة',
      title: 'قراءة صامتة لكتاب «العمل العميق» وتلخيص قاعدة واحدة',
      description: tplCoffee.defaultWelcomeNote,
      welcomeNote: tplCoffee.defaultWelcomeNote,
      focusPrompt: tplCoffee.focusPrompt,
      formatType: 'coffee_focus',
      vibeTag: 'quiet_focus',
      category: 'coffee',
      seriesId: 'ser_mila_cities_4w',
      seriesTitle: 'نادي القراءة والمدن (سلسلة 4 أسابيع)',
      seriesWeek: 1,
      learnActionSplit: false,
      agenda: tplCoffee.agenda,
      latitude: 36.4472,
      longitude: 6.2564,
      locationLabel: 'المكتبة الرئيسية للمطالعة — حي 11 ديسمبر، ميلة',
      startsAt: buildRealisticSeedSlot(0, 18, 0, now),
      durationMinutes: 90,
      maxCapacity: 4,
      maxAttendees: 4,
      goingCount: 4,
      spotsLeft: 0,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: 'usr_seed_1',
      hostName: 'أمين بن علي',
      createdAt: new Date(now - 1200_000).toISOString(),
    },
    ...buildRegionalSeedMeetups(now).map((m) => ({
      ...m,
      title: m.singleTopic,
      description: m.welcomeNote,
      category: formatToLegacyCategory(m.formatType),
      maxAttendees: m.maxCapacity,
      spotsLeft: Math.max(0, m.maxCapacity - m.goingCount),
    })),
  ];

  const rsvps: LocalRsvp[] = [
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
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 6500_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_coffee_1',
      userId: 'usr_seed_3',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 6000_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_2',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 5000_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_idea_2',
      userId: 'usr_seed_1',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4500_000).toISOString(),
    },
    {
      meetupId: 'mtp_mila_memory_3',
      userId: 'usr_seed_2',
      status: 'going',
      needsWelcomeBuddy: false,
      preSessionGoal: '',
      postSessionStep: '',
      vibeRating: null,
      attended: false,
      rsvpAt: new Date(now - 4000_000).toISOString(),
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
      rsvpAt: new Date(now - 3800_000).toISOString(),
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
      rsvpAt: new Date(now - 2000_000).toISOString(),
    },
  ];

  return {
    users,
    meetups,
    rsvps,
    summaries: [],
    notifications: [],
    reports: [],
    currentUserId: null,
    cacheVersion: 1,
  };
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
      // ignore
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
      // ignore
    }
  }
}

function toPublicUser(user: LocalUser): PublicUser {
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

function getCurrentUser(data: LocalStoreData): PublicUser | null {
  if (!data.currentUserId) return null;
  const user = data.users.find((u) => u.id === data.currentUserId);
  return user ? toPublicUser(user) : null;
}

function getRsvpRow(data: LocalStoreData, meetupId: string, userId?: string | null): LocalRsvp | null {
  if (!userId) return null;
  return data.rsvps.find((r) => r.meetupId === meetupId && r.userId === userId) ?? null;
}

function getRsvpStatus(data: LocalStoreData, meetupId: string, userId?: string | null): RsvpStatus {
  const row = getRsvpRow(data, meetupId, userId);
  return row ? row.status : null;
}

function getAttendees(data: LocalStoreData, meetupId: string): MeetupAttendee[] {
  return data.rsvps
    .filter((r) => r.meetupId === meetupId && r.status === 'going')
    .sort((a, b) => new Date(b.rsvpAt).getTime() - new Date(a.rsvpAt).getTime())
    .map((r) => {
      const u = data.users.find((usr) => usr.id === r.userId);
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

function hydrate(data: LocalStoreData, m: MeetupItem, userId?: string | null, distanceKm?: number): MeetupItem {
  const rsvpRow = getRsvpRow(data, m.id, userId);
  return {
    ...m,
    spotsLeft: Math.max(0, m.maxCapacity - m.goingCount),
    distanceKm,
    userRsvpStatus: rsvpRow ? rsvpRow.status : null,
    userNeedsWelcomeBuddy: rsvpRow?.needsWelcomeBuddy ?? false,
    userPreSessionGoal: rsvpRow?.preSessionGoal ?? '',
    userPostSessionStep: rsvpRow?.postSessionStep ?? '',
    userVibeRating: rsvpRow?.vibeRating ?? null,
  };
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
        city: 'ميلة',
        interests: ['focus_study', 'projects_skills'],
        availableSlots: ['fri_afternoon', 'sat_morning'],
        prefersBuddyOnFirstVisit: false,
        quietMode: false,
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

  updateCalmPreferences(prefs: Partial<UserCalmPreferences>): { user: PublicUser } {
    const data = loadStore();
    const user = data.users.find((u) => u.id === data.currentUserId);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول للمتابعة');
    }
    if (typeof prefs.city === 'string' && prefs.city.trim().length >= 2) {
      user.city = prefs.city.trim();
    }
    if (Array.isArray(prefs.interests) && prefs.interests.length > 0) {
      user.interests = prefs.interests.slice(0, 4) as InterestCategory[];
    }
    if (Array.isArray(prefs.availableSlots)) {
      user.availableSlots = prefs.availableSlots.slice(0, 14) as AvailableSlotId[];
    }
    if (typeof prefs.prefersBuddyOnFirstVisit === 'boolean') {
      user.prefersBuddyOnFirstVisit = prefs.prefersBuddyOnFirstVisit;
    }
    if (typeof prefs.quietMode === 'boolean') {
      user.quietMode = prefs.quietMode;
    }
    saveStore(data);
    return { user: toPublicUser(user) };
  },

  getCalmNotifications(): { notifications: CalmNotificationItem[]; quietMode: boolean } {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول للمتابعة');
    }
    const allMeetups = data.meetups
      .filter((m) => !m.isHidden)
      .map((m) => hydrate(data, m, user.id));
    const persisted = data.notifications.filter((n) => n.userId === user.id);
    const notifications = buildCalmNotificationsFeed({
      user,
      meetups: allMeetups,
      persistedNotifications: persisted,
    });
    return { notifications, quietMode: user.quietMode };
  },

  getMeetups(params: {
    city?: string;
    format?: MeetupFormat | 'all';
    category?: EventCategory | 'all';
    vibe?: MeetupVibe | 'all';
    time?: 'all' | 'today' | 'week';
    nearLat: number;
    nearLng: number;
    radiusKm: number;
  }): NearbyMeetupsResponse {
    const data = loadStore();
    const nowMs = Date.now();
    const todayNum = getAlgiersDayNumber(nowMs);
    const cityQuery = normalizeCityName(params.city || '').toLowerCase();
    const categoryFormats: MeetupFormat[] | null =
      (!params.format || params.format === 'all') && params.category && params.category !== 'all'
        ? legacyCategoryToFormats(params.category)
        : null;

    const meetups = data.meetups
      .filter((m) => !m.isHidden && m.status !== 'cancelled')
      .filter((m) => {
        if (!cityQuery || cityQuery === 'all' || cityQuery === 'الكل') return true;
        return m.city.toLowerCase().includes(cityQuery);
      })
      .filter((m) => !params.format || params.format === 'all' || m.formatType === params.format)
      .filter((m) => !categoryFormats || categoryFormats.includes(m.formatType))
      .filter((m) => !params.vibe || params.vibe === 'all' || m.vibeTag === params.vibe)
      .filter((m) => {
        if (!params.time || params.time === 'all') return true;
        const mMs = Date.parse(m.startsAt);
        if (params.time === 'today') return getAlgiersDayNumber(mMs) === todayNum;
        if (params.time === 'week') return mMs <= nowMs + 7 * 86_400_000;
        return true;
      })
      .map((m) =>
        hydrate(
          data,
          m,
          data.currentUserId,
          haversineDistanceKm(params.nearLat, params.nearLng, m.latitude, m.longitude)
        )
      )
      .filter((m) => (m.distanceKm ?? 0) <= params.radiusKm)
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

    return {
      meetups,
      events: meetups,
      cacheStatus: 'MISS',
      cacheVersion: data.cacheVersion,
      center: { latitude: roundCoord(params.nearLat), longitude: roundCoord(params.nearLng) },
      radiusKm: params.radiusKm,
    };
  },

  getMyMeetups(): { meetups: MeetupItem[]; events: MeetupItem[] } {
    const data = loadStore();
    if (!data.currentUserId) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const meetups = data.meetups
      .filter((m) => !m.isHidden)
      .filter(
        (m) =>
          m.hostId === data.currentUserId ||
          data.rsvps.some((r) => r.meetupId === m.id && r.userId === data.currentUserId && r.status === 'going')
      )
      .map((m) => hydrate(data, m, data.currentUserId));
    return { meetups, events: meetups };
  },

  getMeetupBySlug(slug: string): { meetup: MeetupDetail; event: MeetupDetail } {
    const data = loadStore();
    const m = data.meetups.find((e) => e.slug === slug && !e.isHidden);
    if (!m) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'اللقاء المطلوب غير موجود أو تم إخفاؤه');
    }
    const detail: MeetupDetail = {
      ...hydrate(data, m, data.currentUserId),
      attendees: getAttendees(data, m.id),
      summaries: data.summaries.filter((s) => s.meetupId === m.id),
      userHasReported: data.currentUserId
        ? data.reports.some((r) => r.eventId === m.id && r.userId === data.currentUserId)
        : false,
    };
    return { meetup: detail, event: detail };
  },

  createMeetup(payload: CreateMeetupPayload): { meetup: MeetupDetail; event: MeetupDetail } {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const topic = payload.singleTopic?.trim() || '';
    if (topic.length < 3 || topic.length > 90) {
      throw new LocalFallbackError(400, 'INVALID_TOPIC', 'الموضوع الواحد يجب أن يكون بين 3 و90 حرفاً');
    }
    if (!isValidCoordinates(payload.latitude, payload.longitude)) {
      throw new LocalFallbackError(400, 'INVALID_COORDINATES', 'الإحداثيات الجغرافية غير صالحة');
    }
    if (payload.maxCapacity < 4 || payload.maxCapacity > 50) {
      throw new LocalFallbackError(400, 'INVALID_CAPACITY', 'السعة يجب أن تكون بين 4 و50');
    }
    const startsDate = new Date(payload.startsAt);
    if (Number.isNaN(startsDate.getTime()) || startsDate.getTime() <= Date.now()) {
      throw new LocalFallbackError(400, 'PAST_DATE', 'يجب أن يكون موعد اللقاء في المستقبل');
    }

    const template = MEETUP_FORMAT_MAP[payload.formatType];
    const id = `mtp_${Math.random().toString(36).slice(2, 12)}`;
    const nowIso = new Date().toISOString();
    const venue = MILA_VENUES.find((v) => v.id === payload.venueId);

    const newMeetup: MeetupItem = {
      id,
      slug: generateEventSlug(topic),
      venueId: venue?.id || 'ven_custom',
      venueName: payload.venueName?.trim() || venue?.name || payload.locationLabel || 'فضاء لقاء',
      venueType: payload.venueType || venue?.venueType || template.recommendedVenueType,
      city: payload.city || venue?.city || user.city || 'ميلة',
      quietLevel: venue?.quietLevel ?? 4,
      singleTopic: topic,
      title: topic,
      description: payload.welcomeNote || template.defaultWelcomeNote,
      welcomeNote: payload.welcomeNote || template.defaultWelcomeNote,
      focusPrompt: payload.focusPrompt || template.focusPrompt,
      formatType: payload.formatType,
      vibeTag: payload.vibeTag || template.defaultVibe,
      category: formatToLegacyCategory(payload.formatType),
      seriesId: payload.seriesTitle ? 'ser_local' : null,
      seriesTitle: payload.seriesTitle || null,
      seriesWeek: payload.seriesWeek || null,
      learnActionSplit: Boolean(payload.learnActionSplit),
      agenda: payload.agenda?.length ? payload.agenda : template.agenda,
      latitude: roundCoord(payload.latitude),
      longitude: roundCoord(payload.longitude),
      locationLabel: payload.locationLabel?.trim() || 'موقع محدد على الخريطة',
      startsAt: startsDate.toISOString(),
      durationMinutes: payload.durationMinutes || 90,
      maxCapacity: payload.maxCapacity,
      maxAttendees: payload.maxCapacity,
      goingCount: 1,
      spotsLeft: payload.maxCapacity - 1,
      status: 'upcoming',
      reportCount: 0,
      isHidden: false,
      hostId: user.id,
      hostName: user.displayName,
      createdAt: nowIso,
    };

    data.meetups.push(newMeetup);
    data.rsvps.push({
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
    data.cacheVersion += 1;
    saveStore(data);

    const detail: MeetupDetail = {
      ...newMeetup,
      userRsvpStatus: 'going',
      attendees: getAttendees(data, id),
      summaries: [],
      userHasReported: false,
    };
    return { meetup: detail, event: detail };
  },

  submitRsvp(meetupId: string, input: MeetupRsvpInput): RsvpResponse {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const m = data.meetups.find((e) => e.id === meetupId && !e.isHidden);
    if (!m) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'اللقاء غير موجود أو تم إخفاؤه');
    }
    const existing = data.rsvps.find((r) => r.meetupId === meetupId && r.userId === user.id);
    if (input.status === 'going' && existing?.status !== 'going') {
      const currentCount = data.rsvps.filter((r) => r.meetupId === meetupId && r.status === 'going').length;
      if (currentCount >= m.maxCapacity) {
        throw new LocalFallbackError(409, 'CAPACITY_REACHED', 'عذراً، اكتمل العدد الأقصى للمشاركين في هذا اللقاء');
      }
    }
    const nowIso = new Date().toISOString();
    const needsBuddy = Boolean(input.needsWelcomeBuddy);
    const goal = (input.preSessionGoal || '').trim().slice(0, 200);
    if (existing) {
      existing.status = input.status;
      existing.needsWelcomeBuddy = needsBuddy;
      if (goal) existing.preSessionGoal = goal;
      existing.rsvpAt = nowIso;
    } else {
      data.rsvps.push({
        meetupId,
        userId: user.id,
        status: input.status,
        needsWelcomeBuddy: needsBuddy,
        preSessionGoal: goal,
        postSessionStep: '',
        vibeRating: null,
        attended: false,
        rsvpAt: nowIso,
      });
    }
    m.goingCount = data.rsvps.filter((r) => r.meetupId === meetupId && r.status === 'going').length;
    m.spotsLeft = Math.max(0, m.maxCapacity - m.goingCount);
    data.cacheVersion += 1;
    saveStore(data);
    return {
      meetupId,
      eventId: meetupId,
      goingCount: m.goingCount,
      spotsLeft: m.spotsLeft,
      maxCapacity: m.maxCapacity,
      maxAttendees: m.maxCapacity,
      userRsvpStatus: input.status,
      needsWelcomeBuddy: input.status === 'going' ? needsBuddy : false,
      preSessionGoal: goal,
      attendees: getAttendees(data, meetupId),
      buddyAlertCreated: input.status === 'going' && needsBuddy && m.hostId !== user.id,
    };
  },

  saveCommitment(meetupId: string, payload: CommitmentPayload): CommitmentResponse {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول للمتابعة');
    }
    const step = payload.postSessionStep?.trim() || '';
    if (step.length < 3) {
      throw new LocalFallbackError(400, 'INVALID_STEP', 'اكتب خطوة الأسبوع في جملة واضحة');
    }
    const rsvp = data.rsvps.find((r) => r.meetupId === meetupId && r.userId === user.id && r.status === 'going');
    if (!rsvp) {
      throw new LocalFallbackError(403, 'RSVP_REQUIRED', 'أكد حضورك أولاً لتسجيل خطوة الأسبوع');
    }
    rsvp.postSessionStep = step;
    rsvp.vibeRating = payload.vibeRating ?? null;
    rsvp.attended = true;

    let summary: SessionSummaryItem | null = null;
    if (payload.keyTakeaway && payload.keyTakeaway.trim().length >= 3) {
      summary = {
        id: `sum_${Math.random().toString(36).slice(2, 10)}`,
        meetupId,
        authorId: user.id,
        authorName: user.displayName,
        keyTakeaway: payload.keyTakeaway.trim().slice(0, 300),
        recommendedResource: (payload.recommendedResource || '').trim().slice(0, 180),
        approvedPhotoUrl: null,
        createdAt: new Date().toISOString(),
      };
      data.summaries.push(summary);
    }

    const checkinScheduledFor = new Date(Date.now() + 4 * 86_400_000).toISOString();
    saveStore(data);
    return {
      meetupId,
      postSessionStep: step,
      vibeRating: rsvp.vibeRating,
      summary,
      checkinScheduledFor,
    };
  },

  getVenues(params: {
    city?: string;
    type?: VenueType | 'all';
    q?: string;
    latitude?: number;
    longitude?: number;
  } = {}): { venues: VenueItem[]; total: number } {
    const venues = filterVenues({
      city: params.city,
      venueType: params.type,
      query: params.q,
      centerLat: params.latitude,
      centerLng: params.longitude,
    });
    return { venues, total: venues.length };
  },

  // Legacy wrappers
  getNearbyEvents(params: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    category: EventCategory | 'all';
  }): NearbyMeetupsResponse {
    return this.getMeetups({
      nearLat: params.latitude,
      nearLng: params.longitude,
      radiusKm: params.radiusKm,
      format: 'all',
      category: params.category,
    });
  },

  getMyEvents(): { events: EventItem[] } {
    return { events: this.getMyMeetups().meetups };
  },

  getEventBySlug(slug: string): { event: EventDetail } {
    return { event: this.getMeetupBySlug(slug).meetup };
  },

  createEvent(payload: CreateEventPayload): { event: EventDetail } {
    const formatType = legacyCategoryToFormat(payload.category);
    return {
      event: this.createMeetup({
        singleTopic: payload.title,
        formatType,
        latitude: payload.latitude,
        longitude: payload.longitude,
        locationLabel: payload.locationLabel,
        startsAt: payload.startsAt,
        durationMinutes: 90,
        maxCapacity: payload.maxAttendees ?? 12,
        welcomeNote: payload.description,
      }).meetup,
    };
  },

  reportEvent(eventId: string, reason: ReportReason, details?: string) {
    const data = loadStore();
    const user = getCurrentUser(data);
    if (!user) {
      throw new LocalFallbackError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول برمز التحقق للمتابعة');
    }
    const ev = data.meetups.find((e) => e.id === eventId);
    if (!ev) {
      throw new LocalFallbackError(404, 'EVENT_NOT_FOUND', 'اللقاء غير موجود');
    }
    if (data.reports.some((r) => r.eventId === eventId && r.userId === user.id)) {
      throw new LocalFallbackError(409, 'DUPLICATE_REPORT', 'لقد أبلغت عن هذا اللقاء مسبقاً');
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
