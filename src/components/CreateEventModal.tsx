import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Layers, Loader2, MapPin, X } from 'lucide-react';
import { MILA_VENUES, partitionVenuesByCity } from '../data/milaVenues';
import type {
  CreateMeetupPayload,
  MeetupAgendaBlock,
  MeetupFormat,
  MeetupVibe,
  VenueItem,
  VenueType,
} from '../shared/types';
import {
  LEARN_ACTION_SPLIT_LABEL,
  MEETUP_FORMAT_MAP,
  MEETUP_FORMATS,
  toLocalDateTimeInputValue,
  VENUE_TYPE_META,
  VIBE_OPTIONS,
} from '../utils/categories';
import { roundCoord } from '../utils/geo';

interface CreateEventModalProps {
  isOpen: boolean;
  initialCoords: { latitude: number; longitude: number };
  initialLocationLabel?: string;
  initialVenueId?: string;
  selectedCity?: string;
  venues?: VenueItem[];
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onRequestPickOnMap: () => void;
  onSubmit: (payload: CreateMeetupPayload) => Promise<void>;
}

export const CreateEventModal: React.FC<CreateEventModalProps> = ({
  isOpen,
  initialCoords,
  initialLocationLabel,
  initialVenueId,
  selectedCity = 'ميلة',
  venues = MILA_VENUES,
  isSubmitting,
  errorMessage,
  onClose,
  onRequestPickOnMap,
  onSubmit,
}) => {
  const [formatType, setFormatType] = useState<MeetupFormat>('coffee_focus');
  const [vibeTag, setVibeTag] = useState<MeetupVibe>('quiet_focus');
  const [singleTopic, setSingleTopic] = useState('');
  const [selectedVenueId, setSelectedVenueId] = useState<string>(initialVenueId || MILA_VENUES[1].id);
  const [locationLabel, setLocationLabel] = useState('');
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 3 * 3600_000))
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(90);
  const [maxCapacityInput, setMaxCapacityInput] = useState<string>('10');
  const [welcomeNote, setWelcomeNote] = useState<string>(
    MEETUP_FORMAT_MAP.coffee_focus.defaultWelcomeNote
  );
  const [learnActionSplit, setLearnActionSplit] = useState<boolean>(false);
  const [isSeries, setIsSeries] = useState<boolean>(false);
  const [seriesTitle, setSeriesTitle] = useState<string>('من فكرة إلى نموذج أولي (سلسلة 4 أسابيع)');
  const [seriesWeek, setSeriesWeek] = useState<number>(1);
  const [agenda, setAgenda] = useState<MeetupAgendaBlock[]>(MEETUP_FORMAT_MAP.coffee_focus.agenda);
  const [showOtherWilayas, setShowOtherWilayas] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const { cityLabel, localVenues, otherVenues } = useMemo(
    () => partitionVenuesByCity(venues, selectedCity),
    [venues, selectedCity]
  );

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      if (initialLocationLabel && !initialVenueId) {
        setLocationLabel(initialLocationLabel);
        setSelectedVenueId('custom');
        setShowOtherWilayas(false);
      } else if (initialVenueId) {
        setSelectedVenueId(initialVenueId);
        const isInOther = otherVenues.some((v) => v.id === initialVenueId);
        setShowOtherWilayas(isInOther);
        if (initialLocationLabel) {
          setLocationLabel(initialLocationLabel);
        }
      } else {
        setShowOtherWilayas(false);
        const recommendedType = MEETUP_FORMAT_MAP[formatType].recommendedVenueType;
        const firstLocal =
          localVenues.find((v) => v.venueType === recommendedType) || localVenues[0];
        if (firstLocal) {
          setSelectedVenueId(firstLocal.id);
        }
      }
    }
  }, [isOpen, initialLocationLabel, initialVenueId, localVenues, otherVenues, formatType]);

  if (!isOpen) return null;

  const handleSelectTemplate = (nextFormat: MeetupFormat) => {
    const tpl = MEETUP_FORMAT_MAP[nextFormat];
    setFormatType(nextFormat);
    setVibeTag(tpl.defaultVibe);
    setWelcomeNote(tpl.defaultWelcomeNote);
    setAgenda(tpl.agenda);
    setDurationMinutes(90);
    const matchingVenue =
      localVenues.find((v) => v.venueType === tpl.recommendedVenueType) ||
      localVenues[0] ||
      venues.find((v) => v.venueType === tpl.recommendedVenueType);
    if (matchingVenue && !initialVenueId) {
      setSelectedVenueId(matchingVenue.id);
    }
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) || null;
  const lat = roundCoord(selectedVenue ? selectedVenue.latitude : initialCoords.latitude);
  const lng = roundCoord(selectedVenue ? selectedVenue.longitude : initialCoords.longitude);

  const topicLen = singleTopic.trim().length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (topicLen < 3 || topicLen > 90) {
      setLocalError('الموضوع الواحد يجب أن يكون بين 3 و90 حرفاً بحد أقصى');
      return;
    }

    const parsedCap = Number.parseInt(maxCapacityInput, 10);
    if (Number.isNaN(parsedCap) || parsedCap < 4 || parsedCap > 50) {
      setLocalError('السعة القصوى للمجموعة يجب أن تكون بين 4 و50 مشاركاً للحفاظ على التركيز');
      return;
    }

    if (durationMinutes < 30 || durationMinutes > 180) {
      setLocalError('مدة اللقاء يجب أن تكون بين 30 و180 دقيقة');
      return;
    }

    const startsDate = new Date(startsAt);
    if (Number.isNaN(startsDate.getTime()) || startsDate.getTime() <= Date.now()) {
      setLocalError('اختر تاريخاً ووقتاً مستقبليين للقاء');
      return;
    }

    const tpl = MEETUP_FORMAT_MAP[formatType];
    const resolvedVenueName =
      selectedVenue?.name || locationLabel.trim() || 'فضاء لقاء محدد على الخريطة';
    const resolvedVenueType: VenueType = selectedVenue?.venueType || tpl.recommendedVenueType;

    await onSubmit({
      singleTopic: singleTopic.trim(),
      formatType,
      vibeTag,
      venueId: selectedVenue?.id,
      venueName: resolvedVenueName,
      venueType: resolvedVenueType,
      city: selectedVenue?.city || selectedCity || 'ميلة',
      latitude: lat,
      longitude: lng,
      locationLabel: locationLabel.trim() || selectedVenue?.addressLabel || resolvedVenueName,
      startsAt: startsDate.toISOString(),
      durationMinutes,
      maxCapacity: parsedCap,
      welcomeNote: welcomeNote.trim() || tpl.defaultWelcomeNote,
      focusPrompt: tpl.focusPrompt,
      learnActionSplit,
      seriesTitle: isSeries ? seriesTitle.trim() : null,
      seriesWeek: isSeries ? seriesWeek : null,
      agenda,
    });
  };

  const activeError = localError || errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-meetup-title"
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-[#022C22]/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#E7E5E4] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="create-meetup-title" className="text-xl font-bold text-[#022C22]">
              إنشاء لقاء مركز (أقل من دقيقتين)
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              قاعدة الموضوع الواحد: موضوع واضح في 90 حرفاً ومجموعة بين 4 و50 مشاركاً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نموذج إنشاء اللقاء"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#57534E] hover:bg-[#F5F5F4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {activeError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* 1. Built-in 90-minute Format Templates */}
          <div>
            <p className="text-sm font-semibold text-[#022C22]">نوع وقالب اللقاء (90 دقيقة جاهزة)</p>
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MEETUP_FORMATS.map((tpl) => {
                const active = formatType === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl.id)}
                    className={`rounded-xl border px-2.5 py-2 text-right transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#022C22]'
                        : 'border-[#E7E5E4] bg-[#F5F5F4] text-[#57534E] hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#022C22]">{tpl.label}</p>
                    <p className="mt-0.5 text-[10px] text-[#57534E]">
                      {VENUE_TYPE_META[tpl.recommendedVenueType].label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Single-Topic Rule (strict <= 90 chars) */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="meetup-single-topic" className="block text-sm font-semibold text-[#022C22]">
                الموضوع الواحد للقاء
              </label>
              <span
                className={`font-mono text-xs tabular-nums ${
                  topicLen > 80 ? 'font-bold text-[#B45309]' : 'text-[#78716C]'
                }`}
              >
                {topicLen}/90
              </span>
            </div>
            <input
              id="meetup-single-topic"
              type="text"
              required
              maxLength={90}
              value={singleTopic}
              onChange={(e) => setSingleTopic(e.target.value)}
              placeholder="مثال: ساعة تركيز بدون هاتف لإنجاز خطة المشروع"
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3.5 text-sm text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
            />
          </div>

          {/* 3. Venue Picker or Map Pin (Prioritized by Selected Wilaya) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="meetup-venue" className="block text-sm font-semibold text-[#022C22]">
                المكان المستضيف ({cityLabel})
              </label>
              <div className="flex items-center gap-3">
                {otherVenues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOtherWilayas((prev) => !prev)}
                    className="text-xs font-medium text-[#57534E] hover:text-[#064E3B] hover:underline"
                  >
                    {showOtherWilayas
                      ? `الاقتصار على فضاءات ${cityLabel}`
                      : `دور الشباب في ولايات أخرى (${otherVenues.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRequestPickOnMap}
                  className="text-xs font-semibold text-[#064E3B] hover:underline"
                >
                  تحديد نقطة على الخريطة
                </button>
              </div>
            </div>
            <select
              id="meetup-venue"
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 text-sm text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
            >
              {localVenues.length > 0 && (
                <optgroup label={`فضاءات ${cityLabel}`}>
                  {localVenues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {VENUE_TYPE_META[v.venueType].label}
                    </option>
                  ))}
                </optgroup>
              )}
              {(showOtherWilayas || localVenues.length === 0) && otherVenues.length > 0 && (
                <optgroup label="دور الشباب في ولايات أخرى">
                  {otherVenues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.wilayaCode ? `${v.wilayaCode} — ` : ''}
                      {v.name} ({v.city})
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="custom">موقع محدد يدوياً على الخريطة</option>
            </select>

            {selectedVenueId === 'custom' && (
              <input
                type="text"
                maxLength={100}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="اسم المكان / الحي (مثال: مقهى هادئ قرب وسط ميلة)"
                className="w-full min-h-[44px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3.5 text-sm text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
              />
            )}

            <p className="flex items-center gap-1.5 text-[11px] text-[#78716C]">
              <MapPin className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
              <span className="font-mono tabular-nums" dir="ltr">
                {lat.toFixed(4)}, {lng.toFixed(4)}
              </span>
            </p>
          </div>

          {/* 4. Schedule, Duration & Capacity (4..50) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label htmlFor="meetup-starts-at" className="block text-xs font-semibold text-[#022C22]">
                التاريخ والوقت
              </label>
              <input
                id="meetup-starts-at"
                type="datetime-local"
                required
                dir="ltr"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2.5 text-xs text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="meetup-duration" className="block text-xs font-semibold text-[#022C22]">
                المدة (دقيقة)
              </label>
              <select
                id="meetup-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1.5 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2.5 text-xs text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
              >
                <option value={60}>60 دقيقة (تعلّم + تطبيق)</option>
                <option value={90}>90 دقيقة (القالب القياسي)</option>
                <option value={120}>120 دقيقة</option>
              </select>
            </div>

            <div>
              <label htmlFor="meetup-capacity" className="block text-xs font-semibold text-[#022C22]">
                السعة (4–50)
              </label>
              <input
                id="meetup-capacity"
                type="number"
                min={4}
                max={50}
                required
                value={maxCapacityInput}
                onChange={(e) => setMaxCapacityInput(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 text-xs tabular-nums text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* 5. Vibe & Incubation Track Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="meetup-vibe" className="block text-xs font-semibold text-[#022C22]">
                طابع الجلسة
              </label>
              <select
                id="meetup-vibe"
                value={vibeTag}
                onChange={(e) => setVibeTag(e.target.value as MeetupVibe)}
                className="mt-1.5 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2.5 text-xs text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
              >
                {VIBE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end gap-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 py-2 text-xs leading-snug text-[#022C22]">
                <input
                  type="checkbox"
                  checked={learnActionSplit}
                  onChange={(e) => setLearnActionSplit(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#064E3B]"
                />
                <span>{LEARN_ACTION_SPLIT_LABEL}</span>
              </label>
            </div>
          </div>

          {/* Optional 4-Week Track */}
          <div className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#022C22]">
              <input
                type="checkbox"
                checked={isSeries}
                onChange={(e) => setIsSeries(e.target.checked)}
                className="h-4 w-4 accent-[#064E3B]"
              />
              <Layers className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
              <span>ضمن سلسلة احتضان قصيرة (4 أسابيع)</span>
            </label>
            {isSeries && (
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={seriesTitle}
                  onChange={(e) => setSeriesTitle(e.target.value)}
                  placeholder="اسم السلسلة"
                  className="col-span-2 min-h-[38px] rounded-lg border border-[#E7E5E4] bg-white px-2.5 text-xs text-[#022C22]"
                />
                <select
                  value={seriesWeek}
                  onChange={(e) => setSeriesWeek(Number(e.target.value))}
                  className="min-h-[38px] rounded-lg border border-[#E7E5E4] bg-white px-2 text-xs text-[#022C22]"
                >
                  <option value={1}>الأسبوع 1/4</option>
                  <option value={2}>الأسبوع 2/4</option>
                  <option value={3}>الأسبوع 3/4</option>
                  <option value={4}>الأسبوع 4/4</option>
                </select>
              </div>
            )}
          </div>

          {/* Auto-populated Agenda Preview */}
          <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF9] p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>الجدول الزمني المعبّأ تلقائياً للجلسة</span>
            </p>
            <ul className="mt-2 space-y-1 text-[11px] text-[#57534E]">
              {agenda.map((step, idx) => (
                <li key={idx}>
                  <span dir="ltr" className="inline-block font-mono font-semibold text-[#022C22]">
                    {step.timeRange}
                  </span>{' '}
                  <span>— {step.title}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Welcome Note */}
          <div>
            <label htmlFor="meetup-welcome-note" className="block text-sm font-semibold text-[#022C22]">
              رسالة ترحيب المنظم
            </label>
            <textarea
              id="meetup-welcome-note"
              rows={2}
              maxLength={400}
              value={welcomeNote}
              onChange={(e) => setWelcomeNote(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-3 text-sm text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-[#E7E5E4] px-5 text-sm font-medium text-[#57534E] hover:bg-[#F5F5F4]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#022C22] disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>نشر اللقاء المركز</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
