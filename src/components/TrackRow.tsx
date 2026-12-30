import React from 'react';
import { Heart, ListPlus, Pause, Play, Trash2 } from 'lucide-react';
import { formatTime } from '../data/catalog';
import type { Track } from '../types/music';
import { Artwork } from './Artwork';
import { EqualizerBars } from './EqualizerBars';

interface TrackRowProps {
  track: Track;
  index: number;
  isActive: boolean;
  isPlaying: boolean;
  isFavourite: boolean;
  showAlbum?: boolean;
  onPlay: () => void;
  onToggleFavourite: () => void;
  onAddToPlaylist: () => void;
  onRemoveFromPlaylist?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  isActive,
  isPlaying,
  isFavourite,
  showAlbum = true,
  onPlay,
  onToggleFavourite,
  onAddToPlaylist,
  onRemoveFromPlaylist,
}) => {
  return (
    <div
      className={`group flex items-center gap-3 sm:gap-4 rounded-xl px-2.5 sm:px-3.5 py-2.5 transition-colors border-b border-white/[0.04] last:border-b-0 ${
        isActive
          ? 'bg-violet-500/[0.12] hover:bg-violet-500/[0.16]'
          : 'hover:bg-white/[0.05]'
      }`}
    >
      {/* Index / Play button */}
      <button
        type="button"
        onClick={onPlay}
        aria-label={
          isActive && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`
        }
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/55 transition-colors hover:text-white focus-visible:outline-2"
      >
        {isActive ? (
          <>
            <span className="group-hover:hidden flex items-center justify-center">
              <EqualizerBars isPlaying={isPlaying} barClassName="bg-violet-300" />
            </span>
            <span className="hidden group-hover:flex items-center justify-center text-white">
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </span>
          </>
        ) : (
          <>
            <span className="tabular-nums text-xs text-white/42 group-hover:hidden">
              {index + 1}
            </span>
            <span className="hidden group-hover:flex items-center justify-center text-white">
              <Play className="h-4 w-4 fill-current ml-0.5" />
            </span>
          </>
        )}
      </button>

      {/* Main clickable info area */}
      <button
        type="button"
        onClick={onPlay}
        className="flex flex-1 min-w-0 items-center gap-3 text-left focus-visible:outline-2 rounded-lg"
      >
        <Artwork
          src={track.coverUrl}
          alt={track.albumTitle}
          lookupTitle={track.title}
          lookupContext={track.movie || track.composer || track.artist}
          youtubeVideoId={track.youtubeVideoId}
          accentHex={track.accentHex}
          className="h-11 w-11 shrink-0 rounded-lg"
        />
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-medium ${
              isActive ? 'text-violet-200' : 'text-white'
            }`}
          >
            {track.title}
            {track.subtitle && (
              <span className="ml-2 text-xs font-normal text-violet-200/65">
                {track.subtitle}
              </span>
            )}
          </p>
          <p className="truncate text-xs text-white/50">
            {track.artist}
            {track.raga ? ` · ${track.raga}` : ''}
            {track.isLocal
              ? ' · Full local file'
              : track.isExternal
                ? track.youtubeVideoId
                  ? ' · Full song'
                  : ' · Play on IKtunes'
                : ' · Full track'}
            <span className="sm:hidden"> · {track.albumTitle}</span>
          </p>
        </div>
      </button>

      {/* Album column on larger viewports */}
      {showAlbum && (
        <div className="hidden lg:block w-44 shrink-0 truncate text-xs text-white/46">
          {track.albumTitle}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleFavourite}
          aria-label={
            isFavourite
              ? `Remove ${track.title} from favourites`
              : `Add ${track.title} to favourites`
          }
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            isFavourite
              ? 'text-violet-300 hover:bg-violet-500/15'
              : 'text-white/35 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onAddToPlaylist}
          aria-label={`Add ${track.title} to playlist`}
          title="Add to playlist"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-white/40 sm:opacity-0 sm:group-hover:opacity-100 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ListPlus className="h-4 w-4" />
        </button>

        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={onRemoveFromPlaylist}
            aria-label={`Remove ${track.title} from playlist`}
            title="Remove from playlist"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-white/40 sm:opacity-0 sm:group-hover:opacity-100 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}

        <span className="tabular-nums hidden sm:inline-block w-11 text-right text-xs text-white/45">
          {formatTime(track.durationSec)}
        </span>
      </div>
    </div>
  );
};
