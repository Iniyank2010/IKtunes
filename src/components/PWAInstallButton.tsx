import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'full' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide automatically when already running as an installed Android/desktop app
  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install IKtunes app"
          title="Install IKtunes on your phone"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/18 px-3 text-xs font-semibold text-sky-100 hover:bg-sky-500/28 active:scale-95 transition-all whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-gradient-to-r from-blue-600/25 to-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-100 transition-all hover:from-blue-600/35 hover:to-sky-500/30 whitespace-nowrap"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>{isInstallable ? 'Install Android App' : 'Get Phone App'}</span>
        </button>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install IKtunes App"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 ik-fade-in"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-blue-400/20 bg-[#081326] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.72)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-sky-300">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Install IKtunes on Phone
                  </h3>
                  <p className="text-xs text-white/50">
                    Standalone fullscreen app experience
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-white/80 leading-relaxed list-decimal list-inside">
                <li>Tap the <strong>Share</strong> icon in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch IKtunes fullscreen.</li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-white/80 leading-relaxed list-decimal list-inside">
                <li>
                  Open this page in <strong>{isAndroid ? 'Chrome or Edge' : 'Chrome, Edge, or Samsung Internet'}</strong> on your Android phone.
                </li>
                <li>Tap the browser menu (<strong>⋮</strong>) at the top right.</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              </ol>
            )}

            <p className="rounded-xl border border-sky-400/20 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200/90 leading-relaxed">
              Once installed, IKtunes runs edge-to-edge without browser bars, caches your verified Tamil music catalog for instant loading, and supports lock-screen controls plus background playback for local MP3s and live Tamil FM radio.
            </p>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 py-2.5 text-sm font-semibold text-white hover:brightness-110 transition-all"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
