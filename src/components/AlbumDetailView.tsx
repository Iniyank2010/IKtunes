import React from 'react';
import { ArrowLeft, ListPlus, Pause, Play, Shuffle } from 'lucide-react';
import { formatTime } from '../data/catalog';
import type { Album, Track } from '../types/music';
import { Artwork } from './Artwork';
import { TrackRow } from './TrackRow';

interface AlbumDetailViewProps {
  album: Album;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: string[];
  onBack: () => void;
  onPlayAlbum: (startIndex?: number, shuffle?: boolean) => void;
  onPlayTrack: (track: Track, contextTracks: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onSaveAlbumAsPlaylist: () => void;
}

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({
  album,
  tracks,
  currentTrackId,
  isPlaying,
  favouriteIds,
  onBack,
  onPlayAlbum,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
  onSaveAlbumAsPlaylist,
}) => {
  const totalSec = tracks.reduce((acc, t) => acc + t.durationSec, 0);
  const albumActive = tracks.some((t) => t.id === currentTrackId);

  return (
    <div className="ik-animate-in">
      <div
        className="relative px-4 sm:px-6 lg:px-8 pt-4 pb-8"
        style={{
          background: `linear-gradient(180deg, ${album.accentHex}2e 0%, rgba(15,10,25,0.45) 68%, transparent 100%)`,
        }}
      >
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-medium text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6">
          <Artwork
            src={album.coverUrl}
            alt={album.title}
            accentHex={album.accentHex}
            loading="eager"
            className="h-44 w-44 sm:h-48 sm:w-48 lg:h-52 lg:w-52 shrink-0 rounded-2xl shadow-[0_22px_54px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.08]"
          />

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-violet-200/80">
              Album · {album.genre}
            </p>
            <h1 className="font-display mt-1.5 text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
              {album.title}
            </h1>
            {album.subtitle && (
              <p className="mt-1 text-base font-medium text-violet-200/80">
                {album.subtitle}
              </p>
            )}
            <p className="mt-2.5 max-w-xl text-sm text-white/62 leading-relaxed">
              {album.description}
            </p>
            <p className="mt-3 text-xs text-white/50 tabular-nums">
              {album.artist} · {album.year} · {tracks.length} tracks ·{' '}
              {formatTime(totalSec)}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onPlayAlbum(0, false)}
                className="inline-flex items-center gap-2.5 rounded-full bg-violet-500 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(59,130,246,0.42)] transition-all duration-200 hover:bg-violet-400 hover:scale-[1.02] active:scale-[0.98]"
              >
                {albumActive && isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Play Album
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onPlayAlbum(0, true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.1]"
              >
                <Shuffle className="h-4 w-4" />
                Shuffle
              </button>

              <button
                type="button"
                onClick={onSaveAlbumAsPlaylist}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.1] hover:text-white"
              >
                <ListPlus className="h-4 w-4" />
                Save as Playlist
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-10">
        <div className="mb-2 hidden sm:flex items-center justify-between px-3.5 py-2 text-xs text-white/38 border-b border-white/[0.06]">
          <span>Track</span>
          <span>Duration</span>
        </div>
        <div>
          {tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              isActive={currentTrackId === track.id}
              isPlaying={isPlaying}
              isFavourite={favouriteIds.includes(track.id)}
              showAlbum={false}
              onPlay={() => onPlayTrack(track, tracks)}
              onToggleFavourite={() => onToggleFavourite(track.id)}
              onAddToPlaylist={() => onAddToPlaylist(track.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
