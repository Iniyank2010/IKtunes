import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 md:left-4 md:translate-x-0 z-[60] flex items-center gap-2 rounded-full border border-amber-400/35 bg-[#1a1405]/95 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md whitespace-nowrap"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-300 shrink-0" />
      <span>Offline — local MP3s &amp; cached songs ready</span>
    </div>
  );
};
