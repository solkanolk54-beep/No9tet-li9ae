import type {
  AvailableSlotId,
  EventCategory,
  InterestCategory,
  MeetupAgendaBlock,
  MeetupFormat,
  MeetupVibe,
  ReportReason,
  VenueType,
} from '../shared/types';

export interface MeetupTemplateMeta {
  id: MeetupFormat;
  label: string;
  shortLabel: string;
  defaultVibe: MeetupVibe;
  recommendedVenueType: VenueType;
  legacyCategory: EventCategory;
  pinColor: string;
  focusPrompt: string;
  defaultWelcomeNote: string;
  agenda: MeetupAgendaBlock[];
}

export const MEETUP_FORMATS: MeetupTemplateMeta[] = [
  {
    id: 'coffee_focus',
    label: 'قهوة وتركيز',
    shortLabel: 'قهوة وتركيز',
    defaultVibe: 'quiet_focus',
    recommendedVenueType: 'cafe',
    legacyCategory: 'coffee',
    pinColor: '#064E3B',
    focusPrompt: 'ما الذي يسرق وقتك هذه الأيام؟',
    defaultWelcomeNote: 'لقاء هادئ بدون هواتف على الطاولة. نرحب بالمبتدئين والمستقلين والطلبة.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'تعارف سريع وسؤال الانطلاق',
        detail: 'كسر الجليد بسؤال واحد: «ما الذي يسرق وقتك هذه الأيام؟»',
      },
      {
        timeRange: '15–60 د',
        title: 'تركيز عميق بدون هواتف',
        detail: 'عمل أو قراءة صامتة لمدة 45 دقيقة في هدوء تام.',
      },
      {
        timeRange: '60–75 د',
        title: 'مشاركة التقدم (دقيقتان لكل شخص)',
        detail: 'عرض موجز لما أنجزه كل مشارك خلال الجلسة.',
      },
      {
        timeRange: '75–90 د',
        title: 'تسجيل خطوة الأسبوع الصغيرة',
        detail: 'تدوين خطوة واحدة عملية للأيام السبعة القادمة.',
      },
    ],
  },
  {
    id: 'evening_coffee',
    label: 'قهوة مسائية',
    shortLabel: 'قهوة مسائية',
    defaultVibe: 'active_discussion',
    recommendedVenueType: 'cafe',
    legacyCategory: 'coffee',
    pinColor: '#B45309',
    focusPrompt: 'ما التجربة أو التحدي الذي تود مشاركته في جلسة القهوة اليوم؟',
    defaultWelcomeNote: 'جلسة قهوة مسائية دافئة للتعارف الحقيقي وتبادل الخبرات بعيداً عن شاشات الهواتف.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'استقبال وكسر الجليد على فنجان قهوة',
        detail: 'تعارف بسيط بين الحاضرين بدون رسميات.',
      },
      {
        timeRange: '15–55 د',
        title: 'حوار هادئ حول المحور المسائي',
        detail: 'تبادل التجارب اليومية والأفكار العملية في جو أخوي مريح.',
      },
      {
        timeRange: '55–75 د',
        title: 'ربط الاهتمامات والمبادرات المشتركة',
        detail: 'اكتشاف نقاط الالتقاء بين المشاركين لمتابعتها لاحقاً.',
      },
      {
        timeRange: '75–90 د',
        title: 'خلاصة المساء وخطوة الأسبوع',
        detail: 'تسجيل فكرة واحدة أو عادة صغيرة نطبقها خلال الأسبوع.',
      },
    ],
  },
  {
    id: 'tech_talk',
    label: 'حوار تقني',
    shortLabel: 'حوار تقني',
    defaultVibe: 'active_discussion',
    recommendedVenueType: 'youth_center',
    legacyCategory: 'tech',
    pinColor: '#1D4ED8',
    focusPrompt: 'ما التقنية أو الإشكالية الهندسية التي تشغل تفكيرك حالياً؟',
    defaultWelcomeNote: 'حوار تقني عملي حول البرمجة، الذكاء الاصطناعي، والحلول الرقمية المحلية بمستوى واضح للجميع.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'مقدمة تقنية سريعة وضبط المحور',
        detail: 'تقديم الإشكالية أو التقنية الأساسية للجلسة بأسلوب مبسط.',
      },
      {
        timeRange: '15–55 د',
        title: 'نقاش معماري وتجارب واقعية',
        detail: 'مقارنة الأدوات، الأخطاء الشائعة، وحالات استخدام في السوق الجزائري.',
      },
      {
        timeRange: '55–75 د',
        title: 'أسئلة وأجوبة وتبادل مصادر موثوقة',
        detail: 'توجيه المبتدئين والمطورين نحو مصادر تعلم دقيقة.',
      },
      {
        timeRange: '75–90 د',
        title: 'تحدي تقني مصغر للأسبوع',
        detail: 'اختيار تمرين أو تجربة عملية يطبقها كل مشارك قبل اللقاء القادم.',
      },
    ],
  },
  {
    id: 'build_dev',
    label: 'بناء وتطوير',
    shortLabel: 'بناء وتطوير',
    defaultVibe: 'hands_on',
    recommendedVenueType: 'youth_center',
    legacyCategory: 'tech',
    pinColor: '#022C22',
    focusPrompt: 'ما الميزة أو النموذج الذي ستبنيه وتختبره بنهاية هذه الجلسة؟',
    defaultWelcomeNote: 'أحضر حاسوبك أو دفتراً؛ هذه الجلسة مخصصة للتنفيذ الفعلي، كتابة الشيفرة، وتصميم النماذج.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'تحديد هدف البناء لكل مشارك',
        detail: 'تقسيم الحضور أو تحديد مخرجات واضحة خلال ساعة عمل.',
      },
      {
        timeRange: '15–65 د',
        title: 'ورشة تنفيذ وتطوير مركزة',
        detail: 'برمجة، تصميم واجهات، أو بناء نموذج أولي مع مساعدة الأقران.',
      },
      {
        timeRange: '65–80 د',
        title: 'عرض سريع (Demo) ومراجعة فورية',
        detail: 'مشاركة ما تم بناؤه وتلقي ملاحظات بناءة مباشرة.',
      },
      {
        timeRange: '80–90 د',
        title: 'خطة الإطلاق للأيام السبعة القادمة',
        detail: 'تثبيت المهمة التقنية التالية في خطوة أسبوعية واضحة.',
      },
    ],
  },
  {
    id: 'idea_to_step',
    label: 'من فكرة إلى خطوة',
    shortLabel: 'فكرة إلى خطوة',
    defaultVibe: 'hands_on',
    recommendedVenueType: 'youth_center',
    legacyCategory: 'tech',
    pinColor: '#D97706',
    focusPrompt: 'ما الفكرة أو المهارة التي تريد تحويلها إلى خطوة أولى خلال 7 أيام؟',
    defaultWelcomeNote: 'أحضر دفتراً أو فكرة أولية فقط. نعمل معاً على السبورة داخل دار الشباب.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'عرض الأفكار والمهارات (دقيقة واحدة)',
        detail: 'كل مشارك يطرح فكرته أو مهارته في دقيقة واضحة.',
      },
      {
        timeRange: '15–50 د',
        title: 'تفكيك 2–3 أفكار جماعياً',
        detail: 'تحديد المشكلة، الجمهور المستهدف، وأول خطوة MVP خلال 7 أيام.',
      },
      {
        timeRange: '50–75 د',
        title: 'ربط المهارات بين المشاركين',
        detail: 'تشبيك البرمجة، التصميم، التسويق، والتشغيل العملي.',
      },
      {
        timeRange: '75–90 د',
        title: 'التزامات الأسبوع وخلاصة الجلسة',
        detail: 'تثبيت خطوة كل مشارك وموعد المتابعة القادم.',
      },
    ],
  },
  {
    id: 'memory_place',
    label: 'ذاكرة ومكان',
    shortLabel: 'ذاكرة ومكان',
    defaultVibe: 'active_discussion',
    recommendedVenueType: 'cultural_hall',
    legacyCategory: 'culture',
    pinColor: '#047857',
    focusPrompt: 'كيف نحول هذا المعلم أو القضية المحلية إلى مبادرة شبابية ملموسة؟',
    defaultWelcomeNote: 'حوار هادئ ومفتوح يربط الذاكرة المحلية والبيئة بالفعل الشبابي اليوم.',
    agenda: [
      {
        timeRange: '00–20 د',
        title: 'مدخل محلي وتاريخي أو بيئي حي',
        detail: 'تقديم قصصي موجز حول المكان أو محطة تاريخية مثل مظاهرات 11 ديسمبر.',
      },
      {
        timeRange: '20–65 د',
        title: 'حوار شبابي منظم حول الأثر اليوم',
        detail: 'تبادل الرؤى حول مسؤوليتنا المحلية بلغة عملية بعيدة عن الشعارات.',
      },
      {
        timeRange: '65–90 د',
        title: 'مسودة مبادرة محلية وصورة اختيارية',
        detail: 'صياغة خطوة مجتمعية بسيطة قابلة للتنفيذ هذا الأسبوع.',
      },
    ],
  },
  {
    id: 'sports_activity',
    label: 'رياضة ونشاط بدني',
    shortLabel: 'رياضة ونشاط',
    defaultVibe: 'active_discussion',
    recommendedVenueType: 'open_space',
    legacyCategory: 'sports',
    pinColor: '#059669',
    focusPrompt: 'ما العادة الحركية البسيطة التي ستواظب عليها هذا الأسبوع؟',
    defaultWelcomeNote: 'نشاط بدني خفيف وممتع في الهواء الطلق (مشي سريع، إحماء جماعي، أو جري هادئ) بدون هواتف.',
    agenda: [
      {
        timeRange: '00–15 د',
        title: 'تجمع وتعارف وإحماء خفيف',
        detail: 'تعارف سريع وتمارين إحماء آمنة تناسب جميع المستويات.',
      },
      {
        timeRange: '15–60 د',
        title: 'نشاط حركي جماعي في الفضاء المفتوح',
        detail: 'مسار مشي أو نشاط رياضي متوازن بعيداً عن ضوضاء المدينة.',
      },
      {
        timeRange: '60–90 د',
        title: 'تهدئة وحوار حول اللياقة اليومية',
        detail: 'شرب الماء، تمارين إطالة، وتحديد هدف حركي بسيط للأسبوع.',
      },
    ],
  },
  {
    id: 'open_talk',
    label: 'خرجة ولقاء مفتوح',
    shortLabel: 'خرجة ولقاء',
    defaultVibe: 'active_discussion',
    recommendedVenueType: 'open_space',
    legacyCategory: 'outdoors',
    pinColor: '#0F766E',
    focusPrompt: 'ما الهدف الصغير الذي تريد الخروج به اليوم؟',
    defaultWelcomeNote: 'لقاء بموضوع واحد واضح في الطبيعة أو الفضاء المفتوح، بدون تشتيت الهواتف وبروح استقبال دافئة.',
    agenda: [
      {
        timeRange: '00–20 د',
        title: 'ترحيب واستماع للموضوع الواحد',
        detail: 'فتح الحوار حول محور اللقاء دون تشعب.',
      },
      {
        timeRange: '20–60 د',
        title: 'نقاش وتطبيق عملي مباشر',
        detail: 'تعلّم متبادل مع تمرين أو تجربة ميدانية فورية.',
      },
      {
        timeRange: '60–90 د',
        title: 'التزام فردي للأيام السبعة القادمة',
        detail: 'توثيق خطوة واحدة صغيرة يلتزم بها كل مشارك.',
      },
    ],
  },
];

