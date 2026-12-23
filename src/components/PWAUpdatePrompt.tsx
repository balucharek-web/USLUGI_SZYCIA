import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export function PWAUpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    let registrationRef: ServiceWorkerRegistration | undefined;
    let intervalId: number | undefined;

    const checkForUpdate = () => {
      if (!registrationRef || !navigator.onLine) return;
      void registrationRef.update().catch(() => {
        // Ignore transient network failures during background update checks
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };

    const handleOnline = () => {
      checkForUpdate();
    };

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
        setDismissed(false);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        registrationRef = registration;

        // If an updated worker is already waiting (e.g. after returning to tab), surface prompt immediately
        if (registration.waiting) {
          setNeedRefresh(true);
          setDismissed(false);
        }

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('online', handleOnline);
        intervalId = window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
      },
    });

    updateSWRef.current = updateSW;

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  if (!needRefresh || dismissed) {
    return null;
  }

  const handleUpdateNow = async () => {
    setUpdating(true);
    // Safety fallback in case browser/iOS doesn't auto-reload after SKIP_WAITING
    const fallbackTimer = window.setTimeout(() => {
      window.location.reload();
    }, 8_000);

    try {
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      } else {
        window.clearTimeout(fallbackTimer);
        window.location.reload();
      }
    } catch {
      window.clearTimeout(fallbackTimer);
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:bottom-4 sm:w-[390px] z-50 bg-slate-900 text-white border border-emerald-500/40 rounded-xl shadow-2xl p-3.5 sm:p-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400">
          <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin' : ''}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-bold text-white leading-tight">
              Dostępna nowa wersja aplikacji
            </h2>
            {!updating && (
              <button
                type="button"
                onClick={() => setDismissed(true)}
                aria-label="Zamknij powiadomienie o aktualizacji"
                className="p-0.5 text-slate-400 hover:text-white rounded transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            Zaktualizuj teraz, aby korzystać z najnowszych poprawek i funkcji.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => void handleUpdateNow()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
              <span>{updating ? 'Aktualizowanie...' : 'Aktualizuj teraz'}</span>
            </button>
            {!updating && (
              <button
                type="button"
                onClick={() => setDismissed(true)}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              >
                Później
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
