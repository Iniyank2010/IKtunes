import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Heart,
  Info,
  ListPlus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  getTamilComposers,
  getTamilMovieGroups,
  matchesTamilEra,
  TAMIL_ERAS,
  type TamilEra,
} from '../data/tamilMovieCatalog';
import { searchLocalTamilCatalog } from '../data/tamilOfficialCatalog';
import {
  fetchLatestTamilCatalogue,
  searchUnifiedCatalogue,
} from '../lib/catalogueApi';
import { buildOfficialServiceLinks } from '../lib/itunesApi';
import type { ExternalPlaybackStatus, Track } from '../types/music';
import { Artwork } from './Artwork';

interface TamilCatalogueViewProps {
  songs: Track[];
  officialTamilTracks?: Track[];
  officialTamilLoading?: boolean;
  currentTrackId: string | null;
  isPlaying: boolean;
  externalStatus: ExternalPlaybackStatus;
  loadingTrackId: string | null;
  favouriteIds: string[];
  linkedLocalMap?: Record<string, Track>;
  onPlayExternalSong: (song: Track, queue: Track[]) => void;
  onToggleFavourite: (trackId: string, track?: Track) => void;
  onAddToPlaylist: (trackId: string, track?: Track) => void;
  onOpenMovie: (movieTitle: string) => void;
  onOpenArtist: (artistName: string) => void;
  onOpenServicesInfo: () => void;
  onOpenOldTamil?: () => void;
  onCacheLiveTracks: (tracks: Track[]) => void;
  onAttachLocalFile?: (song: Track) => void;
}

type GroupMode = 'songs' | 'official' | 'movies' | 'composers';

