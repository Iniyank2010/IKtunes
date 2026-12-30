import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  Info,
  ListPlus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { formatTime } from '../data/catalog';
import {
  searchLocalTamilCatalogScored,
  type ScoredCatalogMatch,
} from '../data/tamilOfficialCatalog';
import { searchUnifiedCatalogue } from '../lib/catalogueApi';
import { buildOfficialServiceLinks } from '../lib/itunesApi';
import type {
  CatalogueLanguage,
  CatalogueSearchMode,
  ExternalPlaybackStatus,
  ProviderStatusInfo,
  Track,
  TrackLanguage,
} from '../types/music';
import { Artwork } from './Artwork';

interface CatalogueDiscoverySectionProps {
  query: string;
  searchTrigger?: number;
  preferredLanguage?: 'All' | TrackLanguage;
  localCatalogue?: Track[];
  officialTamilTracks?: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  externalStatus: ExternalPlaybackStatus;
  loadingTrackId: string | null;
  favouriteIds: string[];
  linkedLocalMap: Record<string, Track>;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onToggleFavourite: (trackId: string, track?: Track) => void;
  onAddToPlaylist: (trackId: string, track?: Track) => void;
  onAttachLocalFile: (track: Track) => void;
  onCacheLiveTracks: (tracks: Track[]) => void;
  onOpenServicesInfo: () => void;
  onSearchPerformed?: (query: string) => void;
}

const PAGE_SIZE = 16;

const SEARCH_MODES: { id: CatalogueSearchMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'title', label: 'Song Title' },
  { id: 'album', label: 'Movie / Album' },
  { id: 'artist', label: 'Singer / Artist' },
];

const LANG_OPTIONS: { id: CatalogueLanguage; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tamil', label: 'Tamil' },
  { id: 'english', label: 'English' },
];

function mapPreferredLanguage(pref?: 'All' | TrackLanguage): CatalogueLanguage {
  if (pref === 'Tamil') return 'tamil';
  if (pref === 'English') return 'english';
  return 'all';
}

function normalizeQueryText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SECONDARY_VERSION_RE =
  /\b(karaoke|instrumental|ringtone|8d\s+audio|slowed|reverb|lofi|lo-fi|tribute|cover\s+version|in\s+the\s+style\s+of|originally\s+performed\s+by|mashup|medley|jukebox|bgm|dialogue)\b/i;

