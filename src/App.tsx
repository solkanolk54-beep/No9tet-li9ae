import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Compass,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import {
  ALL_VENUES,
  MILA_DEFAULT_CENTER,
  normalizeCityName,
  resolveWilayaCenter,
  WILAYA_HUBS,
} from './data/milaVenues';
import { ALGERIA_YOUTH_HOUSES, REGION_LABELS, YOUTH_HOUSE_REGIONS } from './data/youthHouses';
import { testFirestoreConnection } from './lib/firebase';
import type {
  CalmNotificationItem,
  CreateMeetupPayload,
  MeetupFormat,
  MeetupItem,
  MeetupVibe,
  PublicUser,
  UserCalmPreferences,
  YouthHouse,
  YouthHouseRegion,
} from './shared/types';
import { api, ApiError } from './utils/api';
import {
  formatArabicDateTime,
  formatDurationAr,
  MEETUP_FORMAT_MAP,
  MEETUP_FORMATS,
  VIBE_MAP,
  VIBE_OPTIONS,
} from './utils/categories';
import { formatDistanceAr, roundCoord } from './utils/geo';
import { CreateEventModal } from './components/CreateEventModal';
import { EventDetailView } from './components/EventDetailView';
import { InstallPwaButton, OfflineIndicator } from './components/InstallPwaButton';
import { MapViewport } from './components/MapViewport';
import { OnboardingPreferencesModal } from './components/OnboardingPreferencesModal';
import { OtpAuthModal } from './components/OtpAuthModal';
import { WeeklyStepsPanel } from './components/WeeklyStepsPanel';

