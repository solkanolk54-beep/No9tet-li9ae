import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  Handshake,
  Loader2,
  MapPin,
  SmartphoneNfc,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import type { MeetupDetail, PublicUser, ReportReason } from '../shared/types';
import { api, ApiError } from '../utils/api';
import {
  formatArabicDateTime,
  formatDurationAr,
  MEETUP_FORMAT_MAP,
  VENUE_TYPE_META,
  VIBE_MAP,
} from '../utils/categories';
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
  const [meetup, setMeetup] = useState<MeetupDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [needsBuddy, setNeedsBuddy] = useState(false);
  const [preGoal, setPreGoal] = useState('');
  const [pendingAction, setPendingAction] = useState<'going' | 'declined' | null>(null);
  const [rsvpError, setRsvpError] = useState<string | null>(null);

  // Post-Session Impact & Weekly Step state
  const [vibeRating, setVibeRating] = useState<number>(5);
  const [weeklyStep, setWeeklyStep] = useState('');
  const [keyTakeaway, setKeyTakeaway] = useState('');
  const [recommendedResource, setRecommendedResource] = useState('');
  const [isSavingCommitment, setIsSavingCommitment] = useState(false);
  const [commitmentMessage, setCommitmentMessage] = useState<string | null>(null);
  const [commitmentError, setCommitmentError] = useState<string | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  const miniMapRef = useRef<HTMLDivElement | null>(null);
  const miniMapInstanceRef = useRef<L.Map | null>(null);

  const fetchDetail = async () => {
    const isSameSlug = meetup?.slug === slug;
    if (!isSameSlug) {
      setIsLoading(true);
    }
    setLoadError(null);
    try {
      const res = await api.getMeetupBySlug(slug);
      setMeetup(res.meetup);
      if (!isSameSlug || res.meetup.userNeedsWelcomeBuddy) {
        setNeedsBuddy(
          res.meetup.userNeedsWelcomeBuddy || Boolean(currentUser?.prefersBuddyOnFirstVisit)
        );
      }
      if (!isSameSlug || res.meetup.userPreSessionGoal) {
        setPreGoal(res.meetup.userPreSessionGoal || '');
      }
      if (!isSameSlug || res.meetup.userPostSessionStep) {
        setWeeklyStep(res.meetup.userPostSessionStep || '');
      }
      if (res.meetup.userVibeRating) setVibeRating(res.meetup.userVibeRating);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'تعذر تحميل تفاصيل اللقاء');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchDetail();
  }, [slug, currentUser?.id]);

  useEffect(() => {
    if (!meetup || !miniMapRef.current) return;
    if (miniMapInstanceRef.current) {
      miniMapInstanceRef.current.remove();
      miniMapInstanceRef.current = null;
    }

    const map = L.map(miniMapRef.current, {
      center: [meetup.latitude, meetup.longitude],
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
        <path d="M16 2C10.48 2 6 6.48 6 12C6 19.25 14.55 27.6 15.46 28.47C15.76 28.76 16.24 28.76 16.54 28.47C17.45 27.6 26 19.25 26 12C26 6.48 21.52 2 16 2Z" fill="#064E3B" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="16" cy="12" r="4" fill="#FBBF24"/>
      </svg>`,
    });

    L.marker([meetup.latitude, meetup.longitude], { icon: pinIcon }).addTo(map);
    miniMapInstanceRef.current = map;

    return () => {
      map.remove();
      miniMapInstanceRef.current = null;
    };
  }, [meetup?.id, meetup?.latitude, meetup?.longitude]);

  const executeRsvp = async (status: 'going' | 'declined', actingUser: PublicUser) => {
    if (!meetup || pendingAction) return;
    setRsvpError(null);

    const opt = computeOptimisticRsvp(
      {
        goingCount: meetup.goingCount,
        userRsvpStatus: meetup.userRsvpStatus ?? null,
        attendees: meetup.attendees,
      },
      status,
      meetup.maxCapacity,
      actingUser
    );

    if (!opt.ok) {
      setRsvpError(opt.errorMessage || 'تعذر تأكيد الحضور');
      return;
    }

    const snapshot = opt.snapshot;
    setPendingAction(status);
    setMeetup((prev) =>
      prev
        ? {
            ...prev,
            goingCount: opt.nextState.goingCount,
            spotsLeft: Math.max(0, prev.maxCapacity - opt.nextState.goingCount),
            userRsvpStatus: opt.nextState.userRsvpStatus,
            attendees: opt.nextState.attendees,
          }
        : prev
    );

    try {
      const serverRes = await api.submitMeetupRsvp(meetup.id, {
        status,
        needsWelcomeBuddy: needsBuddy,
        preSessionGoal: preGoal,
      });
      const synced = applyServerRsvpSync(serverRes);
      setMeetup((prev) =>
        prev
          ? {
              ...prev,
              goingCount: synced.goingCount,
              spotsLeft: serverRes.spotsLeft,
              userRsvpStatus: synced.userRsvpStatus,
              userNeedsWelcomeBuddy: serverRes.needsWelcomeBuddy,
              userPreSessionGoal: serverRes.preSessionGoal,
              attendees: synced.attendees,
            }
          : prev
      );
      onEventsMutated();
    } catch (err) {
      setMeetup((prev) =>
        prev
          ? {
              ...prev,
              goingCount: snapshot.goingCount,
              spotsLeft: Math.max(0, prev.maxCapacity - snapshot.goingCount),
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
      onRequireAuth('أكّد رقمك أو بريدك برمز OTP لتأكيد حضورك فوراً.', async (authedUser) => {
        await executeRsvp(status, authedUser);
      });
      return;
    }
    void executeRsvp(status, currentUser);
  };

  const handleSaveCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetup) return;
    setCommitmentError(null);
    setCommitmentMessage(null);

    if (weeklyStep.trim().length < 3) {
      setCommitmentError('اكتب خطوتك الصغيرة لهذا الأسبوع (3 أحرف على الأقل)');
      return;
    }

    setIsSavingCommitment(true);
    try {
      const res = await api.saveCommitment(meetup.id, {
        postSessionStep: weeklyStep.trim(),
        vibeRating,
        keyTakeaway: keyTakeaway.trim() || undefined,
        recommendedResource: recommendedResource.trim() || undefined,
      });
      setCommitmentMessage('تم تسجيل خطوتك الأسبوعية، وسنذكرك بمراجعتها بهدوء بعد 4 أيام.');
      setKeyTakeaway('');
      setRecommendedResource('');
      setMeetup((prev) =>
        prev
          ? {
              ...prev,
              userPostSessionStep: res.postSessionStep,
              userVibeRating: res.vibeRating,
              summaries: res.summary ? [res.summary, ...prev.summaries] : prev.summaries,
            }
          : prev
      );
      onEventsMutated();
    } catch (err) {
      setCommitmentError(err instanceof ApiError ? err.message : 'تعذر حفظ خطوتك الأسبوعية');
    } finally {
      setIsSavingCommitment(false);
    }
  };

  const executeReport = async (reason: ReportReason, details: string) => {
    if (!meetup) return;
    setIsReporting(true);
    setReportError(null);
    try {
      const res = await api.reportEvent(meetup.id, reason, details);
      setIsReportOpen(false);
      setReportSuccess(
        res.isHidden
          ? 'تم تسجيل بلاغك وإخفاء اللقاء تلقائياً لمراجعته.'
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
      <div className="mx-auto flex max-w-4xl items-center justify-center py-24 text-sm text-[#57534E]">
        <Loader2 className="ml-2 h-5 w-5 animate-spin text-[#064E3B]" aria-hidden="true" />
        <span>جاري تحميل تفاصيل اللقاء...</span>
      </div>
    );
  }

  if (loadError || !meetup) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="rounded-2xl border border-[#E7E5E4] bg-white p-8 text-center">
          <h1 className="text-xl font-bold text-[#022C22]">تعذر العثور على اللقاء</h1>
          <p className="mt-2 text-sm text-[#57534E]">
            {loadError || 'ربما تم إلغاء هذا اللقاء أو إخفاؤه.'}
          </p>
          <button
            type="button"
            onClick={onBackToMap}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#022C22]"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            <span>العودة إلى الخريطة</span>
          </button>
        </div>
      </div>
    );
  }

  const formatMeta = MEETUP_FORMAT_MAP[meetup.formatType];
  const vibeMeta = VIBE_MAP[meetup.vibeTag];
  const venueMeta = VENUE_TYPE_META[meetup.venueType];
  const googleMapsUrl = buildGoogleMapsUrl(meetup.latitude, meetup.longitude);
  const buddyRequesters = meetup.attendees.filter((a) => a.needsWelcomeBuddy);
  const isHost = currentUser?.id === meetup.hostId;
  const isGoing = meetup.userRsvpStatus === 'going';

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToMap}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-4 py-2 text-sm font-medium text-[#022C22] hover:bg-[#F5F5F4]"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <span>العودة للخريطة</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-4 py-2 text-sm font-medium text-[#022C22] hover:bg-[#F5F5F4]"
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'تم نسخ الرابط' : 'مشاركة اللقاء'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setReportError(null);
              setIsReportOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-3.5 py-2 text-sm font-medium text-[#57534E] hover:bg-[#F5F5F4] hover:text-[#022C22]"
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            <span>إبلاغ</span>
          </button>
        </div>
      </div>

      {reportSuccess && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-[#064E3B]/30 bg-[#ECFDF5] px-4 py-3 text-sm text-[#064E3B]"
        >
          {reportSuccess}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Meetup Column */}
        <section className="space-y-6 rounded-2xl border border-[#E7E5E4] bg-white p-6 lg:col-span-7">
          <div>
            <p className="text-xs font-medium text-[#57534E]">
              <span className="font-semibold text-[#064E3B]">{formatMeta?.label}</span>
              <span aria-hidden="true"> · </span>
              <span>{vibeMeta?.label}</span>
              <span aria-hidden="true"> · </span>
              <span>بتنظيم {meetup.hostName}</span>
            </p>
            <h1 className="mt-2 text-2xl font-bold leading-snug text-[#022C22] sm:text-3xl">
              {meetup.singleTopic}
            </h1>
            {(meetup.seriesTitle || meetup.learnActionSplit) && (
              <p className="mt-2 text-xs font-medium text-[#78350F]">
                {meetup.seriesTitle && (
                  <span>
                    {meetup.seriesTitle}
                    {meetup.seriesWeek ? ` · الأسبوع ${meetup.seriesWeek}/4` : ''}
                  </span>
                )}
                {meetup.seriesTitle && meetup.learnActionSplit && ' · '}
                {meetup.learnActionSplit && <span>تعلّم + تطبيق فوري (30د نقاش + 30د تحدي)</span>}
              </p>
            )}
          </div>

          <div className="space-y-2.5 border-y border-[#E7E5E4] py-4 text-sm text-[#44403C]">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-[#064E3B] shrink-0" aria-hidden="true" />
              <span>
                {formatArabicDateTime(meetup.startsAt)} · {formatDurationAr(meetup.durationMinutes)}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-[#064E3B] shrink-0" aria-hidden="true" />
              <span>
                {meetup.venueName} ({venueMeta?.label} · هدوء {meetup.quietLevel}/5)
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-[#064E3B] shrink-0" aria-hidden="true" />
              <span className="tabular-nums" data-testid="detail-going-count">
                {meetup.goingCount} / {meetup.maxCapacity} مشارك مؤكد ·{' '}
                {meetup.spotsLeft > 0 ? `باقي ${meetup.spotsLeft} أماكن` : 'مكتمل'}
              </span>
            </div>
          </div>

          {/* Host Welcome Note & Pre-Session Prompt */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-bold text-[#022C22]">ملاحظة الترحيب وسؤال الانطلاق</h2>
            <p className="text-sm leading-relaxed text-[#44403C]">{meetup.welcomeNote}</p>
            <p className="rounded-xl border border-[#FBBF24]/50 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-xs font-semibold text-[#78350F]">
              سؤال التركيز: {meetup.focusPrompt}
            </p>
          </div>

          {/* 90-Minute Structured Agenda */}
          {meetup.agenda.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#022C22]">
                <Clock className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                <span>البرنامج الزمني للقاء</span>
              </h2>
              <ol className="divide-y divide-[#E7E5E4] rounded-xl border border-[#E7E5E4] bg-[#FAFAF9]">
                {meetup.agenda.map((block, idx) => (
                  <li key={idx} className="px-3.5 py-2.5 text-xs">
                    <span dir="ltr" className="inline-block font-mono font-bold text-[#064E3B]">
                      {block.timeRange}
                    </span>
                    <span className="mx-1.5 text-[#A8A29E]">·</span>
                    <span className="font-bold text-[#022C22]">{block.title}</span>
                    <p className="mt-0.5 text-[#57534E]">{block.detail}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Host Alert for First-Timer Buddies */}
          {isHost && buddyRequesters.length > 0 && (
            <div className="rounded-xl border border-[#FBBF24] bg-[#FEF3C7]/70 p-3.5 text-xs text-[#78350F]">
              <p className="flex items-center gap-1.5 font-bold">
                <Handshake className="h-4 w-4" aria-hidden="true" />
                <span>تنبيه رفيق الاستقبال للمنظم ({buddyRequesters.length})</span>
              </p>
              <p className="mt-1">
                المشاركون الذين طلبوا استقبالاً في أول 5 دقائق:{' '}
                {buddyRequesters.map((b) => b.displayName).join('، ')}
              </p>
            </div>
          )}

          {/* RSVP Card */}
          <RsvpActions
            goingCount={meetup.goingCount}
            maxCapacity={meetup.maxCapacity}
            userRsvpStatus={meetup.userRsvpStatus ?? null}
            needsWelcomeBuddy={needsBuddy}
            preSessionGoal={preGoal}
            onToggleBuddy={setNeedsBuddy}
            onChangePreGoal={setPreGoal}
            pendingAction={pendingAction}
            errorMessage={rsvpError}
            onRsvp={handleRsvpClick}
          />

          {/* Pre-Session Focus Card (Shown to confirmed attendees — 3 Hours Prior guide) */}
          {isGoing && (
            <section
              aria-label="بطاقة التركيز قبل اللقاء"
              className="space-y-3 rounded-2xl border border-[#064E3B]/30 bg-[#ECFDF5]/60 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#022C22]">
                  <SmartphoneNfc className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                  <span>بطاقة التركيز قبل اللقاء (تُفعّل قبل 3 ساعات)</span>
                </h2>
                <span className="text-[11px] font-semibold text-[#064E3B]">جلسة بدون هواتف</span>
              </div>
              <p className="text-xs leading-relaxed text-[#022C22]">
                المكان: {meetup.locationLabel}. ضع هاتفك على الصامت داخل الحقيبة في أول 45 دقيقة.
              </p>
              <div className="rounded-xl border border-[#E7E5E4] bg-white p-3 text-xs">
                <p className="font-semibold text-[#064E3B]">ما الهدف الصغير الذي تريد الخروج به اليوم؟</p>
                <p className="mt-1 text-[#44403C]">
                  {meetup.userPreSessionGoal || preGoal || 'حدّث هدفك قبل الانطلاق لتحقق أقصى تركيز.'}
                </p>
              </div>
            </section>
          )}

          {/* Post-Session Impact & Weekly Step Card */}
          {isGoing && (
            <section
              aria-label="بطاقة الأثر وخطوة الأسبوع"
              className="space-y-3 rounded-2xl border border-[#E7E5E4] bg-[#FAFAF9] p-4"
            >
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#022C22]">
                  <Sparkles className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                  <span>بطاقة ما بعد الجلسة: خطوتي الصغيرة هذا الأسبوع</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#57534E]">
                  سجّل خطوة واحدة عملية لـ 7 أيام وتقييمك السريع لأجواء اللقاء.
                </p>
              </div>

              {commitmentError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {commitmentError}
                </div>
              )}
              {commitmentMessage && (
                <div role="status" className="rounded-xl border border-[#064E3B]/30 bg-[#ECFDF5] px-3 py-2 text-xs text-[#064E3B]">
                  {commitmentMessage}
                </div>
              )}

              <form onSubmit={handleSaveCommitment} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#022C22]">تقييم هدوء وجودة اللقاء</span>
                  <div className="flex items-center gap-1" role="group" aria-label="تقييم الأجواء">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setVibeRating(star)}
                        aria-label={`${star} من 5`}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                          star <= vibeRating
                            ? 'border-[#FBBF24] bg-[#FEF3C7] text-[#B45309]'
                            : 'border-[#E7E5E4] bg-white text-[#A8A29E]'
                        }`}
                      >
                        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="weekly-step-input" className="block text-xs font-semibold text-[#022C22]">
                    خطوتي الصغيرة هذا الأسبوع (جملة واحدة)
                  </label>
                  <input
                    id="weekly-step-input"
                    type="text"
                    maxLength={240}
                    value={weeklyStep}
                    onChange={(e) => setWeeklyStep(e.target.value)}
                    placeholder="مثال: سأخصّص 30 دقيقة صباح كل يوم لبناء النموذج الأولي"
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-white px-3 text-xs text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={300}
                    value={keyTakeaway}
                    onChange={(e) => setKeyTakeaway(e.target.value)}
                    placeholder="أبرز فائدة من اللقاء (اختياري)"
                    className="w-full min-h-[40px] rounded-xl border border-[#E7E5E4] bg-white px-3 text-xs text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={180}
                    value={recommendedResource}
                    onChange={(e) => setRecommendedResource(e.target.value)}
                    placeholder="كتاب أو أداة مقترحة (اختياري)"
                    className="w-full min-h-[40px] rounded-xl border border-[#E7E5E4] bg-white px-3 text-xs text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSavingCommitment}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-semibold text-white hover:bg-[#022C22] disabled:opacity-60"
                >
                  {isSavingCommitment && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>حفظ خطوة الأسبوع</span>
                </button>
              </form>
            </section>
          )}

          {/* Session Takeaways & Shared Resources */}
          {meetup.summaries && meetup.summaries.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#022C22]">
                <BookOpen className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                <span>خلاصة اللقاء والمصادر المقترحة</span>
              </h2>
              <ul className="space-y-2">
                {meetup.summaries.map((sum) => (
                  <li key={sum.id} className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-3 text-xs">
                    <p className="font-semibold text-[#022C22]">{sum.keyTakeaway}</p>
                    {sum.recommendedResource && (
                      <p className="mt-1 text-[#064E3B]">المصدر المقترح: {sum.recommendedResource}</p>
                    )}
                    <p className="mt-1 text-[11px] text-[#78716C]">بواسطة {sum.authorName}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Attendees List */}
          <div className="pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#022C22]">المشاركون المؤكدون</h2>
              <span className="text-xs font-medium tabular-nums text-[#57534E]">
                {meetup.attendees.length} أشخاص
              </span>
            </div>

            {meetup.attendees.length === 0 ? (
              <p className="mt-3 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-4 py-3 text-sm text-[#57534E]">
                كن أول من يؤكد حضوره في هذا اللقاء.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E7E5E4] rounded-xl border border-[#E7E5E4]" data-testid="attendees-list">
                {meetup.attendees.map((att) => (
                  <li key={att.id} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F4] text-xs font-bold text-[#022C22]">
                        {att.avatarInitials}
                      </span>
                      <div>
                        <span className="text-sm font-medium text-[#022C22]">{att.displayName}</span>
                        {att.needsWelcomeBuddy && (
                          <p className="text-[11px] text-[#064E3B]">يفضّل استقبالاً في أول 5 دقائق</p>
                        )}
                      </div>
                    </div>
                    {currentUser?.id === att.id && (
                      <span className="text-xs font-semibold text-[#064E3B]">أنت</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Map & Google Maps Column */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white p-4">
            <div
              ref={miniMapRef}
              className="h-64 w-full overflow-hidden rounded-xl border border-[#E7E5E4]"
              aria-label="معاينة موقع اللقاء"
            />
            <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[#57534E]">
              <span>الإحداثيات</span>
              <span className="font-mono tabular-nums text-[#022C22]" dir="ltr">
                {meetup.latitude.toFixed(6)}, {meetup.longitude.toFixed(6)}
              </span>
            </div>
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-4 py-2.5 text-sm font-semibold text-[#022C22] transition-colors hover:bg-[#E7E5E4]/60"
            >
              <ExternalLink className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
              <span>فتح الموقع في خرائط جوجل</span>
            </a>
          </div>
        </aside>
      </div>

      <EventReportModal
        isOpen={isReportOpen}
        eventTitle={meetup.singleTopic}
        isSubmitting={isReporting}
        errorMessage={reportError}
        onClose={() => setIsReportOpen(false)}
        onSubmit={handleReportSubmit}
      />
    </main>
  );
};
