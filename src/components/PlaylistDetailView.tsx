import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  ListMusic,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatTime } from '../data/catalog';
import type { Playlist, Track, TrackLanguage } from '../types/music';
import { Artwork } from './Artwork';
import { TrackRow } from './TrackRow';

interface PlaylistDetailViewProps {
  playlist: Playlist;
  tracks: Track[];
  allCatalogTracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: string[];
  onBack: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPlayAll: (shuffle?: boolean) => void;
  onPlayTrack: (track: Track, contextTracks: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onQuickAddTrack: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, direction: 'up' | 'down') => void;
  onUploadToPlaylist?: () => void;
}

export const PlaylistDetailView: React.FC<PlaylistDetailViewProps> = ({
  playlist,
  tracks,
  allCatalogTracks,
  currentTrackId,
  isPlaying,
  favouriteIds,
  onBack,
  onEdit,
  onDuplicate,
  onDelete,
  onPlayAll,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
  onQuickAddTrack,
  onRemoveTrack,
  onMoveTrack,
  onUploadToPlaylist,
}) => {
  const [addQuery, setAddQuery] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [addLang, setAddLang] = useState<'All' | TrackLanguage>('All');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const totalSec = tracks.reduce((acc, t) => acc + t.durationSec, 0);
  const playlistActive = tracks.some((t) => t.id === currentTrackId);

  const visibleTracks = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.subtitle?.toLowerCase().includes(q) ?? false) ||
        t.artist.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q)
    );
  }, [tracks, filterQuery]);

  const suggestions = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return allCatalogTracks
      .filter((t) => {
        if (playlist.trackIds.includes(t.id)) return false;
        if (addLang !== 'All' && t.language !== addLang) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.subtitle?.toLowerCase().includes(q) ?? false) ||
          t.artist.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.language.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [allCatalogTracks, addQuery, addLang, playlist.trackIds]);

  const mosaicCovers = tracks
    .map((t) => t.coverUrl)
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div className="ik-animate-in">
      <div
        className="relative px-4 sm:px-6 lg:px-8 pt-4 pb-8"
        style={{
          background: `linear-gradient(180deg, ${playlist.accentHex}30 0%, rgba(15,10,25,0.45) 70%, transparent 100%)`,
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
          <div
            className="h-44 w-44 sm:h-48 sm:w-48 shrink-0 overflow-hidden rounded-2xl shadow-[0_22px_54px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.08]"
            style={{
              background: `linear-gradient(135deg, ${playlist.accentHex}88, #0b1c3d 70%, #040812 100%)`,
            }}
          >
            {mosaicCovers.length >= 4 ? (
              <div className="grid h-full w-full grid-cols-2 grid-rows-2">
                {mosaicCovers.map((src, i) => (
                  <Artwork
                    key={`${playlist.id}-cov-${i}`}
                    src={src}
                    alt=""
                    accentHex={playlist.accentHex}
                    className="h-full w-full"
                  />
                ))}
              </div>
            ) : mosaicCovers.length > 0 ? (
              <Artwork
                src={mosaicCovers[0]}
                alt={playlist.name}
                accentHex={playlist.accentHex}
                className="h-full w-full"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-white/75">
                <ListMusic className="h-14 w-14" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-violet-200/80">Playlist</p>
            <h1 className="font-display mt-1.5 text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {playlist.name}
            </h1>
            {playlist.description && (
              <p className="mt-2 max-w-xl text-sm text-white/62 leading-relaxed">
                {playlist.description}
              </p>
            )}
            <p className="mt-3 text-xs text-white/50 tabular-nums">
              {tracks.length} {tracks.length === 1 ? 'song' : 'songs'} ·{' '}
              {formatTime(totalSec)}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => onPlayAll(false)}
                className="inline-flex items-center gap-2 rounded-full bg-violet-500 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(59,130,246,0.42)] transition-all duration-200 hover:bg-violet-400 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40"
              >
                {playlistActive && isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => onPlayAll(true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-4 py-2.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.1] disabled:opacity-40"
              >
                <Shuffle className="h-4 w-4" />
                Shuffle
              </button>

              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>

              <button
                type="button"
                onClick={onDuplicate}
                title="Duplicate playlist"
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete playlist"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] text-white/50 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full bg-rose-500/15 border border-rose-500/35 px-3 py-1.5 text-xs">
                  <span className="text-rose-200">Delete?</span>
                  <button
                    type="button"
                    onClick={onDelete}
                    className="font-semibold text-rose-300 hover:text-white"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-white/60 hover:text-white"
                  >
                    No
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Playlist tracks with optional filter & reorder */}
      <div className="px-4 sm:px-6 lg:px-8 pb-8">
        {tracks.length > 3 && (
          <div className="mb-3 relative max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter inside this playlist"
              className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-violet-400/50 focus:outline-none"
            />
          </div>
        )}

        {tracks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-6 py-10 text-center">
            <p className="text-sm font-medium text-white/80">
              Your custom playlist is ready
            </p>
            <p className="mt-1 text-xs text-white/48">
              Add Tamil, English, or your own uploaded device songs below.
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleTracks.map((track, idx) => (
              <div key={track.id} className="flex items-center gap-1">
                <div className="flex-1 min-w-0">
                  <TrackRow
                    track={track}
                    index={idx}
                    isActive={currentTrackId === track.id}
                    isPlaying={isPlaying}
                    isFavourite={favouriteIds.includes(track.id)}
                    onPlay={() => onPlayTrack(track, tracks)}
                    onToggleFavourite={() => onToggleFavourite(track.id)}
                    onAddToPlaylist={() => onAddToPlaylist(track.id)}
                    onRemoveFromPlaylist={() => onRemoveTrack(track.id)}
                  />
                </div>
                {!filterQuery && tracks.length > 1 && (
                  <div className="flex flex-col shrink-0 gap-0.5 pr-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveTrack(track.id, 'up')}
                      aria-label={`Move ${track.title} up`}
                      className="flex h-6 w-6 items-center justify-center rounded text-white/35 hover:bg-white/[0.08] hover:text-white disabled:opacity-20"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tracks.length - 1}
                      onClick={() => onMoveTrack(track.id, 'down')}
                      aria-label={`Move ${track.title} down`}
                      className="flex h-6 w-6 items-center justify-center rounded text-white/35 hover:bg-white/[0.08] hover:text-white disabled:opacity-20"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Inline Spotify-style song finder with language tabs */}
        <div className="mt-10 pt-6 border-t border-white/[0.07]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Find songs to add
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.05] p-1">
                {(['All', 'Tamil', 'English', 'My Files'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setAddLang(lang)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      addLang === lang
                        ? 'bg-violet-500 text-white'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              {onUploadToPlaylist && (
                <button
                  type="button"
                  onClick={onUploadToPlaylist}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/12 px-3 py-2 text-xs font-medium text-violet-100 hover:bg-violet-500/22 transition-colors whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Add MP3s
                </button>
              )}
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
                <input
                  type="search"
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  placeholder="Search songs or artists"
                  className="w-full rounded-xl border border-white/[0.09] bg-white/[0.04] pl-10 pr-3.5 py-2 text-sm text-white placeholder:text-white/35 focus:border-violet-400/60 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            {suggestions.length === 0 ? (
              <p className="py-4 text-sm text-white/45">
                {addQuery || addLang !== 'All'
                  ? 'No matching songs left to add.'
                  : 'Every song in your library is already in this playlist.'}
              </p>
            ) : (
              suggestions.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-white/[0.04] transition-colors"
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
                    <p className="truncate text-sm font-medium text-white">
                      {track.title}
                      {track.subtitle && (
                        <span className="ml-2 text-xs font-normal text-violet-200/65">
                          {track.subtitle}
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-white/48">
                      {track.artist} · {track.language}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickAddTrack(track.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3.5 py-1.5 text-xs font-medium text-white/85 transition-colors hover:border-violet-400/60 hover:bg-violet-500/20 hover:text-white shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