export const MEETUP_FORMAT_MAP: Record<MeetupFormat, MeetupTemplateMeta> = Object.fromEntries(
  MEETUP_FORMATS.map((f) => [f.id, f])
) as Record<MeetupFormat, MeetupTemplateMeta>;

export const VIBE_OPTIONS: { id: MeetupVibe; label: string; hint: string }[] = [
  { id: 'quiet_focus', label: 'تركيز هادئ', hint: 'صمت وعمل عميق بدون هواتف' },
  { id: 'hands_on', label: 'تطبيق عملي', hint: 'ورشة وتجريب فعلي على خطوة ملموسة' },
  { id: 'active_discussion', label: 'حوار وتفاعل', hint: 'نقاش منظم وتبادل أفكار مباشرة' },
];

export const VIBE_MAP: Record<MeetupVibe, { id: MeetupVibe; label: string; hint: string }> =
  Object.fromEntries(VIBE_OPTIONS.map((v) => [v.id, v])) as Record<
    MeetupVibe,
    { id: MeetupVibe; label: string; hint: string }
  >;

export const VENUE_TYPE_META: Record<
  VenueType,
  { id: VenueType; label: string; pinColor: string; pinBg: string }
> = {
  youth_center: {
    id: 'youth_center',
    label: 'دار شباب',
    pinColor: '#064E3B',
    pinBg: '#064E3B',
  },
  cafe: {
    id: 'cafe',
    label: 'مقهى هادئ',
    pinColor: '#B45309',
    pinBg: '#92400E',
  },
  cultural_hall: {
    id: 'cultural_hall',
    label: 'قاعة ثقافية / معلم',
    pinColor: '#047857',
    pinBg: '#065F46',
  },
  open_space: {
    id: 'open_space',
    label: 'فضاء مفتوح',
    pinColor: '#0F766E',
    pinBg: '#115E59',
  },
};

