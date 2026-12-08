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

export function formatArabicDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ar-DZ', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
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
