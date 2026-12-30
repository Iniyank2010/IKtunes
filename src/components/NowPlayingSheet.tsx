import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ExternalLink,
  Heart,
  ListPlus,
  Loader2,
  Maximize2,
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
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatTime } from '../data/catalog';
import { buildOfficialServiceLinks } from '../lib/itunesApi';
import type { ExternalPlaybackStatus, RepeatMode, Track } from '../types/music';
import { Artwork } from './Artwork';
import { CanvasVisualizer, type VisualizerMode } from './CanvasVisualizer';
import { EqualizerBars } from './EqualizerBars';
import type { NowPlayingTab } from './PlayerBar';
import { SyncedLyricsView } from './SyncedLyricsView';

interface NowPlayingSheetProps {
  open: boolean;
  initialTab: NowPlayingTab;
  track: Track | null;
  queue: Track[];
  isPlaying: boolean;
  externalStatus?: ExternalPlaybackStatus;
  currentTime: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isFavourite: boolean;
  onClose: () => void;
  onTabChange: (tab: NowPlayingTab) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onReplay?: () => void;
  onVolumeChange: (next: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavourite: () => void;
  onAddToPlaylist: (trackId: string) => void;
  onPlayQueueTrack: (track: Track) => void;
  onMoveQueueItem?: (index: number, direction: 'up' | 'down') => void;
  onRemoveQueueItem?: (index: number) => void;
  onClearUpcomingQueue?: () => void;
  onAttachLocalFile?: (track: Track) => void;
}

export const NowPlayingSheet: React.FC<NowPlayingSheetProps> = ({
  open,
  initialTab,
  track,
  queue,
  isPlaying,
  externalStatus = 'idle',
  currentTime,
  volume,
  muted,
  shuffle,
  repeatMode,
  isFavourite,
  onClose,
  onTabChange,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onReplay,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavourite,
  onAddToPlaylist,
  onPlayQueueTrack,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearUpcomingQueue,
  onAttachLocalFile,
}) => {
  const [vizMode, setVizMode] = useState<VisualizerMode>('bars');
  const [browserFullscreen, setBrowserFullscreen] = useState(false);

  useEffect(() => {
    const syncFs = () => setBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const handleToggleBrowserFullscreen = () => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } catch {
      // Ignore in sandboxed iframes that disallow document fullscreen
    }
  };

  if (!open || !track) return null;

  const isLive = Boolean(track.isLiveStream);
  const duration = track.durationSec;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const officialLinks = track.isExternal ? buildOfficialServiceLinks(track) : null;
  const handleReplay = () => {
    if (isLive) return;
    if (onReplay) {
      onReplay();
    } else {
      onSeek(0);
    }
  };
  const handleSkipBy = (deltaSec: number) => {
    if (isLive) return;
    const maxSec = duration > 0 ? duration : currentTime + Math.max(0, deltaSec);
    onSeek(Math.max(0, Math.min(maxSec, currentTime + deltaSec)));
  };
  const playbackTypeLabel = track.isLiveStream
    ? isPlaying
      ? 'Live Tamil FM Radio · Screen-off ready'
      : 'Live Tamil FM Radio · Paused'
    : track.isExternal
      ? externalStatus === 'loading'
        ? 'Loading official audio stream...'
        : externalStatus === 'playing'
          ? track.youtubeVerifiedOfficial
            ? `Verified · ${track.youtubeChannel || 'Official Channel'}`
            : '30-second preview · IKtunes'
          : externalStatus === 'unavailable'
            ? 'In-app stream unavailable — open an official music service or attach your MP3'
            : track.youtubeVerifiedOfficial
              ? `Verified · ${track.youtubeChannel || 'Official Channel'} · Paused`
              : '30-second preview · Paused'
      : track.isLocal
        ? 'Full-length local file · Background & screen-off ready'
        : 'Full-length track · IKtunes Original';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#040812] ik-fullscreen-in"
    >
      {/* Ambient dynamic radial background tied to active album */}
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-700"
        style={{
          background: `radial-gradient(circle at 22% 18%, ${track.accentHex}38 0%, rgba(9,20,46,0.92) 45%, #040812 85%)`,
        }}
      />
      <div
        className={`pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full opacity-20 blur-3xl ${
          isPlaying ? 'ik-ambient-breathe' : ''
        }`}
        style={{ backgroundColor: track.accentHex }}
      />

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-8 pt-4 pb-3 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Now Playing"
          className="inline-flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ChevronDown className="h-5 w-5" />
          <span className="hidden sm:inline">Back</span>
        </button>

        {/* Segmented panel selector */}
        <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1">
          {(
            [
              { id: 'lyrics', label: 'Lyrics' },
              { id: 'visualizer', label: 'Visualizer' },
              { id: 'queue', label: 'Up Next' },
            ] as { id: NowPlayingTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`rounded-lg px-3 sm:px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                initialTab === tab.id
                  ? 'bg-violet-500/85 text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleBrowserFullscreen}
            aria-label={browserFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
            title={browserFullscreen ? 'Exit browser fullscreen' : 'Fullscreen window'}
            className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            {browserFullscreen ? (
              <Minimize2 className="h-4.5 w-4.5" />
            ) : (
              <Maximize2 className="h-4.5 w-4.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onAddToPlaylist(track.id)}
            aria-label="Add current track to playlist"
            title="Add to playlist"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <ListPlus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="relative z-10 flex-1 min-h-0 overflow-hidden px-5 sm:px-8 lg:px-12 py-5">
        <div className="mx-auto grid h-full max-w-6xl grid-cols-1 lg:grid-cols-[minmax(320px,420px)_1fr] gap-8 lg:gap-12 items-stretch">
          {/* Left column: Artwork + Live Canvas Visualizer + Controls */}
          <div
            className={`${
              initialTab === 'visualizer' ? 'flex' : 'hidden lg:flex'
            } flex-col justify-between min-h-0 gap-5`}
          >
            <div className="flex flex-col items-center lg:items-start gap-5 min-h-0">
              <div className="relative w-full max-w-[290px] sm:max-w-[330px] lg:max-w-full aspect-square rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.08]">
                <Artwork
                  src={track.coverUrl}
                  alt={track.albumTitle}
                  accentHex={track.accentHex}
                  lookupTitle={track.title}
                  lookupContext={track.movie || track.artist || track.albumTitle}
                  youtubeVideoId={track.youtubeVideoId}
                  loading="eager"
                  className="h-full w-full"
                  imgClassName={`transition-transform duration-700 ${
                    isPlaying ? 'scale-[1.03]' : 'scale-100'
                  }`}
                />
                {/* Soft bottom scrim with compact live audio bar overlay */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#040812]/90 via-[#040812]/35 to-transparent" />
                <div className="absolute inset-x-4 bottom-3">
                  <CanvasVisualizer
                    isPlaying={isPlaying}
                    accentHex={track.accentHex}
                    mode={vizMode}
                    compact
                    className="h-14 lg:h-11 w-full"
                  />
                </div>
              </div>

              {/* Mobile Visualizer mode switcher */}
              <div className="flex lg:hidden items-center gap-1 rounded-lg bg-white/[0.06] p-1">
                <button
                  type="button"
                  onClick={() => setVizMode('bars')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    vizMode === 'bars'
                      ? 'bg-violet-500/85 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  Spectrum
                </button>
                <button
                  type="button"
                  onClick={() => setVizMode('wave')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    vizMode === 'wave'
                      ? 'bg-violet-500/85 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  Waveform
                </button>
              </div>

              <div className="w-full flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display truncate text-2xl font-bold tracking-tight text-white">
                    {track.title}
                  </h2>
                  <p className="mt-0.5 truncate text-sm text-white/60">
                    {track.movie ? `${track.movie} · ` : ''}
                    {track.singer || track.artist}
                    {track.composer ? ` · ${track.composer}` : ''}
                  </p>
                  <p
                    className={`mt-1 text-xs ${
                      track.isExternal && externalStatus === 'unavailable'
                        ? 'text-amber-300/90'
                        : 'text-violet-200/80'
                    }`}
                  >
                    {playbackTypeLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleFavourite}
                  aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isFavourite
                      ? 'text-violet-300 bg-violet-500/15'
                      : 'text-white/55 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <Heart className={`h-5 w-5 ${isFavourite ? 'fill-current' : ''}`} />
                </button>
              </div>

              {officialLinks && (
                <div className="w-full flex flex-wrap items-center gap-2">
                  {onAttachLocalFile && (
                    <button
                      type="button"
                      onClick={() => onAttachLocalFile(track)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 transition-colors whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Play Your Full MP3</span>
                    </button>
                  )}
                  <a
                    href={officialLinks.appleMusic}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/90 hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                  >
                    <span>Apple Music</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={officialLinks.spotify}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                  >
                    <span>Spotify</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={officialLinks.youtubeMusic}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                  >
                    <span>YouTube Music</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Scrubber & transport */}
            <div className="flex flex-col gap-3">
              <div>
                {isLive ? (
                  <div className="flex items-center gap-2.5 h-6">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.15]">
                      <div
                        className={`h-full w-full rounded-full bg-gradient-to-r from-rose-500 via-violet-400 to-rose-400 ${
                          isPlaying ? 'animate-pulse' : 'opacity-40'
                        }`}
                      />
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200 shrink-0">
                      <span className={`h-1.5 w-1.5 rounded-full bg-rose-400 ${isPlaying ? 'animate-pulse' : ''}`} />
                      LIVE
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="group/slider relative flex h-6 items-center">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.15]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-400 to-purple-200 transition-[width] duration-100 ease-linear"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={duration || 1}
                        step={0.1}
                        value={Math.min(currentTime, duration || 1)}
                        onChange={(e) => onSeek(Number(e.target.value))}
                        aria-label="Song progress"
                        className="ik-range absolute inset-0 h-full w-full"
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-white/48 tabular-nums">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Toggle shuffle"
                  title="Shuffle"
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                    shuffle ? 'text-violet-300 bg-violet-500/15' : 'text-white/55 hover:text-white'
                  }`}
                >
                  <Shuffle className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  title="Previous"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white/85 hover:text-white"
                >
                  <SkipBack className="h-5.5 w-5.5 fill-current" />
                </button>
                {!isLive && (
                  <button
                    type="button"
                    onClick={() => handleSkipBy(-10)}
                    aria-label="Skip back 10 seconds"
                    title="Back 10 seconds"
                    className="relative flex h-10 w-10 items-center justify-center rounded-xl text-white/70 hover:text-white"
                  >
                    <RotateCcw className="h-5 w-5" />
                    <span className="pointer-events-none absolute text-[8px] font-bold leading-none mt-[1px]">
                      10
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause' : 'Play'}
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-[#040812] shadow-[0_10px_30px_rgba(59,130,246,0.42)] transition-all duration-200 hover:scale-105 hover:shadow-[0_12px_36px_rgba(96,165,250,0.52)] active:scale-95"
                >
                  {track.isExternal && externalStatus === 'loading' ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-6 w-6 fill-current" />
                  ) : (
                    <Play className="h-6 w-6 fill-current ml-0.5" />
                  )}
                </button>
                {!isLive && (
                  <button
                    type="button"
                    onClick={() => handleSkipBy(10)}
                    aria-label="Skip forward 10 seconds"
                    title="Forward 10 seconds"
                    className="relative flex h-10 w-10 items-center justify-center rounded-xl text-white/70 hover:text-white"
                  >
                    <RotateCw className="h-5 w-5" />
                    <span className="pointer-events-none absolute text-[8px] font-bold leading-none mt-[1px]">
                      10
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  title="Next"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white/85 hover:text-white"
                >
                  <SkipForward className="h-5.5 w-5.5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Repeat mode: ${repeatMode}`}
                  title={`Repeat: ${repeatMode}`}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                    repeatMode !== 'off'
                      ? 'text-violet-300 bg-violet-500/15'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="h-4.5 w-4.5" />
                  ) : (
                    <Repeat className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>

              {!isLive && (
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleReplay}
                    aria-label="Replay from start"
                    title="Replay from start"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/75 hover:bg-white/[0.1] hover:text-white transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Replay from start</span>
                  </button>
                </div>
              )}

              {/* Volume row */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-white/60 hover:text-white"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <div className="group/slider relative flex h-5 flex-1 items-center">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.15]">
                    <div
                      className="h-full rounded-full bg-white/80"
                      style={{ width: `${muted ? 0 : Math.round(volume * 100)}%` }}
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
              </div>
            </div>
          </div>

          {/* Right column: Lyrics, Full Canvas Visualizer, or Up Next Queue */}
          <div
            className={`${
              initialTab === 'visualizer' ? 'hidden lg:flex' : 'flex'
            } flex-col min-h-0 h-full`}
          >
            {initialTab === 'lyrics' && (
              <SyncedLyricsView
                track={track}
                currentTime={currentTime}
                duration={duration}
                onSeek={onSeek}
                className="flex-1 min-h-0"
              />
            )}

            {initialTab === 'visualizer' && (
              <div className="flex flex-1 flex-col justify-center gap-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-white">
                      Audio Visualizer
                    </h3>
                    <p className="text-xs text-white/50">
                      {track.genre} · {isPlaying ? 'Live motion active' : 'Paused'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1">
                    {(
                      [
                        { id: 'bars', label: 'Spectrum' },
                        { id: 'wave', label: 'Wave' },
                        { id: 'pulse', label: 'Pulse' },
                      ] as { id: VisualizerMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setVizMode(m.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                          vizMode === m.id
                            ? 'bg-violet-500/85 text-white'
                            : 'text-white/58 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-6 sm:p-8 backdrop-blur-md">
                  <CanvasVisualizer
                    isPlaying={isPlaying}
                    accentHex={track.accentHex}
                    mode={vizMode}
                    currentTime={currentTime}
                    seedKey={track.id}
                    volume={muted ? 0 : volume}
                    className="h-56 sm:h-72 w-full"
                  />
                </div>

                <p className="text-xs text-white/45">{track.title} · {track.artist}</p>
              </div>
            )}

            {initialTab === 'queue' && (
              <div className="flex flex-1 flex-col min-h-0">
                <div className="flex items-end justify-between gap-3 pb-3 border-b border-white/[0.07]">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      Up Next
                    </h3>
                    <p className="text-xs text-white/48 tabular-nums">
                      {queue.length} {queue.length === 1 ? 'track' : 'tracks'} in queue
                    </p>
                  </div>
                  {onClearUpcomingQueue && queue.length > 1 && (
                    <button
                      type="button"
                      onClick={onClearUpcomingQueue}
                      className="text-xs font-medium text-white/55 hover:text-violet-200 transition-colors whitespace-nowrap"
                    >
                      Clear upcoming
                    </button>
                  )}
                </div>
                <div className="ik-scroll flex-1 overflow-y-auto py-2 space-y-0.5">
                  {queue.map((qTrack, idx) => {
                    const active = qTrack.id === track.id;
                    const modeLabel = qTrack.isExternal
                      ? qTrack.youtubeVideoId
                        ? 'Full song'
                        : 'IKtunes'
                      : qTrack.isLocal
                        ? 'Full local'
                        : 'Full track';
                    return (
                      <div
                        key={`${qTrack.id}-${idx}`}
                        className={`group w-full flex items-center gap-2 rounded-xl px-2.5 py-2 transition-colors ${
                          active ? 'bg-violet-500/18' : 'hover:bg-white/[0.05]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onPlayQueueTrack(qTrack)}
                          className="flex flex-1 min-w-0 items-center gap-3 text-left"
                        >
                          <span className="flex w-6 shrink-0 items-center justify-center">
                            {active ? (
                              <EqualizerBars isPlaying={isPlaying} />
                            ) : (
                              <span className="tabular-nums text-xs text-white/40">
                                {idx + 1}
                              </span>
                            )}
                          </span>
                          <Artwork
                            src={qTrack.coverUrl}
                            alt={qTrack.albumTitle}
                            accentHex={qTrack.accentHex}
                            lookupTitle={qTrack.title}
                            lookupContext={qTrack.movie || qTrack.artist || qTrack.albumTitle}
                            youtubeVideoId={qTrack.youtubeVideoId}
                            className="h-10 w-10 shrink-0 rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-sm font-medium ${
                                active ? 'text-violet-200' : 'text-white'
                              }`}
                            >
                              {qTrack.title}
                            </p>
                            <p className="truncate text-xs text-white/50">
                              {qTrack.artist}
                              <span aria-hidden="true"> · </span>
                              <span className={qTrack.isExternal ? 'text-amber-300/80' : 'text-white/42'}>
                                {modeLabel}
                              </span>
                            </p>
                          </div>
                        </button>

                        <span className="hidden sm:inline tabular-nums text-xs text-white/42 shrink-0 pr-1">
                          {formatTime(qTrack.durationSec)}
                        </span>

                        {(onMoveQueueItem || onRemoveQueueItem) && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            {onMoveQueueItem && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => onMoveQueueItem(idx, 'up')}
                                  aria-label={`Move ${qTrack.title} up`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === queue.length - 1}
                                  onClick={() => onMoveQueueItem(idx, 'down')}
                                  aria-label={`Move ${qTrack.title} down`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            {onRemoveQueueItem && !active && (
                              <button
                                type="button"
                                onClick={() => onRemoveQueueItem(idx)}
                                aria-label={`Remove ${qTrack.title} from queue`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-white/35 hover:bg-red-500/15 hover:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile compact footer transport when viewing Lyrics or Queue tab */}
      {initialTab !== 'visualizer' && (
        <div className="relative z-10 lg:hidden border-t border-white/[0.08] bg-[#060d1c]/92 px-4 pt-3 pb-4 pb-safe backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{track.title}</p>
              <p className="truncate text-xs text-white/52 tabular-nums">
                {isLive ? 'LIVE' : `${formatTime(currentTime)} / ${formatTime(duration)}`}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isLive && (
                <button
                  type="button"
                  onClick={handleReplay}
                  aria-label="Replay from start"
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-white/65 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-white/80"
              >
                <SkipBack className="h-5 w-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#040812] transition-transform hover:scale-105 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-white/80"
              >
                <SkipForward className="h-5 w-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Repeat mode: ${repeatMode}`}
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  repeatMode !== 'off' ? 'text-violet-300 bg-violet-500/15' : 'text-white/60'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-4 w-4" />
                ) : (
                  <Repeat className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
