import React, { useEffect, useState } from 'react';
import { Loader2, MapPin, X } from 'lucide-react';
import type { CreateEventPayload, EventCategory } from '../shared/types';
import { EVENT_CATEGORIES, toLocalDateTimeInputValue } from '../utils/categories';
import { roundCoord } from '../utils/geo';

interface CreateEventModalProps {
  isOpen: boolean;
  initialCoords: { latitude: number; longitude: number };
  initialLocationLabel?: string;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onRequestPickOnMap: () => void;
  onSubmit: (payload: CreateEventPayload) => Promise<void>;
}

export const CreateEventModal: React.FC<CreateEventModalProps> = ({
  isOpen,
  initialCoords,
  initialLocationLabel,
  isSubmitting,
  errorMessage,
  onClose,
  onRequestPickOnMap,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('coffee');
  const [locationLabel, setLocationLabel] = useState('');
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 2 * 3600_000))
  );
  const [maxAttendeesInput, setMaxAttendeesInput] = useState('8');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      if (initialLocationLabel) {
        setLocationLabel(initialLocationLabel);
      }
    }
  }, [isOpen, initialLocationLabel]);

  if (!isOpen) return null;

  const lat = roundCoord(initialCoords.latitude);
  const lng = roundCoord(initialCoords.longitude);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (title.trim().length < 3) {
      setLocalError('أدخل عنواناً واضحاً للخرجة (3 أحرف على الأقل)');
      return;
    }

    const parsedMax =
      maxAttendeesInput.trim() === '' ? null : Number.parseInt(maxAttendeesInput, 10);
    if (parsedMax !== null && (Number.isNaN(parsedMax) || parsedMax < 2 || parsedMax > 500)) {
      setLocalError('السعة القصوى يجب أن تكون بين 2 و500 مشارك، أو اتركها فارغة');
      return;
    }

    const startsDate = new Date(startsAt);
    if (Number.isNaN(startsDate.getTime())) {
      setLocalError('اختر تاريخاً ووقتاً صالحين للقاء');
      return;
    }

    await onSubmit({
      title: title.trim(),
      description: description.trim(),
      category,
      latitude: lat,
      longitude: lng,
      locationLabel: locationLabel.trim() || 'نقطة محددة على الخريطة',
      startsAt: startsDate.toISOString(),
      maxAttendees: parsedMax,
    });
  };

  const activeError = localError || errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-title"
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#E4DFD5] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="create-event-title" className="text-xl font-bold text-[#18181B]">
              إنشاء نقطة لقاء جديدة
            </h2>
            <p className="mt-1 text-sm text-[#52525B]">
              حدد تفاصيل الخرجة وموقعها الدقيق ليتمكن القريبون من الانضمام.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نموذج إنشاء الفعالية"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52525B] hover:bg-[#F1EDE6]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[#3F3F46]">
            <MapPin className="h-4 w-4 text-[#C2410C] shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums" dir="ltr">
              {lat.toFixed(6)}, {lng.toFixed(6)}
            </span>
          </div>
          <button
            type="button"
            onClick={onRequestPickOnMap}
            className="min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-semibold text-[#C2410C] hover:bg-[#C2410C]/10"
          >
            تعديل الموقع على الخريطة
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
          <div>
            <label htmlFor="event-title" className="block text-sm font-medium text-[#18181B]">
              عنوان الخرجة
            </label>
            <input
              id="event-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: قهوة مسائية وحوار تقني"
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="event-category" className="block text-sm font-medium text-[#18181B]">
                التصنيف
              </label>
              <select
                id="event-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              >
                {EVENT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="event-max-attendees" className="block text-sm font-medium text-[#18181B]">
                الحد الأقصى للمشاركين
              </label>
              <input
                id="event-max-attendees"
                type="number"
                min={2}
                max={500}
                value={maxAttendeesInput}
                onChange={(e) => setMaxAttendeesInput(e.target.value)}
                placeholder="مثال: 8"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-sm tabular-nums text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="event-location-label" className="block text-sm font-medium text-[#18181B]">
                وصف المكان / الحي
              </label>
              <input
                id="event-location-label"
                type="text"
                maxLength={100}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="مثال: الجزائر الوسطى — مقهى البريد المركزي"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="event-starts-at" className="block text-sm font-medium text-[#18181B]">
                التاريخ والوقت
              </label>
              <input
                id="event-starts-at"
                type="datetime-local"
                required
                dir="ltr"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="event-description" className="block text-sm font-medium text-[#18181B]">
              تفاصيل اللقاء (اختياري)
            </label>
            <textarea
              id="event-description"
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="اكتب نبذة مختصرة عن الخرجة وأي ملاحظات للحضور..."
              className="mt-1.5 w-full rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-3.5 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-[#E4DFD5] px-5 text-sm font-medium text-[#52525B] hover:bg-[#F1EDE6]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>نشر نقطة اللقاء</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
