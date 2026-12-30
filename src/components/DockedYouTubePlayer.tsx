import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  Headphones,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sun,
  Tv2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatTime } from '../data/catalog';
import type { RepeatMode, Track } from '../types/music';
import { Artwork } from './Artwork';
import { CanvasVisualizer, type VisualizerMode } from './CanvasVisualizer';
import { EqualizerBars } from './EqualizerBars';
import { SyncedLyricsView } from './SyncedLyricsView';

export interface ActiveYouTubeTrack {
  trackId: string;
  videoId: string;
  title: string;
  artist?: string;
  similarMatch?: boolean;
  communityUpload?: boolean;
  coverUrl?: string;
  watchUrl: string;
  candidates?: Array<{
    videoId: string;
    title: string;
    channelTitle?: string;
    watchUrl: string;
  }>;
  candidateIndex?: number;
}

export interface YouTubePlayerController {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
}

interface DockedYouTubePlayerProps {
  active: ActiveYouTubeTrack | null;
  loading: boolean;
  loadingTitle?: string;
  fullscreen?: boolean;
  queue?: Track[];
  currentTrack?: Track | null;
  hasPrev: boolean;
  hasNext: boolean;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeatMode?: RepeatMode;
  isFavourite?: boolean;
  controllerRef?: React.MutableRefObject<YouTubePlayerController | null>;
  onProgress?: (currentTime: number, duration: number) => void;
  onToggleFullscreen?: () => void;
  onPlayQueueTrack?: (track: Track) => void;
  onAddToPlaylist?: (trackId: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onVolumeChange?: (next: number) => void;
  onToggleMute?: () => void;
  onToggleShuffle?: () => void;
  onCycleRepeat?: () => void;
  onToggleFavourite?: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onTryAlternate: () => void;
  onEmbedFailed?: (track: ActiveYouTubeTrack, failedVideoIds: string[]) => void;
  onClose: () => void;
}

interface YouTubeInfoPayload {
  currentTime?: number;
  duration?: number;
  playerState?: number;
  muted?: boolean;
  volume?: number;
}

const YT_ORIGIN = 'https://www.youtube.com';

export const DockedYouTubePlayer: React.FC<DockedYouTubePlayerProps> = ({
  active,
  loading,
  loadingTitle,
  fullscreen = false,
  queue = [],
  currentTrack = null,
  hasPrev,
  hasNext,
  volume = 0.85,
  muted = false,
  shuffle = false,
  repeatMode = 'off',
  isFavourite = false,
  controllerRef,
  onProgress,
  onToggleFullscreen,
  onPlayQueueTrack,
  onAddToPlaylist,
  onPrev,
  onNext,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavourite,
  onPlayingChange,
  onTryAlternate,
  onEmbedFailed,
  onClose,
}) => {
  const [replayNonce, setReplayNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playerReady, setPlayerReady] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragSeekTime, setDragSeekTime] = useState(0);
  const [mobilePanel, setMobilePanel] = useState<'player' | 'lyrics' | 'visualizer' | 'queue'>('player');
  const [sidePanel, setSidePanel] = useState<'lyrics' | 'queue'>('lyrics');
  const [vizMode, setVizMode] = useState<VisualizerMode>('bars');
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const [keepAwake, setKeepAwake] = useState(false);
  const [audioOnly, setAudioOnly] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('iktunes_audio_only_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [stageMode, setStageMode] = useState<'audio' | 'visualizer' | 'video'>(() => {
    try {
      const saved = window.localStorage.getItem('iktunes_audio_only_v1');
      return saved === '0' ? 'video' : 'audio';
    } catch {
      return 'audio';
    }
  });
  const initialEmbedRef = useRef<{ videoId: string; vq: string } | null>(null);
  if (active?.videoId && !initialEmbedRef.current) {
    initialEmbedRef.current = {
      videoId: active.videoId,
      vq: audioOnly ? 'tiny' : 'default',
    };
  }
  const loadedVideoIdRef = useRef<string | null>(active?.videoId ?? null);

  const selectStageMode = useCallback((nextMode: 'audio' | 'visualizer' | 'video') => {
    setStageMode(nextMode);
    const shouldAudioOnly = nextMode !== 'video';
    setAudioOnly(shouldAudioOnly);
    try {
      window.localStorage.setItem('iktunes_audio_only_v1', shouldAudioOnly ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleAudioOnly = useCallback(() => {
    setStageMode((prev) => {
      const next = prev === 'video' ? 'audio' : 'video';
      const shouldAudioOnly = next !== 'video';
      setAudioOnly(shouldAudioOnly);
      try {
        window.localStorage.setItem('iktunes_audio_only_v1', shouldAudioOnly ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const wasPlayingBeforeHideRef = useRef(false);
  const isPlayingRef = useRef(true);
  const audioOnlyRef = useRef(audioOnly);
  const onProgressRef = useRef(onProgress);
  const lastProgressEmitRef = useRef(0);
  const durationRef = useRef(0);
  const handshakeTimersRef = useRef<number[]>([]);
  const repeatModeRef = useRef<RepeatMode>(repeatMode);
  const onNextRef = useRef(onNext);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onTryAlternateRef = useRef(onTryAlternate);
  const onEmbedFailedRef = useRef(onEmbedFailed);
  const activeRef = useRef<ActiveYouTubeTrack | null>(active);
  const failedVideosByTrackRef = useRef<Map<string, Set<string>>>(new Map());
  const transientRetriedRef = useRef<Set<string>>(new Set());
  const isDraggingRef = useRef(false);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);

  useEffect(() => {
    const syncFs = () => setBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    onNextRef.current = onNext;
  }, [onNext]);

  useEffect(() => {
    onPlayingChangeRef.current = onPlayingChange;
  }, [onPlayingChange]);

  useEffect(() => {
    onTryAlternateRef.current = onTryAlternate;
  }, [onTryAlternate]);

  useEffect(() => {
    onEmbedFailedRef.current = onEmbedFailed;
  }, [onEmbedFailed]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    audioOnlyRef.current = audioOnly;
  }, [audioOnly]);

  const clearHandshakeTimers = useCallback(() => {
    for (const id of handshakeTimersRef.current) {
      window.clearTimeout(id);
    }
    handshakeTimersRef.current = [];
  }, []);

  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return false;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), YT_ORIGIN);
      return true;
    } catch {
      return false;
    }
  }, []);

  // Expose imperative play/pause/seek handle for lock-screen Media Session & Spacebar
  useEffect(() => {
    if (!controllerRef) return;
    if (!active) {
      controllerRef.current = null;
      return;
    }
    controllerRef.current = {
      play: () => {
        sendCommand('playVideo');
        setIsPlaying(true);
        onPlayingChangeRef.current?.(true);
      },
      pause: () => {
        sendCommand('pauseVideo');
        setIsPlaying(false);
        onPlayingChangeRef.current?.(false);
      },
      seekTo: (seconds: number) => {
        const target = Math.max(0, seconds);
        setCurrentTime(target);
        setDragSeekTime(target);
        sendCommand('seekTo', [target, true]);
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [active, controllerRef, sendCommand]);

  // Background / screen-wake resume helper
  useEffect(() => {
    if (!active) return;
    const handleVisibility = () => {
      if (document.hidden) {
        wasPlayingBeforeHideRef.current = isPlayingRef.current;
      } else if (wasPlayingBeforeHideRef.current) {
        window.setTimeout(() => {
          sendCommand('playVideo');
        }, 250);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [active, sendCommand]);

  // Optional Screen Wake Lock to prevent mobile sleep while listening
  useEffect(() => {
    let activeLock: { release: () => Promise<void> } | null = null;
    const requestWake = async () => {
      const wl = (navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      }).wakeLock;
      if (!wl || !keepAwake || !active) return;
      try {
        activeLock = await wl.request('screen');
        wakeLockRef.current = activeLock;
      } catch {
        setKeepAwake(false);
      }
    };
    if (keepAwake && active) {
      void requestWake();
    }
    const onVis = () => {
      if (!document.hidden && keepAwake && active) {
        void requestWake();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (activeLock) {
        void activeLock.release().catch(() => {});
      }
      wakeLockRef.current = null;
    };
  }, [keepAwake, active]);

  const sendListeningHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !active) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: active.videoId, channel: 'widget' }),
        YT_ORIGIN
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        YT_ORIGIN
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onReady'] }),
        YT_ORIGIN
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }),
        YT_ORIGIN
      );
    } catch {
      // Ignore postMessage failures before iframe is ready
    }
  }, [active]);

  const applyQualityPreference = useCallback(
    (forceAudioOnly?: boolean) => {
      const useTiny = forceAudioOnly ?? audioOnlyRef.current;
      if (useTiny) {
        sendCommand('setPlaybackQualityRange', ['tiny', 'tiny']);
        sendCommand('setPlaybackQuality', ['tiny']);
      } else {
        sendCommand('setPlaybackQualityRange', ['medium', 'hd720']);
        sendCommand('setPlaybackQuality', ['default']);
      }
    },
    [sendCommand]
  );

  // Switch songs inside the EXISTING persistent iframe (no full reload -> ~0.3s instant play!)
  const activeVideoId = active?.videoId ?? null;
  useEffect(() => {
    setIsPlaying(Boolean(activeVideoId));
    setCurrentTime(0);
    setDuration(0);
    setIsDraggingSeek(false);
    isDraggingRef.current = false;
    if (!activeVideoId) {
      loadedVideoIdRef.current = null;
      initialEmbedRef.current = null;
      setPlayerReady(false);
      clearHandshakeTimers();
      return;
    }
    if (playerReady && loadedVideoIdRef.current && loadedVideoIdRef.current !== activeVideoId) {
      loadedVideoIdRef.current = activeVideoId;
      sendCommand('loadVideoById', [
        {
          videoId: activeVideoId,
          startSeconds: 0,
          suggestedQuality: audioOnlyRef.current ? 'tiny' : 'default',
        },
      ]);
      applyQualityPreference();
      return;
    }
    if (!loadedVideoIdRef.current && initialEmbedRef.current?.videoId) {
      loadedVideoIdRef.current = initialEmbedRef.current.videoId;
    }
  }, [activeVideoId, playerReady, sendCommand, applyQualityPreference, clearHandshakeTimers]);

  // Reset initial iframe src only when user explicitly clicks Replay on a non-ready iframe
  useEffect(() => {
    if (replayNonce === 0 || !activeVideoId) return;
    initialEmbedRef.current = {
      videoId: activeVideoId,
      vq: audioOnlyRef.current ? 'tiny' : 'default',
    };
    setPlayerReady(false);
    clearHandshakeTimers();
  }, [replayNonce, activeVideoId, clearHandshakeTimers]);

  useEffect(() => {
    if (!active || !playerReady) return;
    applyQualityPreference(audioOnly);
  }, [audioOnly, active, playerReady, applyQualityPreference]);

  useEffect(() => {
    if (!fullscreen) setMobilePanel('player');
  }, [fullscreen]);

  useEffect(() => {
    if (!active || !playerReady) return;
    if (muted || volume <= 0) {
      sendCommand('mute');
    } else {
      sendCommand('unMute');
      sendCommand('setVolume', [Math.round(Math.max(0, Math.min(1, volume)) * 100)]);
    }
  }, [active, playerReady, volume, muted, sendCommand]);

  useEffect(() => {
    if (!active) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== YT_ORIGIN) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;

      let payload: { event?: string; info?: number | YouTubeInfoPayload } | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as {
            event?: string;
            info?: number | YouTubeInfoPayload;
          };
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as { event?: string; info?: number | YouTubeInfoPayload };
      }

      if (!payload) return;

      if (payload.event === 'onError') {
        const curr = activeRef.current;
        if (!curr) return;
        const errCode = typeof payload.info === 'number' ? payload.info : Number(payload.info);
        // Transient HTML5 / parameter hiccup (2 or 5): retry the embed once before switching
        const retryKey = `${curr.trackId}:${curr.videoId}`;
        if ((errCode === 2 || errCode === 5) && !transientRetriedRef.current.has(retryKey)) {
          transientRetriedRef.current.add(retryKey);
          setReplayNonce((n) => n + 1);
          return;
        }
        let failedSet = failedVideosByTrackRef.current.get(curr.trackId);
        if (!failedSet) {
          failedSet = new Set();
          failedVideosByTrackRef.current.set(curr.trackId, failedSet);
        }
        failedSet.add(curr.videoId);
        const hasUntriedCandidate = Boolean(
          curr.candidates?.some((c) => !failedSet!.has(c.videoId))
        );
        if (hasUntriedCandidate) {
          onTryAlternateRef.current();
        } else {
          onEmbedFailedRef.current?.(curr, Array.from(failedSet));
        }
        return;
      }

      if (payload.event === 'onReady') {
        setPlayerReady(true);
        clearHandshakeTimers();
        if (audioOnlyRef.current) {
          sendCommand('setPlaybackQualityRange', ['tiny', 'tiny']);
          sendCommand('setPlaybackQuality', ['tiny']);
        }
        if (mutedRef.current || volumeRef.current <= 0) {
          sendCommand('mute');
        } else {
          sendCommand('unMute');
          sendCommand('setVolume', [Math.round(Math.max(0, Math.min(1, volumeRef.current)) * 100)]);
        }
        const targetId = activeRef.current?.videoId;
        if (targetId && loadedVideoIdRef.current !== targetId) {
          loadedVideoIdRef.current = targetId;
          sendCommand('loadVideoById', [
            {
              videoId: targetId,
              startSeconds: 0,
              suggestedQuality: audioOnlyRef.current ? 'tiny' : 'default',
            },
          ]);
        }
        return;
      }

      const applyPlayerState = (state: number) => {
        if ((state === -1 || state === 3 || state === 1) && audioOnlyRef.current) {
          sendCommand('setPlaybackQualityRange', ['tiny', 'tiny']);
          sendCommand('setPlaybackQuality', ['tiny']);
        }
        if (state === 1) {
          setPlayerReady(true);
          setIsPlaying(true);
          onPlayingChangeRef.current?.(true);
        } else if (state === 2) {
          setPlayerReady(true);
          setIsPlaying(false);
          onPlayingChangeRef.current?.(false);
        } else if (state === 0) {
          setPlayerReady(true);
          if (repeatModeRef.current === 'one') {
            setCurrentTime(0);
            setIsPlaying(true);
            sendCommand('seekTo', [0, true]);
            sendCommand('playVideo');
            onPlayingChangeRef.current?.(true);
          } else if (repeatModeRef.current === 'all') {
            onNextRef.current();
          } else {
            setCurrentTime(0);
            setIsPlaying(false);
            onPlayingChangeRef.current?.(false);
          }
        }
      };

      if (payload.event === 'onStateChange' && typeof payload.info === 'number') {
        applyPlayerState(payload.info);
        return;
      }

      if (
        (payload.event === 'initialDelivery' || payload.event === 'infoDelivery') &&
        payload.info &&
        typeof payload.info === 'object'
      ) {
        setPlayerReady(true);
        clearHandshakeTimers();
        const info = payload.info;
        if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
          setDuration(info.duration);
          durationRef.current = info.duration;
        }
        if (
          !isDraggingRef.current &&
          typeof info.currentTime === 'number' &&
          Number.isFinite(info.currentTime) &&
          info.currentTime >= 0
        ) {
          setCurrentTime(info.currentTime);
          const now = Date.now();
          if (now - lastProgressEmitRef.current > 900) {
            lastProgressEmitRef.current = now;
            onProgressRef.current?.(info.currentTime, durationRef.current);
          }
        }
        if (typeof info.playerState === 'number') {
          applyPlayerState(info.playerState);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [active, clearHandshakeTimers, sendCommand]);

  const handleIframeLoad = useCallback(() => {
    clearHandshakeTimers();
    sendListeningHandshake();
    const delays = [250, 750, 1600];
    handshakeTimersRef.current = delays.map((ms) =>
      window.setTimeout(() => {
        sendListeningHandshake();
      }, ms)
    );
  }, [clearHandshakeTimers, sendListeningHandshake]);

  if (!active && !loading) return null;

  const watchUrl = active
    ? active.watchUrl || `https://music.youtube.com/watch?v=${encodeURIComponent(active.videoId)}`
    : '';
  const hasAlternate = Boolean(active?.candidates && active.candidates.length > 1);
  const displayedTime = isDraggingSeek ? dragSeekTime : currentTime;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const displayVolPct = muted ? 0 : Math.round(volume * 100);
  const accentHex = currentTrack?.accentHex || '#3b82f6';
  const safeQueue = Array.isArray(queue) ? queue : [];
  const lyricsTrack: Track | null = active
    ? currentTrack && currentTrack.id === active.trackId
      ? currentTrack
      : {
          id: active.trackId,
          title: active.title,
          artist: active.artist || 'IKtunes',
          albumId: active.trackId,
          albumTitle: active.artist || 'IKtunes',
          coverUrl: active.coverUrl || '',
          durationSec: duration > 0 ? duration : 240,
          year: 2025,
          genre: 'Tamil',
          language: 'Tamil',
          accentHex,
          trackNumber: 1,
          description: '',
          synth: currentTrack?.synth || {
            style: 'ambient',
            bpm: 100,
            chords: [[60, 64, 67]],
            melodyScale: [0, 2, 4, 7, 9],
            seed: 1,
            brightness: 1200,
            swing: 0,
            drumLevel: 0,
            arpLevel: 0,
          },
        }
    : null;
  const handleSeekDirect = (sec: number) => {
    const target = Math.max(0, sec);
    setCurrentTime(target);
    setDragSeekTime(target);
    sendCommand('seekTo', [target, true]);
  };
  const openFullscreenWith = (opts: { stage?: 'audio' | 'visualizer' | 'video'; side?: 'lyrics' | 'queue'; mobile?: 'player' | 'lyrics' | 'visualizer' | 'queue' }) => {
    if (opts.stage) selectStageMode(opts.stage);
    if (opts.side) setSidePanel(opts.side);
    if (opts.mobile) setMobilePanel(opts.mobile);
    if (!fullscreen && onToggleFullscreen) onToggleFullscreen();
  };

  const handleTogglePlay = () => {
    if (!active) return;
    if (isPlaying) {
      sendCommand('pauseVideo');
      setIsPlaying(false);
      onPlayingChange?.(false);
    } else {
      sendCommand('playVideo');
      setIsPlaying(true);
      onPlayingChange?.(true);
    }
  };

  const handleReplay = () => {
    if (!active) return;
    setCurrentTime(0);
    setDragSeekTime(0);
    setIsPlaying(true);
    onPlayingChange?.(true);
    if (playerReady) {
      sendCommand('seekTo', [0, true]);
      sendCommand('playVideo');
    } else {
      setReplayNonce((n) => n + 1);
    }
  };

  const handleSkipBy = (deltaSec: number) => {
    if (!active) return;
    const base = isDraggingSeek ? dragSeekTime : currentTime;
    const maxSec = duration > 0 ? duration : base + Math.max(0, deltaSec);
    const target = Math.max(0, Math.min(maxSec, base + deltaSec));
    setCurrentTime(target);
    setDragSeekTime(target);
    sendCommand('seekTo', [target, true]);
  };

  const handleSeekInputChange = (val: number) => {
    setDragSeekTime(val);
    setCurrentTime(val);
    if (!isDraggingRef.current) {
      sendCommand('seekTo', [val, true]);
    }
  };

  const commitSeek = (val: number) => {
    isDraggingRef.current = false;
    setIsDraggingSeek(false);
    setCurrentTime(val);
    sendCommand('seekTo', [val, true]);
  };

  const handleCopy = () => {
    if (!watchUrl) return;
    void navigator.clipboard?.writeText(watchUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleBrowserFullscreen = () => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } catch {
      // Ignore in sandboxed iframes
    }
  };

  const handleClosePlayer = () => {
    if (document.fullscreenElement) {
      try {
        void document.exitFullscreen?.().catch(() => {});
      } catch {
        // Ignore
      }
    }
    onClose();
  };

  const transportDeck = (large: boolean) => (
    <div className={`grid grid-cols-[1fr_auto_1fr] items-center mx-auto ${large ? 'gap-2.5 sm:gap-4' : 'gap-1.5 sm:gap-2'}`}>
      {active && (
        <>
          {/* Left symmetric group: Shuffle · Reverse Prev · -10s */}
          <div className={`flex items-center justify-end ${large ? 'gap-1.5 sm:gap-2.5' : 'gap-1'}`}>
            {onToggleShuffle && (
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Toggle shuffle"
                title={shuffle ? 'Shuffle: On' : 'Shuffle: Off'}
                className={`flex items-center justify-center rounded-xl transition-colors ${
                  large ? 'h-10 w-10' : 'h-8 w-8'
                } ${
                  shuffle
                    ? 'text-sky-300 bg-sky-500/18'
                    : 'text-white/55 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Shuffle className={large ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
              </button>
            )}

            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              aria-label="Previous song"
              title="Previous song"
              className={`flex items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-30 ${
                large ? 'h-11 w-11' : 'h-8 w-8'
              }`}
            >
              <SkipBack className={`${large ? 'h-5.5 w-5.5' : 'h-[18px] w-[18px]'} fill-current`} />
            </button>

            <button
              type="button"
              onClick={() => handleSkipBy(-10)}
              aria-label="Skip back 10 seconds"
              title="Back 10 seconds"
              className={`relative flex items-center justify-center rounded-xl text-white/72 transition-colors hover:bg-white/[0.08] hover:text-white ${
                large ? 'h-10 w-10' : 'h-8 w-8'
              }`}
            >
              <RotateCcw className={large ? 'h-5 w-5' : 'h-4 w-4'} />
              <span
                className={`pointer-events-none absolute font-bold leading-none mt-[1px] ${
                  large ? 'text-[8px]' : 'text-[7px]'
                }`}
              >
                10
              </span>
            </button>
          </div>

          {/* Center: Play / Pause */}
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause' : 'Play'}
            className={`flex items-center justify-center rounded-full bg-white text-[#040812] shadow-[0_8px_28px_rgba(59,130,246,0.4)] transition-all duration-200 hover:scale-105 hover:shadow-[0_10px_34px_rgba(96,165,250,0.52)] active:scale-95 ${
              large ? 'h-14 w-14' : 'h-10 w-10'
            }`}
          >
            {loading ? (
              <Loader2 className={`${large ? 'h-6 w-6' : 'h-[18px] w-[18px]'} animate-spin`} />
            ) : isPlaying ? (
              <Pause className={`${large ? 'h-6 w-6' : 'h-[18px] w-[18px]'} fill-current`} />
            ) : (
              <Play
                className={`${large ? 'h-6 w-6' : 'h-[18px] w-[18px]'} fill-current ml-0.5`}
              />
            )}
          </button>

          {/* Right symmetric group: +10s · Forward Next · Repeat/Loop */}
          <div className={`flex items-center justify-start ${large ? 'gap-1.5 sm:gap-2.5' : 'gap-1'}`}>
            <button
              type="button"
              onClick={() => handleSkipBy(10)}
              aria-label="Skip forward 10 seconds"
              title="Forward 10 seconds"
              className={`relative flex items-center justify-center rounded-xl text-white/72 transition-colors hover:bg-white/[0.08] hover:text-white ${
                large ? 'h-10 w-10' : 'h-8 w-8'
              }`}
            >
              <RotateCw className={large ? 'h-5 w-5' : 'h-4 w-4'} />
              <span
                className={`pointer-events-none absolute font-bold leading-none mt-[1px] ${
                  large ? 'text-[8px]' : 'text-[7px]'
                }`}
              >
                10
              </span>
            </button>

            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              aria-label="Next song"
              title="Next song"
              className={`flex items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-30 ${
                large ? 'h-11 w-11' : 'h-8 w-8'
              }`}
            >
              <SkipForward
                className={`${large ? 'h-5.5 w-5.5' : 'h-[18px] w-[18px]'} fill-current`}
              />
            </button>

            {onCycleRepeat && (
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Repeat mode: ${repeatMode}`}
                title={`Repeat / Loop: ${repeatMode}`}
                className={`flex items-center justify-center rounded-xl transition-colors ${
                  large ? 'h-10 w-10' : 'h-8 w-8'
                } ${
                  repeatMode !== 'off'
                    ? 'text-sky-300 bg-sky-500/18'
                    : 'text-white/55 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className={large ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
                ) : (
                  <Repeat className={large ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
                )}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );

  const seekSlider = (large: boolean) =>
    active ? (
      <div className={`flex items-center gap-2.5 w-full mx-auto ${large ? 'max-w-3xl' : 'max-w-2xl'}`}>
        <span className="tabular-nums w-10 text-right text-[11px] text-white/50">
          {formatTime(displayedTime)}
        </span>

        <div className={`group/slider relative flex flex-1 items-center ${large ? 'h-6' : 'h-4'}`}>
          <div className={`${large ? 'h-1.5' : 'h-1'} w-full overflow-hidden rounded-full bg-white/[0.15]`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-cyan-200 transition-[width] duration-100 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.2}
            disabled={duration <= 0}
            value={duration > 0 ? Math.min(displayedTime, duration) : 0}
            onPointerDown={() => {
              isDraggingRef.current = true;
              setIsDraggingSeek(true);
              setDragSeekTime(currentTime);
            }}
            onChange={(e) => handleSeekInputChange(Number(e.target.value))}
            onPointerUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            aria-label="Song progress"
            className={`ik-range ${large ? '' : 'ik-range-reveal'} absolute inset-0 h-full w-full disabled:cursor-default`}
          />
        </div>

        <span className="tabular-nums w-10 text-[11px] text-white/50">
          {duration > 0 ? formatTime(duration) : '--:--'}
        </span>
      </div>
    ) : null;

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#040812] select-none ik-fullscreen-in'
          : 'ik-player-in shrink-0 border-t border-white/[0.1] bg-[#060d1c]/95 backdrop-blur-xl shadow-[0_-12px_40px_rgba(0,0,0,0.65)] select-none z-40 transition-all duration-300'
      }
      role={fullscreen ? 'dialog' : undefined}
      aria-modal={fullscreen ? true : undefined}
      aria-label={fullscreen ? 'Fullscreen Player' : 'Music Player'}
    >
      {/* Dynamic Ambient Sapphire Glow (Fullscreen Mode Only) */}
      {fullscreen && (
        <>
          <div
            className="pointer-events-none absolute inset-0 transition-all duration-700"
            style={{
              background: `radial-gradient(circle at 26% 24%, ${accentHex}40 0%, rgba(8,20,48,0.92) 48%, #040812 88%)`,
            }}
          />
          <div
            className={`pointer-events-none absolute -right-28 top-1/4 h-[28rem] w-[28rem] rounded-full bg-sky-500/20 blur-3xl ${
              isPlaying ? 'ik-ambient-breathe' : 'opacity-30'
            }`}
          />
          <div
            className={`pointer-events-none absolute -left-24 bottom-12 h-80 w-80 rounded-full blur-3xl ${
              isPlaying ? 'ik-ambient-breathe' : 'opacity-25'
            }`}
            style={{ backgroundColor: `${accentHex}45` }}
          />
        </>
      )}

      {/* Fullscreen Header Bar */}
      {fullscreen && (
        <header className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-8 pt-4 pb-3 border-b border-white/[0.07]">
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label="Minimize player"
            title="Minimize to mini player (Esc)"
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.09] hover:text-white"
          >
            <ChevronDown className="h-5 w-5" />
            <span className="hidden sm:inline">Minimize</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-sky-200 truncate">
              <Headphones className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {loading
                  ? 'Starting…'
                  : currentTrack?.youtubeChannel || active?.artist || 'IKtunes'}
              </span>
            </span>

            {/* Mobile Player / Lyrics / Visualizer / Up Next tabs */}
            <div className="flex lg:hidden items-center gap-0.5 rounded-xl bg-white/[0.06] p-0.5 overflow-x-auto">
              {(
                [
                  { id: 'player', label: 'Player' },
                  { id: 'lyrics', label: 'Lyrics' },
                  { id: 'visualizer', label: 'Viz' },
                  ...(safeQueue.length > 1 ? [{ id: 'queue', label: 'Queue' }] : []),
                ] as { id: 'player' | 'lyrics' | 'visualizer' | 'queue'; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobilePanel(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    mobilePanel === tab.id ? 'bg-blue-500 text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Desktop stage mode switcher: Audio 144p / Visualizer / Video */}
            <div className="hidden lg:flex items-center gap-0.5 rounded-xl bg-white/[0.06] p-0.5 mr-1">
              {(
                [
                  { id: 'audio', label: 'Audio 144p', icon: Headphones },
                  { id: 'visualizer', label: 'Visualizer', icon: Activity },
                  { id: 'video', label: 'Video', icon: Tv2 },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const isSelected = stageMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectStageMode(m.id)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-all whitespace-nowrap ${
                      isSelected
                        ? m.id === 'audio'
                          ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/35'
                          : 'bg-blue-600 text-white shadow-sm'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={toggleAudioOnly}
              aria-label={audioOnly ? 'Switch to video mode' : 'Switch to audio data-saver mode'}
              title={
                audioOnly
                  ? 'Audio mode (144p data saver) — tap for full video'
                  : 'Video mode — tap for faster audio-only mode (144p)'
              }
              className={`lg:hidden inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition-all ${
                audioOnly
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              {audioOnly ? (
                <>
                  <Headphones className="h-3.5 w-3.5" />
                  <span>144p</span>
                </>
              ) : (
                <>
                  <Tv2 className="h-3.5 w-3.5" />
                  <span>Video</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setKeepAwake((prev) => !prev)}
              aria-label={keepAwake ? 'Disable keep screen awake' : 'Keep screen awake while playing'}
              title={
                keepAwake
                  ? 'Screen awake: On'
                  : 'Keep screen awake while playing'
              }
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                keepAwake
                  ? 'bg-sky-500/22 text-sky-200 border border-sky-400/30'
                  : 'text-white/65 hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              <Sun className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleBrowserFullscreen}
              aria-label={browserFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
              title={browserFullscreen ? 'Exit browser fullscreen' : 'Browser fullscreen'}
              className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/75 hover:bg-white/[0.09] hover:text-white transition-colors"
            >
              {browserFullscreen ? (
                <Minimize2 className="h-4.5 w-4.5" />
              ) : (
                <Maximize2 className="h-4.5 w-4.5" />
              )}
            </button>
            {active && onAddToPlaylist && (
              <button
                type="button"
                onClick={() => onAddToPlaylist(active.trackId)}
                aria-label="Add current track to playlist"
                title="Add to playlist"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/75 hover:bg-white/[0.09] hover:text-white transition-colors"
              >
                <ListPlus className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClosePlayer}
              aria-label="Close player"
              title="Stop & close player"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/60 hover:bg-red-500/15 hover:text-red-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area: Single persistent iframe wrapper (never unmounts on fullscreen toggle!) */}
      <div
        className={
          fullscreen
            ? 'relative z-10 flex-1 min-h-0 overflow-hidden px-4 sm:px-8 lg:px-10 py-4 sm:py-6 flex flex-col lg:grid lg:grid-cols-[1fr_minmax(280px,360px)] gap-6 lg:gap-8 items-stretch'
            : 'flex flex-col'
        }
      >
        {/* Left/Stage Column (or bottom iframe strip when docked) */}
        <div
          className={
            fullscreen
              ? `flex-col justify-center min-h-0 min-w-0 gap-4 ${
                  mobilePanel === 'queue' || mobilePanel === 'lyrics' ? 'hidden lg:flex' : 'flex flex-1'
                }`
              : 'order-2 flex flex-col'
          }
        >
          {/* Fullscreen Live Visualizer Stage */}
          {fullscreen && active && (stageMode === 'visualizer' || mobilePanel === 'visualizer') && (
            <div className="ik-stage-switch relative w-full max-w-3xl mx-auto flex flex-col justify-center gap-4 py-2 sm:py-4">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-xs font-medium text-sky-200/90">
                  <EqualizerBars isPlaying={isPlaying} />
                  <span>{isPlaying ? 'Audio Visualizer · Live' : 'Paused'}</span>
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-0.5">
                  {(
                    [
                      { id: 'bars', label: 'Spectrum' },
                      { id: 'wave', label: 'Wave' },
                      { id: 'pulse', label: 'Pulse' },
                    ] as { id: VisualizerMode; label: string }[]
                  ).map((vm) => (
                    <button
                      key={vm.id}
                      type="button"
                      onClick={() => setVizMode(vm.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        vizMode === vm.id
                          ? 'bg-blue-600 text-white'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {vm.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative rounded-3xl border border-sky-400/20 bg-gradient-to-b from-[#071631]/70 to-[#040a18]/80 p-4 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-md">
                <CanvasVisualizer
                  isPlaying={isPlaying}
                  accentHex={accentHex}
                  mode={vizMode}
                  currentTime={displayedTime}
                  seedKey={active.trackId}
                  volume={muted ? 0 : volume}
                  className="h-52 sm:h-72 w-full"
                />
              </div>
            </div>
          )}

          {/* Alive Audio-Only Stage (shown in fullscreen when 144p Audio Saver is active) */}
          {fullscreen && active && stageMode === 'audio' && mobilePanel !== 'visualizer' && (
            <div className="ik-stage-switch relative w-full max-w-2xl mx-auto flex flex-col items-center justify-center gap-5 py-4 sm:py-6">
              <div className="relative flex items-center justify-center">
                <div
                  className={`pointer-events-none absolute -inset-6 rounded-full blur-2xl transition-opacity duration-700 ${
                    isPlaying ? 'opacity-65 ik-ambient-breathe' : 'opacity-25'
                  }`}
                  style={{
                    background: `radial-gradient(circle, ${accentHex}88 0%, transparent 72%)`,
                  }}
                />
                <div
                  className={`relative h-48 w-48 sm:h-64 sm:w-64 rounded-full p-2 border border-sky-300/25 bg-[#07142a]/80 shadow-[0_24px_70px_rgba(0,0,0,0.72)] ${
                    isPlaying ? 'ik-vinyl-spin' : ''
                  }`}
                  style={{
                    backgroundImage:
                      'repeating-radial-gradient(circle at center, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 2px, transparent 6px)',
                  }}
                >
                  <div className={`h-full w-full overflow-hidden rounded-full border-2 border-white/[0.14] ${isPlaying ? 'ik-art-alive' : ''}`}>
                    <Artwork
                      src={active.coverUrl ?? ''}
                      alt={active.title}
                      accentHex={accentHex}
                      lookupTitle={active.title}
                      lookupContext={active.artist}
                      youtubeVideoId={active.videoId}
                      loading="eager"
                      className="h-full w-full"
                    />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-200/90">
                <EqualizerBars isPlaying={isPlaying} />
                <span>{isPlaying ? 'Playing · Audio Mode' : 'Paused'}</span>
              </div>
            </div>
          )}

          {/* Persistent single YouTube embed (never unmounts between songs -> near-instant play!) */}
          {active && (
            <div
              className={
                fullscreen
                  ? stageMode !== 'video' || mobilePanel === 'visualizer'
                    ? 'relative mx-auto h-[58px] w-[104px] rounded-xl overflow-hidden bg-black border border-white/[0.14] shadow-lg transition-all duration-300'
                    : 'ik-stage-switch relative w-full max-w-4xl mx-auto aspect-video max-h-[54vh] rounded-2xl overflow-hidden bg-black border border-blue-400/20 shadow-[0_28px_80px_rgba(0,0,0,0.72),0_0_60px_rgba(59,130,246,0.18)] transition-all duration-300'
                  : 'relative h-[68px] w-full bg-black border-t border-white/[0.06] overflow-hidden'
              }
            >
              <iframe
                ref={iframeRef}
                onLoad={handleIframeLoad}
                key={replayNonce}
                src={`https://www.youtube.com/embed/${encodeURIComponent(initialEmbedRef.current?.videoId || active.videoId)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&vq=${encodeURIComponent(initialEmbedRef.current?.vq || (audioOnly ? 'tiny' : 'default'))}&origin=${encodeURIComponent(window.location.origin)}`}
                title={active.title}
                referrerPolicy="strict-origin-when-cross-origin"
                className="absolute inset-0 h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          )}

          {/* Minimal instant-feeling placeholder when resolving a brand-new search song */}
          {fullscreen && !active && loading && (
            <div className="ik-stage-switch relative w-full max-w-2xl mx-auto py-14 flex flex-col items-center justify-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-sky-400/25 bg-blue-500/10 ik-art-alive">
                <EqualizerBars isPlaying />
              </div>
              <p className="font-display text-lg font-semibold text-white text-center px-4">
                {loadingTitle || 'Starting track…'}
              </p>
            </div>
          )}

          {/* Fullscreen Track Info & Quick Actions */}
          {fullscreen && active && (
            <div className="w-full max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-3.5 min-w-0">
                {!audioOnly && (
                  <Artwork
                    src={active.coverUrl ?? ''}
                    alt={active.title}
                    accentHex={accentHex}
                    lookupTitle={active.title}
                    lookupContext={active.artist}
                    youtubeVideoId={active.videoId}
                    loading="eager"
                    className="hidden sm:block h-14 w-14 shrink-0 rounded-xl border border-white/[0.12] shadow-lg"
                  />
                )}
                <div className="min-w-0">
                  <h2 className="font-display truncate text-xl sm:text-2xl font-bold tracking-tight text-white">
                    {active.title}
                  </h2>
                  <p className="truncate text-sm text-white/60 mt-0.5">
                    {active.artist || 'IKtunes'}
                    {currentTrack?.year ? ` · ${currentTrack.year}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {onToggleFavourite && (
                  <button
                    type="button"
                    onClick={onToggleFavourite}
                    aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                      isFavourite
                        ? 'border-sky-400/35 bg-sky-500/18 text-sky-200'
                        : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                    <span>{isFavourite ? 'Saved' : 'Save'}</span>
                  </button>
                )}

                {hasAlternate && (
                  <button
                    type="button"
                    onClick={onTryAlternate}
                    title="Switch to an alternate version"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/12 px-3 text-xs font-medium text-sky-100 hover:bg-sky-500/22 transition-colors"
                  >
                    <span>Alt Version</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy song link"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 text-xs font-medium text-white/80 hover:bg-white/[0.1] transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                      <span className="text-emerald-200">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen Right Column: Real Synced Lyrics OR Up Next Queue */}
        {fullscreen && (
          <aside
            className={`min-h-0 flex-col rounded-2xl border border-white/[0.08] bg-[#060f22]/75 backdrop-blur-xl overflow-hidden ${
              mobilePanel === 'queue' || mobilePanel === 'lyrics' ? 'flex flex-1' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-white/[0.07]">
              <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSidePanel('lyrics');
                    setMobilePanel('lyrics');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    (mobilePanel === 'lyrics' || (mobilePanel !== 'queue' && sidePanel === 'lyrics'))
                      ? 'bg-blue-600 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <Mic2 className="h-3.5 w-3.5" />
                  <span>Lyrics</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidePanel('queue');
                    setMobilePanel('queue');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    (mobilePanel === 'queue' || (mobilePanel !== 'lyrics' && sidePanel === 'queue'))
                      ? 'bg-blue-600 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5" />
                  <span>Up Next</span>
                </button>
              </div>
              <span className="text-[11px] text-white/45 tabular-nums pr-1">
                {mobilePanel === 'lyrics' || (mobilePanel !== 'queue' && sidePanel === 'lyrics')
                  ? 'Synced'
                  : `${safeQueue.length} tracks`}
              </span>
            </div>

            {mobilePanel === 'lyrics' || (mobilePanel !== 'queue' && sidePanel === 'lyrics') ? (
              lyricsTrack ? (
                <SyncedLyricsView
                  track={lyricsTrack}
                  currentTime={displayedTime}
                  duration={duration}
                  onSeek={handleSeekDirect}
                  className="flex-1 min-h-0"
                />
              ) : (
                <p className="p-6 text-center text-xs text-white/45">
                  Play any song to view synchronized lyrics.
                </p>
              )
            ) : (
              <div className="ik-scroll flex-1 overflow-y-auto p-2 space-y-0.5">
                {safeQueue.length === 0 ? (
                  <p className="p-6 text-center text-xs text-white/45">
                    Pick any song to build your playback queue.
                  </p>
                ) : (
                  safeQueue.slice(0, 80).map((qTrack, idx) => {
                    const isCurrentItem = qTrack.id === (active?.trackId ?? currentTrack?.id);
                    return (
                      <button
                        key={`${qTrack.id}-${idx}`}
                        type="button"
                        onClick={() => onPlayQueueTrack?.(qTrack)}
                        className={`group w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all ${
                          isCurrentItem
                            ? 'bg-blue-500/20 border border-sky-400/25'
                            : 'border border-transparent hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="flex w-5 shrink-0 items-center justify-center">
                          {isCurrentItem ? (
                            <EqualizerBars isPlaying={isPlaying} />
                          ) : (
                            <span className="tabular-nums text-[11px] text-white/38">{idx + 1}</span>
                          )}
                        </span>
                        <Artwork
                          src={qTrack.coverUrl}
                          alt={qTrack.title}
                          accentHex={qTrack.accentHex}
                          lookupTitle={qTrack.title}
                          lookupContext={qTrack.movie || qTrack.artist || qTrack.albumTitle}
                          youtubeVideoId={qTrack.youtubeVideoId}
                          className="h-9 w-9 shrink-0 rounded-lg"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs font-semibold ${
                              isCurrentItem ? 'text-sky-200' : 'text-white/90 group-hover:text-white'
                            }`}
                          >
                            {qTrack.title}
                          </p>
                          <p className="truncate text-[11px] text-white/45">
                            {qTrack.singer || qTrack.artist}
                          </p>
                        </div>
                        <span className="tabular-nums text-[11px] text-white/40 shrink-0">
                          {formatTime(qTrack.durationSec)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        {/* Controls Deck (Footer in Fullscreen, Top Row when Docked) */}
        <div
          className={
            fullscreen
              ? 'hidden'
              : 'order-1 flex flex-col gap-2 px-3 sm:px-5 pt-2.5 pb-2'
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-[minmax(190px,1fr)_auto_minmax(190px,1fr)] items-center gap-2.5 md:gap-4">
            {/* Left: Track artwork, metadata & favourite (click to expand fullscreen!) */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onToggleFullscreen}
                title="Expand to fullscreen player"
                aria-label="Expand to fullscreen player"
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg hover:bg-white/[0.04] p-0.5 pr-2 transition-colors"
              >
                {active ? (
                  <Artwork
                    src={active.coverUrl ?? ''}
                    alt={active.title}
                    lookupTitle={active.title}
                    lookupContext={active.artist}
                    youtubeVideoId={active.videoId}
                    loading="eager"
                    className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-lg border border-white/[0.1]"
                  />
                ) : (
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg bg-blue-500/20 text-blue-300">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-200 shrink-0">
                      {loading ? (
                        'Loading'
                      ) : (
                        <>
                          <Headphones className="h-2.5 w-2.5" />
                          {active?.communityUpload
                            ? 'Community'
                            : active?.similarMatch
                              ? 'Similar'
                              : 'Audio'}
                        </>
                      )}
                    </span>
                    <p className="truncate text-sm font-semibold text-white">
                      {loading ? loadingTitle || 'Starting track…' : active?.title}
                    </p>
                  </div>
                  <p className="truncate text-[11px] text-white/50">
                    {loading
                      ? 'Tap to open fullscreen'
                      : `${active?.artist ? `${active.artist} · ` : ''}Tap to open fullscreen`}
                  </p>
                </div>
              </button>

              {active && onToggleFavourite && (
                <button
                  type="button"
                  onClick={onToggleFavourite}
                  aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                  title={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isFavourite
                      ? 'text-sky-300 hover:bg-sky-500/15'
                      : 'text-white/50 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                </button>
              )}

              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  aria-label="Open fullscreen player"
                  title="Fullscreen player"
                  className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/[0.1] hover:text-white"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleClosePlayer}
                aria-label="Close player"
                title="Close player"
                className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/50 hover:bg-white/[0.1] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {transportDeck(false)}

            {/* Right: Alt version, Copy, Volume, Fullscreen & Close */}
            <div className="hidden md:flex items-center justify-end gap-1.5">
              {active && (
                <>
                  <button
                    type="button"
                    onClick={() => openFullscreenWith({ side: 'lyrics', mobile: 'lyrics' })}
                    aria-label="Open synchronized lyrics"
                    title="Synced Lyrics"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-sky-500/18 hover:text-sky-200"
                  >
                    <Mic2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openFullscreenWith({ stage: 'visualizer', mobile: 'visualizer' })}
                    aria-label="Open audio visualizer"
                    title="Audio Visualizer"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-sky-500/18 hover:text-sky-200"
                  >
                    <Activity className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleAudioOnly}
                    title={audioOnly ? 'Audio mode (144p) — tap for video' : 'Switch to faster audio-only mode (144p)'}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      audioOnly
                        ? 'border-emerald-400/35 bg-emerald-500/14 text-emerald-200 hover:bg-emerald-500/24'
                        : 'border-white/[0.1] bg-white/[0.04] text-white/75 hover:bg-white/[0.1]'
                    }`}
                  >
                    {audioOnly ? <Headphones className="h-3 w-3" /> : <Tv2 className="h-3 w-3" />}
                    <span className="hidden lg:inline">{audioOnly ? '144p' : 'Video'}</span>
                  </button>
                  {hasAlternate && (
                    <button
                      type="button"
                      onClick={onTryAlternate}
                      title="Switch to another version"
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/12 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 hover:bg-sky-500/22 whitespace-nowrap"
                    >
                      <span>Alt Version</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Copy song link"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/[0.1] whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-300" />
                        <span className="text-emerald-200">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span className="hidden xl:inline">Copy</span>
                      </>
                    )}
                  </button>

                  {onToggleMute && (
                    <button
                      type="button"
                      onClick={onToggleMute}
                      aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                      title={muted || volume === 0 ? 'Unmute' : 'Mute'}
                      className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                  )}

                  {onVolumeChange && (
                    <div className="group/slider relative flex h-5 w-16 lg:w-20 items-center">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.15]">
                        <div
                          className="h-full rounded-full bg-white/85 group-hover/slider:bg-sky-300 transition-colors"
                          style={{ width: `${displayVolPct}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={muted ? 0 : volume}
                        onChange={(e) => onVolumeChange(Number(e.target.value))}
                        aria-label="Volume"
                        className="ik-range ik-range-reveal absolute inset-0 h-full w-full"
                      />
                    </div>
                  )}
                </>
              )}

              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  aria-label="Open fullscreen player"
                  title="Expand to fullscreen"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-sky-300 hover:bg-sky-500/18 hover:text-sky-100 transition-colors"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleClosePlayer}
                aria-label="Close player"
                title="Close player"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-white/50 hover:bg-white/[0.1] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {seekSlider(false)}
        </div>
      </div>

      {/* Fullscreen Bottom Transport Footer */}
      {fullscreen && (
        <footer className="relative z-10 border-t border-white/[0.08] bg-[#060e20]/88 backdrop-blur-xl px-4 sm:px-8 pt-3.5 pb-5 pb-safe space-y-2.5">
          {seekSlider(true)}

          <div className="w-full max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="hidden md:flex items-center gap-2 text-xs text-white/55 min-w-0">
              {active && (
                <button
                  type="button"
                  onClick={handleReplay}
                  aria-label="Replay from start"
                  title="Replay from start"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.1] hover:text-white transition-colors shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Replay</span>
                </button>
              )}
            </div>

            {transportDeck(true)}

            <div className="hidden md:flex items-center justify-end gap-2">
              {onToggleMute && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-white/65 hover:bg-white/[0.08] hover:text-white"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              )}
              {onVolumeChange && (
                <div className="group/slider relative flex h-5 w-24 items-center">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.16]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-400 to-sky-200"
                      style={{ width: `${displayVolPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="ik-range absolute inset-0 h-full w-full"
                  />
                </div>
              )}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};
