import { useEffect, useRef, useState } from 'react';
import { Camera, QrCode, X } from 'lucide-react';

interface DetectedQrPayload {
  type: 'merchant' | 'user' | 'pispi';
  identifier: string;
  name: string;
  amount?: number;
}

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (payload: DetectedQrPayload) => void;
}

export function parseScannedQrString(rawInput: string): DetectedQrPayload | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  if (raw.toUpperCase().startsWith('PISPI://')) {
    try {
      const normalized = raw.replace(/^PISPI:\/\//i, 'https://pispi.local/');
      const url = new URL(normalized);
      const alias = url.searchParams.get('alias') || url.searchParams.get('pispiId') || '';
      const name = url.searchParams.get('name') || `Bénéficiaire PI-SPI (${alias})`;
      const amtRaw = Number(url.searchParams.get('amount') || 0);
      if (alias) {
        return {
          type: 'pispi',
          identifier: alias,
          name,
          amount: Number.isFinite(amtRaw) && amtRaw > 0 ? amtRaw : undefined,
        };
      }
    } catch {
      // Fallback below
    }
  }

  if (raw.toUpperCase().startsWith('RAHIM://')) {
    try {
      const normalized = raw.replace(/^RAHIM:\/\//i, 'https://rahim.local/');
      const url = new URL(normalized);
      const tag = url.searchParams.get('tag') || '';
      const amtRaw = Number(url.searchParams.get('amount') || 0);
      if (tag) {
        return {
          type: 'user',
          identifier: tag.startsWith('@') ? tag : `@${tag}`,
          name: tag,
          amount: Number.isFinite(amtRaw) && amtRaw > 0 ? amtRaw : undefined,
        };
      }
    } catch {
      // Fallback below
    }
  }

  if (raw.startsWith('MRC-') || raw.toUpperCase().includes('MARCHAND')) {
    return { type: 'merchant', identifier: raw, name: `Commerçant ${raw}` };
  }
  return { type: 'user', identifier: raw, name: raw };
}

export function QrScannerModal({ open, onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Caméra non disponible sur cet appareil. Saisissez le code QR manuellement.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (!cancelled && videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        // Progressive enhancement: live BarcodeDetector in Chromium/Android WebView
        const DetectorCtor = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (el: HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
          };
        }).BarcodeDetector;
        if (DetectorCtor && videoRef.current) {
          const detector = new DetectorCtor({ formats: ['qr_code'] });
          intervalId = setInterval(async () => {
            if (cancelled || !videoRef.current || videoRef.current.readyState < 2) return;
            try {
              const codes = await detector.detect(videoRef.current);
              const first = codes[0]?.rawValue;
              if (first) {
                const parsed = parseScannedQrString(first);
                if (parsed) {
                  onDetected(parsed);
                }
              }
            } catch {
              // Ignore transient frame decode failure
            }
          }, 550);
        }
      } catch {
        if (!cancelled) {
          setCameraError('Accès caméra refusé ou indisponible. Saisissez le code marchand, PI-SPI ou @rahim ci-dessous.');
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, onDetected]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseScannedQrString(manualCode);
    if (!parsed) return;
    onDetected(parsed);
    setManualCode('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040B1A]/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0057FF]/10 text-[#0057FF] flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#07142E] dark:text-white">
                Scanner pour payer ou transférer
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                QR RAHIM MONEY, PI-SPI BCEAO ou Code Commerçant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le scanner"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-[#07142E] border border-slate-800 flex items-center justify-center">
          {!cameraError ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-8 border-2 border-[#0057FF] rounded-2xl pointer-events-none" />
            </>
          ) : (
            <div className="p-6 text-center space-y-2">
              <Camera className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Saisie directe QR (PISPI://..., RAHIM://..., MRC-... ou @tag)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Ex. PISPI://pay?alias=+2250748129010 ou @koffi.ci"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold whitespace-nowrap"
            >
              Valider
            </button>
          </div>
        </form>

        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">Codes de démonstration rapides :</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onDetected({ type: 'merchant', identifier: 'MRC-SOCOCE-01', name: 'Supermarché Abidjan Plateau', amount: 12500 })
              }
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-[#07142E] dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              Commerçant MRC-SOCOCE-01
            </button>
            <button
              type="button"
              onClick={() =>
                onDetected({ type: 'pispi', identifier: '+225 07 48 12 90 10', name: 'Aminata Koné (PI-SPI)', amount: 5000 })
              }
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-[#07142E] dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              QR Interopérable PI-SPI
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
