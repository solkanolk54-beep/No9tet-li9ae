import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  Compass,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  CreateEventPayload,
  EventCategory,
  EventItem,
  PublicUser,
  YouthHouse,
  YouthHouseRegion,
} from './shared/types';
import { ALGERIA_YOUTH_HOUSES, REGION_LABELS, YOUTH_HOUSE_REGIONS } from './data/youthHouses';
import { api, ApiError } from './utils/api';
import { CATEGORY_MAP, EVENT_CATEGORIES, formatArabicDateTime } from './utils/categories';
import { formatDistanceAr, roundCoord } from './utils/geo';
import { CreateEventModal } from './components/CreateEventModal';
import { EventDetailView } from './components/EventDetailView';
import { InstallPwaButton, OfflineIndicator } from './components/InstallPwaButton';
import { MapViewport } from './components/MapViewport';
import { OtpAuthModal } from './components/OtpAuthModal';

const DEFAULT_CENTER = { latitude: 36.7538, longitude: 3.0588 };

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

  const [activeTab, setActiveTab] = useState<'nearby' | 'youth_houses' | 'mine'>('nearby');
  const [mobilePane, setMobilePane] = useState<'map' | 'list'>('map');

  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState(25);
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | 'all'>('all');

  const [events, setEvents] = useState<EventItem[]>([]);
  const [myEvents, setMyEvents] = useState<EventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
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
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // OTP Auth + Deferred Action Queue
  const [otpModalState, setOtpModalState] = useState<{
    isOpen: boolean;
    mode?: 'login' | 'register';
    reasonText?: string;
    onAuthed?: (user: PublicUser) => Promise<void>;
  }>({ isOpen: false });

  // Sync browser back/forward navigation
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

  // Load current session user on mount
  useEffect(() => {
    api
      .getMe()
      .then((res) => setCurrentUser(res.user))
      .catch(() => setCurrentUser(null));
  }, []);

  const fetchNearby = useCallback(async () => {
    setIsLoadingEvents(true);
    setEventsError(null);
    try {
      const res = await api.getNearbyEvents({
        latitude: center.latitude,
        longitude: center.longitude,
        radiusKm,
        category: selectedCategory,
      });
      setEvents(res.events);
    } catch (err) {
      setEventsError(err instanceof ApiError ? err.message : 'تعذر جلب الفعاليات القريبة');
    } finally {
      setIsLoadingEvents(false);
    }
  }, [center.latitude, center.longitude, radiusKm, selectedCategory]);

  const fetchMine = useCallback(async () => {
    if (!currentUser) {
      setMyEvents([]);
      return;
    }
    try {
      const res = await api.getMyEvents();
      setMyEvents(res.events);
    } catch {
      setMyEvents([]);
    }
  }, [currentUser]);

  useEffect(() => {
    void fetchNearby();
  }, [fetchNearby, currentUser?.id]);

  useEffect(() => {
    if (activeTab === 'mine') {
      void fetchMine();
    }
  }, [activeTab, fetchMine]);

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
      // Fallback gracefully to bundled national directory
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
    const pendingCallback = otpModalState.onAuthed;
    setOtpModalState({ isOpen: false });
    if (pendingCallback) {
      await pendingCallback(user);
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setCurrentUser(null);
    setMyEvents([]);
    if (activeTab === 'mine') {
      setActiveTab('nearby');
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
      () => {
        // Keep current center gracefully if denied
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const handleStartPickMode = () => {
    setIsPickingLocation(true);
    setPickedCoords((prev) => prev || center);
    setMobilePane('map');
  };

  const handleConfirmPickedLocation = () => {
    setIsPickingLocation(false);
    setIsCreateModalOpen(true);
    setCreateError(null);
  };

  const submitCreateEvent = async (payload: CreateEventPayload) => {
    setIsCreatingEvent(true);
    setCreateError(null);
    try {
      const res = await api.createEvent(payload);
      setIsCreateModalOpen(false);
      setIsPickingLocation(false);
      await fetchNearby();
      await fetchMine();
      setSelectedEventId(res.event.id);
      navigateTo(`/e/${encodeURIComponent(res.event.slug)}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsCreateModalOpen(false);
        openAuthModal('سجّل دخولك برمز التحقق لإتمام نشر نقطة اللقاء.', async () => {
          await submitCreateEvent(payload);
        });
      } else {
        setCreateError(err instanceof ApiError ? err.message : 'تعذر إنشاء نقطة اللقاء');
      }
    } finally {
      setIsCreatingEvent(false);
    }
  };

  const displayedList = activeTab === 'mine' ? myEvents : events;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#18181B]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-[900] h-14 sm:h-16 border-b border-[#E4DFD5] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/');
            }}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
          >
            نقطة لقاء
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52525B]"
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('nearby');
                navigateTo('/');
              }}
              className={`min-h-[40px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                route.page === 'home' && activeTab === 'nearby'
                  ? 'text-[#18181B] underline decoration-[#C2410C] decoration-2 underline-offset-8'
                  : 'hover:text-[#18181B]'
              }`}
            >
              الخريطة والخرجات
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
                  ? 'text-[#18181B] underline decoration-[#1E3A8A] decoration-2 underline-offset-8'
                  : 'hover:text-[#18181B]'
              }`}
            >
              دور الشباب (69)
            </button>
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  openAuthModal('سجّل دخولك لعرض خرجاتك ومشاركاتك.', async () => {
                    setActiveTab('mine');
                    navigateTo('/');
                  });
                  return;
                }
                setActiveTab('mine');
                navigateTo('/');
              }}
              className={`min-h-[40px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                route.page === 'home' && activeTab === 'mine'
                  ? 'text-[#18181B] underline decoration-[#C2410C] decoration-2 underline-offset-8'
                  : 'hover:text-[#18181B]'
              }`}
            >
              مشاركاتي
            </button>
            {currentUser ? (
              <span
                className="inline-flex min-h-[40px] items-center gap-2 px-1 text-xs font-semibold text-[#18181B] whitespace-nowrap shrink-0"
                title={`مسجل الدخول باسم ${currentUser.displayName}`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#18181B] text-[10px] font-bold text-white">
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
                className="min-h-[40px] px-1 hover:text-[#18181B] whitespace-nowrap shrink-0"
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E4DFD5] bg-white px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#FAF8F5] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4 text-[#52525B]" aria-hidden="true" />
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E4DFD5] bg-white px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#FAF8F5] whitespace-nowrap shrink-0"
              >
                <UserPlus className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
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
                setPickedCoords((prev) => prev || center);
                setIsPickingLocation(false);
                setIsCreateModalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#C2410C] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>نقطة جديدة</span>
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
            void fetchNearby();
            void fetchMine();
          }}
        />
      ) : (
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 sm:p-6">
          {/* Mobile Pane Switcher + Quick Install/Auth Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <div className="flex items-center gap-1 rounded-xl border border-[#E4DFD5] bg-white p-1">
              <button
                type="button"
                onClick={() => setMobilePane('map')}
                className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  mobilePane === 'map'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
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
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  mobilePane === 'list' && activeTab === 'nearby'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                القائمة ({events.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('youth_houses');
                  setShowYouthHouses(true);
                  setMobilePane('list');
                }}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  mobilePane === 'list' && activeTab === 'youth_houses'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                دور الشباب
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    openAuthModal('سجّل دخولك لعرض خرجاتك ومشاركاتك.', async () => {
                      setActiveTab('mine');
                      setMobilePane('list');
                    });
                    return;
                  }
                  setActiveTab('mine');
                  setMobilePane('list');
                }}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  mobilePane === 'list' && activeTab === 'mine'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                مشاركاتي
              </button>
            </div>

            <div className="flex items-center gap-2">
              <InstallPwaButton />
              {currentUser ? (
                <span
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E4DFD5] bg-white px-2.5 text-xs font-semibold text-[#18181B]"
                  title={`مسجل الدخول باسم ${currentUser.displayName}`}
                >
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#18181B] text-[10px] font-bold text-white">
                    {currentUser.avatarInitials}
                  </span>
                  <span className="max-w-[110px] truncate">{currentUser.displayName}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    openAuthModal('سجّل دخولك السريع عبر رمز التحقق.', async () => undefined)
                  }
                  className="min-h-[44px] rounded-xl border border-[#E4DFD5] bg-white px-3 text-xs font-medium text-[#18181B]"
                >
                  دخول
                </button>
              )}
            </div>
          </div>

          {/* Desktop 2-Column Workspace */}
          <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
            {/* Discovery Sidebar */}
            <aside
              className={`flex flex-col rounded-2xl border border-[#E4DFD5] bg-white p-4 lg:col-span-5 xl:col-span-4 ${
                mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold text-[#18181B]">
                    {activeTab === 'mine'
                      ? 'خرجاتي ومشاركاتي'
                      : activeTab === 'youth_houses'
                      ? 'دليل دور الشباب بالجزائر'
                      : 'اكتشف الخرجات القريبة'}
                  </h1>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    {activeTab === 'mine'
                      ? 'الفعاليات التي أنشأتها أو أكدت حضورك فيها'
                      : activeTab === 'youth_houses'
                      ? `${youthHouses.length} دار شباب عبر ولايات الوطن الـ 69`
                      : `ضمن نطاق ${radiusKm} كم من مركز الخريطة`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <InstallPwaButton className="hidden lg:inline-flex" />
                  <button
                    type="button"
                    onClick={() =>
                      void (activeTab === 'youth_houses' ? fetchYouthHouses() : fetchNearby())
                    }
                    aria-label="تحديث القائمة"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E4DFD5] text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Filter Tabs & Radius Control */}
              {activeTab === 'nearby' && (
                <div className="mt-4 space-y-3 border-b border-[#F1EDE6] pb-4">
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="تصفية حسب الفئة">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedCategory === 'all'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#FAF8F5] text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]'
                      }`}
                    >
                      الكل
                    </button>
                    {EVENT_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          selectedCategory === cat.id
                            ? 'bg-[#18181B] text-white'
                            : 'bg-[#FAF8F5] text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-3 text-xs text-[#52525B]">
                    <label htmlFor="radius-select" className="font-medium">
                      نطاق البحث الجغرافي
                    </label>
                    <select
                      id="radius-select"
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(Number(e.target.value))}
                      className="min-h-[36px] rounded-lg border border-[#E4DFD5] bg-[#FAF8F5] px-2.5 text-xs font-medium text-[#18181B]"
                    >
                      <option value={10}>10 كم</option>
                      <option value={25}>25 كم</option>
                      <option value={50}>50 كم</option>
                      <option value={100}>100 كم</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Youth Houses Search & Wilaya Filters */}
              {activeTab === 'youth_houses' && (
                <div className="mt-4 space-y-3 border-b border-[#F1EDE6] pb-4">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="ابحث عن دار شباب أو ولاية"
                      value={yhQuery}
                      onChange={(e) => setYhQuery(e.target.value)}
                      placeholder="ابحث بالولاية أو اسم الدار (مثال: وهران، تمنراست)"
                      className="w-full min-h-[42px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] pr-9 pl-3 text-xs text-[#18181B] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="تصفية حسب الإقليم">
                    {YOUTH_HOUSE_REGIONS.map((reg) => (
                      <button
                        key={reg.id}
                        type="button"
                        onClick={() => setYhRegion(reg.id)}
                        className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          yhRegion === reg.id
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-[#FAF8F5] text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]'
                        }`}
                      >
                        {reg.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-[#52525B]">
                    <label htmlFor="wilaya-select" className="font-medium shrink-0">
                      الولاية
                    </label>
                    <select
                      id="wilaya-select"
                      value={yhWilaya}
                      onChange={(e) => setYhWilaya(e.target.value)}
                      className="w-full max-w-[210px] min-h-[36px] rounded-lg border border-[#E4DFD5] bg-[#FAF8F5] px-2.5 text-xs font-medium text-[#18181B]"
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
              <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto lg:max-h-[calc(100vh-290px)]">
                {activeTab === 'youth_houses' ? (
                  youthHouses.length === 0 ? (
                    <div className="rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-6 text-center">
                      <Building2 className="mx-auto h-6 w-6 text-[#1E3A8A]" aria-hidden="true" />
                      <p className="mt-2 text-sm font-semibold text-[#18181B]">
                        لا توجد نتائج مطابقة
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">
                        جرّب تغيير الولاية أو مسح عبارة البحث لعرض جميع دور الشباب.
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
                              ? 'border-[#1E3A8A] bg-[#FAF8F5]'
                              : 'border-[#E4DFD5] bg-white hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <p className="text-xs text-[#52525B]">
                            <span className="font-mono font-semibold text-[#1E3A8A]">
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
                          <h2 className="mt-1 text-sm font-bold text-[#18181B]">{house.name}</h2>
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#52525B]">
                            <MapPin className="h-3.5 w-3.5 text-[#1E3A8A] shrink-0" aria-hidden="true" />
                            <span className="truncate">{house.address}</span>
                          </p>
                          <p className="mt-1 text-[11px] text-[#71717A]">
                            {house.activities.join(' · ')}
                          </p>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1EDE6] pt-3">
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
                              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F1EDE6] whitespace-nowrap"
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
                                setIsPickingLocation(false);
                                setIsCreateModalOpen(true);
                              }}
                              className="inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E40AF] active:scale-[0.98] whitespace-nowrap"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>أنشئ لقاءً هنا</span>
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )
                ) : isLoadingEvents ? (
                  <div className="flex items-center justify-center py-12 text-xs text-[#52525B]">
                    <Loader2 className="ml-2 h-4 w-4 animate-spin text-[#C2410C]" aria-hidden="true" />
                    <span>جاري البحث عن نقاط قريبة...</span>
                  </div>
                ) : eventsError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                    {eventsError}
                  </div>
                ) : displayedList.length === 0 ? (
                  <div className="rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-6 text-center">
                    <Compass className="mx-auto h-6 w-6 text-[#C2410C]" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-[#18181B]">
                      لا توجد خرجات مطابقة في هذا النطاق
                    </p>
                    <p className="mt-1 text-xs text-[#52525B]">
                      وسّع نطاق البحث أو انقر على الخريطة لإنشاء نقطة لقاء جديدة.
                    </p>
                  </div>
                ) : (
                  displayedList.map((ev) => {
                    const cat = CATEGORY_MAP[ev.category];
                    const isSelected = ev.id === selectedEventId;
                    return (
                      <article
                        key={ev.id}
                        className={`rounded-xl border p-3.5 transition-colors ${
                          isSelected
                            ? 'border-[#C2410C] bg-[#FAF8F5]'
                            : 'border-[#E4DFD5] bg-white hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs text-[#52525B]">
                              <span>{cat?.label}</span>
                              {ev.distanceKm !== undefined && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="tabular-nums">{formatDistanceAr(ev.distanceKm)}</span>
                                </>
                              )}
                              {ev.userRsvpStatus === 'going' && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-semibold text-[#047857]">مؤكد حضورك</span>
                                </>
                              )}
                            </p>
                            <h2 className="mt-1 text-sm font-bold text-[#18181B]">
                              <button
                                type="button"
                                onClick={() => navigateTo(`/e/${encodeURIComponent(ev.slug)}`)}
                                className="text-right hover:text-[#C2410C] hover:underline"
                              >
                                {ev.title}
                              </button>
                            </h2>
                          </div>
                        </div>

                        <div className="mt-2 space-y-1 text-xs text-[#52525B]">
                          <p className="flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                            <span className="truncate">{ev.locationLabel}</span>
                          </p>
                          <p className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-[#71717A] shrink-0" aria-hidden="true" />
                            <span>{formatArabicDateTime(ev.startsAt)}</span>
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1EDE6] pt-2.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-[#3F3F46]">
                            <Users className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                            {ev.maxAttendees
                              ? `${ev.goingCount} / ${ev.maxAttendees}`
                              : `${ev.goingCount} مشارك`}
                          </span>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEventId(ev.id);
                                setCenter({ latitude: ev.latitude, longitude: ev.longitude });
                                setMobilePane('map');
                              }}
                              className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-[#52525B] hover:bg-[#F1EDE6] hover:text-[#18181B]"
                            >
                              على الخريطة
                            </button>
                            <button
                              type="button"
                              onClick={() => navigateTo(`/e/${encodeURIComponent(ev.slug)}`)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#C2410C]/10 px-3 text-xs font-semibold text-[#C2410C] hover:bg-[#C2410C]/20"
                            >
                              {ev.userRsvpStatus === 'going' && (
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>التفاصيل</span>
                            </button>
                          </div>
                        </div>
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
                events={events}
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
                  setIsPickingLocation(false);
                  setIsCreateModalOpen(true);
                }}
                onOpenEventPage={(slug) => navigateTo(`/e/${encodeURIComponent(slug)}`)}
                onCenterToMyLocation={handleCenterToMyLocation}
                onSearchArea={(coords) => setCenter(coords)}
              />
            </section>
          </div>
        </main>
      )}

      <CreateEventModal
        isOpen={isCreateModalOpen}
        initialCoords={pickedCoords || center}
        initialLocationLabel={createInitialLabel}
        isSubmitting={isCreatingEvent}
        errorMessage={createError}
        onClose={() => setIsCreateModalOpen(false)}
        onRequestPickOnMap={() => {
          setIsCreateModalOpen(false);
          setIsPickingLocation(true);
          setMobilePane('map');
        }}
        onSubmit={submitCreateEvent}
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
