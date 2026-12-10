import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { PublicUser } from '../shared/types';
import { api, ApiError } from '../utils/api';

interface OtpAuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  reasonText?: string;
  onClose: () => void;
  onAuthenticated: (user: PublicUser) => void | Promise<void>;
}

function normalizeInputIdentifier(raw: string): string {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const trimmed = ascii.trim();
  return trimmed.includes('@') ? trimmed : trimmed.replace(/\s+/g, '');
}

export const OtpAuthModal: React.FC<OtpAuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  reasonText,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [step, setStep] = useState<'identifier' | 'verify'>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setStep('identifier');
      setChallengeToken(null);
      setError(null);
      setIsLoading(false);
    } else {
      setStep('identifier');
      setCode('');
      setChallengeToken(null);
      setDevHint(null);
      setError(null);
      setIsLoading(false);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const isRegister = mode === 'register';

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    const cleanIdentifier = normalizeInputIdentifier(identifier);

    if (isRegister && cleanName.length < 2) {
      setError('أدخل اسمك المعروض (حرفان على الأقل) لإتمام التسجيل');
      return;
    }

    if (cleanIdentifier.length < 4) {
      setError('أدخل رقم جوالك أو بريدك الإلكتروني للمتابعة');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.requestOtp(cleanIdentifier, cleanName || undefined);
      setIdentifier(res.identifier || cleanIdentifier);
      setChallengeToken(res.challengeToken || null);
      const hint = res.devOtpHint || null;
      setDevHint(hint);
      if (hint) {
        setCode(hint);
      } else {
        setCode('');
      }
      setStep('verify');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر إرسال رمز التحقق');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(code.trim())) {
      setError('أدخل الرمز المكون من 6 أرقام');
      return;
    }

    const cleanIdentifier = normalizeInputIdentifier(identifier);
    setIsLoading(true);
    try {
      const res = await api.verifyOtp(
        cleanIdentifier,
        code.trim(),
        displayName.trim() || undefined,
        challengeToken || undefined
      );
      await onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'رمز التحقق غير صحيح');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="otp-modal-title"
      className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E4DFD5] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="otp-modal-title" className="text-xl font-bold text-[#18181B]">
              {isRegister ? 'إنشاء حساب جديد' : 'التحقق السريع برمز OTP'}
            </h2>
            <p className="mt-1 text-sm text-[#52525B]">
              {isRegister
                ? 'أنشئ حسابك في نقطة لقاء برقم هاتفك أو بريدك الإلكتروني خلال ثوانٍ.'
                : reasonText || 'سجّل دخولك بخطوة سريعة لاستكمال الإجراء فوراً دون فقدان مدخلاتك.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التحقق"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52525B] hover:bg-[#F1EDE6]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher: Login vs Register */}
        {step === 'identifier' && (
          <div
            role="tablist"
            aria-label="نوع الحساب"
            className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                !isRegister
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                isRegister
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              حساب جديد
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {step === 'identifier' ? (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
            <div>
              <label htmlFor="otp-display-name" className="block text-sm font-medium text-[#18181B]">
                {isRegister ? 'الاسم الكامل / المعروض' : 'الاسم المعروض للمشاركين (اختياري)'}
              </label>
              <input
                id="otp-display-name"
                type="text"
                required={isRegister}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="مثال: أمين بن علي"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="otp-identifier" className="block text-sm font-medium text-[#18181B]">
                رقم الجوال أو البريد الإلكتروني
              </label>
              <input
                id="otp-identifier"
                type="text"
                required
                dir="ltr"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="0550123456 أو name@example.com"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-sm text-[#18181B] focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-60"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isRegister ? (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isRegister ? 'متابعة التسجيل وإرسال الرمز' : 'إرسال رمز التحقق'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] p-3 text-xs text-[#52525B]">
              تم تجهيز رمز التحقق للحساب{' '}
              <span className="font-mono text-[#18181B]" dir="ltr">
                {identifier}
              </span>
              {devHint && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E4DFD5] pt-2">
                  <span>
                    الرمز الفوري: <strong className="font-mono text-[#C2410C]">{devHint}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCode(devHint)}
                    className="text-xs font-semibold text-[#C2410C] underline hover:text-[#9A3412]"
                  >
                    إعادة تعبئة
                  </button>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="otp-code" className="block text-sm font-medium text-[#18181B]">
                رمز التحقق (6 أرقام)
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="mt-1.5 w-full min-h-[48px] rounded-xl border border-[#E4DFD5] bg-[#FAF8F5] px-3.5 text-center font-mono text-lg tracking-[0.35em] text-[#18181B] tabular-nums focus:border-[#C2410C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setStep('identifier');
                  setError(null);
                }}
                className="min-h-[48px] rounded-xl border border-[#E4DFD5] px-4 text-sm font-medium text-[#52525B] hover:bg-[#F1EDE6]"
              >
                تعديل الحساب
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-60"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isRegister ? 'تأكيد التسجيل' : 'تأكيد والمتابعة'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
