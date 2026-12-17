import React, { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const InstallPwaButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="تثبيت تطبيق نقطة لقاء"
        title="تثبيت كتطبيق على جهازك"
        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#064E3B]/20 bg-[#ECFDF5]/80 px-2.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:border-[#064E3B]/35 hover:bg-[#ECFDF5] whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
        <span>تثبيت</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowGuide(false);
            }
          }}
          className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-[#022C22]/40 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E7E5E4] bg-white p-5 sm:p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                  <Smartphone className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div>
                  <h3 id="pwa-install-title" className="text-base font-bold text-[#022C22]">
                    تثبيت «نقطة لقاء» على جهازك
                  </h3>
                  <p className="text-xs text-[#57534E]">
                    وصول سريع من الشاشة الرئيسية بدون تشتيت المتصفح.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق إرشادات التثبيت"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#57534E] hover:bg-[#F5F5F4] hover:text-[#022C22]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {platform === 'ios' ? (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4]/60 p-3.5 text-sm leading-relaxed text-[#022C22]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">1.</span>
                  <span>
                    اضغط على زر <strong>المشاركة</strong>{' '}
                    <Share className="inline h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" /> في شريط
                    Safari السفلي.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">2.</span>
                  <span>
                    مرّر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">3.</span>
                  <span>اضغط «إضافة» ليفتح التطبيق مباشرة بوضع هادئ ومستقل.</span>
                </li>
              </ol>
            ) : platform === 'android' ? (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4]/60 p-3.5 text-sm leading-relaxed text-[#022C22]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">1.</span>
                  <span>
                    اضغط على قائمة المتصفح{' '}
                    <MoreVertical className="inline h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />{' '}
                    في أعلى Chrome أو Edge.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">2.</span>
                  <span>
                    اختر <strong>تثبيت التطبيق</strong> أو{' '}
                    <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">3.</span>
                  <span className="text-xs text-[#57534E]">
                    إذا كنت تتصفح داخل نافذة معاينة مضمّنة، افتح الرابط مباشرة في المتصفح لتفعيل التثبيت الفوري.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-[#E7E5E4] bg-[#F5F5F4]/60 p-3.5 text-sm leading-relaxed text-[#022C22]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">1.</span>
                  <span>
                    اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح أو افتح القائمة{' '}
                    <MoreVertical className="inline h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#064E3B] mt-0.5">2.</span>
                  <span>
                    اختر <strong>تثبيت «نقطة لقاء»</strong> لتشغيله كنافذة مستقلة سريعة.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-[#064E3B] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#022C22]"
            >
              حسناً، فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-[1300] flex items-center gap-2 rounded-xl border border-[#FBBF24]/50 bg-[#FEF3C7] px-3.5 py-2 text-xs font-medium text-[#022C22] shadow-md"
    >
      <WifiOff className="h-4 w-4 text-[#92400E]" aria-hidden="true" />
      <span>وضع عدم الاتصال — البيانات الحية تتطلب شبكة</span>
    </div>
  );
};
