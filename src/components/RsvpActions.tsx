import React from 'react';
import { Check, Loader2, UserX } from 'lucide-react';
import type { RsvpStatus } from '../shared/types';

interface RsvpActionsProps {
  goingCount: number;
  maxAttendees: number | null;
  userRsvpStatus: RsvpStatus;
  pendingAction: 'going' | 'declined' | null;
  errorMessage?: string | null;
  onRsvp: (status: 'going' | 'declined') => void;
}

export const RsvpActions: React.FC<RsvpActionsProps> = ({
  goingCount,
  maxAttendees,
  userRsvpStatus,
  pendingAction,
  errorMessage,
  onRsvp,
}) => {
  const isFullForNonGoing =
    maxAttendees !== null && goingCount >= maxAttendees && userRsvpStatus !== 'going';
  const isGoing = userRsvpStatus === 'going';
  const isDeclined = userRsvpStatus === 'declined';
  const isBusy = pendingAction !== null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={isBusy || isFullForNonGoing || isGoing}
          onClick={() => onRsvp('going')}
          className={`inline-flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            isGoing
              ? 'border border-[#047857] bg-[#ECFDF5] text-[#047857]'
              : isFullForNonGoing
              ? 'border border-[#E4DFD5] bg-[#F1EDE6] text-[#71717A] cursor-not-allowed'
              : 'bg-[#C2410C] text-white hover:bg-[#9A3412] disabled:opacity-60'
          }`}
        >
          {pendingAction === 'going' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {isGoing ? 'تم تأكيد حضورك' : isFullForNonGoing ? 'اكتمل العدد' : 'أنا جاي'}
          </span>
        </button>

        <button
          type="button"
          disabled={isBusy || isDeclined}
          onClick={() => onRsvp('declined')}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
            isDeclined
              ? 'border-[#18181B] bg-[#F1EDE6] text-[#18181B]'
              : 'border-[#E4DFD5] bg-white text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B] disabled:opacity-60'
          }`}
        >
          {pendingAction === 'declined' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserX className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{isDeclined ? 'تم الاعتذار' : 'اعتذار'}</span>
        </button>
      </div>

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
