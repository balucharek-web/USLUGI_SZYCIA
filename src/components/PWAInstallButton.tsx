import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, promptInstall } = usePWAInstall();

  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className="inline-flex items-center justify-center sm:gap-1.5 w-8 sm:w-auto h-8 sm:px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
      title="Zainstaluj aplikację na urządzeniu"
      aria-label="Zainstaluj aplikację PWA"
    >
      <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
      <span className="hidden sm:inline">Zainstaluj PWA</span>
    </button>
  );
}
