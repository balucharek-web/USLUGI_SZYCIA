import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-700" />
      <span>
        Tryb offline — kalkulator działa na zapisanych danych, synchronizacja z chmurą wznowi się po odzyskaniu połączenia.
      </span>
    </div>
  );
}
