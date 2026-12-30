import React from 'react';
import {
  Activity,
  ExternalLink,
  Heart,
  ListMusic,
  Loader2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatTime } from '../data/catalog';
import { buildOfficialServiceLinks } from '../lib/itunesApi';
import type { ExternalPlaybackStatus, RepeatMode, Track } from '../types/music';
import { Artwork } from './Artwork';

export type NowPlayingTab = 'lyrics' | 'visualizer' | 'queue';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  externalStatus?: ExternalPlaybackStatus;
  currentTime: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isFavourite: boolean;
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
  onOpenNowPlaying: (tab?: NowPlayingTab) => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  track,
  isPlaying,
  externalStatus = 'idle',
  currentTime,
  volume,
  muted,
  shuffle,
  repeatMode,
  isFavourite,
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
  onOpenNowPlaying,
}) => {
  const duration = track?.durationSec ?? 0;
  const handleReplay = () => {
    if (onReplay) {
      onReplay();
    } else {
      onSeek(0);
    }
  };
  const handleSkipBy = (deltaSec: number) => {
    const maxSec = duration > 0 ? duration : currentTime + Math.max(0, deltaSec);
    onSeek(Math.max(0, Math.min(maxSec, currentTime + deltaSec)));
  };
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const displayVolPct = muted ? 0 : Math.round(volume * 100);
  const officialLinks = track?.isExternal
    ? buildOfficialServiceLinks(track)
    : null;
  const isLive = Boolean(track?.isLiveStream);
  const statusText = track?.isLiveStream
    ? externalStatus === 'loading'
      ? 'Connecting live radio...'
      : externalStatus === 'playing'
        ? 'Live Tamil FM'
        : externalStatus === 'unavailable'
          ? 'Station offline · Try another'
          : 'Live Tamil FM · Paused'
    : track?.isExternal
      ? externalStatus === 'loading'
        ? 'Starting song…'
        : externalStatus === 'playing'
          ? 'Full song · IKtunes'
          : externalStatus === 'unavailable'
            ? 'Tap play to resume'
            : 'Full song · Paused'
      : track?.isLocal
        ? `Full-length local file · ${track.artist}`
        : track
          ? `Full-length track · ${track.artist}`
          : null;

  if (!track) {
    return (
      <footer className="hidden md:flex h-[76px] shrink-0 items-center justify-center border-t border-white/[0.06] ik-glass-strong px-6 text-xs text-white/40">
        Select any track to start listening on IKtunes
      </footer>
    );
  }

  return (
    <footer className="ik-player-in shrink-0 border-t border-white/[0.08] ik-glass-strong select-none">
      {/* MOBILE COMPACT MINI-PLAYER */}
      <div className="md:hidden relative px-3 pt-2 pb-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenNowPlaying('lyrics')}
            className="flex flex-1 min-w-0 items-center gap-3 text-left min-h-[44px]"
          >
            <Artwork
              src={track.coverUrl}
              alt={track.albumTitle}
              accentHex={track.accentHex}
              lookupTitle={track.title}
              lookupContext={track.movie || track.artist || track.albumTitle}
              youtubeVideoId={track.youtubeVideoId}
              className="h-10 w-10 shrink-0 rounded-lg"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">
                {track.title}
              </p>
              <p
                className={`truncate text-[11px] ${
                  externalStatus === 'unavailable' && track.isExternal
                    ? 'text-amber-300/90'
                    : 'text-white/55'
                }`}
              >
                {statusText ?? track.artist}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleFavourite}
              aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              className={`flex h-9 w-8 items-center justify-center rounded-xl transition-colors ${
                isFavourite ? 'text-violet-300' : 'text-white/50'
              }`}
            >
              <Heart className={`h-[17px] w-[17px] ${isFavourite ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              className="hidden min-[420px]:flex h-9 w-8 items-center justify-center text-white/70 active:text-white"
            >
              <SkipBack className="h-[17px] w-[17px] fill-current" />
            </button>

            {!isLive && (
              <button
                type="button"
                onClick={handleReplay}
                aria-label="Replay from start"
                title="Replay from start"
                className="flex h-9 w-8 items-center justify-center text-white/65 active:text-white"
              >
                <RotateCcw className="h-[16px] w-[16px]" />
              </button>
            )}

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="mx-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#040812] shadow-md active:scale-95 transition-transform"
            >
              {track.isExternal && externalStatus === 'loading' ? (
                <Loader2 className="h-[17px] w-[17px] animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-[17px] w-[17px] fill-current" />
              ) : (
                <Play className="h-[17px] w-[17px] fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              className="flex h-9 w-8 items-center justify-center text-white/70 active:text-white"
            >
              <SkipForward className="h-[17px] w-[17px] fill-current" />
            </button>
          </div>
        </div>

        {/* Hairline bottom progress bar on mobile mini-player */}
        <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.12]">
          <div
            className="h-full bg-gradient-to-r from-violet-500 to-purple-300 transition-[width] duration-150 ease-linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* DESKTOP & TABLET FULL BOTTOM PLAYER */}
      <div className="hidden md:grid grid-cols-[minmax(200px,1fr)_minmax(300px,1.4fr)_minmax(200px,1fr)] items-center gap-4 h-[84px] px-5 lg:px-6">
        {/* Left: Active track */}
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => onOpenNowPlaying('lyrics')}
            className="group relative shrink-0 rounded-xl focus-visible:outline-2"
            title="Expand Now Playing"
          >
            <Artwork
              src={track.coverUrl}
              alt={track.albumTitle}
              accentHex={track.accentHex}
              lookupTitle={track.title}
              lookupContext={track.movie || track.artist || track.albumTitle}
              youtubeVideoId={track.youtubeVideoId}
              className="h-13 w-13 rounded-xl shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
            />
          </button>

          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenNowPlaying('lyrics')}
              className="block max-w-full truncate text-left text-sm font-semibold text-white hover:text-violet-200 transition-colors"
            >
              {track.title}
            </button>
            <p
              className={`truncate text-xs ${
                externalStatus === 'unavailable' && track.isExternal
                  ? 'text-amber-300/90'
                  : 'text-white/52'
              }`}
            >
              {statusText ?? track.artist}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleFavourite}
            aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              isFavourite
                ? 'text-violet-300 hover:bg-violet-500/15'
                : 'text-white/45 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Center: Transport + Progress bar */}
        <div className="flex flex-col items-center gap-1.5 w-full max-w-xl mx-auto">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-2.5">
            <div className="flex items-center justify-end gap-1.5 lg:gap-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Toggle shuffle"
                title="Shuffle"
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  shuffle
                    ? 'text-violet-300 bg-violet-500/15'
                    : 'text-white/48 hover:text-white'
                }`}
              >
                <Shuffle className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous track"
                title="Previous"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:text-white"
              >
                <SkipBack className="h-[18px] w-[18px] fill-current" />
              </button>

              {!isLive && (
                <button
                  type="button"
                  onClick={() => handleSkipBy(-10)}
                  aria-label="Skip back 10 seconds"
                  title="Back 10 seconds"
                  className="relative hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-white/62 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span className="pointer-events-none absolute text-[7px] font-bold leading-none mt-[1px]">
                    10
                  </span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#040812] shadow-[0_6px_22px_rgba(59,130,246,0.34)] transition-all duration-200 hover:scale-105 hover:shadow-[0_8px_26px_rgba(96,165,250,0.45)] active:scale-95"
            >
              {track.isExternal && externalStatus === 'loading' ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-[18px] w-[18px] fill-current" />
              ) : (
                <Play className="h-[18px] w-[18px] fill-current ml-0.5" />
              )}
            </button>

            <div className="flex items-center justify-start gap-1.5 lg:gap-2">
              {!isLive && (
                <button
                  type="button"
                  onClick={() => handleSkipBy(10)}
                  aria-label="Skip forward 10 seconds"
                  title="Forward 10 seconds"
                  className="relative hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-white/62 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <RotateCw className="h-4 w-4" />
                  <span className="pointer-events-none absolute text-[7px] font-bold leading-none mt-[1px]">
                    10
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onNext}
                aria-label="Next track"
                title="Next"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:text-white"
              >
                <SkipForward className="h-[18px] w-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Repeat mode: ${repeatMode}`}
                title={`Repeat / Loop: ${repeatMode}`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  repeatMode !== 'off'
                    ? 'text-violet-300 bg-violet-500/15'
                    : 'text-white/48 hover:text-white'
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

          <div className="flex w-full items-center gap-2.5">
            <span className="tabular-nums w-9 text-right text-[11px] text-white/45">
              {formatTime(currentTime)}
            </span>

            {isLive ? (
              <div className="flex flex-1 items-center gap-2 h-5">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.14]">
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
                <div className="group/slider relative flex h-5 flex-1 items-center">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.14]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 via-violet-400 to-purple-200 transition-[width] duration-100 ease-linear"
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
                    className="ik-range ik-range-reveal absolute inset-0 h-full w-full"
                  />
                </div>

                <span className="tabular-nums w-9 text-[11px] text-white/45">
                  {formatTime(duration)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: External open link, Lyrics, Visualizer, Queue, Volume */}
        <div className="flex items-center justify-end gap-1.5 lg:gap-2">
          {officialLinks && !isLive && (
            <a
              href={officialLinks.appleMusic}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in Apple Music"
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1.5 text-[11px] font-medium text-violet-100 hover:bg-violet-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {!isLive && (
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay from start"
              title="Replay from start"
              className="hidden lg:flex h-9 w-9 items-center justify-center rounded-lg text-white/58 transition-colors hover:bg-white/[0.08] hover:text-violet-200"
            >
              <RotateCcw className="h-[16px] w-[16px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenNowPlaying('lyrics')}
            aria-label="Open synchronized lyrics"
            title="Synced Lyrics"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-white/58 transition-colors hover:bg-white/[0.08] hover:text-violet-200"
          >
            <Mic2 className="h-[17px] w-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => onOpenNowPlaying('visualizer')}
            aria-label="Open audio visualizer"
            title="Audio Visualizer"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-white/58 transition-colors hover:bg-white/[0.08] hover:text-violet-200"
          >
            <Activity className="h-[17px] w-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => onOpenNowPlaying('queue')}
            aria-label="Open Up Next queue"
            title="Up Next Queue"
            className="hidden lg:flex h-9 w-9 items-center justify-center rounded-lg text-white/58 transition-colors hover:bg-white/[0.08] hover:text-violet-200"
          >
            <ListMusic className="h-[17px] w-[17px]" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-white/58 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-[17px] w-[17px]" />
            ) : (
              <Volume2 className="h-[17px] w-[17px]" />
            )}
          </button>

          <div className="group/slider relative flex h-5 w-20 lg:w-24 items-center">
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.15]">
              <div
                className="h-full rounded-full bg-white/85 group-hover/slider:bg-violet-300 transition-colors"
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
        </div>
      </div>
    </footer>
  );
};
