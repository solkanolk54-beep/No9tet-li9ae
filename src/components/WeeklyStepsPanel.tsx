import React from 'react';
import { Bell, BellOff, Calendar, CheckCircle2, Compass, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { CalmNotificationItem, MeetupItem, PublicUser } from '../shared/types';
import { formatArabicDateTime, formatDurationAr } from '../utils/categories';

interface WeeklyStepsPanelProps {
  currentUser: PublicUser | null;
  myMeetups: MeetupItem[];
  notifications: CalmNotificationItem[];
  quietMode: boolean;
  onOpenMeetup: (slug: string) => void;
  onOpenPreferences: () => void;
  onRequireLogin: () => void;
}

export const WeeklyStepsPanel: React.FC<WeeklyStepsPanelProps> = ({
  currentUser,
  myMeetups,
  notifications,
  quietMode,
  onOpenMeetup,
  onOpenPreferences,
  onRequireLogin,
}) => {
  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-[#E7E5E4] bg-white p-8 text-center">
        <Sparkles className="mx-auto h-7 w-7 text-[#064E3B]" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-bold text-[#022C22]">خطواتي الأسبوعية وإشعارات الهدوء</h2>
        <p className="mt-1.5 text-sm text-[#57534E]">
          سجّل دخولك لحفظ خطوتك الصغيرة بعد كل لقاء واستلام ترشيح واحد هادئ يناسب وقتك أسبوعياً.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#064E3B] px-5 text-sm font-semibold text-white hover:bg-[#022C22]"
        >
          تسجيل الدخول الهادئ
        </button>
      </div>
    );
  }

  const commitments = myMeetups.filter((m) => m.userPostSessionStep && m.userPostSessionStep.trim().length > 0);
  const upcomingConfirmed = myMeetups.filter((m) => m.userRsvpStatus === 'going');

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left / Main: Weekly Commitments & Confirmed Meetups */}
      <section className="space-y-4 rounded-2xl border border-[#E7E5E4] bg-white p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E5E4] pb-3.5">
          <div>
            <h1 className="text-lg font-bold text-[#022C22]">خطوتي الصغيرة هذا الأسبوع</h1>
            <p className="mt-0.5 text-xs text-[#57534E]">
              خطوة عملية واحدة بعد كل لقاء — تراجعها بعد 4 أيام دون ضغط أو إشعارات مزعجة.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPreferences}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 text-xs font-semibold text-[#022C22] hover:bg-[#E7E5E4]/60"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
            <span>تفضيلات الهدوء</span>
          </button>
        </div>

        {commitments.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-xs font-bold text-[#064E3B]">الالتزامات الأسبوعية المسجلة</h2>
            {commitments.map((m) => (
              <div
                key={`step-${m.id}`}
                className="rounded-xl border border-[#E7E5E4] bg-[#ECFDF5]/60 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-[#022C22]">{m.userPostSessionStep}</p>
                      <p className="mt-1 text-xs text-[#57534E]">
                        من لقاء: {m.singleTopic} · {m.venueName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMeetup(m.slug)}
                    className="shrink-0 text-xs font-semibold text-[#064E3B] hover:underline"
                  >
                    تحديث
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2.5">
          <h2 className="text-xs font-bold text-[#022C22]">لقاءاتي القادمة المؤكدة ({upcomingConfirmed.length})</h2>
          {upcomingConfirmed.length === 0 ? (
            <div className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-6 text-center">
              <Compass className="mx-auto h-6 w-6 text-[#064E3B]" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium leading-relaxed text-[#44403C]">
                لم تؤكد حضورك في أي لقاء قادم بعد. اختر لقاءً من الخريطة أو القائمة لتأكيد حضورك.
              </p>
            </div>
          ) : (
            upcomingConfirmed.map((m) => (
              <article
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E5E4] bg-white p-3.5 hover:bg-[#F5F5F4]"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-[#022C22]">{m.singleTopic}</h3>
                  <p className="mt-1 flex items-center gap-2 text-xs text-[#57534E]">
                    <Calendar className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
                    <span>{formatArabicDateTime(m.startsAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDurationAr(m.durationMinutes)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenMeetup(m.slug)}
                  className="min-h-[38px] rounded-xl bg-[#064E3B] px-3.5 text-xs font-semibold text-white hover:bg-[#022C22]"
                >
                  بطاقة التركيز والخطوة
                </button>
              </article>
            ))
          )}
        </div>
      </section>

      {/* Right: Calm Notification Feed (Zero Spam) */}
      <aside className="space-y-3 rounded-2xl border border-[#E7E5E4] bg-white p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3.5">
          <div className="flex items-center gap-2">
            {quietMode ? (
              <BellOff className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
            )}
            <h2 className="text-base font-bold text-[#022C22]">مركز الإشعارات الهادئة</h2>
          </div>
          <span className="text-[11px] font-medium text-[#57534E]">
            {quietMode ? 'وضع الهدوء مفعّل' : 'حد أقصى: ترشيح/أسبوع'}
          </span>
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-5 text-center text-xs text-[#57534E]">
            لا توجد تنبيهات حالياً — صُمم هذا الصندوق ليكون خالياً من الضجيج.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {notifications.map((n) => (
              <li
                key={n.id}
                className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF9] p-3.5"
              >
                <p className="text-xs font-bold text-[#064E3B]">{n.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#022C22]">{n.body}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#78716C]">
                  <span>{formatArabicDateTime(n.scheduledFor)}</span>
                  <button
                    type="button"
                    onClick={() => onOpenMeetup(n.meetupSlug)}
                    className="font-semibold text-[#064E3B] hover:underline"
                  >
                    فتح اللقاء
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
};
