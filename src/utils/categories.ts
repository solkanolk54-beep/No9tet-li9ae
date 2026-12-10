import type { EventCategory, ReportReason } from '../shared/types';

export interface CategoryMeta {
  id: EventCategory;
  label: string;
  pinColor: string;
}

export const EVENT_CATEGORIES: CategoryMeta[] = [
  { id: 'coffee', label: 'قهوة وسوالف', pinColor: '#C2410C' },
  { id: 'sports', label: 'رياضة ومشي', pinColor: '#047857' },
  { id: 'culture', label: 'ثقافة وقراءة', pinColor: '#B45309' },
  { id: 'tech', label: 'تقنية وبناء', pinColor: '#1D4ED8' },
  { id: 'outdoors', label: 'طبيعة وتصوير', pinColor: '#0F766E' },
];

export const CATEGORY_MAP: Record<EventCategory, CategoryMeta> = Object.fromEntries(
  EVENT_CATEGORIES.map((c) => [c.id, c])
) as Record<EventCategory, CategoryMeta>;

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'misleading_location', label: 'موقع غير دقيق أو وهمي' },
  { id: 'spam', label: 'محتوى دعائي أو مزعج' },
  { id: 'inappropriate', label: 'محتوى غير لائق' },
  { id: 'safety', label: 'مخاوف تتعلق بالسلامة' },
  { id: 'other', label: 'سبب آخر' },
];

/**
 * Builds an upcoming rounded ISO timestamp (minute 0 or 30, zero seconds) in Algeria time (UTC+1)
 * so seed meetups always display realistic human schedules rather than arbitrary startup minutes.
 */
export function buildRealisticSeedSlot(
  daysOffset: number,
  hour24: number,
  minute: 0 | 30 = 0,
  nowMs = Date.now()
): string {
  const ALGERIA_OFFSET_MS = 60 * 60_000;
  const algeriaNow = new Date(nowMs + ALGERIA_OFFSET_MS);
  const candidateUtcMs =
    Date.UTC(
      algeriaNow.getUTCFullYear(),
      algeriaNow.getUTCMonth(),
      algeriaNow.getUTCDate() + daysOffset,
      hour24,
      minute,
      0,
      0
    ) - ALGERIA_OFFSET_MS;

  // Guarantee the slot stays in the future if today's target hour has already passed
  if (candidateUtcMs <= nowMs + 45 * 60_000) {
    return new Date(candidateUtcMs + 24 * 3600_000).toISOString();
  }
  return new Date(candidateUtcMs).toISOString();
}

const ALGERIA_TIME_ZONE = 'Africa/Algiers';

function getAlgiersDayNumber(ms: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ALGERIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? 1970);
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
  const d = Number(parts.find((p) => p.type === 'day')?.value ?? 1);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function formatArabicDateTime(iso: string, nowMs = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const timeText = new Intl.DateTimeFormat('ar-DZ', {
    timeZone: ALGERIA_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  const dayDiff = getAlgiersDayNumber(date.getTime()) - getAlgiersDayNumber(nowMs);

  if (dayDiff === 0) {
    return `اليوم · ${timeText}`;
  }
  if (dayDiff === 1) {
    return `غداً · ${timeText}`;
  }

  const dateText = new Intl.DateTimeFormat('ar-DZ', {
    timeZone: ALGERIA_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);

  return `${dateText} · ${timeText}`;
}

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${y}-${m}-${d}T${hh}:${mm}`;
}