export const TamilCatalogueView: React.FC<TamilCatalogueViewProps> = ({
  songs,
  officialTamilTracks = [],
  officialTamilLoading = false,
  currentTrackId,
  isPlaying,
  externalStatus,
  loadingTrackId,
  favouriteIds,
  linkedLocalMap = {},
  onPlayExternalSong,
  onToggleFavourite,
  onAddToPlaylist,
  onOpenMovie,
  onOpenArtist,
  onOpenServicesInfo,
  onOpenOldTamil,
  onCacheLiveTracks,
  onAttachLocalFile,
}) => {
  const [era, setEra] = useState<TamilEra>('All');
  const [composer, setComposer] = useState<string>('All');
  const [groupMode, setGroupMode] = useState<GroupMode>('songs');
  const [officialLimit, setOfficialLimit] = useState(40);
  const [songsLimit, setSongsLimit] = useState(40);
  const [officialChannel, setOfficialChannel] = useState<string>('All');
  const [query, setQuery] = useState('');

  // Live official Apple iTunes Search API state
  const [liveResults, setLiveResults] = useState<Track[]>([]);
  const [liveSearching, setLiveSearching] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [hasSearchedLive, setHasSearchedLive] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyYtLink = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  // Live latest Tamil releases feed (auto-loaded from backend proxy)
  const [latestFeed, setLatestFeed] = useState<Track[]>([]);
  const [latestLoading, setLatestLoading] = useState(false);
  const [latestError, setLatestError] = useState<string | null>(null);

  const loadLatestFeed = useCallback(async () => {
    setLatestLoading(true);
    setLatestError(null);
    const res = await fetchLatestTamilCatalogue({ limit: 36 });
    setLatestLoading(false);
    if (res.error && !res.data) {
      setLatestError(res.error);
      return;
    }
    if (res.data) {
      setLatestFeed(res.data.tracks);
      onCacheLiveTracks(res.data.tracks);
    }
  }, [onCacheLiveTracks]);

  useEffect(() => {
    void loadLatestFeed();
  }, [loadLatestFeed]);

  const composers = useMemo(() => ['All', ...getTamilComposers(songs)], [songs]);

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return songs
      .filter((s) => {
        if (!matchesTamilEra(s.year, era)) return false;
        if (composer !== 'All' && s.composer !== composer) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          (s.movie?.toLowerCase().includes(q) ?? false) ||
          (s.singer?.toLowerCase().includes(q) ?? false) ||
          (s.composer?.toLowerCase().includes(q) ?? false) ||
          (s.actor?.toLowerCase().includes(q) ?? false) ||
          (s.lyricist?.toLowerCase().includes(q) ?? false) ||
          (s.decade?.toLowerCase().includes(q) ?? false) ||
          (s.era?.toLowerCase().includes(q) ?? false) ||
          String(s.year).includes(q)
        );
      })
      .sort((a, b) => b.year - a.year);
  }, [songs, era, composer, query]);

  const movieGroups = useMemo(
    () => getTamilMovieGroups(filteredSongs),
    [filteredSongs]
  );

  const composerGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    filteredSongs.forEach((s) => {
      const key = s.composer || 'Other';
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredSongs]);

  const officialChannels = useMemo(() => {
    const set = new Set<string>();
    officialTamilTracks.forEach((t) => {
      if (t.youtubeChannel) set.add(t.youtubeChannel);
    });
    return ['All', ...Array.from(set).sort()];
  }, [officialTamilTracks]);

  const filteredOfficialTracks = useMemo(() => {
    const base =
      officialChannel === 'All'
        ? officialTamilTracks
        : officialTamilTracks.filter((t) => t.youtubeChannel === officialChannel);
    const cleaned = query.trim();
    if (!cleaned) return base;
    return searchLocalTamilCatalog(cleaned, base, 200);
  }, [officialTamilTracks, officialChannel, query]);

  const handleLiveSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    setLiveError(null);
    setHasSearchedLive(true);

    const qLower = cleaned.toLowerCase();
    const localHits = songs.filter((s) =>
      [
        s.title,
        s.movie,
        s.singer,
        s.composer,
        s.actor,
        s.lyricist,
        s.decade,
        s.era,
        String(s.year),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(qLower)
    );
    const officialHits = searchLocalTamilCatalog(cleaned, officialTamilTracks, 48);

    const seen = new Set<string>();
    const combinedLocal: Track[] = [];
    for (const item of [...localHits.slice(0, 24), ...officialHits]) {
      const key = item.youtubeVideoId || `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '')}::${item.year}`;
      if (seen.has(item.id) || seen.has(key)) continue;
      seen.add(item.id);
      seen.add(key);
      combinedLocal.push(item);
    }

    // Show instant zero-API local results immediately
    setLiveResults(combinedLocal);
    if (combinedLocal.length > 0) {
      setLiveSearching(false);
      return;
    }

    // Only query Apple iTunes metadata (0 YouTube API credits) if local catalog has zero hits
    setLiveSearching(true);
    const res = await searchUnifiedCatalogue({
      query: cleaned,
      mode: 'all',
      lang: 'tamil',
      limit: 20,
      offset: 0,
    });
    setLiveSearching(false);
    if (res.error || !res.data) {
      setLiveError(res.error ?? 'Could not find matches right now.');
      setLiveResults([]);
    } else {
      setLiveResults(res.data.tracks);
      onCacheLiveTracks(res.data.tracks);
    }
  };

  const renderSongRow = (song: Track, queue: Track[]) => {
    const linkedLocal = linkedLocalMap[song.id];
    const effective = linkedLocal ?? song;
    const isCurrent =
      currentTrackId === song.id || (linkedLocal && currentTrackId === linkedLocal.id);
    const isRowLoading =
      !linkedLocal &&
      (loadingTrackId === song.id || (isCurrent && externalStatus === 'loading'));
    const isRowPlaying =
      isCurrent && isPlaying && (Boolean(linkedLocal) || externalStatus === 'playing');
    const isUnavailable =
      !linkedLocal && isCurrent && externalStatus === 'unavailable';
    const links = buildOfficialServiceLinks(song);
    const isFav = favouriteIds.includes(effective.id) || favouriteIds.includes(song.id);

    return (
      <div
        key={song.id}
        className={`ik-row-in ik-row-cv flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl px-3 py-3 transition-all duration-200 ease-out border ${
          isCurrent
            ? 'border-violet-400/35 bg-violet-500/[0.12]'
            : 'border-transparent hover:bg-white/[0.045] hover:translate-x-0.5'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            <Artwork
              src={effective.coverUrl || song.coverUrl}
              alt={song.movie || song.albumTitle}
              lookupTitle={song.title}
              lookupContext={song.movie || song.composer || song.singer || song.artist}
              youtubeVideoId={song.youtubeVideoId}
              accentHex={song.accentHex}
              className="h-12 w-12 rounded-lg"
            />
            <button
              type="button"
              onClick={() => onPlayExternalSong(effective, queue)}
              aria-label={
                isRowPlaying
                  ? `Pause ${song.title}`
                  : linkedLocal
                    ? `Play full local MP3 of ${song.title}`
                    : `Play full song ${song.title}`
              }
              className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/45 text-white transition-opacity hover:bg-black/60"
            >
              {isRowLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-violet-200" />
              ) : isRowPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {song.title}
            </p>
            <p className="truncate text-xs text-white/55">
              {song.movie && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenMovie(song.movie!)}
                    className="hover:text-violet-200 transition-colors"
                  >
                    {song.movie}
                  </button>
                  <span aria-hidden="true"> · </span>
                </>
              )}
              <span>{song.singer || song.artist}</span>
              {song.composer && (
                <>
                  <span aria-hidden="true"> · </span>
                  <button
                    type="button"
                    onClick={() => onOpenArtist(song.composer!)}
                    className="hover:text-violet-200 transition-colors"
                  >
                    {song.composer}
                  </button>
                </>
              )}
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{song.year}</span>
              <span aria-hidden="true"> · </span>
              <span className="text-emerald-300/90">
                {linkedLocal ? 'Full local MP3' : 'Play on IKtunes'}
              </span>
            </p>
            {isUnavailable && (
              <p className="mt-0.5 text-[11px] text-amber-300/90">
                Tap play again or attach your own MP3
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0 pl-15 sm:pl-0">
          <button
            type="button"
            onClick={() => onPlayExternalSong(effective, queue)}
            className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/90 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 transition-colors whitespace-nowrap"
          >
            {isRowLoading ? (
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
              <span>MP3</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              handleCopyYtLink(
                song.id,
                song.externalUrl || links.youtubeMusic
              )
            }
            title="Copy song link"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/[0.1] hover:text-white whitespace-nowrap"
          >
            {copiedId === song.id ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" />
                <span className="text-emerald-200">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavourite(effective.id, effective)}
            aria-label={isFav ? 'Remove from favourites' : 'Save to favourites'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              isFav
                ? 'text-violet-300 bg-violet-500/15'
                : 'text-white/45 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onAddToPlaylist(effective.id, effective)}
            aria-label="Add to playlist"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/45 hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <ListPlus className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1240px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/[0.07]">
        <div>
          <p className="text-xs font-medium text-emerald-300/90">
            Curated Collection · {officialTamilTracks.length.toLocaleString()} Tamil songs
          </p>
          <h1 className="font-display mt-1 text-2xl sm:text-3xl font-bold text-white">
            Tamil Movie Songs
          </h1>
          <p className="mt-1 text-sm text-white/55 max-w-2xl">
            Browse and search Tamil classics, movie hits, and label releases — ready to play instantly.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenServicesInfo}
          className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.1] hover:text-white transition-colors shrink-0 self-start sm:self-auto whitespace-nowrap"
        >
          <Info className="h-3.5 w-3.5 text-violet-300" />
          <span>Service Info</span>
        </button>
      </div>

      {onOpenOldTamil && (
        <button
          type="button"
          onClick={onOpenOldTamil}
          className="w-full flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/25 bg-gradient-to-r from-violet-600/20 via-purple-900/25 to-white/[0.02] px-4 sm:px-5 py-3.5 text-left hover:border-violet-400/45 hover:from-violet-600/30 transition-all duration-200 hover:-translate-y-0.5"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-300/90">
              1950s – 1990s Classic Archive
            </p>
            <p className="font-display text-sm sm:text-base font-semibold text-white mt-0.5">
              Old Tamil Songs — MGR, Sivaji, Gemini, Rajini &amp; Kamal Eras
            </p>
            <p className="text-xs text-white/55 mt-0.5">
              Browse by decade, movie, singer &amp; composer (TMS, P. Susheela, S. Janaki, Yesudas, Ilaiyaraaja, MSV &amp; more)
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-white text-[#040812] px-4 py-1.5 text-xs font-semibold shrink-0 transition-transform duration-200 hover:scale-105">
            Explore Classics
          </span>
        </button>
      )}

      {/* Live Search & Controls */}
      <div className="space-y-3">
        <form onSubmit={handleLiveSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSongsLimit(40);
                setOfficialLimit(40);
              }}
              placeholder="Search any old or new Tamil song, movie, actor, singer or composer (e.g. Roja, Ilaiyaraaja, MGR, Anirudh)"
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.05] pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-white/38 focus:border-violet-400/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setLiveResults([]);
                  setHasSearchedLive(false);
                  setLiveError(null);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-white/45 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={!query.trim() || liveSearching}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {liveSearching && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Search IKtunes</span>
          </button>
        </form>

        {/* Era Tabs + View Mode + Composer Select */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto ik-scroll rounded-xl bg-white/[0.05] p-1 w-fit max-w-full">
            {TAMIL_ERAS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setEra(item);
                  setSongsLimit(40);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  era === item
                    ? 'bg-violet-500 text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs text-white/55">
              <span>Composer</span>
              <select
                value={composer}
                onChange={(e) => {
                  setComposer(e.target.value);
                  setSongsLimit(40);
                }}
                className="rounded-lg border border-white/[0.1] bg-[#0a162e] px-2.5 py-1.5 text-xs text-white focus:border-violet-400/60 focus:outline-none"
              >
                {composers.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.05] p-1">
              {(
                [
                  { id: 'songs', label: 'Curated' },
                  {
                    id: 'official',
                    label:
                      officialTamilTracks.length > 0
                        ? `Official (${officialTamilTracks.length.toLocaleString()})`
                        : 'Official',
                  },
                  { id: 'movies', label: 'Movies' },
                  { id: 'composers', label: 'Composers' },
                ] as { id: GroupMode; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setGroupMode(mode.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    groupMode === mode.id
                      ? 'bg-violet-500 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Unified Catalogue Search Results */}
      {hasSearchedLive && (
        <section className="rounded-2xl border border-violet-400/20 bg-violet-500/[0.05] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Live Catalogue Results
              </h2>
              <p className="text-xs text-white/50">
                Verified Tamil catalog &amp; full-song search results for “{query}”
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setHasSearchedLive(false);
                setLiveResults([]);
                setLiveError(null);
              }}
              className="text-xs text-violet-300 hover:text-violet-200 whitespace-nowrap"
            >
              Hide
            </button>
          </div>

          {liveSearching ? (
            <div className="flex items-center gap-2 py-6 text-sm text-white/60">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              <span>Searching IKtunes catalogue...</span>
            </div>
          ) : liveError ? (
            <p className="py-3 text-xs text-amber-200/90">{liveError}</p>
          ) : liveResults.length === 0 ? (
            <p className="py-3 text-xs text-white/55">
              No live catalogue matches found for “{query}”. Try another movie or
              composer name.
            </p>
          ) : (
            <div className="space-y-1">
              {liveResults.map((song) => renderSongRow(song, liveResults))}
            </div>
          )}
        </section>
      )}

      {/* Live Latest Tamil Releases Feed (Apple iTunes API) */}
      {!hasSearchedLive && (
        <section className="rounded-2xl border border-violet-400/20 bg-gradient-to-b from-violet-500/[0.08] to-white/[0.015] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-300 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Latest Tamil Releases (Live Feed)
                </h2>
                <p className="text-xs text-white/50">
                  Auto-fetched latest Tamil catalogue · Click Play to listen on IKtunes
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={latestLoading}
              onClick={() => void loadLatestFeed()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/[0.1] hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-3 w-3 ${latestLoading ? 'animate-spin' : ''}`} />
              <span>{latestLoading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>

          {latestLoading && latestFeed.length === 0 ? (
            <div className="flex items-center gap-2 py-4 text-xs text-white/58">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              <span>Fetching the latest Tamil tracks...</span>
            </div>
          ) : latestError && latestFeed.length === 0 ? (
            <p className="py-2 text-xs text-amber-200/85">{latestError}</p>
          ) : latestFeed.length > 0 ? (
            <div className="space-y-1 max-h-[360px] overflow-y-auto ik-scroll pr-1">
              {latestFeed.slice(0, 20).map((song) => renderSongRow(song, latestFeed))}
            </div>
          ) : null}
        </section>
      )}

      {/* Curated Tamil Movie Catalogue or Official Verified Uploads */}
      {groupMode === 'official' ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2 text-xs text-white/50">
              <span className="tabular-nums">
                {filteredOfficialTracks.length.toLocaleString()} songs
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-white/55">
              <span>Label</span>
              <select
                value={officialChannel}
                onChange={(e) => {
                  setOfficialChannel(e.target.value);
                  setOfficialLimit(40);
                }}
                className="rounded-lg border border-white/[0.1] bg-[#0a162e] px-2.5 py-1.5 text-xs text-white focus:border-violet-400/60 focus:outline-none"
              >
                {officialChannels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {officialTamilLoading && officialTamilTracks.length === 0 ? (
            <div className="flex items-center gap-2 py-6 text-xs text-white/55">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
              <span>Loading songs…</span>
            </div>
          ) : filteredOfficialTracks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] p-10 text-center">
              <p className="text-sm font-medium text-white/80">
                No songs match “{query}”
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                {filteredOfficialTracks
                  .slice(0, officialLimit)
                  .map((song) => renderSongRow(song, filteredOfficialTracks))}
              </div>
              {filteredOfficialTracks.length > officialLimit && (
                <div className="pt-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setOfficialLimit((n) => n + 40)}
                    className="rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.11] transition-colors"
                  >
                    Show more ({(filteredOfficialTracks.length - officialLimit).toLocaleString()} left)
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : filteredSongs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.12] p-10 text-center">
          <p className="text-sm font-medium text-white/80">
            No curated Tamil songs match these filters
          </p>
          <p className="mt-1 text-xs text-white/48">
            Switch to the Official tab or click “Search IKtunes” to browse all {officialTamilTracks.length.toLocaleString()} Tamil songs.
          </p>
        </div>
      ) : groupMode === 'songs' ? (
        <section className="space-y-1">
          <div className="flex items-center justify-between pb-2 text-xs text-white/45">
            <span className="tabular-nums">{filteredSongs.length} songs</span>
          </div>
          {filteredSongs.slice(0, songsLimit).map((song) => renderSongRow(song, filteredSongs))}
          {filteredSongs.length > songsLimit && (
            <div className="pt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setSongsLimit((n) => n + 40)}
                className="rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.11] transition-colors"
              >
                Show more ({(filteredSongs.length - songsLimit).toLocaleString()} left)
              </button>
            </div>
          )}
        </section>
      ) : groupMode === 'movies' ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {movieGroups.map((group) => (
            <button
              key={group.movie}
              type="button"
              onClick={() => onOpenMovie(group.movie)}
              className="flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5 text-left transition-colors hover:bg-white/[0.07]"
            >
              <Artwork
                src={group.songs[0]?.coverUrl}
                alt={group.movie}
                accentHex={group.accentHex}
                lookupTitle={group.songs[0]?.title || group.movie}
                lookupContext={`${group.movie} ${group.composer}`}
                youtubeVideoId={group.songs[0]?.youtubeVideoId}
                className="h-16 w-16 shrink-0 rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">
                  {group.movie}
                </p>
                <p className="mt-0.5 truncate text-xs text-white/55">
                  {group.composer}
                </p>
                <p className="mt-1 text-[11px] text-white/40 tabular-nums">
                  {group.year} · {group.songs.length}{' '}
                  {group.songs.length === 1 ? 'song' : 'songs'}
                </p>
              </div>
            </button>
          ))}
        </section>
      ) : (
        <section className="space-y-6">
          {composerGroups.map(([compName, compSongs]) => (
            <div key={compName} className="space-y-2">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <button
                  type="button"
                  onClick={() => onOpenArtist(compName)}
                  className="font-display text-lg font-semibold text-white hover:text-violet-200 transition-colors"
                >
                  {compName}
                </button>
                <span className="text-xs text-white/45 tabular-nums">
                  {compSongs.length} {compSongs.length === 1 ? 'song' : 'songs'}
                </span>
              </div>
              <div className="space-y-1">
                {compSongs.map((song) => renderSongRow(song, compSongs))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
