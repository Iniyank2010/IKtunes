import { useEffect } from 'react';
import { safeHttpsUrl } from './itunesApi';
import type { Track } from '../types/music';

interface UseMediaSessionOptions {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  durationSec: number;
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onStop?: () => void;
}

function buildArtworkList(coverUrl?: string, youtubeVideoId?: string): MediaImage[] {
  const safe = safeHttpsUrl(coverUrl);
  const ytThumb = youtubeVideoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(youtubeVideoId)}/hqdefault.jpg`
    : '';
  const src = safe || ytThumb;
  if (!src) {
    return [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ];
  }
  return [
    { src, sizes: '256x256', type: 'image/jpeg' },
    { src, sizes: '512x512', type: 'image/jpeg' },
  ];
}

/**
 * Integrates the browser Media Session API for real lock-screen, notification shade,
 * headset button, and hardware media-key playback controls where supported.
 */
export function useMediaSession({
  track,
  isPlaying,
  currentTime,
  durationSec,
  onPlay,
  onPause,
  onPrev,
  onNext,
  onSeek,
  onStop,
}: UseMediaSessionOptions): void {
  const supported =
    typeof navigator !== 'undefined' && 'mediaSession' in navigator;

  // Update lock-screen metadata when the active track changes
  useEffect(() => {
    if (!supported) return;
    const ms = navigator.mediaSession;
    if (!track) {
      ms.metadata = null;
      return;
    }

    const playbackTag = track.isLiveStream
      ? ' · Live Radio'
      : track.isLocal
        ? ' · Local'
        : track.isExternal && !track.youtubeVideoId && track.externalPreviewUrl
          ? ' (30s Preview)'
          : '';

    try {
      ms.metadata = new MediaMetadata({
        title: `${track.title}${playbackTag}`,
        artist: track.singer || track.artist || track.youtubeChannel || 'IKtunes',
        album: track.movie || track.albumTitle || track.youtubeChannel || 'IKtunes',
        artwork: buildArtworkList(track.coverUrl, track.youtubeVideoId),
      });
    } catch {
      // Some older browsers reject custom artwork descriptors; ignore safely
    }
  }, [supported, track]);

  // Sync playback state
  useEffect(() => {
    if (!supported) return;
    try {
      navigator.mediaSession.playbackState = !track
        ? 'none'
        : isPlaying
          ? 'playing'
          : 'paused';
    } catch {
      // Ignore on unsupported implementations
    }
  }, [supported, track, isPlaying]);

  // Sync position bar on lock screen / media overlay (skip for live streams)
  useEffect(() => {
    if (!supported || !track || track.isLiveStream) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return;

    const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
    if (safeDuration <= 0) return;

    const safePosition = Math.max(0, Math.min(safeDuration, currentTime || 0));
    try {
      ms.setPositionState({
        duration: safeDuration,
        playbackRate: isPlaying ? 1 : 0,
        position: safePosition,
      });
    } catch {
      // Ignore position state errors on browsers with strict validation
    }
  }, [supported, track, isPlaying, currentTime, durationSec]);

  // Bind hardware / lock-screen action handlers
  useEffect(() => {
    if (!supported) return;
    const ms = navigator.mediaSession;

    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on current browser/OS — skip gracefully
      }
    };

    safeSet('play', () => onPlay());
    safeSet('pause', () => onPause());
    safeSet('previoustrack', () => onPrev());
    safeSet('nexttrack', () => onNext());
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        const clamped = Math.max(0, Math.min(durationSec || details.seekTime, details.seekTime));
        onSeek(clamped);
      }
    });
    safeSet('seekbackward', (details) => {
      const step = details.seekOffset ?? 10;
      onSeek(Math.max(0, currentTime - step));
    });
    safeSet('seekforward', (details) => {
      const step = details.seekOffset ?? 10;
      onSeek(Math.min(durationSec || currentTime + step, currentTime + step));
    });
    if (onStop) {
      safeSet('stop', () => onStop());
    }

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
      safeSet('seekto', null);
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
      safeSet('stop', null);
    };
  }, [supported, currentTime, durationSec, onPlay, onPause, onPrev, onNext, onSeek, onStop]);
}
