import React from 'react';
import {
  ArrowLeft,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Upload,
  UserRound,
} from 'lucide-react';
import {
  getTamilArtistsAndComposers,
  getTamilMovieGroups,
} from '../data/tamilMovieCatalog';
import { buildOfficialServiceLinks } from '../lib/itunesApi';
import type { Album, ExternalPlaybackStatus, Track } from '../types/music';
import { Artwork } from './Artwork';

interface AlbumsViewProps {
  originalAlbums: Album[];
  tamilSongs: Track[];
  onOpenOriginalAlbum: (albumId: string) => void;
  onOpenMovie: (movieTitle: string) => void;
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  originalAlbums,
  tamilSongs,
  onOpenOriginalAlbum,
  onOpenMovie,
}) => {
  const movieGroups = getTamilMovieGroups(tamilSongs);

  return (
    <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1240px] mx-auto space-y-10">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Albums
        </h1>
        <p className="mt-1 text-sm text-white/52">
          Tamil movie soundtracks and original IKtunes collections.
        </p>
      </div>

      {/* Tamil Movie Soundtracks */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-white">
            Tamil Movie Soundtracks
          </h2>
          <span className="text-xs text-white/42 tabular-nums">
            {movieGroups.length} movies
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {movieGroups.map((group) => (
            <button
              key={group.movie}
              type="button"
              onClick={() => onOpenMovie(group.movie)}
              className="group flex flex-col rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3 text-left transition-colors hover:bg-white/[0.07]"
            >
              <Artwork
                src={group.songs[0]?.coverUrl}
                alt={group.movie}
                accentHex={group.accentHex}
                lookupTitle={group.songs[0]?.title || group.movie}
                lookupContext={`${group.movie} ${group.composer}`}
                youtubeVideoId={group.songs[0]?.youtubeVideoId}
                className="aspect-square w-full rounded-xl mb-3"
                imgClassName="transition-transform duration-300 group-hover:scale-105"
              />
              <p className="truncate text-sm font-semibold text-white">
                {group.movie}
              </p>
              <p className="mt-0.5 truncate text-xs text-white/50">
                {group.composer} · {group.year}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Original IKtunes Albums (hidden when empty) */}
      {originalAlbums.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white">
              IKtunes Original Albums
            </h2>
            <span className="text-xs text-white/42 tabular-nums">
              {originalAlbums.length} albums
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {originalAlbums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => onOpenOriginalAlbum(album.id)}
                className="group flex flex-col rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3 text-left transition-colors hover:bg-white/[0.07]"
              >
                <Artwork
                  src={album.coverUrl}
                  alt={album.title}
                  accentHex={album.accentHex}
                  className="aspect-square w-full rounded-xl mb-3"
                  imgClassName="transition-transform duration-300 group-hover:scale-105"
                />
                <p className="truncate text-sm font-semibold text-white">
                  {album.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-white/50">
                  {album.artist} · {album.year}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

interface ArtistsViewProps {
  tamilSongs: Track[];
  originalAlbums: Album[];
  onOpenArtist: (artistName: string) => void;
  onOpenOriginalAlbum: (albumId: string) => void;
}

export const ArtistsView: React.FC<ArtistsViewProps> = ({
  tamilSongs,
  originalAlbums,
  onOpenArtist,
  onOpenOriginalAlbum,
}) => {
  const people = getTamilArtistsAndComposers(tamilSongs);
  const composers = people.filter((p) => p.role === 'Composer');
  const singers = people.filter((p) => p.role === 'Singer');

  return (
    <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1240px] mx-auto space-y-10">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Artists &amp; Composers
        </h1>
        <p className="mt-1 text-sm text-white/52">
          Explore Tamil music directors, playback singers, and IKtunes artists.
        </p>
      </div>

      {/* Composers */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Tamil Composers
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {composers.map((person) => (
            <button
              key={person.name}
              type="button"
              onClick={() => onOpenArtist(person.name)}
              className="flex items-center gap-3.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5 text-left transition-colors hover:bg-white/[0.08]"
            >
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white font-display text-base font-bold"
                style={{
                  background: `radial-gradient(circle at 30% 25%, ${person.accentHex}, #1a1030 85%)`,
                }}
              >
                {person.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {person.name}
                </p>
                <p className="text-xs text-white/48 tabular-nums">
                  {person.songCount} {person.songCount === 1 ? 'song' : 'songs'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Playback Singers */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Playback Singers
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {singers.slice(0, 16).map((person) => (
            <button
              key={person.name}
              type="button"
              onClick={() => onOpenArtist(person.name)}
              className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.07]"
            >
              <UserRound className="h-4 w-4 shrink-0 text-violet-300/80" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">
                  {person.name}
                </p>
                <p className="text-[11px] text-white/42 tabular-nums">
                  {person.songCount} {person.songCount === 1 ? 'track' : 'tracks'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Original IKtunes Artists (hidden when empty) */}
      {originalAlbums.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">
            IKtunes Original Artists
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {originalAlbums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => onOpenOriginalAlbum(album.id)}
                className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3 text-left transition-colors hover:bg-white/[0.07]"
              >
                <Artwork
                  src={album.coverUrl}
                  alt={album.artist}
                  accentHex={album.accentHex}
                  className="h-12 w-12 shrink-0 rounded-full"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {album.artist}
                  </p>
                  <p className="truncate text-xs text-white/48">{album.genre}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

interface ExternalCollectionDetailProps {
  kicker: string;
  title: string;
  subtitle: string;
  songs: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  externalStatus: ExternalPlaybackStatus;
  loadingTrackId: string | null;
  favouriteIds: string[];
  linkedLocalMap?: Record<string, Track>;
  onBack: () => void;
  onPlayExternalSong: (song: Track, queue: Track[]) => void;
  onToggleFavourite: (trackId: string, track?: Track) => void;
  onAddToPlaylist: (trackId: string, track?: Track) => void;
  onAttachLocalFile?: (song: Track) => void;
}

export const ExternalCollectionDetailView: React.FC<ExternalCollectionDetailProps> = ({
  kicker,
  title,
  subtitle,
  songs,
  currentTrackId,
  isPlaying,
  externalStatus,
  loadingTrackId,
  favouriteIds,
  linkedLocalMap = {},
  onBack,
  onPlayExternalSong,
  onToggleFavourite,
  onAddToPlaylist,
  onAttachLocalFile,
}) => {
  const accentHex = songs[0]?.accentHex ?? '#3b82f6';
  const coverUrl = songs.find((s) => s.coverUrl)?.coverUrl ?? '';

  return (
    <div className="ik-animate-in">
      <div
        className="px-4 sm:px-6 lg:px-8 pt-4 pb-8"
        style={{
          background: `linear-gradient(180deg, ${accentHex}30 0%, rgba(8,18,40,0.45) 75%, transparent 100%)`,
        }}
      >
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-medium text-white/70 hover:bg-white/[0.08] hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6">
          <Artwork
            src={coverUrl}
            alt={title}
            accentHex={accentHex}
            lookupTitle={songs[0]?.title || title}
            lookupContext={`${title} ${songs[0]?.composer || songs[0]?.artist || ''}`}
            youtubeVideoId={songs[0]?.youtubeVideoId}
            loading="eager"
            className="h-40 w-40 sm:h-44 sm:w-44 shrink-0 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)]"
          />

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-violet-200/80">{kicker}</p>
            <h1 className="font-display mt-1 text-3xl sm:text-4xl font-bold text-white">
              {title}
            </h1>
            <p className="mt-2 text-sm text-white/55">{subtitle}</p>
            <p className="mt-1 text-xs text-white/42 tabular-nums">
              {songs.length} {songs.length === 1 ? 'song' : 'songs'} · Official external playback
            </p>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-12 space-y-1.5 max-w-[1240px]">
        {songs.map((song) => {
          const linkedLocal = linkedLocalMap[song.id];
          const effective = linkedLocal ?? song;
          const isCurrent =
            currentTrackId === song.id || (linkedLocal && currentTrackId === linkedLocal.id);
          const isLoading =
            !linkedLocal &&
            (loadingTrackId === song.id || (isCurrent && externalStatus === 'loading'));
          const isRowPlaying =
            isCurrent && isPlaying && (Boolean(linkedLocal) || externalStatus === 'playing');
          const isFav = favouriteIds.includes(effective.id) || favouriteIds.includes(song.id);

          return (
            <div
              key={song.id}
              className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl px-3 py-3 border transition-colors ${
                isCurrent
                  ? 'border-violet-400/30 bg-violet-500/[0.11]'
                  : 'border-transparent hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Artwork
                  src={effective.coverUrl || song.coverUrl}
                  alt={song.movie || song.albumTitle}
                  accentHex={song.accentHex}
                  lookupTitle={song.title}
                  lookupContext={song.movie || song.composer || song.singer || song.artist}
                  youtubeVideoId={song.youtubeVideoId}
                  className="h-11 w-11 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">
                    {song.title}
                  </p>
                  <p className="truncate text-xs text-white/52">
                    {song.movie} · {song.singer || song.artist} · {song.year} ·{' '}
                    <span className="text-emerald-300/90">
                      {linkedLocal ? 'Full local MP3' : 'Play on IKtunes'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayExternalSong(effective, songs)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/90 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500 whitespace-nowrap"
                >
                  {isLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : isRowPlaying ? (
                    <Pause className="h-3 w-3 fill-current" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>{isRowPlaying ? 'Playing' : 'Play'}</span>
                </button>
                {onAttachLocalFile && !linkedLocal && (
                  <button
                    type="button"
                    onClick={() => onAttachLocalFile(song)}
                    title="Attach your own local MP3 for full-length playback"
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-400/30 bg-violet-500/10 px-2.5 py-1.5 text-[11px] font-medium text-violet-100 hover:bg-violet-500/20 whitespace-nowrap"
                  >
                    <Upload className="h-3 w-3" />
                    MP3
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleFavourite(effective.id, effective)}
                  aria-label={isFav ? 'Remove from favourites' : 'Save to favourites'}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    isFav ? 'text-violet-300' : 'text-white/45 hover:text-white'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => onAddToPlaylist(effective.id, effective)}
                  aria-label="Add to playlist"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/45 hover:text-white"
                >
                  <ListPlus className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