export const INTEREST_OPTIONS: { id: InterestCategory; label: string; desc: string }[] = [
  { id: 'focus_study', label: 'التركيز والمطالعة والقهوة', desc: 'جلسات عمل عميق وقهوة مسائية هادئة' },
  { id: 'projects_skills', label: 'التقنية والبناء والمشاريع', desc: 'حوارات تقنية وبناء وتطوير نماذج أولية' },
  { id: 'sports_movement', label: 'الرياضة والمشي الواعي', desc: 'نشاط بدني ومشي جماعي في الفضاءات المفتوحة' },
  { id: 'culture_community', label: 'الذاكرة والثقافة المحلية', desc: 'مبادرات مجتمعية وتاريخ المدن الجزائرية' },
];

export const AVAILABLE_SLOT_OPTIONS: {
  id: AvailableSlotId;
  label: string;
  algiersDay: number; // 0=Sun..6=Sat
  startHour: number;
  endHour: number;
}[] = [
  { id: 'fri_morning', label: 'الجمعة صباحاً', algiersDay: 5, startHour: 8, endHour: 12 },
  { id: 'fri_afternoon', label: 'الجمعة مساءً', algiersDay: 5, startHour: 14, endHour: 20 },
  { id: 'sat_morning', label: 'السبت صباحاً', algiersDay: 6, startHour: 8, endHour: 12 },
  { id: 'sat_afternoon', label: 'السبت مساءً', algiersDay: 6, startHour: 14, endHour: 20 },
  { id: 'sun_evening', label: 'الأحد نهاية اليوم', algiersDay: 0, startHour: 16, endHour: 21 },
  { id: 'tue_evening', label: 'الثلاثاء نهاية اليوم', algiersDay: 2, startHour: 16, endHour: 21 },
  { id: 'thu_evening', label: 'الخميس مساءً', algiersDay: 4, startHour: 16, endHour: 21 },
];

