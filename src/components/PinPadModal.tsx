import { useState } from 'react';
import { Delete, Lock, ShieldCheck, X } from 'lucide-react';
import { apiFetch } from '../services/api';
import { notifyCoreChange } from '../services/coreData';
import type { UserPrivateSecurity } from '../types/rahim';

interface PinPadModalProps {
  open: boolean;
  mode: 'verify' | 'setup';
  title: string;
  subtitle?: string;
  uid: string;
  security?: UserPrivateSecurity | null;
  onClose: () => void;
  onVerified?: (pinAssertionToken: string) => void;
  onPinCreated?: (result: { pinHash: string; pinLength: number }) => void;
}

export function PinPadModal({
  open,
  mode,
  title,
  subtitle,
  uid,
  security,
  onClose,
  onVerified,
  onPinCreated,
}: PinPadModalProps) {
  const [pinLength, setPinLength] = useState<4 | 6>(
    security?.pinLength === 6 ? 6 : 4
  );
  const [digits, setDigits] = useState('');
  const [confirmDigits, setConfirmDigits] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const targetLength = mode === 'verify' ? (security?.pinLength === 6 ? 6 : 4) : pinLength;
  const activeValue = step === 'confirm' ? confirmDigits : digits;

  const resetAll = () => {
    setDigits('');
    setConfirmDigits('');
    setStep('enter');
    setError('');
  };

  const handleDigit = (d: string) => {
    setError('');
    if (loading) return;
    if (step === 'enter') {
      if (digits.length < targetLength) {
        const next = digits + d;
        setDigits(next);
        if (next.length === targetLength) {
          if (mode === 'setup') {
            setStep('confirm');
          } else {
            void verifyPinNow(next);
          }
        }
      }
    } else if (confirmDigits.length < targetLength) {
      const next = confirmDigits + d;
      setConfirmDigits(next);
      if (next.length === targetLength) {
        if (next !== digits) {
          setError('Les deux codes PIN ne correspondent pas.');
          setConfirmDigits('');
        } else {
          void setupPinNow(next);
        }
      }
    }
  };

  const handleBackspace = () => {
    setError('');
    if (step === 'confirm') {
      setConfirmDigits((v) => v.slice(0, -1));
    } else {
      setDigits((v) => v.slice(0, -1));
    }
  };

  const verifyPinNow = async (pin: string) => {
    if (!security?.pinHash) {
      setError('Aucun code PIN configuré sur ce compte.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        verified: boolean;
        pinAssertionToken: string;
        failedPinAttempts: number;
        lockedUntil: number;
      }>('/api/security/pin/verify', {
        method: 'POST',
        body: JSON.stringify({
          pin,
          pinHash: security.pinHash,
          failedPinAttempts: security.failedPinAttempts || 0,
          lockedUntil: security.lockedUntil || 0,
        }),
      });
      notifyCoreChange();
      resetAll();
      onVerified?.(res.pinAssertionToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Code PIN incorrect.';
      setError(msg);
      setDigits('');
      notifyCoreChange();
    } finally {
      setLoading(false);
    }
  };

  const setupPinNow = async (pin: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ pinHash: string; pinLength: number }>(
        '/api/security/pin/setup',
        {
          method: 'POST',
          body: JSON.stringify({ pin }),
        }
      );
      resetAll();
      onPinCreated?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code PIN refusé.');
      resetAll();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040B1A]/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-sm bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#07142E] dark:text-white">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {step === 'confirm'
                  ? 'Confirmez votre code secret'
                  : subtitle || 'Saisie chiffrée de sécurité'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              resetAll();
              onClose();
            }}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'setup' && step === 'enter' && (
          <div className="flex items-center justify-center gap-2 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setPinLength(4);
                setDigits('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                pinLength === 4
                  ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              PIN à 4 chiffres
            </button>
            <button
              type="button"
              onClick={() => {
                setPinLength(6);
                setDigits('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                pinLength === 6
                  ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              PIN à 6 chiffres
            </button>
          </div>
        )}

        <div className="flex items-center justify-center gap-3 my-5">
          {Array.from({ length: targetLength }).map((_, idx) => {
            const filled = idx < activeValue.length;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border-2 transition-transform ${
                  filled
                    ? 'bg-[#0057FF] border-[#0057FF] scale-110'
                    : 'border-slate-300 dark:border-slate-600 bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p className="text-xs text-center text-red-600 dark:text-red-400 font-medium mb-4">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              disabled={loading}
              onClick={() => handleDigit(d)}
              className="min-h-[54px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 font-display text-xl font-bold text-[#07142E] dark:text-white active:scale-95 transition-all tabular-nums"
            >
              {d}
            </button>
          ))}
          <div className="flex items-center justify-center text-slate-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleDigit('0')}
            className="min-h-[54px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 font-display text-xl font-bold text-[#07142E] dark:text-white active:scale-95 transition-all tabular-nums"
          >
            0
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleBackspace}
            aria-label="Effacer"
            className="min-h-[54px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-[#07142E] dark:text-white flex items-center justify-center active:scale-95 transition-all"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-4 text-[11px] text-center text-slate-400 dark:text-slate-500">
          {loading ? 'Vérification cryptographique en cours...' : 'Votre code PIN est haché côté serveur et n’est jamais stocké en clair.'}
        </p>
      </div>
    </div>
  );
}
