import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const InstallPwaButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-4 py-2 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F1EDE6] whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-4 py-2 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F1EDE6] whitespace-nowrap shrink-0 ${className}`}
        >
          <Smartphone className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
          <span>تثبيت على iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#E4DFD5] bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="text-lg font-bold text-[#18181B]">
                  تثبيت «نقطة لقاء» على الآيفون
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="إغلاق إرشادات التثبيت"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52525B] hover:bg-[#F1EDE6]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#3F3F46]">
                <li className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-[#C2410C]">1.</span>
                  <span>
                    اضغط على زر <strong>المشاركة</strong>{' '}
                    <Share className="inline h-4 w-4 text-[#C2410C]" aria-hidden="true" /> في شريط
                    Safari السفلي.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-[#C2410C]">2.</span>
                  <span>
                    مرر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-[#C2410C]">3.</span>
                  <span>اضغط «إضافة» ليفتح التطبيق بوضع ملء الشاشة.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#27272A]"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-[1300] flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 shadow-md"
    >
      <WifiOff className="h-4 w-4 text-amber-700" aria-hidden="true" />
      <span>وضع عدم الاتصال — البيانات الحية تتطلب شبكة</span>
    </div>
  );
};
