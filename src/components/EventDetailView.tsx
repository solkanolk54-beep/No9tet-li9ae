import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  MapPin,
  Users,
} from 'lucide-react';
import type { EventDetail, PublicUser, ReportReason } from '../shared/types';
import { api, ApiError } from '../utils/api';
import { CATEGORY_MAP, formatArabicDateTime } from '../utils/categories';
import { buildGoogleMapsUrl } from '../utils/geo';
import { applyServerRsvpSync, computeOptimisticRsvp } from '../utils/rsvpOptimistic';
import { EventReportModal } from './EventReportModal';
import { RsvpActions } from './RsvpActions';

interface EventDetailViewProps {
  slug: string;
  currentUser: PublicUser | null;
  onBackToMap: () => void;
  onRequireAuth: (
    reasonText: string,
    deferredCallback: (authedUser: PublicUser) => Promise<void>
  ) => void;
  onEventsMutated: () => void;
}

export const EventDetailView: React.FC<EventDetailViewProps> = ({
  slug,
  currentUser,
  onBackToMap,
  onRequireAuth,
  onEventsMutated,
}) => {
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<'going' | 'declined' | null>(null);
  const [rsvpError, setRsvpError] = useState<string | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  const miniMapRef = useRef<HTMLDivElement | null>(null);
  const miniMapInstanceRef = useRef<L.Map | null>(null);

  const fetchDetail = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await api.getEventBySlug(slug);
      setEvent(res.event);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'تعذر تحميل تفاصيل الفعالية');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchDetail();
  }, [slug, currentUser?.id]);

  useEffect(() => {
    if (!event || !miniMapRef.current) return;
    if (miniMapInstanceRef.current) {
      miniMapInstanceRef.current.remove();
      miniMapInstanceRef.current = null;
    }

    const map = L.map(miniMapRef.current, {
      center: [event.latitude, event.longitude],
      zoom: 15,
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      attributionControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'nuqtat-pin-wrapper',
      iconSize: [32, 32],
      iconAnchor: [16, 32],
      html: `<svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <path d="M16 2C10.48 2 6 6.48 6 12C6 19.25 14.55 27.6 15.46 28.47C15.76 28.76 16.24 28.76 16.54 28.47C17.45 27.6 26 19.25 26 12C26 6.48 21.52 2 16 2Z" fill="#C2410C" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="16" cy="12" r="4" fill="#FFFFFF"/>
      </svg>`,
    });

    L.marker([event.latitude, event.longitude], { icon: pinIcon }).addTo(map);
    miniMapInstanceRef.current = map;

    return () => {
      map.remove();
      miniMapInstanceRef.current = null;
    };
  }, [event?.id, event?.latitude, event?.longitude]);

  const executeRsvp = async (status: 'going' | 'declined', actingUser: PublicUser) => {
    if (!event || pendingAction) return;
    setRsvpError(null);

    const opt = computeOptimisticRsvp(
      {
        goingCount: event.goingCount,
        userRsvpStatus: event.userRsvpStatus ?? null,
        attendees: event.attendees,
      },
      status,
      event.maxAttendees,
      actingUser
    );

    if (!opt.ok) {
      setRsvpError(opt.errorMessage || 'تعذر تأكيد الحضور');
      return;
    }

    const snapshot = opt.snapshot;
    setPendingAction(status);
    setEvent((prev) =>
      prev
        ? {
            ...prev,
            goingCount: opt.nextState.goingCount,
            userRsvpStatus: opt.nextState.userRsvpStatus,
            attendees: opt.nextState.attendees,
          }
        : prev
    );

    try {
      const serverRes = await api.submitRsvp(event.id, status);
      const synced = applyServerRsvpSync(serverRes);
      setEvent((prev) =>
        prev
          ? {
              ...prev,
              goingCount: synced.goingCount,
              userRsvpStatus: synced.userRsvpStatus,
              attendees: synced.attendees,
            }
          : prev
      );
      onEventsMutated();
    } catch (err) {
      // Automatic rollback to snapshot on 409 / network error
      setEvent((prev) =>
        prev
          ? {
              ...prev,
              goingCount: snapshot.goingCount,
              userRsvpStatus: snapshot.userRsvpStatus,
              attendees: snapshot.attendees,
            }
          : prev
      );
      if (err instanceof ApiError && err.status === 401) {
        onRequireAuth('سجّل دخولك لتأكيد الحضور أو الاعتذار.', async (authedUser) => {
          await executeRsvp(status, authedUser);
        });
      } else {
        setRsvpError(err instanceof ApiError ? err.message : 'تعذر الاتصال بالخادم، تم التراجع');
      }
    } finally {
      setPendingAction(null);
    }
  };

  const handleRsvpClick = (status: 'going' | 'declined') => {
    if (!currentUser) {
      onRequireAuth('أكّد رقمك أو بريدك برمز OTP لتسجيل حضورك فوراً.', async (authedUser) => {
        await executeRsvp(status, authedUser);
      });
      return;
    }
    void executeRsvp(status, currentUser);
  };

  const executeReport = async (reason: ReportReason, details: string) => {
    if (!event) return;
    setIsReporting(true);
    setReportError(null);
    try {
      const res = await api.reportEvent(event.id, reason, details);
      setIsReportOpen(false);
      setReportSuccess(
        res.isHidden
          ? 'تم تسجيل بلاغك وإخفاء الفعالية تلقائياً لمراجعتها.'
          : 'تم استلام بلاغك بنجاح. شكراً لمساهمتك في أمان المجتمع.'
      );
      if (res.isHidden) {
        onEventsMutated();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsReportOpen(false);
        onRequireAuth('سجّل دخولك لإرسال البلاغ.', async () => {
          setIsReportOpen(true);
        });
      } else {
        setReportError(err instanceof ApiError ? err.message : 'تعذر إرسال البلاغ');
      }
    } finally {
      setIsReporting(false);
    }
  };

  const handleReportSubmit = async (reason: ReportReason, details: string) => {
    if (!currentUser) {
      setIsReportOpen(false);
      onRequireAuth('سجّل دخولك لإكمال إرسال البلاغ.', async () => {
        await executeReport(reason, details);
      });
      return;
    }
    await executeReport(reason, details);
  };

  const handleCopyShareUrl = async () => {
    const shareUrl = `${window.location.origin}/e/${slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-center py-24 text-sm text-[#52525B]">
        <Loader2 className="ml-2 h-5 w-5 animate-spin text-[#C2410C]" aria-hidden="true" />
        <span>جاري تحميل تفاصيل نقطة اللقاء...</span>
      </div>
    );
  }

  if (loadError || !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="rounded-2xl border border-[#E4DFD5] bg-white p-8 text-center">
          <h1 className="text-xl font-bold text-[#18181B]">تعذر العثور على الفعالية</h1>
          <p className="mt-2 text-sm text-[#52525B]">
            {loadError || 'ربما تم إلغاء هذه الفعالية أو إخفاؤها.'}
          </p>
          <button
            type="button"
            onClick={onBackToMap}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#9A3412]"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            <span>العودة إلى الخريطة</span>
          </button>
        </div>
      </div>
    );
  }

  const cat = CATEGORY_MAP[event.category];
  const googleMapsUrl = buildGoogleMapsUrl(event.latitude, event.longitude);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToMap}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-4 py-2 text-sm font-medium text-[#18181B] hover:bg-[#F1EDE6]"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <span>العودة للخريطة</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-4 py-2 text-sm font-medium text-[#18181B] hover:bg-[#F1EDE6]"
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-[#047857]" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'تم نسخ الرابط' : 'مشاركة الرابط'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setReportError(null);
              setIsReportOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3.5 py-2 text-sm font-medium text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]"
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            <span>إبلاغ</span>
          </button>
        </div>
      </div>

      {reportSuccess && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]"
        >
          {reportSuccess}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Event Column */}
        <section className="space-y-6 rounded-2xl border border-[#E4DFD5] bg-white p-6 lg:col-span-7">
          <div>
            <p className="text-xs font-medium text-[#52525B]">
              <span>{cat?.label}</span>
              <span aria-hidden="true"> · </span>
              <span>بتنظيم {event.hostName}</span>
            </p>
            <h1 className="mt-2 text-2xl font-bold leading-snug text-[#18181B] sm:text-3xl">
              {event.title}
            </h1>
          </div>

          <div className="space-y-2.5 border-y border-[#E4DFD5] py-4 text-sm text-[#3F3F46]">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-[#C2410C] shrink-0" aria-hidden="true" />
              <span>{formatArabicDateTime(event.startsAt)}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-[#C2410C] shrink-0" aria-hidden="true" />
              <span>{event.locationLabel}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-[#C2410C] shrink-0" aria-hidden="true" />
              <span className="tabular-nums" data-testid="detail-going-count">
                {event.maxAttendees
                  ? `${event.goingCount} / ${event.maxAttendees} مشارك مؤكد`
                  : `${event.goingCount} مشارك مؤكد`}
              </span>
            </div>
          </div>

          {event.description && (
            <p className="text-sm leading-relaxed text-[#3F3F46]">{event.description}</p>
          )}

          <RsvpActions
            goingCount={event.goingCount}
            maxAttendees={event.maxAttendees}
            userRsvpStatus={event.userRsvpStatus ?? null}
            pendingAction={pendingAction}
            errorMessage={rsvpError}
            onRsvp={handleRsvpClick}
          />

          {/* Live Attendees List */}
          <div className="pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#18181B]">قائمة الحضور المؤكدين</h2>
              <span className="text-xs font-medium tabular-nums text-[#52525B]">
                {event.attendees.length} أشخاص
              </span>
            </div>

            {event.attendees.length === 0 ? (
              <p className="mt-3 rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-4 py-3 text-sm text-[#52525B]">
                كن أول من يؤكد حضوره في هذه الخرجة.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#F1EDE6] rounded-xl border border-[#E4DFD5]" data-testid="attendees-list">
                {event.attendees.map((att) => (
                  <li key={att.id} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F1EDE6] text-xs font-bold text-[#18181B]">
                        {att.avatarInitials}
                      </span>
                      <span className="text-sm font-medium text-[#18181B]">{att.displayName}</span>
                    </div>
                    {currentUser?.id === att.id && (
                      <span className="text-xs font-semibold text-[#047857]">أنت</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Map & Google Maps Column */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-[#E4DFD5] bg-white p-4">
            <div
              ref={miniMapRef}
              className="h-64 w-full overflow-hidden rounded-xl border border-[#E4DFD5]"
              aria-label="معاينة موقع الفعالية"
            />
            <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[#52525B]">
              <span>الإحداثيات</span>
              <span className="font-mono tabular-nums text-[#18181B]" dir="ltr">
                {event.latitude.toFixed(6)}, {event.longitude.toFixed(6)}
              </span>
            </div>
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#F1EDE6]"
            >
              <ExternalLink className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
              <span>فتح الموقع في خرائط جوجل</span>
            </a>
          </div>
        </aside>
      </div>

      <EventReportModal
        isOpen={isReportOpen}
        eventTitle={event.title}
        isSubmitting={isReporting}
        errorMessage={reportError}
        onClose={() => setIsReportOpen(false)}
        onSubmit={handleReportSubmit}
      />
    </main>
  );
};
