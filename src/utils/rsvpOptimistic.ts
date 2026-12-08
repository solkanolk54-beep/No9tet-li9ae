import type { EventAttendee, PublicUser, RsvpResponse, RsvpStatus } from '../shared/types';

export interface RsvpSnapshot {
  goingCount: number;
  userRsvpStatus: RsvpStatus;
  attendees: EventAttendee[];
}

export interface OptimisticRsvpResult {
  ok: boolean;
  snapshot: RsvpSnapshot;
  nextState: RsvpSnapshot;
  errorMessage?: string;
}

export function computeOptimisticRsvp(
  current: RsvpSnapshot,
  targetStatus: 'going' | 'declined',
  maxAttendees: number | null,
  currentUser: PublicUser | null
): OptimisticRsvpResult {
  const snapshot: RsvpSnapshot = {
    goingCount: current.goingCount,
    userRsvpStatus: current.userRsvpStatus,
    attendees: [...current.attendees],
  };

  if (targetStatus === 'going') {
    if (current.userRsvpStatus === 'going') {
      return { ok: true, snapshot, nextState: snapshot };
    }
    if (maxAttendees !== null && current.goingCount >= maxAttendees) {
      return {
        ok: false,
        snapshot,
        nextState: snapshot,
        errorMessage: 'عذراً، اكتمل العدد الأقصى للمشاركين في هذه الفعالية',
      };
    }

    const nextAttendees = currentUser
      ? [
          {
            id: currentUser.id,
            displayName: currentUser.displayName,
            avatarInitials: currentUser.avatarInitials,
            rsvpAt: new Date().toISOString(),
          },
          ...current.attendees.filter((a) => a.id !== currentUser.id),
        ]
      : [...current.attendees];

    return {
      ok: true,
      snapshot,
      nextState: {
        goingCount: current.goingCount + 1,
        userRsvpStatus: 'going',
        attendees: nextAttendees,
      },
    };
  }

  // targetStatus === 'declined'
  const wasGoing = current.userRsvpStatus === 'going';
  const nextGoingCount = wasGoing ? Math.max(0, current.goingCount - 1) : current.goingCount;
  const nextAttendees = currentUser
    ? current.attendees.filter((a) => a.id !== currentUser.id)
    : [...current.attendees];

  return {
    ok: true,
    snapshot,
    nextState: {
      goingCount: nextGoingCount,
      userRsvpStatus: 'declined',
      attendees: nextAttendees,
    },
  };
}

export function applyServerRsvpSync(response: RsvpResponse): RsvpSnapshot {
  return {
    goingCount: response.goingCount,
    userRsvpStatus: response.userRsvpStatus,
    attendees: response.attendees,
  };
}
