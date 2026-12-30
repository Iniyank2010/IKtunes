import React, { useEffect, useRef, useState } from 'react';
import {
  getArtworkMonogram,
  getCachedArtworkUrl,
  resolveSmartArtworkUrl,
} from '../lib/artworkEnricher';

interface ArtworkProps {
  src: string;
  alt: string;
  accentHex?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  /** Optional song title used for automatic official/near-match thumbnail lookup when src is empty */
  lookupTitle?: string;
  /** Optional movie/composer/singer context to improve thumbnail accuracy */
  lookupContext?: string;
  /** Optional verified YouTube video ID whose official thumbnail is used instantly */
  youtubeVideoId?: string;
}

function getEdgeBleedClass(src: string): string {
  if (
    src.includes('album_chennai_rain_') ||
    src.includes('album_madurai_dawn_')
  ) {
    return 'scale-[1.22]';
  }
  if (src.includes('album_kaveri_dusk_')) {
    return 'scale-[1.08]';
  }
  return '';
}

function normalizeAccentToBlue(raw?: string): string {
  if (!raw || !/^#[0-9a-fA-F]{6}$/.test(raw)) return '#3b82f6';
  const lower = raw.toLowerCase();
  // Shift legacy violet/purple seed accents into a cohesive blue/sapphire family
  if (
    lower === '#8b5cf6' ||
    lower === '#a78bfa' ||
    lower === '#9d5cff' ||
    lower === '#9d7bff' ||
    lower === '#7e6af2' ||
    lower === '#7c3aed'
  ) {
    return '#3b82f6';
  }
  if (lower === '#6366f1') return '#2563eb';
  return raw;
}

export const Artwork: React.FC<ArtworkProps> = ({
  src,
  alt,
  accentHex = '#3b82f6',
  className = '',
  imgClassName = '',
  loading = 'lazy',
  lookupTitle,
  lookupContext,
  youtubeVideoId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const validYtId =
    youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId) ? youtubeVideoId : '';
  const hasMismatchedYtSrc =
    Boolean(validYtId) &&
    Boolean(src) &&
    /i\.ytimg\.com\/vi\//i.test(src) &&
    !src.includes(`/vi/${validYtId}/`);
  const effectiveSrc = hasMismatchedYtSrc ? '' : src;
  const directYtThumb =
    !effectiveSrc && validYtId
      ? `https://i.ytimg.com/vi/${encodeURIComponent(validYtId)}/hqdefault.jpg`
      : '';

  const effectiveQueryTitle = (lookupTitle || (!effectiveSrc && !directYtThumb ? alt : '')).trim();
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => {
    if (effectiveSrc) return effectiveSrc;
    if (directYtThumb) return directYtThumb;
    return getCachedArtworkUrl(effectiveQueryTitle, lookupContext) || '';
  });
  const [failed, setFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  // Keep resolvedSrc synced when parent props change
  useEffect(() => {
    setFailed(false);
    setImgLoaded(false);
    if (effectiveSrc) {
      setResolvedSrc(effectiveSrc);
      return;
    }
    if (directYtThumb) {
      setResolvedSrc(directYtThumb);
      return;
    }
    const cached = getCachedArtworkUrl(effectiveQueryTitle, lookupContext);
    setResolvedSrc(cached || '');
  }, [effectiveSrc, directYtThumb, effectiveQueryTitle, lookupContext]);

  // Lazily enrich missing thumbnails only when the card enters view
  useEffect(() => {
    if (src || directYtThumb || resolvedSrc || !effectiveQueryTitle || effectiveQueryTitle.length < 2) {
      return;
    }
    const el = containerRef.current;
    let cancelled = false;

    const triggerLookup = () => {
      void resolveSmartArtworkUrl(effectiveQueryTitle, lookupContext).then((url) => {
        if (!cancelled && url) {
          setResolvedSrc(url);
          setFailed(false);
        }
      });
    };

    if (!el || typeof IntersectionObserver === 'undefined') {
      triggerLookup();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          triggerLookup();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [src, directYtThumb, resolvedSrc, effectiveQueryTitle, lookupContext]);

  const bleedClass = getEdgeBleedClass(resolvedSrc);
  const safeAccent = normalizeAccentToBlue(accentHex);
  const monogram = getArtworkMonogram(lookupTitle || alt || 'IK');

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden bg-[#0a152b] ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 28% 22%, ${safeAccent}66, #0b1833 58%, #040812 100%)`,
      }}
    >
      {!failed && resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover transition-opacity duration-300 ease-out ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          } ${bleedClass} ${imgClassName}`}
        />
      ) : (
        <div className="relative flex h-full w-full items-center justify-center select-none">
          {/* Subtle vinyl-groove aesthetic fallback */}
          <div className="pointer-events-none absolute inset-[12%] rounded-full border border-sky-300/15" />
          <div className="pointer-events-none absolute inset-[26%] rounded-full border border-sky-200/10" />
          <span className="font-display relative text-[clamp(10px,30%,22px)] font-bold tracking-tight text-sky-100/90 drop-shadow-[0_2px_10px_rgba(59,130,246,0.45)]">
            {monogram}
          </span>
        </div>
      )}
    </div>
  );
};
