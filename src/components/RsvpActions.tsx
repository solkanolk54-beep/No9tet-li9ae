import React from 'react';
import { Check, Handshake, Loader2, UserX } from 'lucide-react';
import type { RsvpStatus } from '../shared/types';

interface RsvpActionsProps {
  goingCount: number;
  maxCapacity: number;
  userRsvpStatus: RsvpStatus;
  needsWelcomeBuddy: boolean;
  preSessionGoal: string;
  onToggleBuddy: (val: boolean) => void;
  onChangePreGoal: (val: string) => void;
  pendingAction: 'going' | 'declined' | null;
  errorMessage?: string | null;
  onRsvp: (status: 'going' | 'declined') => void;
}

export const RsvpActions: React.FC<RsvpActionsProps> = ({
  goingCount,
  maxCapacity,
  userRsvpStatus,
  needsWelcomeBuddy,
  preSessionGoal,
  onToggleBuddy,
  onChangePreGoal,
  pendingAction,
  errorMessage,
  onRsvp,
}) => {
  const isFullForNonGoing = goingCount >= maxCapacity && userRsvpStatus !== 'going';
  const isGoing = userRsvpStatus === 'going';
  const isDeclined = userRsvpStatus === 'declined';
  const isBusy = pendingAction !== null;

  return (
    <div className="space-y-3.5 rounded-2xl border border-[#E7E5E4] bg-[#F5F5F4] p-4">
      {!isGoing && (
        <>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E7E5E4] bg-white p-3">
            <input
              type="checkbox"
              checked={needsWelcomeBuddy}
              onChange={(e) => onToggleBuddy(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#064E3B]"
            />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[#022C22]">
                <Handshake className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                <span>أحتاج رفيق استقبال في أول 5 دقائق</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#57534E]">
                يتلقى المنظم تنبيهاً هادئاً للترحيب بك عند وصولك كي لا تشعر بالغربة.
              </p>
            </div>
          </label>

          <div>
            <label htmlFor="pre-session-goal" className="block text-xs font-semibold text-[#022C22]">
              هدفي الصغير من هذا اللقاء (اختياري)
            </label>
            <input
              id="pre-session-goal"
              type="text"
              maxLength={200}
              value={preSessionGoal}
              onChange={(e) => onChangePreGoal(e.target.value)}
              placeholder="مثال: إنهاء مسودة المشروع دون تشتت الهاتف"
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-white px-3 text-xs text-[#022C22] focus:border-[#064E3B] focus:outline-none"
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={isBusy || isFullForNonGoing || isGoing}
          onClick={() => onRsvp('going')}
          className={`inline-flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            isGoing
              ? 'border border-[#064E3B] bg-[#ECFDF5] text-[#064E3B]'
              : isFullForNonGoing
              ? 'border border-[#E7E5E4] bg-white text-[#78716C] cursor-not-allowed'
              : 'bg-[#064E3B] text-white hover:bg-[#022C22] disabled:opacity-60'
          }`}
        >
          {pendingAction === 'going' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {isGoing ? 'تم تأكيد حضورك' : isFullForNonGoing ? 'اكتمل العدد' : 'تأكيد الحضور'}
          </span>
        </button>

        {isGoing && (
          <button
            type="button"
            disabled={isBusy || isDeclined}
            onClick={() => onRsvp('declined')}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-4 py-2.5 text-sm font-medium text-[#57534E] transition-colors hover:bg-[#F5F5F4] hover:text-[#022C22] disabled:opacity-60 whitespace-nowrap"
          >
            {pendingAction === 'declined' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <UserX className="h-4 w-4" aria-hidden="true" />
            )}
            <span>اعتذار</span>
          </button>
        )}
      </div>

      {isGoing && needsWelcomeBuddy && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-[#064E3B]">
          <Handshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>تم إشعار المنظم باستقبالك في أول 5 دقائق عند الوصول.</span>
        </p>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      )}
    </div>
  );
};
