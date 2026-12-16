import React, { useEffect, useState } from 'react';
import { BellOff, Check, Loader2, Sparkles, X } from 'lucide-react';
import { getCityDisplayLabel, normalizeCityName } from '../data/milaVenues';
import { ALGERIA_YOUTH_HOUSES } from '../data/youthHouses';
import type {
  AvailableSlotId,
  InterestCategory,
  PublicUser,
  UserCalmPreferences,
} from '../shared/types';
import { AVAILABLE_SLOT_OPTIONS, INTEREST_OPTIONS } from '../utils/categories';

interface OnboardingPreferencesModalProps {
  isOpen: boolean;
  currentUser: PublicUser | null;
  isSaving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (prefs: UserCalmPreferences) => Promise<void>;
}

export const OnboardingPreferencesModal: React.FC<OnboardingPreferencesModalProps> = ({
  isOpen,
  currentUser,
  isSaving,
  errorMessage,
  onClose,
  onSave,
}) => {
  const [city, setCity] = useState(normalizeCityName(currentUser?.city || 'ميلة') || 'ميلة');
  const [interests, setInterests] = useState<InterestCategory[]>(
    currentUser?.interests || ['focus_study', 'projects_skills']
  );
  const [availableSlots, setAvailableSlots] = useState<AvailableSlotId[]>(
    currentUser?.availableSlots || ['fri_afternoon', 'sat_morning']
  );
  const [prefersBuddyOnFirstVisit, setPrefersBuddyOnFirstVisit] = useState(
    currentUser?.prefersBuddyOnFirstVisit ?? false
  );
  const [quietMode, setQuietMode] = useState(currentUser?.quietMode ?? false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCity(normalizeCityName(currentUser?.city || 'ميلة') || 'ميلة');
      setInterests(currentUser?.interests || ['focus_study', 'projects_skills']);
      setAvailableSlots(currentUser?.availableSlots || ['fri_afternoon', 'sat_morning']);
      setPrefersBuddyOnFirstVisit(currentUser?.prefersBuddyOnFirstVisit ?? false);
      setQuietMode(currentUser?.quietMode ?? false);
      setLocalError(null);
    }
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const toggleInterest = (id: InterestCategory) => {
    setInterests((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((item) => item !== id)
          : prev
        : [...prev, id]
    );
  };

  const toggleSlot = (id: AvailableSlotId) => {
    setAvailableSlots((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (interests.length === 0) {
      setLocalError('اختر اهتماماً واحداً على الأقل');
      return;
    }
    await onSave({
      city,
      interests,
      availableSlots,
      prefersBuddyOnFirstVisit,
      quietMode,
    });
  };

  const activeError = localError || errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-prefs-title"
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-[#022C22]/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#E7E5E4] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="onboarding-prefs-title" className="text-xl font-bold text-[#022C22]">
              إعدادات الهدوء وأوقات اللقاء
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              اختر ولايتك واهتماماتك وأوقات فراغك لنقترح لك لقاءً واحداً مناسباً في الأسبوع دون إزعاج.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التفضيلات"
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* City */}
          <div>
            <label htmlFor="pref-city" className="block text-sm font-semibold text-[#022C22]">
              الولاية / المدينة الافتراضية
            </label>
            <select
              id="pref-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 text-sm text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
            >
              <option value="ميلة">43 — ميلة</option>
              {ALGERIA_YOUTH_HOUSES.filter((h) => h.wilayaName !== 'ميلة').map((h) => (
                <option key={h.id} value={h.wilayaName}>
                  {h.wilayaCode} — {getCityDisplayLabel(h.wilayaName)}
                </option>
              ))}
            </select>
          </div>

          {/* 2-3 Core Interests */}
          <div>
            <p className="text-sm font-semibold text-[#022C22]">الاهتمامات الأساسية</p>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {INTEREST_OPTIONS.map((opt) => {
                const selected = interests.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleInterest(opt.id)}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-right transition-colors ${
                      selected
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#022C22]'
                        : 'border-[#E7E5E4] bg-[#F5F5F4] text-[#57534E] hover:bg-white'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-[#022C22]">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#57534E]">{opt.desc}</p>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0 text-[#064E3B]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Available Weekly Slots */}
          <div>
            <p className="text-sm font-semibold text-[#022C22]">أوقات الفراغ الأسبوعية</p>
            <p className="mt-0.5 text-xs text-[#57534E]">
              تصلك الترشيحات الأسبوعية فقط ضمن هذه الأوقات.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {AVAILABLE_SLOT_OPTIONS.map((slot) => {
                const selected = availableSlots.includes(slot.id);
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => toggleSlot(slot.id)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#064E3B] bg-[#064E3B] text-white'
                        : 'border-[#E7E5E4] bg-[#F5F5F4] text-[#57534E] hover:text-[#022C22]'
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Welcome Buddy + Quiet Mode */}
          <div className="space-y-2.5 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={prefersBuddyOnFirstVisit}
                onChange={(e) => setPrefersBuddyOnFirstVisit(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#064E3B]"
              />
              <div>
                <p className="text-xs font-semibold text-[#022C22]">
                  أفضّل وجود رفيق استقبال في أول زيارة لي
                </p>
                <p className="text-[11px] text-[#57534E]">
                  يُحدَّد خيار رفيق الاستقبال تلقائياً عند تأكيد حضورك لأول مرة.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 border-t border-[#E7E5E4] pt-2.5">
              <input
                type="checkbox"
                checked={quietMode}
                onChange={(e) => setQuietMode(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#064E3B]"
              />
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#022C22]">
                  <BellOff className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
                  <span>تفعيل وضع الهدوء التام (Quiet Mode)</span>
                </p>
                <p className="text-[11px] text-[#57534E]">
                  إيقاف جميع الترشيحات الأسبوعية، مع الإبقاء فقط على تذكير اللقاءات التي أكدتها.
                </p>
              </div>
            </label>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl border border-[#E7E5E4] px-5 text-sm font-medium text-[#57534E] hover:bg-[#F5F5F4]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex flex-1 min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#022C22] disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              <span>حفظ تفضيلات الهدوء</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