function parseRoute(pathname: string): { page: 'home' } | { page: 'event'; slug: string } {
  const match = pathname.match(/^\/e\/([^/]+)\/?$/);
  if (match) {
    return { page: 'event', slug: decodeURIComponent(match[1]) };
  }
  return { page: 'home' };
}

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);

  const [activeTab, setActiveTab] = useState<'nearby' | 'youth_houses' | 'steps'>('nearby');
  const [mobilePane, setMobilePane] = useState<'map' | 'list'>('map');

  // Default centered in Mila, Algeria (switchable across featured wilayas)
  const [selectedCity, setSelectedCity] = useState<string>('ميلة');
  const [center, setCenter] = useState(MILA_DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState(50);

  // Max 3 Concise Filters: Time/Day, Session Format, Vibe / Near Me
  const [timeFilter, setTimeFilter] = useState<'all' | 'today' | 'week'>('all');
  const [formatFilter, setFormatFilter] = useState<MeetupFormat | 'all'>('all');
  const [vibeFilter, setVibeFilter] = useState<MeetupVibe | 'all'>('all');

  const [meetups, setMeetups] = useState<MeetupItem[]>([]);
  const [myMeetups, setMyMeetups] = useState<MeetupItem[]>([]);
  const [calmNotifications, setCalmNotifications] = useState<CalmNotificationItem[]>([]);
  const [quietMode, setQuietMode] = useState(false);

  const [isLoadingMeetups, setIsLoadingMeetups] = useState(true);
  const [meetupsError, setMeetupsError] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Youth Houses across all 69 Algerian wilayas
  const [youthHouses, setYouthHouses] = useState<YouthHouse[]>(ALGERIA_YOUTH_HOUSES);
  const [showYouthHouses, setShowYouthHouses] = useState(true);
  const [selectedYouthHouseId, setSelectedYouthHouseId] = useState<string | null>(null);
  const [yhRegion, setYhRegion] = useState<YouthHouseRegion | 'all'>('all');
  const [yhWilaya, setYhWilaya] = useState<string>('all');
  const [yhQuery, setYhQuery] = useState('');
  const [zoomRequest, setZoomRequest] = useState<{
    latitude: number;
    longitude: number;
    zoom: number;
    seq: number;
  } | null>(null);
  const [fitAlgeriaSeq, setFitAlgeriaSeq] = useState(0);

  // Pin pick + create modal state
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [createInitialLabel, setCreateInitialLabel] = useState<string | undefined>(undefined);
  const [createInitialVenueId, setCreateInitialVenueId] = useState<string | undefined>(undefined);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingMeetup, setIsCreatingMeetup] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Onboarding / Calm Preferences Modal (strictly manual trigger — never auto-opened on mount)
  const [isPrefsModalOpen, setIsPrefsModalOpen] = useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  // OTP Auth + Deferred Action Queue
  const [otpModalState, setOtpModalState] = useState<{
    isOpen: boolean;
    mode?: 'login' | 'register';
    reasonText?: string;
    onAuthed?: (user: PublicUser) => Promise<void>;
  }>({ isOpen: false });

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseRoute(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        setCurrentUser(res.user);
        if (res.user) setQuietMode(res.user.quietMode);
      })
      .catch(() => setCurrentUser(null));
  }, []);

  const fetchMeetups = useCallback(async () => {
    setIsLoadingMeetups(true);
    setMeetupsError(null);
    try {
      const res = await api.getMeetups({
        nearLat: center.latitude,
        nearLng: center.longitude,
        radiusKm,
        format: formatFilter,
        vibe: vibeFilter,
        time: timeFilter,
      });
      setMeetups(res.meetups);
    } catch (err) {
      setMeetupsError(err instanceof ApiError ? err.message : 'تعذر جلب اللقاءات القريبة');
    } finally {
      setIsLoadingMeetups(false);
    }
  }, [center.latitude, center.longitude, radiusKm, formatFilter, vibeFilter, timeFilter]);

  const fetchMyStepsAndNotifs = useCallback(async () => {
    if (!currentUser) {
      setMyMeetups([]);
      setCalmNotifications([]);
      return;
    }
    try {
      const [mineRes, notifRes] = await Promise.all([
        api.getMyMeetups(),
        api.getCalmNotifications(),
      ]);
      setMyMeetups(mineRes.meetups);
      setCalmNotifications(notifRes.notifications);
      setQuietMode(notifRes.quietMode);
    } catch {
      setMyMeetups([]);
    }
  }, [currentUser]);

  useEffect(() => {
    void fetchMeetups();
  }, [fetchMeetups, currentUser?.id]);

  useEffect(() => {
    if (activeTab === 'steps') {
      void fetchMyStepsAndNotifs();
    }
  }, [activeTab, fetchMyStepsAndNotifs]);

  const fetchYouthHouses = useCallback(async () => {
    try {
      const res = await api.getYouthHouses({
        region: yhRegion,
        wilaya: yhWilaya,
        q: yhQuery,
        latitude: center.latitude,
        longitude: center.longitude,
      });
      setYouthHouses(res.youthHouses);
    } catch {
      // Fallback gracefully
    }
  }, [yhRegion, yhWilaya, yhQuery, center.latitude, center.longitude]);

  useEffect(() => {
    void fetchYouthHouses();
  }, [fetchYouthHouses]);

  const openAuthModal = useCallback(
    (
      reasonText: string,
      onAuthed: (user: PublicUser) => Promise<void>,
      mode: 'login' | 'register' = 'login'
    ) => {
      setOtpModalState({
        isOpen: true,
        mode,
        reasonText,
        onAuthed,
      });
    },
    []
  );

  const handleOtpCompleted = async (user: PublicUser) => {
    setCurrentUser(user);
    setQuietMode(user.quietMode);
    const pendingCallback = otpModalState.onAuthed;
    setOtpModalState({ isOpen: false });
    if (pendingCallback) {
      await pendingCallback(user);
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setCurrentUser(null);
    setMyMeetups([]);
    setCalmNotifications([]);
    if (activeTab === 'steps') {
      setActiveTab('nearby');
    }
  };

  const handleSavePreferences = async (prefs: UserCalmPreferences) => {
    setIsSavingPrefs(true);
    setPrefsError(null);
    try {
      const res = await api.updateCalmPreferences(prefs);
      setCurrentUser(res.user);
      setQuietMode(res.user.quietMode);
      setIsPrefsModalOpen(false);
      if (activeTab === 'steps') {
        void fetchMyStepsAndNotifs();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsPrefsModalOpen(false);
        openAuthModal('سجّل دخولك لحفظ تفضيلات الهدوء ومطابقة أوقات فراغك.', async () => {
          await handleSavePreferences(prefs);
        });
      } else {
        setPrefsError(err instanceof ApiError ? err.message : 'تعذر حفظ التفضيلات');
      }
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleCenterToMyLocation = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCenter({
          latitude: roundCoord(pos.coords.latitude),
          longitude: roundCoord(pos.coords.longitude),
        });
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const handleSelectWilaya = useCallback(
    (nextValue: string) => {
      setSelectedEventId(null);
      if (nextValue === 'all') {
        setSelectedCity('all');
        setRadiusKm(2500);
        setShowYouthHouses(true);
        setFitAlgeriaSeq((n) => n + 1);
        return;
      }

      const resolved = resolveWilayaCenter(nextValue);
      if (!resolved) return;

      setSelectedCity(resolved.city);
      setCenter({ latitude: resolved.latitude, longitude: resolved.longitude });
      if (radiusKm >= 800) {
        setRadiusKm(50);
      }
      setZoomRequest({
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        zoom: 13,
        seq: Date.now(),
      });
    },
    [radiusKm]
  );

  const handleStartPickMode = () => {
    setIsPickingLocation(true);
    setPickedCoords((prev) => prev || center);
    setMobilePane('map');
  };

  const handleConfirmPickedLocation = () => {
    setIsPickingLocation(false);
    setCreateInitialLabel(undefined);
    setCreateInitialVenueId(undefined);
    setIsCreateModalOpen(true);
    setCreateError(null);
  };

  const submitCreateMeetup = async (payload: CreateMeetupPayload) => {
    setIsCreatingMeetup(true);
    setCreateError(null);
    try {
      const res = await api.createMeetup(payload);
      setIsCreateModalOpen(false);
      setIsPickingLocation(false);
      await fetchMeetups();
      await fetchMyStepsAndNotifs();
      setSelectedEventId(res.meetup.id);
      navigateTo(`/e/${encodeURIComponent(res.meetup.slug)}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsCreateModalOpen(false);
        openAuthModal('سجّل دخولك برمز التحقق لإتمام نشر اللقاء.', async () => {
          await submitCreateMeetup(payload);
        });
      } else {
        setCreateError(err instanceof ApiError ? err.message : 'تعذر إنشاء اللقاء');
      }
    } finally {
      setIsCreatingMeetup(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F4] text-[#022C22]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-[900] h-14 sm:h-16 border-b border-[#E7E5E4] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('nearby');
              navigateTo('/');
            }}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#064E3B] whitespace-nowrap shrink-0"
          >
            نقطة لقاء
          </a>

          {/* Zone 2: Single-line navigation links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-5 text-sm font-medium text-[#57534E]"
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('nearby');
                navigateTo('/');
              }}
              className={`min-h-[40px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                route.page === 'home' && activeTab === 'nearby'
                  ? 'text-[#022C22] underline decoration-[#064E3B] decoration-2 underline-offset-8'
                  : 'hover:text-[#022C22]'
              }`}
            >
              الخريطة واللقاءات
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('youth_houses');
                setShowYouthHouses(true);
                navigateTo('/');
              }}
              className={`min-h-[40px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                route.page === 'home' && activeTab === 'youth_houses'
                  ? 'text-[#022C22] underline decoration-[#064E3B] decoration-2 underline-offset-8'
                  : 'hover:text-[#022C22]'
              }`}
            >
              دور الشباب (69)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('steps');
                navigateTo('/');
              }}
              className={`min-h-[40px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                route.page === 'home' && activeTab === 'steps'
                  ? 'text-[#022C22] underline decoration-[#FBBF24] decoration-2 underline-offset-8'
                  : 'hover:text-[#022C22]'
              }`}
            >
              خطواتي الأسبوعية
            </button>
            <button
              type="button"
              onClick={() => {
                setPrefsError(null);
                setIsPrefsModalOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 px-1 hover:text-[#022C22] whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
              <span>تفضيلات الهدوء</span>
            </button>
            {currentUser ? (
              <span
                className="inline-flex min-h-[40px] items-center gap-2 px-1 text-xs font-semibold text-[#022C22] whitespace-nowrap shrink-0"
                title={`مسجل الدخول باسم ${currentUser.displayName}`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#064E3B] text-[10px] font-bold text-white">
                  {currentUser.avatarInitials}
                </span>
                <span>{currentUser.displayName}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openAuthModal('سجّل دخولك السريع عبر رمز التحقق.', async () => undefined)
                }
                className="min-h-[40px] px-1 hover:text-[#022C22] whitespace-nowrap shrink-0"
              >
                تسجيل الدخول
              </button>
            )}
          </nav>

          {/* Zone 3: Registration / Logout & Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={handleLogout}
                aria-label={`تسجيل الخروج (${currentUser.displayName})`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E7E5E4] bg-white px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#022C22] transition-colors hover:bg-[#F5F5F4] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
                <span>تسجيل الخروج</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'أنشئ حسابك الجديد في نقطة لقاء بخطوة سريعة.',
                    async () => undefined,
                    'register'
                  )
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E7E5E4] bg-white px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#022C22] transition-colors hover:bg-[#F5F5F4] whitespace-nowrap shrink-0"
              >
                <UserPlus className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
                <span>التسجيل</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (route.page !== 'home') {
                  navigateTo('/');
                }
                setCreateInitialLabel(undefined);
                setCreateInitialVenueId(undefined);
                setPickedCoords((prev) => prev || center);
                setIsPickingLocation(false);
                setIsCreateModalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#022C22] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>إنشاء لقاء</span>
            </button>
          </div>
        </div>
      </header>

      {route.page === 'event' ? (
        <EventDetailView
          slug={route.slug}
          currentUser={currentUser}
          onBackToMap={() => navigateTo('/')}
          onRequireAuth={openAuthModal}
          onEventsMutated={() => {
            void fetchMeetups();
            void fetchMyStepsAndNotifs();
          }}
        />
      ) : (
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 sm:p-6">
          {/* Mobile Pane & Tab Switcher */}
          <div className="flex items-center justify-between gap-1.5 lg:hidden">
            <div className="flex min-w-0 items-center gap-0.5 rounded-xl border border-[#E7E5E4] bg-white p-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('nearby');
                  setMobilePane('map');
                }}
                className={`min-h-[36px] rounded-lg px-2 sm:px-3 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'nearby' && mobilePane === 'map'
                    ? 'bg-[#064E3B] text-white'
                    : 'text-[#57534E] hover:text-[#022C22]'
                }`}
              >
                الخريطة
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('nearby');
                  setMobilePane('list');
                }}
                className={`min-h-[36px] rounded-lg px-2 sm:px-3 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'nearby' && mobilePane === 'list'
                    ? 'bg-[#064E3B] text-white'
                    : 'text-[#57534E] hover:text-[#022C22]'
                }`}
              >
                القائمة ({meetups.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('youth_houses');
                  setShowYouthHouses(true);
                  setMobilePane('list');
                }}
                className={`min-h-[36px] rounded-lg px-2 sm:px-3 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'youth_houses'
                    ? 'bg-[#064E3B] text-white'
                    : 'text-[#57534E] hover:text-[#022C22]'
                }`}
              >
                دور الشباب
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('steps')}
                className={`min-h-[36px] rounded-lg px-2 sm:px-3 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'steps'
                    ? 'bg-[#064E3B] text-white'
                    : 'text-[#57534E] hover:text-[#022C22]'
                }`}
              >
                خطواتي
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <InstallPwaButton />
              <button
                type="button"
                onClick={() => {
                  setPrefsError(null);
                  setIsPrefsModalOpen(true);
                }}
                aria-label="تفضيلات الهدوء"
                className="inline-flex min-h-[38px] min-w-[36px] items-center justify-center rounded-xl border border-[#E7E5E4] bg-white px-2 text-xs font-medium text-[#022C22]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
              </button>
            </div>
          </div>

          {activeTab === 'steps' ? (
            <WeeklyStepsPanel
              currentUser={currentUser}
              myMeetups={myMeetups}
              notifications={calmNotifications}
              quietMode={quietMode}
              onOpenMeetup={(slug) => navigateTo(`/e/${encodeURIComponent(slug)}`)}
              onOpenPreferences={() => setIsPrefsModalOpen(true)}
              onRequireLogin={() =>
                openAuthModal('سجّل دخولك لمتابعة خطواتك الأسبوعية وإشعارات الهدوء.', async () => {
                  await fetchMyStepsAndNotifs();
                })
              }
            />
          ) : (
            <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
              {/* Discovery Sidebar */}
              <aside
                className={`flex flex-col rounded-2xl border border-[#E7E5E4] bg-white p-4 lg:col-span-5 xl:col-span-4 ${
                  mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-bold text-[#022C22]">
                      {activeTab === 'youth_houses'
                        ? 'دليل دور الشباب بالجزائر'
                        : 'لقاءات مركزة بلا تشتيت'}
                    </h1>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#57534E]">
                      {activeTab === 'youth_houses' ? (
                        <span>{youthHouses.length} دار شباب عبر 69 ولاية</span>
                      ) : (
                        <>
                          <label htmlFor="hub-city-select" className="sr-only">
                            الولاية الحالية
                          </label>
                          <select
                            id="hub-city-select"
                            aria-label="الولاية الحالية"
                            value={selectedCity}
                            onChange={(e) => handleSelectWilaya(e.target.value)}
                            className="max-w-[138px] truncate rounded-lg border border-[#E7E5E4] bg-[#F5F5F4] px-1.5 py-0.5 text-[11px] font-semibold text-[#064E3B] focus:border-[#064E3B] focus:outline-none"
                          >
                            {WILAYA_HUBS.map((hub) => (
                              <option key={hub.wilayaCode} value={hub.city}>
                                {hub.label}
                              </option>
                            ))}
                            <optgroup label="باقي الولايات">
                              {ALGERIA_YOUTH_HOUSES.filter(
                                (h) => !WILAYA_HUBS.some((hub) => hub.city === h.wilayaName)
                              ).map((h) => (
                                <option key={h.id} value={h.wilayaName}>
                                  {h.wilayaCode} — {h.wilayaName}
                                </option>
                              ))}
                            </optgroup>
                            <option value="all">كل الجزائر</option>
                          </select>
                          <span aria-hidden="true">·</span>
                          <span>النطاق:</span>
                          <select
                            aria-label="نطاق البحث بالكيلومتر"
                            value={radiusKm}
                            onChange={(e) => {
                              const nextRadius = Number(e.target.value);
                              setRadiusKm(nextRadius);
                              if (nextRadius >= 2000) {
                                setFitAlgeriaSeq((n) => n + 1);
                              }
                            }}
                            className="rounded-lg border border-[#E7E5E4] bg-[#F5F5F4] px-1.5 py-0.5 text-[11px] font-semibold text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                          >
                            <option value={10}>10 كم</option>
                            <option value={25}>25 كم</option>
                            <option value={50}>50 كم</option>
                            <option value={100}>100 كم</option>
                            <option value={2500}>كل الجزائر</option>
                          </select>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <InstallPwaButton className="hidden lg:inline-flex" />
                    <button
                      type="button"
                      onClick={() =>
                        void (activeTab === 'youth_houses' ? fetchYouthHouses() : fetchMeetups())
                      }
                      aria-label="تحديث القائمة"
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#E7E5E4] text-[#57534E] hover:bg-[#F5F5F4] hover:text-[#022C22]"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Max 3 Concise Filters: Time/Day, Session Format, Vibe / Near Me */}
                {activeTab === 'nearby' && (
                  <div className="mt-3.5 grid grid-cols-3 gap-2 border-b border-[#E7E5E4] pb-3.5">
                    <select
                      aria-label="الوقت واليوم"
                      value={timeFilter}
                      onChange={(e) => setTimeFilter(e.target.value as 'all' | 'today' | 'week')}
                      className="min-h-[38px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2 text-xs font-medium text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                    >
                      <option value="all">كل الأوقات</option>
                      <option value="today">اليوم</option>
                      <option value="week">هذا الأسبوع</option>
                    </select>

                    <select
                      aria-label="نوع وصيغة اللقاء"
                      value={formatFilter}
                      onChange={(e) => setFormatFilter(e.target.value as MeetupFormat | 'all')}
                      className="min-h-[38px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2 text-xs font-medium text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                    >
                      <option value="all">كل الأنواع</option>
                      {MEETUP_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="الأجواء والقرب"
                      value={vibeFilter}
                      onChange={(e) => setVibeFilter(e.target.value as MeetupVibe | 'all')}
                      className="min-h-[38px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-2 text-xs font-medium text-[#022C22] focus:border-[#064E3B] focus:outline-none"
                    >
                      <option value="all">كل الأجواء</option>
                      {VIBE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Youth Houses Filters */}
                {activeTab === 'youth_houses' && (
                  <div className="mt-4 space-y-3 border-b border-[#E7E5E4] pb-4">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        aria-label="ابحث عن دار شباب أو ولاية"
                        value={yhQuery}
                        onChange={(e) => setYhQuery(e.target.value)}
                        placeholder="ابحث بالولاية أو اسم الدار (مثال: ميلة، وهران)"
                        className="w-full min-h-[42px] rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] pr-9 pl-3 text-xs text-[#022C22] focus:border-[#064E3B] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="تصفية حسب الإقليم">
                      {YOUTH_HOUSE_REGIONS.map((reg) => (
                        <button
                          key={reg.id}
                          type="button"
                          onClick={() => setYhRegion(reg.id)}
                          className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            yhRegion === reg.id
                              ? 'bg-[#064E3B] text-white'
                              : 'bg-[#F5F5F4] text-[#57534E] hover:text-[#022C22]'
                          }`}
                        >
                          {reg.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-[#57534E]">
                      <label htmlFor="wilaya-select" className="font-medium shrink-0">
                        الولاية
                      </label>
                      <select
                        id="wilaya-select"
                        value={yhWilaya}
                        onChange={(e) => setYhWilaya(e.target.value)}
                        className="w-full max-w-[210px] min-h-[36px] rounded-lg border border-[#E7E5E4] bg-[#F5F5F4] px-2.5 text-xs font-medium text-[#022C22]"
                      >
                        <option value="all">جميع الولايات (69)</option>
                        {ALGERIA_YOUTH_HOUSES.map((h) => (
                          <option key={h.id} value={h.wilayaCode}>
                            {h.wilayaCode} — {h.wilayaName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Sidebar Body List */}
                <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto lg:max-h-[calc(100vh-280px)]">
                  {activeTab === 'youth_houses' ? (
                    youthHouses.length === 0 ? (
                      <div className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-6 text-center">
                        <Building2 className="mx-auto h-6 w-6 text-[#064E3B]" aria-hidden="true" />
                        <p className="mt-2 text-sm font-semibold text-[#022C22]">
                          لا توجد نتائج مطابقة
                        </p>
                      </div>
                    ) : (
                      youthHouses.map((house) => {
                        const isSelected = house.id === selectedYouthHouseId;
                        return (
                          <article
                            key={house.id}
                            className={`rounded-xl border p-3.5 transition-colors ${
                              isSelected
                                ? 'border-[#064E3B] bg-[#ECFDF5]/40'
                                : 'border-[#E7E5E4] bg-white hover:bg-[#F5F5F4]'
                            }`}
                          >
                            <p className="text-xs text-[#57534E]">
                              <span className="font-mono font-semibold text-[#064E3B]">
                                ولاية {house.wilayaCode}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>{house.wilayaName}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{REGION_LABELS[house.region]}</span>
                              {house.distanceKm !== undefined && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="tabular-nums">{formatDistanceAr(house.distanceKm)}</span>
                                </>
                              )}
                            </p>
                            <h2 className="mt-1 text-sm font-bold text-[#022C22]">{house.name}</h2>
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-[#57534E]">
                              <MapPin className="h-3.5 w-3.5 text-[#064E3B] shrink-0" aria-hidden="true" />
                              <span className="truncate">{house.address}</span>
                            </p>

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E7E5E4] pt-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedYouthHouseId(house.id);
                                  setShowYouthHouses(true);
                                  setZoomRequest({
                                    latitude: house.latitude,
                                    longitude: house.longitude,
                                    zoom: 14,
                                    seq: Date.now(),
                                  });
                                  setMobilePane('map');
                                }}
                                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] px-3 text-xs font-medium text-[#022C22] hover:bg-[#E7E5E4]/60 whitespace-nowrap"
                              >
                                على الخريطة
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedYouthHouseId(house.id);
                                  setPickedCoords({
                                    latitude: house.latitude,
                                    longitude: house.longitude,
                                  });
                                  setCreateInitialLabel(`${house.name} (${house.wilayaName})`);
                                  setCreateInitialVenueId(
                                    house.wilayaCode === '43' ? 'ven_mila_yh_43' : `ven_${house.id}`
                                  );
                                  setIsPickingLocation(false);
                                  setIsCreateModalOpen(true);
                                }}
                                className="inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 text-xs font-semibold text-white hover:bg-[#022C22] whitespace-nowrap"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>أنشئ لقاءً هنا</span>
                              </button>
                            </div>
                          </article>
                        );
                      })
                    )
                  ) : isLoadingMeetups ? (
                    <div className="flex items-center justify-center py-12 text-xs text-[#57534E]">
                      <Loader2 className="ml-2 h-4 w-4 animate-spin text-[#064E3B]" aria-hidden="true" />
                      <span>جاري جلب اللقاءات المركزة...</span>
                    </div>
                  ) : meetupsError ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                      {meetupsError}
                    </div>
                  ) : meetups.length === 0 ? (
                    <div className="rounded-xl border border-[#E7E5E4] bg-[#F5F5F4] p-6 text-center">
                      <Compass className="mx-auto h-6 w-6 text-[#064E3B]" aria-hidden="true" />
                      <p className="mt-2 text-sm font-semibold text-[#022C22]">
                        لا توجد لقاءات مطابقة في هذا النطاق
                      </p>
                      <p className="mt-1 text-xs text-[#57534E]">
                        جرّب تغيير الفلاتر أو أنشئ لقاءً جديداً في دار شباب أو مقهى هادئ.
                      </p>
                    </div>
                  ) : (
                    /* Anti-Clutter Meetup Card: ONLY 4 Key Elements */
                    meetups.map((m) => {
                      const isSelected = m.id === selectedEventId;
                      return (
                        <article
                          key={m.id}
                          onMouseEnter={() => setSelectedEventId(m.id)}
                          className={`rounded-xl border transition-colors ${
                            isSelected
                              ? 'border-[#064E3B] bg-[#ECFDF5]/40'
                              : 'border-[#E7E5E4] bg-white hover:bg-[#F5F5F4]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEventId(m.id);
                              setCenter({ latitude: m.latitude, longitude: m.longitude });
                              navigateTo(`/e/${encodeURIComponent(m.slug)}`);
                            }}
                            className="block w-full p-4 text-right"
                          >
                            {/* 1. Single Topic */}
                            <h2 className="text-sm font-bold leading-snug text-[#022C22]">
                              {m.singleTopic}
                            </h2>

                            {/* 2. Duration & Time + 3. Unboxed Format/Vibe Tag + 4. Remaining Spots */}
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
                              <p className="flex flex-wrap items-center gap-1.5">
                                <span>{formatArabicDateTime(m.startsAt)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDurationAr(m.durationMinutes)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#064E3B]">
                                  {MEETUP_FORMAT_MAP[m.formatType]?.shortLabel || VIBE_MAP[m.vibeTag]?.label}
                                </span>
                                {m.distanceKm !== undefined && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">{formatDistanceAr(m.distanceKm)}</span>
                                  </>
                                )}
                              </p>

                              <span
                                className={`tabular-nums font-semibold ${
                                  m.spotsLeft > 0 ? 'text-[#022C22]' : 'text-[#B45309]'
                                }`}
                              >
                                {m.spotsLeft > 0 ? `باقي ${m.spotsLeft} أماكن` : 'مكتمل'}
                              </span>
                            </div>
                          </button>
                        </article>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Interactive Map Pane */}
              <section
                className={`h-[calc(100dvh-175px)] min-h-[460px] sm:min-h-[520px] lg:sticky lg:top-20 lg:col-span-7 xl:col-span-8 lg:h-[calc(100vh-112px)] lg:min-h-[540px] lg:max-h-[780px] ${
                  mobilePane === 'map' ? 'block' : 'hidden lg:block'
                }`}
              >
                <MapViewport
                  center={center}
                  radiusKm={radiusKm}
                  showRadiusCircle={activeTab === 'nearby'}
                  zoomRequest={zoomRequest}
                  fitAlgeriaSeq={fitAlgeriaSeq}
                  events={meetups}
                  youthHouses={youthHouses}
                  showYouthHouses={showYouthHouses}
                  selectedEventId={selectedEventId}
                  selectedYouthHouseId={selectedYouthHouseId}
                  isPickingLocation={isPickingLocation}
                  pickedCoords={pickedCoords}
                  onToggleYouthHouses={() => setShowYouthHouses((prev) => !prev)}
                  onFitAlgeria={() => {
                    setShowYouthHouses(true);
                    setFitAlgeriaSeq((n) => n + 1);
                  }}
                  onStartPickMode={handleStartPickMode}
                  onCancelPickMode={() => setIsPickingLocation(false)}
                  onPickedCoordsChange={setPickedCoords}
                  onConfirmPickedLocation={handleConfirmPickedLocation}
                  onSelectEvent={(ev) => {
                    setSelectedEventId(ev ? ev.id : null);
                    if (ev) setSelectedYouthHouseId(null);
                  }}
                  onSelectYouthHouse={(house) => {
                    setSelectedYouthHouseId(house ? house.id : null);
                    if (house) setSelectedEventId(null);
                  }}
                  onCreateAtYouthHouse={(house) => {
                    setSelectedYouthHouseId(house.id);
                    setSelectedEventId(null);
                    setPickedCoords({ latitude: house.latitude, longitude: house.longitude });
                    setCreateInitialLabel(`${house.name} (${house.wilayaName})`);
                    setCreateInitialVenueId(house.wilayaCode === '43' ? 'ven_mila_yh_43' : `ven_${house.id}`);
                    setIsPickingLocation(false);
                    setIsCreateModalOpen(true);
                  }}
                  onOpenEventPage={(slug) => navigateTo(`/e/${encodeURIComponent(slug)}`)}
                  onCenterToMyLocation={handleCenterToMyLocation}
                  onSearchArea={(coords) => setCenter(coords)}
                />
              </section>
            </div>
          )}
        </main>
      )}

      <CreateEventModal
        isOpen={isCreateModalOpen}
        initialCoords={pickedCoords || center}
        initialLocationLabel={createInitialLabel}
        initialVenueId={createInitialVenueId}
        selectedCity={
          yhWilaya !== 'all'
            ? ALGERIA_YOUTH_HOUSES.find((h) => h.wilayaCode === yhWilaya)?.wilayaName || 'ميلة'
            : selectedCity !== 'all'
            ? selectedCity
            : normalizeCityName(currentUser?.city || 'ميلة') || 'ميلة'
        }
        venues={ALL_VENUES}
        isSubmitting={isCreatingMeetup}
        errorMessage={createError}
        onClose={() => setIsCreateModalOpen(false)}
        onRequestPickOnMap={() => {
          setIsCreateModalOpen(false);
          setIsPickingLocation(true);
          setMobilePane('map');
        }}
        onSubmit={submitCreateMeetup}
      />

      <OnboardingPreferencesModal
        isOpen={isPrefsModalOpen}
        currentUser={currentUser}
        isSaving={isSavingPrefs}
        errorMessage={prefsError}
        onClose={() => setIsPrefsModalOpen(false)}
        onSave={handleSavePreferences}
      />

      <OtpAuthModal
        isOpen={otpModalState.isOpen}
        initialMode={otpModalState.mode}
        reasonText={otpModalState.reasonText}
        onClose={() => setOtpModalState({ isOpen: false })}
        onAuthenticated={handleOtpCompleted}
      />

      <OfflineIndicator />
    </div>
  );
}