export const LEARN_ACTION_SPLIT_LABEL = 'تعلّم + تطبيق فوري (30د نقاش + 30د تحدي)';

// Classic category metadata kept for rich discovery and backward compatibility
export interface CategoryMeta {
  id: EventCategory;
  label: string;
  pinColor: string;
}

export const EVENT_CATEGORIES: CategoryMeta[] = [
  { id: 'coffee', label: 'قهوة مسائية وتركيز', pinColor: '#B45309' },
  { id: 'tech', label: 'حوار تقني وبناء وتطوير', pinColor: '#1D4ED8' },
  { id: 'sports', label: 'رياضة ونشاط بدني', pinColor: '#059669' },
  { id: 'culture', label: 'ثقافة وذاكرة محلية', pinColor: '#047857' },
  { id: 'outdoors', label: 'خرجات وفضاء مفتوح', pinColor: '#0F766E' },
];

export const CATEGORY_MAP: Record<EventCategory, CategoryMeta> = Object.fromEntries(
  EVENT_CATEGORIES.map((c) => [c.id, c])
) as Record<EventCategory, CategoryMeta>;

export function formatToLegacyCategory(format: MeetupFormat): EventCategory {
  return MEETUP_FORMAT_MAP[format]?.legacyCategory || 'coffee';
}

export function legacyCategoryToFormats(cat: EventCategory): MeetupFormat[] {
  switch (cat) {
    case 'coffee':
      return ['coffee_focus', 'evening_coffee'];
    case 'tech':
      return ['tech_talk', 'build_dev', 'idea_to_step'];
    case 'sports':
      return ['sports_activity'];
    case 'culture':
      return ['memory_place'];
    default:
      return ['open_talk', 'sports_activity'];
  }
}

export function legacyCategoryToFormat(cat: EventCategory): MeetupFormat {
  switch (cat) {
    case 'coffee':
      return 'evening_coffee';
    case 'tech':
      return 'tech_talk';
    case 'sports':
      return 'sports_activity';
    case 'culture':
      return 'memory_place';
    default:
      return 'open_talk';
  }
}

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'misleading_location', label: 'موقع غير دقيق أو وهمي' },
  { id: 'spam', label: 'محتوى دعائي أو مشتت عن الهدف' },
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

  if (candidateUtcMs <= nowMs + 45 * 60_000) {
    return new Date(candidateUtcMs + 24 * 3600_000).toISOString();
  }
  return new Date(candidateUtcMs).toISOString();
}

const ALGERIA_TIME_ZONE = 'Africa/Algiers';

export function getAlgiersDayNumber(ms: number): number {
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

export function formatDurationAr(minutes: number): string {
  if (minutes === 60) return '60 دقيقة';
  if (minutes === 90) return '90 دقيقة';
  if (minutes === 120) return 'ساعتان';
  return `${minutes} دقيقة`;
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