function scoreTrackForQuery(
  track: Track,
  query: string,
  mode: CatalogueSearchMode
): { score: number; strong: boolean } {
  const rawLower = query.trim().toLowerCase();
  const qNorm = normalizeQueryText(query);
  if (!qNorm && !rawLower) return { score: 0, strong: false };

  const qTokens = Array.from(new Set(qNorm.split(' ').filter(Boolean)));
  const titleLower = track.title.toLowerCase();
  const titleNorm = normalizeQueryText(track.title);
  const albumNorm = normalizeQueryText(
    [track.movie, track.albumTitle !== track.youtubeChannel ? track.albumTitle : '']
      .filter(Boolean)
      .join(' ')
  );
  const artistNorm = normalizeQueryText(
    [
      track.singer,
      track.composer,
      track.actor,
      track.lyricist,
      track.artist !== track.youtubeChannel ? track.artist : '',
    ]
      .filter(Boolean)
      .join(' ')
  );
  const extraNorm = normalizeQueryText([track.decade, track.era, String(track.year)].filter(Boolean).join(' '));
  const allNorm = `${titleNorm} ${albumNorm} ${artistNorm} ${extraNorm}`.trim();

  const fieldNorm =
    mode === 'title'
      ? titleNorm
      : mode === 'album'
        ? albumNorm
        : mode === 'artist'
          ? artistNorm
          : allNorm;

  if (!fieldNorm) return { score: 0, strong: false };

  const paddedTitle = titleNorm ? ` ${titleNorm} ` : ' ';
  const paddedAlbum = albumNorm ? ` ${albumNorm} ` : ' ';
  const paddedArtist = artistNorm ? ` ${artistNorm} ` : ' ';
  const paddedField = ` ${fieldNorm} `;

  let matchedField = 0;
  let matchedTitle = 0;
  let matchedAlbum = 0;
  let matchedArtist = 0;
  for (const tk of qTokens) {
    const safeSub = tk.length >= 4;
    if (paddedField.includes(` ${tk} `) || (safeSub && fieldNorm.includes(tk))) matchedField++;
    if (paddedTitle.includes(` ${tk} `) || (safeSub && titleNorm.includes(tk))) matchedTitle++;
    if (paddedAlbum.includes(` ${tk} `) || (safeSub && albumNorm.includes(tk))) matchedAlbum++;
    if (paddedArtist.includes(` ${tk} `) || (safeSub && artistNorm.includes(tk))) matchedArtist++;
  }

  const exactPhraseInField = Boolean(qNorm && paddedField.includes(` ${qNorm} `));
  if (matchedField === 0 && !exactPhraseInField && !titleLower.includes(rawLower)) {
    return { score: 0, strong: false };
  }

  if (qTokens.length >= 2 && !exactPhraseInField) {
    const minNeeded = qTokens.length === 2 ? 2 : Math.ceil(qTokens.length * 0.75);
    if (matchedField < minNeeded) return { score: 0, strong: false };
  }

  const allTitle = qTokens.length > 0 && matchedTitle === qTokens.length;
  const allAlbum = qTokens.length > 0 && matchedAlbum === qTokens.length;
  const allArtist = qTokens.length > 0 && matchedArtist === qTokens.length;

  let score = 0;
  if (titleNorm === qNorm || titleLower === rawLower) score += 210;
  else if (qNorm && titleNorm.startsWith(qNorm)) score += 165;
  else if (qNorm && paddedTitle.includes(` ${qNorm} `)) score += 140;
  else if (allTitle) score += 120;
  else if (mode === 'album' && (albumNorm === qNorm || (qNorm && paddedAlbum.includes(` ${qNorm} `)))) score += 155;
  else if (mode === 'album' && allAlbum) score += 118;
  else if (mode === 'artist' && (artistNorm === qNorm || (qNorm && paddedArtist.includes(` ${qNorm} `)))) score += 155;
  else if (mode === 'artist' && allArtist) score += 118;
  else if (exactPhraseInField) score += 92;
  else score += (matchedField / Math.max(qTokens.length, 1)) * 68;

  if (titleLower.startsWith(rawLower)) score += 16;
  else if (titleLower.includes(rawLower)) score += 8;

  if (mode === 'all' && matchedTitle > 0) {
    score += (matchedTitle / Math.max(qTokens.length, 1)) * 20;
  }

  // Slight bonus for verified zero-credit official YouTube streams on near-ties
  if (track.youtubeVerifiedOfficial && track.youtubeVideoId) score += 8;
  else if (track.externalPreviewUrl) score += 4;

  const isSecondary =
    SECONDARY_VERSION_RE.test(track.title) && !SECONDARY_VERSION_RE.test(rawLower);
  if (isSecondary) score -= 70;

  const extraTitleWords = Math.max(0, titleNorm.split(' ').filter(Boolean).length - qTokens.length);
  if (mode !== 'artist' && extraTitleWords > 4) {
    score -= Math.min(20, (extraTitleWords - 4) * 3);
  }

  const strong =
    !isSecondary &&
    (mode === 'artist'
      ? allArtist || Boolean(qNorm && paddedArtist.includes(` ${qNorm} `))
      : mode === 'album'
        ? allAlbum || Boolean(qNorm && paddedAlbum.includes(` ${qNorm} `))
        : titleNorm === qNorm ||
          Boolean(qNorm && paddedTitle.includes(` ${qNorm} `)) ||
          (qTokens.length >= 2 && allTitle));

  return { score, strong };
}

