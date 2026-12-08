import React, { useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import type { ReportReason } from '../shared/types';
import { REPORT_REASONS } from '../utils/categories';

interface EventReportModalProps {
  isOpen: boolean;
  eventTitle: string;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (reason: ReportReason, details: string) => Promise<void>;
}

export const EventReportModal: React.FC<EventReportModalProps> = ({
  isOpen,
  eventTitle,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmit,
}) => {
  const [reason, setReason] = useState<ReportReason>('misleading_location');
  const [details, setDetails] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(reason, details);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E4DFD5] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="report-modal-title" className="text-lg font-bold text-[#18181B]">
              الإبلاغ عن فعالية
            </h2>
            <p className="mt-1 text-xs text-[#52525B] truncate max-w-[280px]">{eventTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة البلاغ"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52525B] hover:bg-[#F1EDE6]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[#18181B]">سبب البلاغ</legend>
            {REPORT_REASONS.map((item) => (
              <label
                key={item.id}
                className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#E4DFD5] px-3.5 py-2 text-sm text-[#18181B] hover:bg-[#FAF8F5]"
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item.id}
                  checked={reason === item.id}
                  onChange={() => setReason(item.id)}
                  className="h-4 w-4 accent-[#C2410C]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="report-details" className="block text-sm font-medium text-[#18181B]">
              تفاصيل إضافية (اختياري)
            </label>
            <textarea
              id="report-details"
              rows={2}
              maxLength={400}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="اشرح السبب بإيجاز..."
              className="mt-1.5 w-full rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-3 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-[#E4DFD5] px-4 text-sm font-medium text-[#52525B] hover:bg-[#F1EDE6]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#18181B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#27272A] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Flag className="h-4 w-4" aria-hidden="true" />
              )}
              <span>إرسال البلاغ</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
