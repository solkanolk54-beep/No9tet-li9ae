import type {
  AvailableSlotId,
  CalmNotificationItem,
  InterestCategory,
  MeetupFormat,
  MeetupItem,
  PublicUser,
} from '../shared/types';
import { AVAILABLE_SLOT_OPTIONS } from './categories';

const ALGERIA_OFFSET_MS = 60 * 60_000;

export function getAlgiersSlotForTimestamp(isoOrMs: string | number): {
  day: number;
  hour: number;
} {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  const shifted = new Date(ms + ALGERIA_OFFSET_MS);
  return {
    day: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
  };
}

export function doesMeetupFitSlots(startsAtIso: string, availableSlots: AvailableSlotId[]): boolean {
  if (!availableSlots || availableSlots.length === 0) return false;
  const { day, hour } = getAlgiersSlotForTimestamp(startsAtIso);
  return availableSlots.some((slotId) => {
    const slot = AVAILABLE_SLOT_OPTIONS.find((s) => s.id === slotId);
    if (!slot) return false;
    return slot.algiersDay === day && hour >= slot.startHour && hour <= slot.endHour;
  });
}

export function formatFitsInterests(format: MeetupFormat, interests: InterestCategory[]): boolean {
  if (!interests || interests.length === 0) return true;
  if (format === 'coffee_focus') return interests.includes('focus_study');
  if (format === 'evening_coffee') {
    return interests.includes('focus_study') || interests.includes('culture_community');
  }
  if (format === 'tech_talk' || format === 'build_dev' || format === 'idea_to_step') {
    return interests.includes('projects_skills');
  }
  if (format === 'memory_place') return interests.includes('culture_community');
  if (format === 'sports_activity') return interests.includes('sports_movement');
  if (format === 'open_talk') {
    return interests.includes('sports_movement') || interests.includes('culture_community');
  }
  return true;
}

/**
 * Computes calm, anti-spam notifications for a user:
 * 1. Weekly Smart Match: strictly <= 1 notification per 7 days, ONLY inside user's available_slots,
 *    and COMPLETELY suppressed when user.quietMode === true.
 * 2. Pre-Meetup Focus Reminder: 3h prior to confirmed 'going' meetup.
 * 3. Weekly Step Check-in: 4 days after commitment logging.
 * 4. Host Buddy Alerts: persisted notifications when an attendee needs a welcome buddy.
 */
export function buildCalmNotificationsFeed(params: {
  user: PublicUser;
  meetups: MeetupItem[];
  persistedNotifications: CalmNotificationItem[];
  lastSmartMatchAt?: string | null;
  nowMs?: number;
}): CalmNotificationItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const result: CalmNotificationItem[] = [...params.persistedNotifications];
  const seenKeys = new Set(
    result.map((n) => `${n.type}:${n.meetupId}`)
  );

  // 1. Pre-Meetup Focus Reminders (3 hours prior window or upcoming confirmed)
  for (const m of params.meetups) {
    if (m.userRsvpStatus !== 'going' || m.status !== 'upcoming') continue;
    const startsMs = Date.parse(m.startsAt);
    if (Number.isNaN(startsMs) || startsMs <= nowMs) continue;
    const threeHoursPriorIso = new Date(startsMs - 3 * 3600_000).toISOString();
    const key = `pre_meetup_focus:${m.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      result.push({
        id: `notif_pre_${m.id}`,
        userId: params.user.id,
        type: 'pre_meetup_focus',
        meetupId: m.id,
        meetupSlug: m.slug,
        meetupTopic: m.singleTopic,
        title: 'بطاقة التركيز قبل اللقاء بـ 3 ساعات',
        body: `${m.venueName} — تذكير: جلسة بدون هواتف. ${m.focusPrompt}`,
        scheduledFor: threeHoursPriorIso,
        read: false,
        createdAt: new Date(nowMs).toISOString(),
      });
    }
  }

  // 2. Weekly Smart Match (strictly max 1/week, suppressed in quietMode, must fit available_slots)
  if (!params.user.quietMode) {
    const sevenDaysMs = 7 * 86_400_000;
    const recentSmartMatches = result.filter(
      (n) =>
        n.type === 'weekly_smart_match' &&
        nowMs - Date.parse(n.createdAt) < sevenDaysMs
    );
    const lastMatchRecent =
      params.lastSmartMatchAt && nowMs - Date.parse(params.lastSmartMatchAt) < sevenDaysMs;

    if (recentSmartMatches.length === 0 && !lastMatchRecent) {
      const candidate = params.meetups
        .filter((m) => m.status === 'upcoming' && !m.isHidden && m.spotsLeft > 0)
        .filter((m) => m.userRsvpStatus !== 'going')
        .filter((m) => doesMeetupFitSlots(m.startsAt, params.user.availableSlots))
        .find((m) => {
          const cityMatches = !params.user.city || m.city === params.user.city;
          return cityMatches && formatFitsInterests(m.formatType, params.user.interests);
        });

      if (candidate) {
        result.push({
          id: `notif_match_${candidate.id}`,
          userId: params.user.id,
          type: 'weekly_smart_match',
          meetupId: candidate.id,
          meetupSlug: candidate.slug,
          meetupTopic: candidate.singleTopic,
          title: 'ترشيح أسبوعي هادئ يناسب وقتك',
          body: `${candidate.singleTopic} — في ${candidate.venueName} (يناسب أوقات فراغك في ${candidate.city}).`,
          scheduledFor: new Date(nowMs).toISOString(),
          read: false,
          createdAt: new Date(nowMs).toISOString(),
        });
      }
    }
  }

  return result.sort(
    (a, b) => Date.parse(b.scheduledFor) - Date.parse(a.scheduledFor)
  );
}