function searchCuratedScored(
  catalogue: Track[],
  query: string,
  mode: CatalogueSearchMode,
  limit = 20
): ScoredCatalogMatch[] {
  if (!catalogue.length) return [];
  const scored: ScoredCatalogMatch[] = [];
  for (const track of catalogue) {
    const res = scoreTrackForQuery(track, query, mode);
    if (res.score >= 35) {
      scored.push({ track, score: res.score, strong: res.strong });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

function providerSummaryLabel(sources?: Track['catalogueSources']): string {
  if (!sources || sources.length === 0) return 'Official Library';
  return 'IKtunes';
}

function canonicalTrackTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(from|original|motion|picture|soundtrack|tamil|version|single|remix|acoustic)\b/gi, ' ')
    .replace(/[^a-z0-9\u0B80-\u0BFF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeUniquePage(existing: Track[], incoming: Track[]): Track[] {
  const seen = new Set(existing.map((t) => t.id));
  const seenIsrc = new Set(existing.map((t) => t.isrc).filter(Boolean));
  const seenTitle = new Set(
    existing.map((t) => canonicalTrackTitle(t.title)).filter(Boolean)
  );
  const appended: Track[] = [];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    if (item.isrc && seenIsrc.has(item.isrc)) continue;
    const tKey = canonicalTrackTitle(item.title);
    if (tKey && seenTitle.has(tKey)) continue;
    seen.add(item.id);
    if (item.isrc) seenIsrc.add(item.isrc);
    if (tKey) seenTitle.add(tKey);
    appended.push(item);
  }
  return [...existing, ...appended];
}

function dedupeAndRankTracks(
  tracks: Track[],
  query: string,
  mode: CatalogueSearchMode
): Track[] {
  const ranked = tracks
    .map((track, idx) => ({
      track,
      idx,
      score: scoreTrackForQuery(track, query, mode).score,
    }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  return mergeUniquePage([], ranked.map((r) => r.track));
}

export const CatalogueDiscoverySection: React.FC<CatalogueDiscoverySectionProps> = ({
  query,
  searchTrigger = 0,
  preferredLanguage,
  localCatalogue = [],
  officialTamilTracks = [],
  currentTrackId,
  isPlaying,
  externalStatus,
  loadingTrackId,
  favouriteIds,
  linkedLocalMap,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
  onAttachLocalFile,
  onCacheLiveTracks,
  onOpenServicesInfo,
  onSearchPerformed,
}) => {
  const [mode, setMode] = useState<CatalogueSearchMode>('all');
  const [lang, setLang] = useState<CatalogueLanguage>(() =>
    mapPreferredLanguage(preferredLanguage)
  );
  const [tracks, setTracks] = useState<Track[]>([]);
  const [providers, setProviders] = useState<ProviderStatusInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [lastSearchedKey, setLastSearchedKey] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Sync language filter when user changes the top search language tab
  useEffect(() => {
    if (!preferredLanguage || preferredLanguage === 'My Files') return;
    setLang(mapPreferredLanguage(preferredLanguage));
  }, [preferredLanguage]);

  const handleCopyYtLink = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const abortRef = useRef<AbortController | null>(null);
  const localCatalogueRef = useRef<Track[]>(localCatalogue);
  const officialTamilRef = useRef<Track[]>(officialTamilTracks);
  const onCacheLiveTracksRef = useRef(onCacheLiveTracks);
  const onSearchPerformedRef = useRef(onSearchPerformed);
  const lastRequestedKeyRef = useRef('');

  useEffect(() => {
    localCatalogueRef.current = localCatalogue;
  }, [localCatalogue]);
  useEffect(() => {
    officialTamilRef.current = officialTamilTracks;
  }, [officialTamilTracks]);
  useEffect(() => {
    onCacheLiveTracksRef.current = onCacheLiveTracks;
  }, [onCacheLiveTracks]);
  useEffect(() => {
    onSearchPerformedRef.current = onSearchPerformed;
  }, [onSearchPerformed]);

  const runSearch = useCallback(
    async (
      nextQuery: string,
      nextMode: CatalogueSearchMode,
      nextLang: CatalogueLanguage,
      nextOffset: number,
      append: boolean
    ) => {
      const cleaned = nextQuery.trim();
      if (!cleaned) {
        abortRef.current?.abort();
        lastRequestedKeyRef.current = '';
        setTracks([]);
        setProviders([]);
        setError(null);
        setHasMore(false);
        setOffset(0);
        setLoading(false);
        setLoadingMore(false);
        setLastSearchedKey('');
        return;
      }

      const requestKey = `${cleaned.toLowerCase()}::${nextMode}::${nextLang}`;
      if (!append) {
        lastRequestedKeyRef.current = requestKey;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      // Score local curated + pre-verified official Tamil uploads (0 YouTube API credits)
      const curatedScored =
        !append && nextLang !== 'english'
          ? searchCuratedScored(localCatalogueRef.current, cleaned, nextMode, 20)
          : [];
      const officialScored =
        !append && nextLang !== 'english'
          ? searchLocalTamilCatalogScored(cleaned, officialTamilRef.current, 40, nextMode)
          : [];

      const localCombinedScored = [...curatedScored, ...officialScored].sort(
        (a, b) => b.score - a.score
      );
      const hasStrongLocalMatch = localCombinedScored.some((m) => m.strong);

      // Only skip external free metadata search when Tamil mode is active AND we have a
      // genuinely strong exact/all-token title, movie, or artist match in the local catalog.
      // Weak partial matches must still query free Apple iTunes / Spotify so the right song wins #1!
      if (!append && nextLang === 'tamil' && hasStrongLocalMatch) {
        const strongOrGood = mergeUniquePage(
          [],
          localCombinedScored.filter((m) => m.strong || m.score >= 75).map((m) => m.track)
        );
        if (strongOrGood.length > 0) {
          setError(null);
          setLoading(false);
          setLoadingMore(false);
          setProviders([]);
          setHasMore(false);
          setOffset(strongOrGood.length);
          setLastSearchedKey(requestKey);
          onSearchPerformedRef.current?.(cleaned);
          setTracks(strongOrGood);
          return;
        }
      }

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      const res = await searchUnifiedCatalogue({
        query: cleaned,
        mode: nextMode,
        lang: nextLang,
        limit: PAGE_SIZE,
        offset: nextOffset,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (append) {
        setLoadingMore(false);
      } else {
        setLoading(false);
      }

      if (res.error) {
        // Gracefully fall back to any matching local hits if external catalogue search fails
        if (!append && localCombinedScored.length > 0) {
          const fallback = mergeUniquePage([], localCombinedScored.map((m) => m.track));
          setError(null);
          setProviders([]);
          setHasMore(false);
          setOffset(fallback.length);
          setLastSearchedKey(requestKey);
          onSearchPerformedRef.current?.(cleaned);
          setTracks(fallback);
          return;
        }
        setError(res.error);
        if (!append) setTracks([]);
        return;
      }

      if (res.data) {
        setError(null);
        setProviders(res.data.providers);
        setHasMore(res.data.hasMore);
        setOffset(nextOffset + PAGE_SIZE);
        setLastSearchedKey(requestKey);
        if (!append) onSearchPerformedRef.current?.(cleaned);
        onCacheLiveTracksRef.current(res.data.tracks);

        // Merge & rank local + live metadata results together so the exact matching song is #1
        const localCandidates =
          !append && nextLang !== 'english'
            ? localCombinedScored.map((m) => m.track)
            : [];

        setTracks((prev) =>
          append
            ? mergeUniquePage(prev, res.data!.tracks)
            : dedupeAndRankTracks([...res.data!.tracks, ...localCandidates], cleaned, nextMode)
        );
      }
    },
    []
  );

  // Debounced live search when query, mode, or language changes (550ms + min 2 chars cuts API calls)
  useEffect(() => {
    const cleaned = query.trim();
    if (!cleaned || cleaned.length < 2) {
      abortRef.current?.abort();
      lastRequestedKeyRef.current = '';
      setTracks([]);
      setProviders([]);
      setError(null);
      setHasMore(false);
      setOffset(0);
      setLoading(false);
      setLastSearchedKey('');
      return;
    }

    const requestKey = `${cleaned.toLowerCase()}::${mode}::${lang}`;
    if (lastRequestedKeyRef.current === requestKey) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(cleaned, mode, lang, 0, false);
    }, 550);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query, mode, lang, runSearch]);

  useEffect(() => {
    const cleaned = query.trim();
    if (!cleaned || searchTrigger === 0) return;
    void runSearch(cleaned, mode, lang, 0, false);
  }, [searchTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const itunesStatus = providers.find((p) => p.id === 'apple-music');

  if (!query.trim()) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Live Catalogue Discovery
            </h2>
            <p className="text-xs text-white/52 mt-0.5">
              Search millions of Tamil and English songs, movies, and artists.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenServicesInfo}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
          >
            <Info className="h-3.5 w-3.5" />
            About IKtunes
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-white/48">
          <Search className="h-3.5 w-3.5 text-violet-300/75" />
          <span>Type a song title, movie/album, singer, or composer above to search live.</span>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* Header + Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Live Catalogue Results
              {tracks.length > 0 && (
                <span className="ml-2 text-sm font-normal text-white/45 tabular-nums">
                  ({tracks.length})
                </span>
              )}
            </h2>
            <p className="text-xs text-white/48 mt-0.5">
              {lang === 'tamil'
                ? 'Best matches across Tamil movie songs, classics & live catalogue'
                : 'Best matches across albums, singles & live catalogue'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenServicesInfo}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
          >
            <Info className="h-3.5 w-3.5" />
            About IKtunes
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Search field mode */}
          <div className="flex items-center gap-1 overflow-x-auto ik-scroll rounded-xl bg-white/[0.05] p-1 w-fit max-w-full">
            {SEARCH_MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  mode === item.id
                    ? 'bg-violet-500 text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Language hint */}
          <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.05] p-1 w-fit">
            {LANG_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLang(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  lang === item.id
                    ? 'bg-violet-500/85 text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quiet unboxed provider status strip */}
        {itunesStatus && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/50">
            <span title={itunesStatus.message}>
              IKtunes:{' '}
              <span
                className={
                  itunesStatus.status === 'ok'
                    ? 'text-emerald-300/90'
                    : 'text-amber-300/90'
                }
              >
                {itunesStatus.status === 'ok'
                  ? 'Active'
                  : itunesStatus.status === 'rate_limited'
                    ? 'Rate limited'
                    : itunesStatus.message || 'Unavailable'}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Loading skeleton (smooth directional shimmer — zero harsh blink) */}
      {loading && (
        <div className="space-y-2 ik-fade-in" aria-label="Loading catalogue results">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-xl border border-white/[0.04] bg-white/[0.02] p-3 overflow-hidden"
            >
              <div className="h-12 w-12 shrink-0 rounded-lg ik-shimmer" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-48 max-w-[60%] rounded ik-shimmer" />
                <div className="h-2.5 w-72 max-w-[80%] rounded ik-shimmer" />
              </div>
              <div className="h-8 w-20 rounded-full ik-shimmer" />
            </div>
          ))}
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-100/90">{error}</p>
          <button
            type="button"
            onClick={() => void runSearch(query, mode, lang, 0, false)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/[0.12]"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* Empty live results */}
      {!loading && !error && tracks.length === 0 && lastSearchedKey && (
        <div className="rounded-xl border border-dashed border-white/[0.12] bg-white/[0.02] p-6 text-center">
          <p className="text-sm font-medium text-white/80">
            No live catalogue matches for “{query}”
          </p>
          <p className="mt-1 text-xs text-white/48">
            Try switching between Song Title, Movie / Album, or Singer / Artist, or changing the language filter.
          </p>
        </div>
      )}

      {/* Results list */}
      {!loading && tracks.length > 0 && (
        <div className="space-y-1">
          {tracks.map((track) => {
            const linkedLocal = linkedLocalMap[track.id];
            const effective = linkedLocal ?? track;
            const isCurrent =
              currentTrackId === track.id ||
              (linkedLocal && currentTrackId === linkedLocal.id);
            const isRowLoading =
              !linkedLocal &&
              (loadingTrackId === track.id ||
                (isCurrent && externalStatus === 'loading'));
            const isRowPlaying =
              isCurrent &&
              isPlaying &&
              (Boolean(linkedLocal) || externalStatus === 'playing');
            const hasPreview = Boolean(track.externalPreviewUrl);
            const links = buildOfficialServiceLinks(track);
            const isFav =
              favouriteIds.includes(effective.id) || favouriteIds.includes(track.id);

            return (
              <div
                key={track.id}
                className={`ik-row-in flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-200 ease-out border ${
                  isCurrent
                    ? 'border-violet-400/30 bg-violet-500/[0.11]'
                    : 'border-transparent hover:bg-white/[0.045] hover:translate-x-0.5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <Artwork
                      src={effective.coverUrl || track.coverUrl}
                      alt={track.albumTitle}
                      accentHex={track.accentHex}
                      lookupTitle={track.title}
                      lookupContext={track.movie || track.artist || track.albumTitle}
                      youtubeVideoId={track.youtubeVideoId}
                      className="h-12 w-12 rounded-lg"
                    />
                    {(hasPreview || linkedLocal || true) && (
                      <button
                        type="button"
                        onClick={() => onPlayTrack(effective, tracks)}
                        aria-label={
                          isRowPlaying
                            ? `Pause ${track.title}`
                            : `Play ${track.title}`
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
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {track.title}
                    </p>
                    <p className="truncate text-xs text-white/58">
                      {track.artist}
                      <span aria-hidden="true"> · </span>
                      <span>{track.albumTitle}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        {track.releaseDate || track.year}
                      </span>
                      {track.fullDurationSec ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">
                            {formatTime(track.fullDurationSec)}
                          </span>
                        </>
                      ) : null}
                    </p>
                    <p className="truncate text-[11px] text-white/44 mt-0.5">
                      <span>{providerSummaryLabel(track.catalogueSources)}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="text-emerald-300/90">
                        {linkedLocal
                          ? 'Full local MP3'
                          : 'Play on IKtunes'}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap shrink-0 pl-15 sm:pl-0">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(effective, tracks)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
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

                  {!linkedLocal && (
                    <button
                      type="button"
                      onClick={() => onAttachLocalFile(track)}
                      title="Attach your own local MP3 for full-length playback"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.1] hover:text-white whitespace-nowrap"
                    >
                      <Upload className="h-3 w-3" />
                      MP3
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyYtLink(
                        track.id,
                        track.externalUrl || links.youtubeMusic
                      )
                    }
                    title="Copy song link"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/[0.1] hover:text-white whitespace-nowrap"
                  >
                    {copiedId === track.id ? (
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
                    onClick={() => onToggleFavourite(track.id, track)}
                    aria-label={isFav ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      isFav
                        ? 'text-violet-300 bg-violet-500/15'
                        : 'text-white/45 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onAddToPlaylist(track.id, track)}
                    aria-label={`Add ${track.title} to playlist`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white/45 hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <ListPlus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          {hasMore && (
            <div className="pt-3 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void runSearch(query, mode, lang, offset, true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.11] disabled:opacity-60 transition-colors"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />}
                {loadingMore ? 'Loading more...' : 'Load more results'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
