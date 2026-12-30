import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Clock,
  CloudUpload,
  Copy,
  Heart,
  ListMusic,
  LogIn,
  Mic2,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AlbumDetailView } from './components/AlbumDetailView';
import {
  AlbumsView,
  ArtistsView,
  ExternalCollectionDetailView,
} from './components/AlbumsArtistsViews';
import { Artwork } from './components/Artwork';
import { BrandLogo } from './components/BrandLogo';
import { CanvasVisualizer } from './components/CanvasVisualizer';
import { CatalogueDiscoverySection } from './components/CatalogueDiscoverySection';
import {
  DockedYouTubePlayer,
  type ActiveYouTubeTrack,
  type YouTubePlayerController,
} from './components/DockedYouTubePlayer';
import { ExternalServicesModal } from './components/ExternalServicesModal';
import { TamilRadioSection } from './components/TamilRadioSection';
import { MobileNav } from './components/MobileNav';
import { NowPlayingSheet } from './components/NowPlayingSheet';
import { PlayerBar, type NowPlayingTab } from './components/PlayerBar';
import {
  AddToPlaylistModal,
  PlaylistEditorModal,
} from './components/PlaylistModal';
import { PlaylistDetailView } from './components/PlaylistDetailView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthModal } from './components/AuthModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OldTamilView } from './components/OldTamilView';
import { Sidebar } from './components/Sidebar';
import { TamilCatalogueView } from './components/TamilCatalogueView';
import { TrackRow } from './components/TrackRow';
import {
  ALBUMS,
  GENRES,
  getAlbumById,
  getTrackById,
  getTracksForAlbum,
  LANGUAGES,
  TRACKS,
} from './data/catalog';
import {
  normalizeOldTamilKey,
  OLD_TAMIL_SONGS,
} from './data/oldTamilCatalog';
import {
  matchFilenameToTamilSong,
  TAMIL_MOVIE_SONGS,
} from './data/tamilMovieCatalog';
import {
  findLocalOfficialYouTubeMatch,
  isNonSongTamilVideoTitle,
  loadCuratedTamilVerifiedMap,
  loadTamilOfficialCatalog,
  type CuratedTamilVerifiedEntry,
} from './data/tamilOfficialCatalog';
import { useLibraryState } from './hooks/useLibraryState';
import { useSearchHistory } from './hooks/useSearchHistory';
import {
  buildOfficialServiceLinks,
  loadExternalMetaCache,
  saveExternalTrackMeta,
} from './lib/itunesApi';
import {
  deleteDeviceAudioTrack,
  loadAllDeviceAudioTracks,
  saveDeviceAudioFile,
} from './lib/localAudioDb';
import { fetchOldTamilCatalogue } from './lib/catalogueApi';
import {
  getSharedYouTubeCache,
  saveSharedYouTubeCache,
} from './lib/sharedYouTubeCache';
import { resolvePlayableAlternate, resolveYouTubeVideos } from './lib/youtubeApi';
import {
  loadSyncedOldTamilTracks,
  loadSyncedYouTubeLinks,
  mergeUniqueOldTamilTracks,
  rankYouTubeVideosForTrack,
  saveSyncedOldTamilTracks,
  saveSyncedYouTubeLinks,
  type SyncedYouTubeLink,
} from './lib/oldTamilSync';
import { useMediaSession } from './lib/mediaSession';
import { createDefaultPluginRegistry } from './plugins';
import type {
  AppView,
  ExternalPlaybackStatus,
  Playlist,
  Track,
  TrackLanguage,
} from './types/music';

function shuffleArray<T>(items: T[], keepFirstId?: string): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (keepFirstId) {
    const idx = copy.findIndex((item) => (item as unknown as Track).id === keepFirstId);
    if (idx > 0) {
      const [picked] = copy.splice(idx, 1);
      copy.unshift(picked);
    }
  }
  return copy;
}

export default function App() {
  const lib = useLibraryState();
  const searchHistory = useSearchHistory();

  const [view, setView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return { kind: 'home' };
    const tab = new URLSearchParams(window.location.search).get('tab')?.toLowerCase();
    switch (tab) {
      case 'tamil':
        return { kind: 'tamil' };
      case 'radio':
        return { kind: 'radio' };
      case 'search':
        return { kind: 'search' };
      case 'old-tamil':
        return { kind: 'old-tamil' };
      case 'library':
        return { kind: 'library' };
      case 'favourites':
        return { kind: 'favourites' };
      case 'albums':
        return { kind: 'albums' };
      default:
        return { kind: 'home' };
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTrigger, setSearchTrigger] = useState(0);
  const [copiedYtId, setCopiedYtId] = useState<string | null>(null);
  const [ytActive, setYtActive] = useState<ActiveYouTubeTrack | null>(null);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytLoadingTitle, setYtLoadingTitle] = useState('');
  const [ytTime, setYtTime] = useState(0);
  const [ytDuration, setYtDuration] = useState(0);
  const ytControllerRef = useRef<YouTubePlayerController | null>(null);
  const ytCacheRef = useRef<Map<string, ActiveYouTubeTrack>>(new Map());
  const playRequestIdRef = useRef(0);
  const embedFallbackTriedRef = useRef<Set<string>>(new Set());
  const [syncedOldTamilTracks, setSyncedOldTamilTracks] = useState<Track[]>(() =>
    loadSyncedOldTamilTracks()
  );
  const [tamilOfficialTracks, setTamilOfficialTracks] = useState<Track[]>([]);
  const [tamilOfficialLoading, setTamilOfficialLoading] = useState(false);
  const tamilOfficialTracksRef = useRef<Track[]>([]);
  const [curatedVerifiedMap, setCuratedVerifiedMap] = useState<
    Record<string, CuratedTamilVerifiedEntry>
  >({});
  const curatedVerifiedMapRef = useRef<Record<string, CuratedTamilVerifiedEntry>>({});
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    } catch {
      // Ignore matchMedia errors
    }
    return true;
  });
  const [syncedYouTubeLinks, setSyncedYouTubeLinks] = useState<
    Record<string, SyncedYouTubeLink>
  >(() => loadSyncedYouTubeLinks());
  const syncedYtLinksRef = useRef<Record<string, SyncedYouTubeLink>>(syncedYouTubeLinks);
  const [libraryGenre, setLibraryGenre] = useState('All');
  const [selectedLanguage, setSelectedLanguage] = useState<'All' | TrackLanguage>('All');
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetPlaylistIdRef = useRef<string | null>(null);
  const attachTargetSongRef = useRef<Track | null>(null);
  const linkedLocalMapRef = useRef<Record<string, Track>>({});
  const pluginRegistryRef = useRef(
    createDefaultPluginRegistry(() => linkedLocalMapRef.current)
  );

  // Load saved personal audio files from IndexedDB & purge expired/removed caches on mount
  useEffect(() => {
    let cancelled = false;
    try {
      window.localStorage.removeItem('iktunes_symphony_synced_v1');
      window.localStorage.removeItem('iktunes_symphony_channel_v1');
      // One-time cleanup of stale auto-cached YouTube links from older catalog versions
      // (preserves any manual user-attached links).
      const purgeFlag = 'iktunes_yt_purge_20261229b';
      if (!window.localStorage.getItem(purgeFlag)) {
        const rawLinks = window.localStorage.getItem('iktunes_yt_links_v1');
        if (rawLinks) {
          try {
            const parsed = JSON.parse(rawLinks) as Record<string, SyncedYouTubeLink>;
            const manualOnly: Record<string, SyncedYouTubeLink> = {};
            for (const [k, v] of Object.entries(parsed || {})) {
              if (v?.manual) manualOnly[k] = v;
            }
            window.localStorage.setItem('iktunes_yt_links_v1', JSON.stringify(manualOnly));
            syncedYtLinksRef.current = manualOnly;
            setSyncedYouTubeLinks(manualOnly);
          } catch {
            window.localStorage.removeItem('iktunes_yt_links_v1');
            syncedYtLinksRef.current = {};
            setSyncedYouTubeLinks({});
          }
        }
        window.localStorage.setItem(purgeFlag, '1');
      }
    } catch {
      // Ignore storage errors
    }
    void pluginRegistryRef.current.storageManager.purgeExpired();
    void loadAllDeviceAudioTracks().then((saved) => {
      if (!cancelled && saved.length > 0) {
        setLocalTracks(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-unmount lightweight opening animation so it costs 0 ongoing RAM
  useEffect(() => {
    if (!showSplash) return;
    const timer = window.setTimeout(() => setShowSplash(false), 840);
    return () => window.clearTimeout(timer);
  }, [showSplash]);

  // Load pre-verified official Tamil catalog + 100% curated Tamil YouTube map once from static JSON (0 API credits!)
  useEffect(() => {
    let cancelled = false;
    setTamilOfficialLoading(true);
    void Promise.all([loadTamilOfficialCatalog(), loadCuratedTamilVerifiedMap()])
      .then(([list, curatedMap]) => {
        if (cancelled) return;
        if (curatedMap && Object.keys(curatedMap).length > 0) {
          curatedVerifiedMapRef.current = curatedMap;
          setCuratedVerifiedMap(curatedMap);
        }
        if (Array.isArray(list) && list.length > 0) {
          tamilOfficialTracksRef.current = list;
          setTamilOfficialTracks(list);
        }
      })
      .finally(() => {
        if (!cancelled) setTamilOfficialLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Audio player state
  const [queue, setQueue] = useState<Track[]>(TAMIL_MOVIE_SONGS);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [externalStatus, setExternalStatus] =
    useState<ExternalPlaybackStatus>('idle');
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null);
  const [servicesModalOpen, setServicesModalOpen] = useState(false);

  // Merge curated Tamil movie metadata with lightweight cached official Apple Music metadata
  const [externalSongsMap, setExternalSongsMap] = useState<Record<string, Track>>(
    () => {
      const base: Record<string, Track> = {};
      TAMIL_MOVIE_SONGS.forEach((song) => {
        base[song.id] = song;
      });
      const cached = loadExternalMetaCache();
      Object.entries(cached).forEach(([id, track]) => {
        if (track && typeof track.title === 'string') {
          base[id] = base[id] ? { ...base[id], ...track } : track;
        }
      });
      loadSyncedOldTamilTracks().forEach((track) => {
        base[track.id] = base[track.id] ? { ...base[track.id], ...track } : track;
      });
      return base;
    }
  );

  useEffect(() => {
    syncedYtLinksRef.current = syncedYouTubeLinks;
  }, [syncedYouTubeLinks]);

  const handleSaveYouTubeLink = useCallback(
    (trackId: string, link: SyncedYouTubeLink) => {
      ytCacheRef.current.delete(trackId);
      setSyncedYouTubeLinks((prev) => {
        const next = { ...prev, [trackId]: link };
        syncedYtLinksRef.current = next;
        saveSyncedYouTubeLinks(next);
        return next;
      });
    },
    []
  );

  const handleImportOldTamilTracks = useCallback((incoming: Track[]): number => {
    if (incoming.length === 0) return 0;
    let added = 0;
    setSyncedOldTamilTracks((prev) => {
      const res = mergeUniqueOldTamilTracks(prev, incoming);
      added = res.addedCount;
      saveSyncedOldTamilTracks(res.merged);
      return res.merged;
    });
    setExternalSongsMap((prev) => {
      const next = { ...prev };
      incoming.forEach((t) => {
        saveExternalTrackMeta(t);
        next[t.id] = next[t.id] ? { ...next[t.id], ...t } : t;
      });
      return next;
    });
    return added;
  }, []);

  // On-demand Old Tamil background sync: ONLY runs when the user actually opens the Old Tamil view,
  // throttled to once every 7 days and backed by persistent 7-day localStorage cache (0 homepage API burst!).
  useEffect(() => {
    if (view.kind !== 'old-tamil') return;
    const BG_SYNC_KEY = 'iktunes_old_tamil_bg_sync_ts_v2';
    const BG_SYNC_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
    const controller = new AbortController();
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const lastSync = Number(window.localStorage.getItem(BG_SYNC_KEY) || '0');
          if (!Number.isFinite(lastSync) || Date.now() - lastSync > BG_SYNC_INTERVAL_MS) {
            const res = await fetchOldTamilCatalogue({
              decade: 'All',
              limit: 80,
              signal: controller.signal,
            });
            if (cancelled) return;
            if (res.data?.tracks && res.data.tracks.length > 0) {
              handleImportOldTamilTracks(res.data.tracks);
              window.localStorage.setItem(BG_SYNC_KEY, String(Date.now()));
            }
          }
        } catch {
          // Silent failure — never interrupt listening
        }
      })();
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [view.kind, handleImportOldTamilTracks]);

  // Modals / sheets
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [ytFullscreen, setYtFullscreen] = useState(false);
  const [nowPlayingTab, setNowPlayingTab] = useState<NowPlayingTab>('lyrics');
  const [playlistEditorOpen, setPlaylistEditorOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [addToPlaylistTrackId, setAddToPlaylistTrackId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Keep latest values accessible inside engine callbacks
  const stateRef = useRef({
    queue,
    currentTrack,
    repeatMode: lib.repeatMode,
    shuffle: lib.shuffle,
  });
  useEffect(() => {
    stateRef.current = {
      queue,
      currentTrack,
      repeatMode: lib.repeatMode,
      shuffle: lib.shuffle,
    };
  }, [queue, currentTrack, lib.repeatMode, lib.shuffle]);

  // Sync volume & mute to active playback engine plugin
  useEffect(() => {
    pluginRegistryRef.current.playbackEngine.setVolume(lib.volume, lib.muted);
  }, [lib.volume, lib.muted]);

  const cacheExternalTrack = useCallback((track: Track) => {
    if (!track.isExternal) return;
    saveExternalTrackMeta(track);
    setExternalSongsMap((prev) => ({
      ...prev,
      [track.id]: prev[track.id] ? { ...prev[track.id], ...track } : track,
    }));
  }, []);

  const cacheLiveTracks = useCallback((tracks: Track[]) => {
    if (tracks.length === 0) return;
    setExternalSongsMap((prev) => {
      let changed = false;
      const next = { ...prev };
      tracks.forEach((t) => {
        if (!t.isExternal) return;
        const existing = prev[t.id];
        if (
          existing &&
          existing.title === t.title &&
          existing.artist === t.artist &&
          existing.coverUrl === t.coverUrl &&
          existing.externalUrl === t.externalUrl &&
          existing.externalPreviewUrl === t.externalPreviewUrl &&
          existing.spotifyUrl === t.spotifyUrl &&
          existing.youtubeVideoId === t.youtubeVideoId
        ) {
          return;
        }
        changed = true;
        saveExternalTrackMeta(t);
        next[t.id] = existing ? { ...existing, ...t } : t;
      });
      return changed ? next : prev;
    });
  }, []);

  const startTrack = useCallback(
    (
      track: Track,
      contextQueue?: Track[],
      options?: { skipSavedYouTube?: boolean; excludeVideoIds?: string[] }
    ) => {
      if (contextQueue && contextQueue.length > 0) {
        setQueue(contextQueue);
      }
      const requestId = ++playRequestIdRef.current;
      const isStale = () => requestId !== playRequestIdRef.current;

      setCurrentTrack(track);
      setCurrentTime(0);
      lib.recordRecentPlay(track.id);

      if (track.isExternal) {
        cacheExternalTrack(track);
        setIsPlaying(false);
        setExternalStatus('loading');
        setLoadingTrackId(track.id);

        void (async () => {
          const registry = pluginRegistryRef.current;
          const localLinked = linkedLocalMapRef.current[track.id];

          // 1. User-attached local MP3 always takes highest priority
          if (localLinked?.localAudioUrl) {
            if (isStale()) return;
            setYtActive(null);
            setYtLoading(false);
            setYtFullscreen(false);
            setCurrentTrack(localLinked);
            setExternalStatus('idle');
            setLoadingTrackId(null);
            setIsPlaying(true);
            const started = await registry.playbackEngine.play(localLinked, 0);
            if (!started && !isStale()) setIsPlaying(false);
            return;
          }

          // 1b. Direct live radio stream (Radio Browser — no login required)
          if (track.isLiveStream && track.externalPreviewUrl) {
            if (isStale()) return;
            setYtActive(null);
            setYtLoading(false);
            setYtFullscreen(false);
            setCurrentTrack(track);
            const started = await registry.playbackEngine.play(track, 0);
            if (isStale()) return;
            setLoadingTrackId(null);
            setIsPlaying(started);
            setExternalStatus(started ? 'playing' : 'unavailable');
            if (!started) {
              showToast('Could not tune into this radio stream right now — try another station');
            }
            return;
          }

          // 2. Primary playback: stream the full song through the docked YouTube player inside IKtunes
          registry.playbackEngine.stop();

          const tryPlayPreviewFallback = async (reasonToast?: string) => {
            if (!track.externalPreviewUrl || isStale()) return false;
            setYtActive(null);
            setYtLoading(false);
            const started = await registry.playbackEngine.play(track, 0);
            if (isStale()) return true;
            if (started) {
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              showToast(reasonToast || 'Playing official preview audio');
              return true;
            }
            return false;
          };

          // 2a. Always prefer a verified official track.youtubeVideoId over any auto-saved
          // (non-manual) link so stale cached IDs can never replay a wrong/non-song video.
          const skipSaved = Boolean(options?.skipSavedYouTube);
          const excludeSet = new Set(options?.excludeVideoIds ?? []);
          const rawSavedYt = syncedYtLinksRef.current[track.id];
          // Drop stale auto-saved non-song links (e.g. "100 Days of...", documentaries, interviews, scenes)
          const savedYt =
            rawSavedYt &&
            !excludeSet.has(rawSavedYt.videoId) &&
            (rawSavedYt.manual || !isNonSongTamilVideoTitle(rawSavedYt.title))
              ? rawSavedYt
              : undefined;
          const curatedVerified = curatedVerifiedMapRef.current[track.id];
          const curatedDirectId =
            curatedVerified?.id &&
            /^[A-Za-z0-9_-]{11}$/.test(curatedVerified.id) &&
            !excludeSet.has(curatedVerified.id)
              ? curatedVerified.id
              : undefined;
          const verifiedDirectId =
            track.youtubeVerifiedOfficial &&
            track.youtubeVideoId &&
            !excludeSet.has(track.youtubeVideoId)
              ? track.youtubeVideoId
              : undefined;
          const fallbackTrackYtId =
            track.youtubeVideoId && !excludeSet.has(track.youtubeVideoId)
              ? track.youtubeVideoId
              : undefined;
          const directYtId = skipSaved
            ? undefined
            : (savedYt?.manual ? savedYt.videoId : undefined) ||
              (savedYt?.verifiedFallback ? savedYt.videoId : undefined) ||
              curatedDirectId ||
              verifiedDirectId ||
              fallbackTrackYtId ||
              savedYt?.videoId;
          const syncedCoverForYt = (videoId: string) => {
            const ytThumb = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
            // Never keep a stale YouTube thumbnail pointing at a different videoId
            if (!track.coverUrl || /i\.ytimg\.com\/vi\//i.test(track.coverUrl)) {
              return ytThumb;
            }
            return track.coverUrl;
          };
          if (directYtId && /^[A-Za-z0-9_-]{11}$/.test(directYtId)) {
            if (isStale()) return;
            const directEntry: ActiveYouTubeTrack = {
              trackId: track.id,
              videoId: directYtId,
              title: track.title,
              artist:
                directYtId === curatedDirectId
                  ? curatedVerified?.c || track.youtubeChannel || track.singer || track.artist
                  : directYtId === track.youtubeVideoId
                    ? track.youtubeChannel || track.singer || track.artist
                    : savedYt?.channelTitle || track.youtubeChannel || track.singer || track.artist,
              coverUrl: syncedCoverForYt(directYtId),
              watchUrl:
                directYtId === savedYt?.videoId
                  ? savedYt.watchUrl || `https://music.youtube.com/watch?v=${encodeURIComponent(directYtId)}`
                  : track.youtubeUrl ||
                    `https://music.youtube.com/watch?v=${encodeURIComponent(directYtId)}`,
              candidateIndex: 0,
            };
            ytCacheRef.current.set(track.id, directEntry);
            setYtActive(directEntry);
            setYtLoading(false);
            setLoadingTrackId(null);
            setIsPlaying(true);
            setExternalStatus('playing');
            return;
          }

          const cachedYt = skipSaved ? undefined : ytCacheRef.current.get(track.id);
          if (cachedYt) {
            if (isStale()) return;
            setYtActive(cachedYt);
            setYtLoading(false);
            setLoadingTrackId(null);
            setIsPlaying(true);
            setExternalStatus('playing');
            return;
          }

          // 2a-local. Check pre-verified curated map + official Tamil catalog in-memory (0 YouTube API credits!)
          const isTamilTrack =
            track.language === 'Tamil' ||
            track.id.startsWith('tm-') ||
            track.id.startsWith('old-') ||
            track.id.startsWith('ot-') ||
            track.id.startsWith('tamil-off-');
          if (!skipSaved && isTamilTrack) {
            const curatedHit = curatedVerifiedMapRef.current[track.id];
            if (curatedHit?.id && /^[A-Za-z0-9_-]{11}$/.test(curatedHit.id)) {
              if (isStale()) return;
              const matchedEntry: ActiveYouTubeTrack = {
                trackId: track.id,
                videoId: curatedHit.id,
                title: track.title,
                artist: curatedHit.c || track.singer || track.artist,
                coverUrl: syncedCoverForYt(curatedHit.id),
                watchUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(curatedHit.id)}`,
                candidateIndex: 0,
              };
              ytCacheRef.current.set(track.id, matchedEntry);
              setYtActive(matchedEntry);
              setYtLoading(false);
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              return;
            }
          }
          if (!skipSaved && isTamilTrack && tamilOfficialTracksRef.current.length > 0) {
            const localOfficial = findLocalOfficialYouTubeMatch(
              track,
              tamilOfficialTracksRef.current,
              excludeSet
            );
            if (localOfficial?.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(localOfficial.youtubeVideoId)) {
              if (isStale()) return;
              const matchedEntry: ActiveYouTubeTrack = {
                trackId: track.id,
                videoId: localOfficial.youtubeVideoId,
                title: track.title,
                artist: localOfficial.youtubeChannel || track.singer || track.artist,
                coverUrl: syncedCoverForYt(localOfficial.youtubeVideoId),
                watchUrl:
                  localOfficial.youtubeUrl ||
                  `https://music.youtube.com/watch?v=${encodeURIComponent(localOfficial.youtubeVideoId)}`,
                candidateIndex: 0,
              };
              ytCacheRef.current.set(track.id, matchedEntry);
              setYtActive(matchedEntry);
              setYtLoading(false);
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              return;
            }
          }

          setYtLoading(true);
          setYtLoadingTitle(track.title);

          // 2b. Check shared Firestore cache (0 YouTube API quota — shared across all users)
          if (!skipSaved) {
            const shared = await getSharedYouTubeCache(track.id);
            if (isStale()) return;
            if (
              shared &&
              /^[A-Za-z0-9_-]{11}$/.test(shared.videoId) &&
              !isNonSongTamilVideoTitle(shared.title)
            ) {
              const sharedWatchUrl = `https://music.youtube.com/watch?v=${encodeURIComponent(shared.videoId)}`;
              const sharedEntry: ActiveYouTubeTrack = {
                trackId: track.id,
                videoId: shared.videoId,
                title: shared.isOfficialChannel ? track.title : shared.title || track.title,
                artist: shared.channelTitle || track.singer || track.artist,
                similarMatch: !shared.isOfficialChannel,
                coverUrl: syncedCoverForYt(shared.videoId),
                watchUrl: sharedWatchUrl,
                candidateIndex: 0,
              };
              ytCacheRef.current.set(track.id, sharedEntry);
              handleSaveYouTubeLink(track.id, {
                videoId: shared.videoId,
                watchUrl: sharedWatchUrl,
                title: shared.title || track.title,
                channelTitle: shared.channelTitle || 'YouTube',
                isOfficialChannel: shared.isOfficialChannel,
                manual: false,
                syncedAt: Date.now(),
              });
              setYtActive(sharedEntry);
              setYtLoading(false);
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              return;
            }
          }

          // Zero-API guarantee for ALL Tamil songs: never play a 30s preview or say "not in offline library".
          // First check local verified catalog (excluding any failed videoIds), then automatically
          // resolve an embed-verified alternate upload via /api/youtube/resolve-playable (0 Data API credits!).
          if (isTamilTrack) {
            const nearCatalog =
              tamilOfficialTracksRef.current.length > 0
                ? findLocalOfficialYouTubeMatch(track, tamilOfficialTracksRef.current, excludeSet)
                : null;
            if (
              nearCatalog?.youtubeVideoId &&
              /^[A-Za-z0-9_-]{11}$/.test(nearCatalog.youtubeVideoId) &&
              !excludeSet.has(nearCatalog.youtubeVideoId)
            ) {
              if (isStale()) return;
              const nearEntry: ActiveYouTubeTrack = {
                trackId: track.id,
                videoId: nearCatalog.youtubeVideoId,
                title: track.title,
                artist: nearCatalog.youtubeChannel || track.singer || track.artist,
                coverUrl: syncedCoverForYt(nearCatalog.youtubeVideoId),
                watchUrl:
                  nearCatalog.youtubeUrl ||
                  `https://music.youtube.com/watch?v=${encodeURIComponent(nearCatalog.youtubeVideoId)}`,
                candidateIndex: 0,
              };
              ytCacheRef.current.set(track.id, nearEntry);
              setYtActive(nearEntry);
              setYtLoading(false);
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              return;
            }

            const cleanQ = (raw?: string) =>
              (raw || '')
                .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
                .replace(/\b(4k|hd|lyric(?:al)?\s*video|video\s*song|audio\s*song|full\s*video|music\s*video|official)\b/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            const qTitle = cleanQ(track.title) || track.title.trim();
            const qMovie = cleanQ(track.movie || track.albumTitle);
            const altQuery = `${qTitle} ${qMovie && !qTitle.toLowerCase().includes(qMovie.toLowerCase()) ? qMovie : ''} tamil song`
              .replace(/\s+/g, ' ')
              .trim();
            const alt = await resolvePlayableAlternate(altQuery, Array.from(excludeSet));
            if (isStale()) return;
            if (alt?.videoId && !excludeSet.has(alt.videoId)) {
              const altEntry: ActiveYouTubeTrack = {
                trackId: track.id,
                videoId: alt.videoId,
                title: track.title,
                artist: alt.channelTitle || track.singer || track.artist,
                similarMatch: !alt.isOfficialChannel,
                coverUrl: syncedCoverForYt(alt.videoId),
                watchUrl: alt.watchUrl,
                candidateIndex: 0,
              };
              ytCacheRef.current.set(track.id, altEntry);
              handleSaveYouTubeLink(track.id, {
                videoId: alt.videoId,
                watchUrl: alt.watchUrl,
                title: alt.title || track.title,
                channelTitle: alt.channelTitle || 'YouTube',
                isOfficialChannel: alt.isOfficialChannel,
                manual: false,
                verifiedFallback: true,
                syncedAt: Date.now(),
              });
              setYtActive(altEntry);
              setYtLoading(false);
              setLoadingTrackId(null);
              setIsPlaying(true);
              setExternalStatus('playing');
              return;
            }

            setYtLoading(false);
            registry.playbackEngine.stop();
            setLoadingTrackId(null);
            setIsPlaying(false);
            setExternalStatus('unavailable');
            showToast('Could not play this song right now — tap play to retry.');
            return;
          }

          // Clean noisy metadata suffixes so YouTube returns accurate non-Tamil songs
          const cleanPart = (raw?: string) =>
            (raw || '')
              .replace(/\([^)]*(original|soundtrack|motion picture|from|remaster|single|version|deluxe|ep)[^)]*\)/gi, ' ')
              .replace(/\[[^\]]*\]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          const primaryTitle = cleanPart(track.title) || track.title.trim();
          const primaryMovie = cleanPart(track.movie || track.albumTitle);
          const primaryArtist = cleanPart(track.composer || track.singer || track.artist)
            .split(/[,&·]/)[0]
            ?.trim() || '';

          const primaryQuery = [primaryTitle, primaryMovie, primaryArtist]
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();

          // Strict single-call maximum: never fire a second fallback search.list call (cuts worst-case quota by 50%)
          const resolved = await resolveYouTubeVideos(primaryQuery, 12, 16);
          if (isStale()) return;

          const ytRes = { videos: resolved.official, configured: resolved.configured, error: resolved.error };
          const communityRes = { videos: resolved.community, configured: resolved.configured, error: resolved.error };

          const excludeVideoId = skipSaved ? (savedYt?.videoId || track.youtubeVideoId) : undefined;
          const filterExcluded = (list: typeof ytRes.videos) =>
            excludeVideoId ? list.filter((v) => v.videoId !== excludeVideoId) : list;

          const officialVideos = filterExcluded(ytRes.videos);
          const communityVideos = filterExcluded(communityRes.videos);

          const isValidSongDuration = (durationSec: number) =>
            durationSec >= 60 && durationSec <= 900;
          const isFallbackDuration = (durationSec: number) =>
            durationSec > 0 && durationSec <= 1200;

          const officialRanked = rankYouTubeVideosForTrack(track, officialVideos);
          const communityRanked = rankYouTubeVideosForTrack(track, communityVideos);

          type RankedCandidate = (typeof officialRanked)[number];
          const isStrong = (c: RankedCandidate | undefined) =>
            Boolean(c && c.overlap >= 0.7 && isValidSongDuration(c.video.durationSec));
          const isNear = (c: RankedCandidate | undefined) =>
            Boolean(
              c &&
                (c.overlap >= 0.25 || c.movieMatch || c.artistMatch || c.composerMatch) &&
                isValidSongDuration(c.video.durationSec)
            );
          const isPlayable = (c: RankedCandidate | undefined) =>
            Boolean(c && isValidSongDuration(c.video.durationSec));
          const isAnyPlayable = (c: RankedCandidate | undefined) =>
            Boolean(c && isFallbackDuration(c.video.durationSec));

          let communityFallback = false;
          let nearFallback = false;
          let best: RankedCandidate | undefined;
          let playableVideos = officialVideos;

          const officialStrong = officialRanked.find(isStrong);
          const communityStrong = communityRanked.find(isStrong);
          const officialNear = officialRanked.find(isNear);
          const communityNear = communityRanked.find(isNear);

          if (officialStrong) {
            best = officialStrong;
          } else if (communityStrong) {
            best = communityStrong;
            communityFallback = true;
            playableVideos = communityVideos;
          } else if (officialNear) {
            best = officialNear;
            nearFallback = true;
          } else if (communityNear) {
            best = communityNear;
            communityFallback = true;
            nearFallback = true;
            playableVideos = communityVideos;
          } else {
            // Final fallback: play the closest valid song returned by YouTube (official first, then community)
            const officialAny = officialRanked.find(isPlayable) || officialRanked.find(isAnyPlayable);
            const communityAny = communityRanked.find(isPlayable) || communityRanked.find(isAnyPlayable);
            if (officialAny) {
              best = officialAny;
              nearFallback = true;
            } else if (communityAny) {
              best = communityAny;
              communityFallback = true;
              nearFallback = true;
              playableVideos = communityVideos;
            }
          }

          if (ytRes.configured && best) {
            const top = best.video;
            const similar = nearFallback || !best.exactTitle;
            const artistLabel = nearFallback
              ? `Similar match · ${top.channelTitle}`
              : communityFallback
                ? `Community upload · ${top.channelTitle}`
                : similar
                  ? `Similar song · ${top.channelTitle}`
                  : (track.singer || track.artist);

            // Put the selected best video FIRST so Alt Version always switches to a different video
            const uniquePool = [
              top,
              ...officialVideos,
              ...communityVideos,
              ...playableVideos,
            ];
            const dedupedCandidates = [...new Map(
              uniquePool
                .filter((v) => v.videoId === top.videoId || isFallbackDuration(v.durationSec))
                .map((v) => [v.videoId, v] as const)
            ).values()].map((v) => ({
              videoId: v.videoId,
              title: v.title,
              channelTitle: v.channelTitle,
              watchUrl: v.watchUrl,
            }));

            const entry: ActiveYouTubeTrack = {
              trackId: track.id,
              videoId: top.videoId,
              title: (similar || communityFallback) ? top.title : track.title,
              artist: artistLabel,
              similarMatch: similar,
              communityUpload: communityFallback,
              coverUrl: track.coverUrl || top.thumbnailUrl,
              watchUrl: top.watchUrl,
              candidates: dedupedCandidates,
              candidateIndex: 0,
            };
            ytCacheRef.current.set(track.id, entry);
            // Auto-persist only strong official-label matches so future plays are instant
            // while weaker similar/community matches remain upgradeable.
            if (!communityFallback && !nearFallback) {
              handleSaveYouTubeLink(track.id, {
                videoId: top.videoId,
                watchUrl: top.watchUrl,
                title: top.title,
                channelTitle: top.channelTitle,
                isOfficialChannel: Boolean(top.isOfficialChannel ?? true),
                manual: false,
                syncedAt: Date.now(),
              });
              void saveSharedYouTubeCache({
                trackId: track.id,
                videoId: top.videoId,
                title: top.title,
                channelTitle: top.channelTitle,
                isOfficialChannel: Boolean(top.isOfficialChannel ?? true),
              });
            }
            setYtActive(entry);
            setYtLoading(false);
            setLoadingTrackId(null);
            setIsPlaying(true);
            setExternalStatus('playing');
            if (nearFallback) {
              showToast(`Playing similar match: ${top.title}`);
            }
            return;
          }

          // Fallback to official 30s preview audio when YouTube returns no playable match or is rate-limited
          const previewStarted = await tryPlayPreviewFallback(
            ytRes.error || communityRes.error
              ? 'YouTube busy — playing official preview audio'
              : 'Playing official preview audio'
          );
          if (previewStarted || isStale()) return;

          const lastSearchError = ytRes.error || communityRes.error;
          setYtLoading(false);
          registry.playbackEngine.stop();
          setLoadingTrackId(null);
          setIsPlaying(false);
          setExternalStatus('unavailable');
          showToast(
            !ytRes.configured
              ? 'Official YouTube search is not configured right now.'
              : lastSearchError || 'Could not find a playable upload for this song right now.'
          );
          return;
        })();
        return;
      }

      setYtActive(null);
      setYtLoading(false);

      setExternalStatus('idle');
      setLoadingTrackId(null);
      setIsPlaying(true);
      void pluginRegistryRef.current.playbackEngine.play(track, 0).then((started) => {
        if (!started) setIsPlaying(false);
      });
    },
    [cacheExternalTrack, handleSaveYouTubeLink, lib.recordRecentPlay, showToast]
  );

  const linkedLocalMap = useMemo(() => {
    const map: Record<string, Track> = {};
    localTracks.forEach((t) => {
      if (t.linkedExternalId) {
        map[t.linkedExternalId] = t;
      }
    });
    return map;
  }, [localTracks]);

  useEffect(() => {
    linkedLocalMapRef.current = linkedLocalMap;
  }, [linkedLocalMap]);

  const handlePlayOrToggleTrack = useCallback(
    (track: Track, contextQueue?: Track[]) => {
      const resolvedTrack = track.isExternal
        ? linkedLocalMap[track.id] ?? externalSongsMap[track.id] ?? track
        : track;
      const resolvedQueue = contextQueue?.map((item) =>
        item.isExternal ? linkedLocalMap[item.id] ?? externalSongsMap[item.id] ?? item : item
      );

      const willUseYouTube =
        resolvedTrack.isExternal &&
        !resolvedTrack.isLiveStream &&
        !linkedLocalMap[resolvedTrack.id]?.localAudioUrl;

      const openFullscreenForTrack = () => {
        if (willUseYouTube) {
          setNowPlayingOpen(false);
          setYtFullscreen(true);
        } else {
          setYtFullscreen(false);
          setNowPlayingTab('lyrics');
          setNowPlayingOpen(true);
        }
      };

      if (currentTrack?.id === resolvedTrack.id) {
        const engine = pluginRegistryRef.current.playbackEngine;
        if (resolvedTrack.isExternal && externalStatus === 'loading') {
          openFullscreenForTrack();
          return;
        }
        if (isPlaying) {
          engine.pause();
          setIsPlaying(false);
          if (resolvedTrack.isExternal) setExternalStatus('paused');
        } else if (resolvedTrack.isExternal) {
          openFullscreenForTrack();
          startTrack(resolvedTrack, resolvedQueue);
        } else {
          openFullscreenForTrack();
          setIsPlaying(true);
          void engine.play(resolvedTrack, engine.getCurrentTime()).then((started) => {
            if (!started) setIsPlaying(false);
          });
        }
        return;
      }
      openFullscreenForTrack();
      startTrack(resolvedTrack, resolvedQueue);
    },
    [currentTrack, isPlaying, externalStatus, externalSongsMap, linkedLocalMap, startTrack]
  );

  const handleTogglePlay = useCallback(() => {
    const active = currentTrack ?? TAMIL_MOVIE_SONGS[0];
    if (!active) return;
    if (ytActive && ytControllerRef.current) {
      if (isPlaying) {
        ytControllerRef.current.pause();
      } else {
        ytControllerRef.current.play();
      }
      return;
    }
    if (active.isExternal) {
      handlePlayOrToggleTrack(externalSongsMap[active.id] ?? active);
      return;
    }
    const engine = pluginRegistryRef.current.playbackEngine;
    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      setCurrentTrack(active);
      setIsPlaying(true);
      lib.recordRecentPlay(active.id);
      void engine
        .play(active, engine.getCurrentTime() || currentTime)
        .then((started) => {
          if (!started) setIsPlaying(false);
        });
    }
  }, [
    currentTrack,
    ytActive,
    isPlaying,
    currentTime,
    externalSongsMap,
    handlePlayOrToggleTrack,
    lib.recordRecentPlay,
  ]);

  const handleNext = useCallback(
    (fromAutoEnd = false) => {
      const { queue: activeQ, currentTrack: activeT, repeatMode, shuffle } =
        stateRef.current;
      const list = activeQ.length > 0 ? activeQ : TAMIL_MOVIE_SONGS;
      if (!activeT) return;

      const engine = pluginRegistryRef.current.playbackEngine;
      if (fromAutoEnd) {
        if (repeatMode === 'one') {
          setCurrentTime(0);
          setIsPlaying(true);
          void engine.play(activeT, 0);
          return;
        }
        // Keep the finished song active until the user chooses or skips to the next song
        engine.pause();
        setIsPlaying(false);
        setCurrentTime(0);
        if (activeT.isExternal) {
          setExternalStatus('paused');
        }
        return;
      }

      const idx = list.findIndex((t) => t.id === activeT.id);
      if (shuffle && list.length > 1) {
        const candidates = list.filter((t) => t.id !== activeT.id);
        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        startTrack(picked);
        return;
      }

      const nextIdx = idx + 1;
      if (nextIdx >= list.length) {
        startTrack(list[0]);
      } else {
        startTrack(list[nextIdx]);
      }
    },
    [startTrack]
  );

  const handlePrev = useCallback(() => {
    const { queue: activeQ, currentTrack: activeT } = stateRef.current;
    const list = activeQ.length > 0 ? activeQ : TAMIL_MOVIE_SONGS;
    if (!activeT) return;

    const engine = pluginRegistryRef.current.playbackEngine;
    if (engine.getCurrentTime() > 3.5) {
      engine.seek(0);
      setCurrentTime(0);
      return;
    }

    const idx = list.findIndex((t) => t.id === activeT.id);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    startTrack(list[prevIdx]);
  }, [startTrack]);

  const handleSeek = useCallback(
    (seconds: number) => {
      if (ytActive && ytControllerRef.current) {
        const maxDur = ytDuration || stateRef.current.currentTrack?.durationSec || 0;
        const clamped =
          Number.isFinite(seconds) && maxDur > 0
            ? Math.max(0, Math.min(maxDur, seconds))
            : Math.max(0, Number.isFinite(seconds) ? seconds : 0);
        setYtTime(clamped);
        ytControllerRef.current.seekTo(clamped);
        return;
      }
      const maxDuration = stateRef.current.currentTrack?.durationSec ?? 0;
      const safeSeconds =
        Number.isFinite(seconds) && maxDuration > 0
          ? Math.max(0, Math.min(maxDuration, seconds))
          : Math.max(0, Number.isFinite(seconds) ? seconds : 0);
      setCurrentTime(safeSeconds);
      pluginRegistryRef.current.playbackEngine.seek(safeSeconds);
    },
    [ytActive, ytDuration]
  );

  const handleReplay = useCallback(() => {
    const active = stateRef.current.currentTrack;
    if (!active || active.isLiveStream) return;
    const engine = pluginRegistryRef.current.playbackEngine;
    setCurrentTime(0);
    setIsPlaying(true);
    engine.seek(0);
    void engine.play(active, 0).then((started) => {
      if (!started) setIsPlaying(false);
    });
  }, []);

  const handleStopPlayback = useCallback(() => {
    pluginRegistryRef.current.playbackEngine.stop();
    setIsPlaying(false);
    setCurrentTime(0);
    setExternalStatus('paused');
  }, []);

  const handleMoveQueueItem = useCallback((index: number, direction: 'up' | 'down') => {
    setQueue((prev) => {
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const handleRemoveQueueItem = useCallback(
    (index: number) => {
      setQueue((prev) => prev.filter((_, i) => i !== index));
      showToast('Removed track from queue');
    },
    [showToast]
  );

  const handleClearUpcomingQueue = useCallback(() => {
    setQueue((prev) => {
      const active = stateRef.current.currentTrack;
      if (!active) return prev;
      return [active];
    });
    showToast('Cleared upcoming queue');
  }, [showToast]);

  // Wire playback engine callbacks
  useEffect(() => {
    const cbs = {
      onTimeUpdate: (time: number) => setCurrentTime(time),
      onEnded: () => handleNext(true),
      onExternalStatus: (status: ExternalPlaybackStatus) => {
        setExternalStatus(status);
        if (status === 'playing') setIsPlaying(true);
        if (status === 'paused' || status === 'unavailable') setIsPlaying(false);
      },
    };
    pluginRegistryRef.current.playbackEngine.setCallbacks(cbs);
  }, [handleNext]);

  // Wire Media Session API for lock-screen, notification shade & media-key background controls
  useMediaSession({
    track: currentTrack,
    isPlaying,
    currentTime: ytActive ? ytTime : currentTime,
    durationSec: ytActive ? ytDuration || currentTrack?.durationSec || 0 : currentTrack?.durationSec ?? 0,
    onPlay: () => {
      if (ytActive && ytControllerRef.current) {
        ytControllerRef.current.play();
        return;
      }
      if (!isPlaying) handleTogglePlay();
    },
    onPause: () => {
      if (ytActive && ytControllerRef.current) {
        ytControllerRef.current.pause();
        return;
      }
      if (isPlaying) handleTogglePlay();
    },
    onPrev: handlePrev,
    onNext: () => handleNext(false),
    onSeek: handleSeek,
    onStop: handleStopPlayback,
  });

  // Keep native audio / radio streams alive when returning from background or waking screen
  const wasNativePlayingRef = useRef(false);
  useEffect(() => {
    const handleVisibility = () => {
      if (ytActive) return;
      const active = stateRef.current.currentTrack;
      if (!active) return;
      if (document.hidden) {
        wasNativePlayingRef.current = isPlaying;
        return;
      }
      if (wasNativePlayingRef.current) {
        const engine = pluginRegistryRef.current.playbackEngine;
        void engine.play(active, engine.getCurrentTime()).then((started) => {
          if (started) setIsPlaying(true);
        });
      }
    };
    const handleOnline = () => {
      if (ytActive) return;
      const active = stateRef.current.currentTrack;
      if (active?.isLiveStream && wasNativePlayingRef.current) {
        const engine = pluginRegistryRef.current.playbackEngine;
        void engine.play(active, 0).then((started) => {
          if (started) setIsPlaying(true);
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [ytActive, isPlaying]);

  // Clean up audio on unmount
  useEffect(() => {
    const engine = pluginRegistryRef.current.playbackEngine;
    return () => {
      engine.stop();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'KeyM') {
        lib.toggleMute();
      } else if (e.code === 'ArrowRight' && currentTrack) {
        handleSeek(Math.min(currentTrack.durationSec, currentTime + 5));
      } else if (e.code === 'ArrowLeft' && currentTrack) {
        handleSeek(Math.max(0, currentTime - 5));
      } else if (e.code === 'Escape') {
        if (ytFullscreen) {
          setYtFullscreen(false);
        } else if (nowPlayingOpen) {
          setNowPlayingOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    lib.toggleMute,
    handleSeek,
    currentTrack,
    currentTime,
    nowPlayingOpen,
    ytFullscreen,
  ]);

  const navigate = useCallback((next: AppView) => {
    setView(next);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const externalTracksList = useMemo(
    () => Object.values(externalSongsMap),
    [externalSongsMap]
  );

  const oldTamilSongs = useMemo(() => {
    const base = OLD_TAMIL_SONGS.map((seed) => externalSongsMap[seed.id] ?? seed);
    const syncedResolved = syncedOldTamilTracks.map(
      (t) => externalSongsMap[t.id] ?? t
    );
    const merged = mergeUniqueOldTamilTracks(base, syncedResolved).merged;
    return merged.map((song) => {
      const curatedHit = curatedVerifiedMap[song.id];
      if (curatedHit?.id && /^[A-Za-z0-9_-]{11}$/.test(curatedHit.id)) {
        return {
          ...song,
          durationSec: curatedHit.d > 60 ? curatedHit.d : song.durationSec,
          fullDurationSec: curatedHit.d > 60 ? curatedHit.d : song.fullDurationSec,
          coverUrl: `https://i.ytimg.com/vi/${encodeURIComponent(curatedHit.id)}/hqdefault.jpg`,
          youtubeVideoId: curatedHit.id,
          youtubeUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(curatedHit.id)}`,
          youtubeChannel: curatedHit.c || song.youtubeChannel,
          youtubeVerifiedOfficial: Boolean(curatedHit.o),
        };
      }
      if (song.youtubeVideoId || tamilOfficialTracks.length === 0) return song;
      const hit = findLocalOfficialYouTubeMatch(song, tamilOfficialTracks);
      if (!hit?.youtubeVideoId) return song;
      return {
        ...song,
        durationSec: hit.durationSec > 60 ? hit.durationSec : song.durationSec,
        coverUrl: `https://i.ytimg.com/vi/${encodeURIComponent(hit.youtubeVideoId)}/hqdefault.jpg`,
        youtubeVideoId: hit.youtubeVideoId,
        youtubeUrl: hit.youtubeUrl,
        youtubeChannel: hit.youtubeChannel,
        youtubeVerifiedOfficial: true,
      };
    });
  }, [externalSongsMap, syncedOldTamilTracks, tamilOfficialTracks, curatedVerifiedMap]);

  const curatedTamilMovieSongs = useMemo(() => {
    const base = TAMIL_MOVIE_SONGS.map((seed) => {
      const saved = externalSongsMap[seed.id];
      if (!saved) return seed;
      // Preserve verified curated YouTube ID, duration, and thumbnail over stale metadata snapshots
      if (seed.youtubeVerifiedOfficial && seed.youtubeVideoId) {
        return {
          ...saved,
          ...seed,
        };
      }
      return saved;
    }).map((song) => {
      const curatedHit = curatedVerifiedMap[song.id];
      if (curatedHit?.id && /^[A-Za-z0-9_-]{11}$/.test(curatedHit.id)) {
        return {
          ...song,
          durationSec: curatedHit.d > 60 ? curatedHit.d : song.durationSec,
          fullDurationSec: curatedHit.d > 60 ? curatedHit.d : song.fullDurationSec,
          coverUrl: `https://i.ytimg.com/vi/${encodeURIComponent(curatedHit.id)}/hqdefault.jpg`,
          youtubeVideoId: curatedHit.id,
          youtubeUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(curatedHit.id)}`,
          youtubeChannel: curatedHit.c || song.youtubeChannel,
          youtubeVerifiedOfficial: Boolean(curatedHit.o),
        };
      }
      if (song.youtubeVideoId || tamilOfficialTracks.length === 0) return song;
      const hit = findLocalOfficialYouTubeMatch(song, tamilOfficialTracks);
      if (!hit?.youtubeVideoId) return song;
      return {
        ...song,
        durationSec: hit.durationSec > 60 ? hit.durationSec : song.durationSec,
        coverUrl: `https://i.ytimg.com/vi/${encodeURIComponent(hit.youtubeVideoId)}/hqdefault.jpg`,
        youtubeVideoId: hit.youtubeVideoId,
        youtubeUrl: hit.youtubeUrl,
        youtubeChannel: hit.youtubeChannel,
        youtubeVerifiedOfficial: true,
      };
    });
    const seen = new Set(base.map((s) => normalizeOldTamilKey(s.title, s.movie || s.albumTitle)));
    const dedupedOld = oldTamilSongs.filter(
      (s) => !seen.has(normalizeOldTamilKey(s.title, s.movie || s.albumTitle))
    );
    return [...base, ...dedupedOld];
  }, [externalSongsMap, oldTamilSongs, tamilOfficialTracks, curatedVerifiedMap]);

  const latestTamilHits = useMemo(
    () =>
      curatedTamilMovieSongs
        .filter((s) => s.year >= 2024)
        .sort((a, b) => b.year - a.year)
        .slice(0, 8),
    [curatedTamilMovieSongs]
  );

  const lookupExtraTracks = useMemo(
    () => [
      ...localTracks,
      ...externalTracksList,
      ...tamilOfficialTracks,
    ],
    [localTracks, externalTracksList, tamilOfficialTracks]
  );

  const handleToggleFavWithToast = useCallback(
    (trackId: string, trackObj?: Track) => {
      if (trackObj?.isExternal) cacheExternalTrack(trackObj);
      const track = trackObj ?? getTrackById(trackId, lookupExtraTracks);
      const added = lib.toggleFavourite(trackId);
      if (track) {
        showToast(
          added
            ? `Saved “${track.title}” to favourites`
            : `Removed “${track.title}” from favourites`
        );
      }
    },
    [cacheExternalTrack, lib.toggleFavourite, lookupExtraTracks, showToast]
  );

  const handleOpenCreatePlaylist = () => {
    setEditingPlaylist(null);
    setPlaylistEditorOpen(true);
  };

  const handleSavePlaylist = (data: {
    name: string;
    description: string;
    accentHex: string;
  }) => {
    if (editingPlaylist) {
      lib.updatePlaylist(editingPlaylist.id, data);
      showToast(`Updated “${data.name}”`);
      setEditingPlaylist(null);
    } else {
      const created = lib.createPlaylist(data.name, data.description, data.accentHex);
      showToast(`Created playlist “${created.name}”`);
      navigate({ kind: 'playlist', playlistId: created.id });
    }
  };

  const handleAddTrackToPlaylist = (playlistId: string, trackId: string) => {
    const added = lib.addTrackToPlaylist(playlistId, trackId);
    const pl = lib.playlists.find((p) => p.id === playlistId);
    const trk = getTrackById(trackId, lookupExtraTracks);
    if (pl && trk) {
      showToast(
        added ? `Added “${trk.title}” to ${pl.name}` : `Already in ${pl.name}`
      );
    }
  };

  // Derived lists including user-uploaded personal audio tracks
  const allTracks = useMemo(() => [...localTracks, ...TRACKS], [localTracks]);

  const recentTracks = useMemo(
    () =>
      lib.recentPlays
        .map((entry) => getTrackById(entry.trackId, lookupExtraTracks))
        .filter((t): t is Track => Boolean(t)),
    [lib.recentPlays, lookupExtraTracks]
  );

  const favouriteTracks = useMemo(
    () =>
      lib.favouriteIds
        .map((id) => getTrackById(id, lookupExtraTracks))
        .filter((t): t is Track => Boolean(t)),
    [lib.favouriteIds, lookupExtraTracks]
  );

  // Recently Added: newest device audio files + newest saved favourite tracks (deduped)
  const recentlyAddedTracks = useMemo(() => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const t of [...localTracks, ...favouriteTracks]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      combined.push(t);
      if (combined.length >= 8) break;
    }
    return combined;
  }, [localTracks, favouriteTracks]);

  const filteredLibraryTracks = useMemo(() => {
    return allTracks.filter((t) => {
      if (selectedLanguage !== 'All' && t.language !== selectedLanguage) return false;
      if (libraryGenre !== 'All' && t.genre !== libraryGenre) return false;
      return true;
    });
  }, [allTracks, selectedLanguage, libraryGenre]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return {
      tracks: allTracks.filter((t) => {
        if (selectedLanguage !== 'All' && t.language !== selectedLanguage) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.subtitle?.toLowerCase().includes(q) ?? false) ||
          t.artist.toLowerCase().includes(q) ||
          t.albumTitle.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.language.toLowerCase().includes(q) ||
          (t.raga?.toLowerCase().includes(q) ?? false)
        );
      }),
      albums: ALBUMS.filter((a) => {
        if (selectedLanguage === 'My Files') return false;
        if (selectedLanguage !== 'All' && a.language !== selectedLanguage) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          (a.subtitle?.toLowerCase().includes(q) ?? false) ||
          a.artist.toLowerCase().includes(q) ||
          a.genre.toLowerCase().includes(q) ||
          a.language.toLowerCase().includes(q)
        );
      }),
      tamilMovieSongs:
        selectedLanguage === 'English' || selectedLanguage === 'My Files'
          ? []
          : curatedTamilMovieSongs.filter((s) => {
              if (!q) return false;
              return (
                s.title.toLowerCase().includes(q) ||
                (s.movie?.toLowerCase().includes(q) ?? false) ||
                (s.singer?.toLowerCase().includes(q) ?? false) ||
                (s.composer?.toLowerCase().includes(q) ?? false) ||
                (s.actor?.toLowerCase().includes(q) ?? false) ||
                (s.decade?.toLowerCase().includes(q) ?? false) ||
                (s.era?.toLowerCase().includes(q) ?? false) ||
                (s.lyricist?.toLowerCase().includes(q) ?? false) ||
                String(s.year).includes(q)
              );
            }),
    };
  }, [allTracks, curatedTamilMovieSongs, searchQuery, selectedLanguage]);

  const handleAttachLocalMp3 = useCallback((song: Track) => {
    attachTargetSongRef.current = song;
    uploadTargetPlaylistIdRef.current = null;
    fileInputRef.current?.click();
  }, []);

  const handleUploadFiles = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      const targetPlaylistId = uploadTargetPlaylistIdRef.current;
      const attachTarget = attachTargetSongRef.current;
      uploadTargetPlaylistIdRef.current = null;
      attachTargetSongRef.current = null;
      if (files.length === 0) return;

      const selectedFiles = attachTarget ? [files[0]] : files;
      let autoMatchedCount = 0;

      selectedFiles.forEach((file) => {
        // When importing in bulk, auto-link filenames that match curated Tamil catalogue songs
        const matchedSong = attachTarget
          ? attachTarget
          : matchFilenameToTamilSong(file.name, curatedTamilMovieSongs);
        if (!attachTarget && matchedSong) {
          autoMatchedCount += 1;
        }

        const cleanTitle = matchedSong
          ? matchedSong.title
          : file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
        const artistName = matchedSong
          ? matchedSong.singer || matchedSong.artist
          : 'My Device';
        const albumName = matchedSong
          ? matchedSong.movie || matchedSong.albumTitle
          : 'Saved on Device';
        const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const tempUrl = URL.createObjectURL(file);

        const probe = new Audio();
        probe.preload = 'metadata';
        probe.src = tempUrl;

        let settled = false;
        const persist = (durationSec: number) => {
          if (settled) return;
          settled = true;
          URL.revokeObjectURL(tempUrl);

          void saveDeviceAudioFile({
            id,
            title: cleanTitle,
            artist: artistName,
            albumTitle: albumName,
            durationSec,
            blob: file,
            coverUrl: matchedSong?.coverUrl,
            linkedExternalId: matchedSong?.id,
          })
            .then((savedTrack) => {
              setLocalTracks((prev) => [
                savedTrack,
                ...(matchedSong
                  ? prev.filter((t) => t.linkedExternalId !== matchedSong.id)
                  : prev),
              ]);
              if (targetPlaylistId) {
                lib.addTrackToPlaylist(targetPlaylistId, savedTrack.id);
              }
              if (attachTarget) {
                startTrack(savedTrack);
              }
            })
            .catch(() => {
              // Fallback to in-memory object URL if IndexedDB quota is exceeded
              const fallbackUrl = URL.createObjectURL(file);
              const fallbackTrack: Track = {
                id,
                title: cleanTitle,
                artist: artistName,
                albumId: 'local-files',
                albumTitle: albumName,
                coverUrl: matchedSong?.coverUrl ?? '',
                durationSec,
                year: matchedSong?.year ?? new Date().getFullYear(),
                genre: matchedSong?.genre ?? 'Personal Audio',
                language: matchedSong ? 'Tamil' : 'My Files',
                accentHex: matchedSong?.accentHex ?? '#60a5fa',
                trackNumber: 1,
                description: 'Full-length local audio saved privately on this device.',
                isLocal: true,
                localAudioUrl: fallbackUrl,
                linkedExternalId: matchedSong?.id,
                synth: {
                  style: 'ambient',
                  bpm: 90,
                  chords: [[60, 64, 67, 71]],
                  melodyScale: [60, 62, 64, 67, 69],
                  seed: 1,
                  brightness: 1400,
                  swing: 0,
                  drumLevel: 0,
                  arpLevel: 0,
                },
              };
              setLocalTracks((prev) => [
                fallbackTrack,
                ...(matchedSong
                  ? prev.filter((t) => t.linkedExternalId !== matchedSong.id)
                  : prev),
              ]);
              if (targetPlaylistId) {
                lib.addTrackToPlaylist(targetPlaylistId, fallbackTrack.id);
              }
              if (attachTarget) {
                startTrack(fallbackTrack);
              }
            });
        };

        probe.addEventListener('loadedmetadata', () => {
          const duration =
            Number.isFinite(probe.duration) && probe.duration > 0
              ? Math.round(probe.duration)
              : 180;
          persist(duration);
        });
        probe.addEventListener('error', () => persist(180));
        window.setTimeout(() => persist(180), 1500);
      });

      e.target.value = '';
      if (!targetPlaylistId && !attachTarget) {
        setSelectedLanguage('My Files');
        navigate({ kind: 'library' });
      }
      showToast(
        attachTarget
          ? `Playing full local MP3 for “${attachTarget.title}”`
          : targetPlaylistId
            ? files.length === 1
              ? `Saved “${files[0].name}” & added to playlist`
              : `Saved ${files.length} songs & added to playlist`
            : autoMatchedCount > 0
              ? `Imported ${files.length} ${files.length === 1 ? 'song' : 'songs'} (${autoMatchedCount} auto-linked to Tamil Catalogue!)`
              : files.length === 1
                ? `Saved “${files[0].name}” on this device`
                : `Saved ${files.length} songs on this device`
      );
    },
    [curatedTamilMovieSongs, lib.addTrackToPlaylist, navigate, showToast, startTrack]
  );

  const handleDeleteLocalTrack = useCallback(
    (track: Track) => {
      if (!track.isLocal) return;
      if (currentTrack?.id === track.id) {
        pluginRegistryRef.current.playbackEngine.stop();
        setIsPlaying(false);
        setCurrentTrack(null);
        setCurrentTime(0);
      }
      if (track.localAudioUrl) {
        URL.revokeObjectURL(track.localAudioUrl);
      }
      setLocalTracks((prev) => prev.filter((t) => t.id !== track.id));
      void deleteDeviceAudioTrack(track.id);
      showToast(`Removed “${track.title}” from this device`);
    },
    [currentTrack?.id, showToast]
  );

  const activePlaylist =
    view.kind === 'playlist'
      ? lib.playlists.find((p) => p.id === view.playlistId)
      : undefined;

  const activeAlbum =
    view.kind === 'album' ? getAlbumById(view.albumId) : undefined;

  const addModalTrack = addToPlaylistTrackId
    ? getTrackById(addToPlaylistTrackId, lookupExtraTracks) ?? null
    : null;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const handleImportLocal = useCallback(async () => {
    const count = await lib.importLocalToCloud();
    showToast(
      count > 0
        ? `Synced ${count} items to your account`
        : 'Your library is already synced'
    );
  }, [lib.importLocalToCloud, showToast]);

  useEffect(() => {
    if (lib.authError && !authModalOpen) {
      showToast(lib.authError);
    }
  }, [lib.authError, authModalOpen, showToast]);

  const openNowPlayingWithTab = (tab: NowPlayingTab = 'lyrics') => {
    setNowPlayingTab(tab);
    setNowPlayingOpen(true);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#040812] text-[#eff4ff] overflow-hidden">
      {/* Ultra-light GPU-composited opening animation (unmounts after ~840ms) */}
      {showSplash && (
        <div
          aria-hidden="true"
          className="ik-splash-wrap fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#040812] pointer-events-none"
        >
          <div className="relative flex items-center justify-center">
            <span className="ik-splash-ring absolute h-24 w-24 rounded-full border border-sky-400/50 bg-blue-500/15" />
            <div className="ik-splash-mark relative h-20 w-20 overflow-hidden rounded-3xl shadow-[0_18px_50px_rgba(34,211,238,0.28),0_12px_40px_rgba(37,99,235,0.48)]">
              <img
                src="/icons/icon-512.png"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <p className="ik-splash-text font-display mt-5 text-2xl font-bold tracking-tight text-white">
            IK<span className="text-sky-400">tunes</span>
          </p>
        </div>
      )}
      {/* Hidden multi-file audio importer for user's own songs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        onChange={handleUploadFiles}
        className="hidden"
      />
      {/* Main workspace row (Sidebar + Content) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar
          view={view}
          playlists={lib.playlists}
          favouriteCount={favouriteTracks.length}
          user={lib.user}
          isAdmin={lib.isAdmin}
          emailVerified={lib.emailVerified}
          authBusy={lib.authBusy}
          hasLocalToImport={lib.hasLocalToImport}
          onNavigate={navigate}
          onCreatePlaylist={handleOpenCreatePlaylist}
          onSignIn={() => setAuthModalOpen(true)}
          onSignOut={() => void lib.signOutUser()}
          onImportLocal={() => void handleImportLocal()}
        />

        {/* Main Scrollable Viewport */}
        <div className="relative flex flex-1 min-w-0 flex-col overflow-hidden bg-gradient-to-b from-[#0b1c3d]/75 via-[#050a16] to-[#040812]">
          {/* Compact Mobile Header */}
          <header className="md:hidden flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] ik-glass px-4">
            <button
              type="button"
              onClick={() => navigate({ kind: 'home' })}
              aria-label="IKtunes Home"
            >
              <BrandLogo />
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="compact" />
              {lib.user ? (
                <>
                  {lib.isAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate({ kind: 'admin' })}
                      aria-label="Admin API Usage"
                      title="Admin API Usage"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/25"
                    >
                      <ShieldCheck className="h-4 w-4" />
                    </button>
                  )}
                  {lib.hasLocalToImport && (
                    <button
                      type="button"
                      onClick={() => void handleImportLocal()}
                      aria-label="Sync local library"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-violet-500/20 text-violet-200"
                    >
                      <CloudUpload className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    aria-label="Account settings"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-xs font-bold text-white"
                  >
                    {(lib.user.displayName || lib.user.email || 'U').charAt(0).toUpperCase()}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  disabled={lib.authBusy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/95 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenCreatePlaylist}
                aria-label="Create playlist"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-white/90 active:bg-white/[0.14]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Desktop subtle top search / quick action bar */}
          <header className="hidden md:flex h-16 shrink-0 items-center justify-between gap-6 border-b border-white/[0.05] px-6 lg:px-8 bg-[#050a16]/60 backdrop-blur-md">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => {
                  if (view.kind !== 'search') navigate({ kind: 'search' });
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (view.kind !== 'search') navigate({ kind: 'search' });
                }}
                placeholder="Search songs, albums, artists or genres"
                className="w-full rounded-full border border-white/[0.09] bg-white/[0.05] pl-10 pr-9 py-2 text-sm text-white placeholder:text-white/38 transition-colors focus:border-violet-400/60 focus:bg-white/[0.08] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-white/45 hover:bg-white/[0.1] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {currentTrack && (
                <>
                  <button
                    type="button"
                    onClick={() => openNowPlayingWithTab('lyrics')}
                    className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/[0.1] hover:text-white whitespace-nowrap"
                  >
                    <Mic2 className="h-3.5 w-3.5 text-violet-300" />
                    Lyrics
                  </button>
                  <button
                    type="button"
                    onClick={() => openNowPlayingWithTab('visualizer')}
                    className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/[0.1] hover:text-white whitespace-nowrap"
                  >
                    <Activity className="h-3.5 w-3.5 text-violet-300" />
                    Visualizer
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleOpenCreatePlaylist}
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New Playlist
              </button>
            </div>
          </header>

          {/* Scrollable view body */}
          <main ref={scrollRef} className="ik-scroll flex-1 overflow-y-auto">
            <div key={view.kind} className="ik-view-enter">
            {/* HOME VIEW */}
            {view.kind === 'home' && (
              <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-5 pb-12 max-w-[1280px] mx-auto space-y-10">
                {/* Home Hero Banner */}
                <section className="relative overflow-hidden rounded-3xl border border-blue-400/[0.14] bg-gradient-to-br from-[#0e2758] via-[#071226] to-[#040812] shadow-[0_24px_70px_rgba(0,0,0,0.5)]">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_28%,rgba(59,130,246,0.32),transparent_55%),radial-gradient(circle_at_15%_85%,rgba(14,165,233,0.2),transparent_50%)]" />

                  <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-6 items-end p-6 sm:p-8 lg:p-10 min-h-[240px] lg:min-h-[270px]">
                    <div className="max-w-xl">
                      <p className="text-xs font-medium text-violet-200/85">
                        {greeting} · Real Music Only
                      </p>
                      <h1 className="font-display mt-2 text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
                        Stream Tamil Cinema &amp; Live FM
                      </h1>
                      <p className="mt-2.5 text-sm sm:text-[15px] text-white/70 leading-relaxed max-w-lg">
                        Browse authentic 2024–2026 Tamil movie songs, tune into 24/7 Live Tamil FM Radio, enjoy full-length audio &amp; video, or play your own local MP3 library.
                      </p>
                      <p className="mt-3 text-xs text-white/52 tabular-nums">
                        {curatedTamilMovieSongs.length} curated Tamil songs · Live Tamil FM · YouTube Music · Local MP3
                      </p>

                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => navigate({ kind: 'tamil' })}
                          className="inline-flex items-center gap-2 rounded-full bg-violet-500 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_8px_28px_rgba(59,130,246,0.45)] transition-all duration-200 hover:bg-violet-400 hover:scale-[1.02] active:scale-[0.98]"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          Explore Tamil Hits
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate({ kind: 'radio' })}
                          className="inline-flex items-center rounded-full border border-rose-400/35 bg-rose-500/15 px-5 py-2.5 text-sm font-medium text-rose-100 transition-colors hover:bg-rose-500/25"
                        >
                          Live Tamil FM
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate({ kind: 'search' })}
                          className="inline-flex items-center rounded-full border border-white/[0.16] bg-black/30 px-5 py-2.5 text-sm font-medium text-white/90 backdrop-blur-md transition-colors hover:bg-white/[0.12]"
                        >
                          Search Songs
                        </button>
                      </div>
                    </div>

                    {/* Subtle live reactive canvas widget on desktop */}
                    <div className="hidden lg:flex flex-col justify-end gap-2.5 rounded-2xl border border-white/[0.1] bg-[#060d1c]/65 p-4 backdrop-blur-xl">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-white/85">
                          {currentTrack ? currentTrack.title : 'Pick any Tamil song or FM station'}
                        </span>
                        {currentTrack && (
                          <button
                            type="button"
                            onClick={() => openNowPlayingWithTab('visualizer')}
                            className="text-violet-300 hover:text-violet-200 whitespace-nowrap"
                          >
                            Now Playing
                          </button>
                        )}
                      </div>
                      <CanvasVisualizer
                        isPlaying={isPlaying}
                        accentHex={currentTrack?.accentHex ?? '#3b82f6'}
                        mode="bars"
                        compact
                        currentTime={currentTime}
                        seedKey={currentTrack?.id ?? 'iktunes-home'}
                        volume={lib.muted ? 0 : lib.volume}
                        className="h-14 w-full"
                      />
                    </div>
                  </div>
                </section>

                {/* Recently Played quick strip */}
                {recentTracks.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-display text-xl font-semibold text-white">
                        Recently Played
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigate({ kind: 'recent' })}
                        className="text-xs font-medium text-violet-300 hover:text-violet-200"
                      >
                        See all
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {recentTracks.slice(0, 4).map((track) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => handlePlayOrToggleTrack(track, recentTracks)}
                            className={`group flex items-center gap-3.5 overflow-hidden rounded-xl border p-2 pr-3.5 text-left transition-all ${
                              active
                                ? 'border-violet-400/35 bg-violet-500/[0.14]'
                                : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.07]'
                            }`}
                          >
                            <Artwork
                              src={track.coverUrl}
                              alt={track.albumTitle}
                              accentHex={track.accentHex}
                              lookupTitle={track.title}
                              lookupContext={track.movie || track.artist || track.albumTitle}
                              youtubeVideoId={track.youtubeVideoId}
                              className="h-14 w-14 shrink-0 rounded-lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-white">
                                {track.title}
                              </p>
                              <p className="truncate text-xs text-white/48">
                                {track.artist}
                              </p>
                            </div>
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-500 text-white shadow-lg transition-all ${
                                active
                                  ? 'opacity-100 scale-100'
                                  : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="h-4 w-4 fill-current" />
                              ) : (
                                <Play className="h-4 w-4 fill-current ml-0.5" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Latest Tamil Hits (2024-2026) */}
                {latestTamilHits.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="font-display text-xl font-semibold text-white">
                          Latest Tamil Hits (2024–2026)
                        </h2>
                        <p className="text-xs text-white/48 mt-0.5">
                          Jana Nayagan, Parasakthi, Jailer 2, LIK, Coolie, Thug Life, Retro &amp; more · Play on IKtunes
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate({ kind: 'tamil' })}
                        className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
                      >
                        See all ({curatedTamilMovieSongs.length})
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {latestTamilHits.map((song) => {
                        const linked = linkedLocalMap[song.id];
                        const effective = linked ?? song;
                        const active =
                          currentTrack?.id === song.id ||
                          (linked && currentTrack?.id === linked.id);
                        return (
                          <button
                            key={song.id}
                            type="button"
                            onClick={() =>
                              handlePlayOrToggleTrack(effective, latestTamilHits)
                            }
                            className={`group flex items-center gap-3 overflow-hidden rounded-xl border p-2 pr-3 text-left transition-all ${
                              active
                                ? 'border-violet-400/35 bg-violet-500/[0.14]'
                                : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.07]'
                            }`}
                          >
                            <Artwork
                              src={effective.coverUrl || song.coverUrl}
                              alt={song.movie || song.albumTitle}
                              accentHex={song.accentHex}
                              lookupTitle={song.title}
                              lookupContext={song.movie || song.composer || song.singer || song.artist}
                              youtubeVideoId={song.youtubeVideoId}
                              className="h-12 w-12 shrink-0 rounded-lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-white">
                                {song.title}
                              </p>
                              <p className="truncate text-xs text-white/48">
                                {song.movie} · {song.year}
                              </p>
                            </div>
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500 text-white shadow-lg transition-all ${
                                active
                                  ? 'opacity-100 scale-100'
                                  : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="h-3.5 w-3.5 fill-current" />
                              ) : (
                                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Live Tamil FM Radio (Free 24/7 via Radio Browser) */}
                <TamilRadioSection
                  compact
                  currentTrackId={currentTrack?.id ?? null}
                  isPlaying={isPlaying}
                  externalStatus={externalStatus}
                  loadingTrackId={loadingTrackId}
                  favouriteIds={lib.favouriteIds}
                  onPlayStation={handlePlayOrToggleTrack}
                  onToggleFavourite={handleToggleFavWithToast}
                  onCacheStations={cacheLiveTracks}
                  onOpenFullRadio={() => navigate({ kind: 'radio' })}
                />

              </div>
            )}

            {/* SEARCH VIEW */}
            {view.kind === 'search' && (
              <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1200px] mx-auto space-y-8">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    Search Music
                  </h1>
                  <p className="mt-1 text-sm text-white/50">
                    Explore songs, albums, artists, and moods across IKtunes.
                  </p>

                  {/* Search bar + Search IKtunes button */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleaned = searchQuery.trim();
                      if (!cleaned) return;
                      searchHistory.addQuery(cleaned);
                      setSearchTrigger((n) => n + 1);
                    }}
                    className="mt-4 flex flex-col sm:flex-row gap-2.5"
                  >
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search songs, movies, artists or genres"
                        className="w-full rounded-xl border border-white/[0.1] bg-white/[0.05] pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-white/38 focus:border-violet-400/60 focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-white/45 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={!searchQuery.trim()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Search className="h-4 w-4" />
                      <span>Search IKtunes</span>
                    </button>
                  </form>

                  {/* Language tabs */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] p-1">
                      {LANGUAGES.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setSelectedLanguage(lang)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                            selectedLanguage === lang
                              ? 'bg-violet-500 text-white'
                              : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick genre filter buttons */}
                  <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 ik-scroll">
                    {GENRES.filter((g) => g !== 'All').map((genre) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() =>
                          setSearchQuery(
                            searchQuery.toLowerCase() === genre.toLowerCase()
                              ? ''
                              : genre
                          )
                        }
                        className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          searchQuery.toLowerCase() === genre.toLowerCase()
                            ? 'bg-violet-500 text-white'
                            : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {genre}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search History (shown when search box is empty) */}
                {!searchQuery.trim() && searchHistory.history.length > 0 && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-semibold text-white">
                        Recent Searches
                      </h2>
                      <button
                        type="button"
                        onClick={() => searchHistory.clearHistory()}
                        className="text-xs font-medium text-white/48 hover:text-violet-200 transition-colors"
                      >
                        Clear history
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {searchHistory.history.map((term) => (
                        <div
                          key={term}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/[0.09] bg-white/[0.04] pl-3 pr-1.5 py-1.5 text-xs text-white/85"
                        >
                          <button
                            type="button"
                            onClick={() => setSearchQuery(term)}
                            className="inline-flex items-center gap-1.5 hover:text-violet-200 transition-colors"
                          >
                            <Clock className="h-3 w-3 text-white/40" />
                            <span>{term}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => searchHistory.removeQuery(term)}
                            aria-label={`Remove ${term} from search history`}
                            className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-md text-white/38 hover:bg-white/[0.1] hover:text-white"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Stage 1: Unified catalogue discovery (0 YouTube API credits for search!) */}
                <CatalogueDiscoverySection
                  query={searchQuery}
                  searchTrigger={searchTrigger}
                  preferredLanguage={selectedLanguage}
                  localCatalogue={curatedTamilMovieSongs}
                  officialTamilTracks={tamilOfficialTracks}
                  currentTrackId={currentTrack?.id ?? null}
                  isPlaying={isPlaying}
                  externalStatus={externalStatus}
                  loadingTrackId={loadingTrackId}
                  favouriteIds={lib.favouriteIds}
                  linkedLocalMap={linkedLocalMap}
                  onPlayTrack={handlePlayOrToggleTrack}
                  onToggleFavourite={handleToggleFavWithToast}
                  onAddToPlaylist={(trackId, trackObj) => {
                    if (trackObj?.isExternal) cacheExternalTrack(trackObj);
                    setAddToPlaylistTrackId(trackId);
                  }}
                  onAttachLocalFile={handleAttachLocalMp3}
                  onCacheLiveTracks={cacheLiveTracks}
                  onOpenServicesInfo={() => setServicesModalOpen(true)}
                  onSearchPerformed={searchHistory.addQuery}
                />

                {searchResults.albums.length === 0 &&
                searchResults.tracks.length === 0 &&
                searchResults.tamilMovieSongs.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-white/80">
                      No local IKtunes library matches for “{searchQuery}”
                    </p>
                    <p className="text-xs text-white/48">
                      Check the live catalogue results above, or explore the curated Tamil catalogue.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => navigate({ kind: 'tamil' })}
                        className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                      >
                        Browse Tamil Catalogue
                      </button>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="rounded-full border border-white/[0.14] px-5 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.08]"
                      >
                        Clear search
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {searchResults.tamilMovieSongs.length > 0 && (
                      <section className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h2 className="font-display text-lg font-semibold text-white">
                            Tamil Movie Songs ({searchResults.tamilMovieSongs.length})
                          </h2>
                          <button
                            type="button"
                            onClick={() => navigate({ kind: 'tamil' })}
                            className="text-xs font-medium text-violet-300 hover:text-violet-200"
                          >
                            See full catalogue
                          </button>
                        </div>
                        <div className="space-y-1">
                          {searchResults.tamilMovieSongs.map((song) => {
                            const linked = linkedLocalMap[song.id];
                            const links = buildOfficialServiceLinks(song);
                            return (
                              <div
                                key={song.id}
                                className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/[0.04] transition-colors"
                              >
                                <Artwork
                                  src={song.coverUrl}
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
                                    {song.movie} · {song.singer} · {song.composer} · {song.year} ·{' '}
                                    <span className={linked ? 'text-emerald-300/90' : 'text-amber-300/85'}>
                                      {linked ? 'Full local MP3' : 'Play on IKtunes'}
                                    </span>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlePlayOrToggleTrack(
                                      linked ?? song,
                                      searchResults.tamilMovieSongs
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  Play
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const official = song.externalUrl || links.youtubeMusic;
                                    void navigator.clipboard?.writeText(official);
                                    setCopiedYtId(song.id);
                                    showToast(`Copied link for “${song.title}”`);
                                    window.setTimeout(
                                      () => setCopiedYtId((prev) => (prev === song.id ? null : prev)),
                                      1800
                                    );
                                  }}
                                  title="Copy song link"
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/[0.1] hover:text-white whitespace-nowrap shrink-0"
                                >
                                  {copiedYtId === song.id ? (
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
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}
                    {searchResults.albums.length > 0 && (
                      <section>
                        <h2 className="font-display text-lg font-semibold text-white mb-3">
                          Albums
                        </h2>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                          {searchResults.albums.map((album) => (
                            <button
                              key={album.id}
                              type="button"
                              onClick={() =>
                                navigate({ kind: 'album', albumId: album.id })
                              }
                              className="group flex flex-col rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3 text-left transition-colors hover:bg-white/[0.07]"
                            >
                              <Artwork
                                src={album.coverUrl}
                                alt={album.title}
                                accentHex={album.accentHex}
                                lookupTitle={album.title}
                                lookupContext={album.artist}
                                className="aspect-square w-full rounded-xl mb-3"
                              />
                              <p className="truncate text-sm font-semibold text-white">
                                {album.title}
                              </p>
                              <p className="truncate text-xs text-white/50">
                                {album.artist} · {album.genre}
                              </p>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {searchResults.tracks.length > 0 && (
                      <section>
                        <h2 className="font-display text-lg font-semibold text-white mb-3">
                          Songs ({searchResults.tracks.length})
                        </h2>
                        <div>
                          {searchResults.tracks.map((track, idx) => (
                            <TrackRow
                              key={track.id}
                              track={track}
                              index={idx}
                              isActive={currentTrack?.id === track.id}
                              isPlaying={isPlaying}
                              isFavourite={lib.favouriteIds.includes(track.id)}
                              onPlay={() =>
                                handlePlayOrToggleTrack(track, searchResults.tracks)
                              }
                              onToggleFavourite={() =>
                                handleToggleFavWithToast(track.id)
                              }
                              onAddToPlaylist={() =>
                                setAddToPlaylistTrackId(track.id)
                              }
                            />
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            )}

            {/* LIBRARY VIEW */}
            {view.kind === 'library' && (
              <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1200px] mx-auto space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                      Your Library
                    </h1>
                    <p className="mt-1 text-sm text-white/50">
                      {allTracks.length} songs ({localTracks.length > 0 ? `${localTracks.length} from device · ` : ''}Tamil & English) · {lib.playlists.length} playlists ·{' '}
                      {favouriteTracks.length} favourites
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 rounded-full border border-violet-400/35 bg-violet-500/12 px-4 py-2.5 text-sm font-medium text-violet-100 hover:bg-violet-500/22 transition-colors"
                    >
                      <Upload className="h-4 w-4" />
                      Add Songs from Device
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenCreatePlaylist}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      Create Playlist
                    </button>
                  </div>
                </div>

                {/* Quick access buttons on mobile where sidebar is hidden */}
                <div className="flex md:hidden flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate({ kind: 'favourites' })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-white/85"
                  >
                    <Heart className="h-3.5 w-3.5 text-violet-300" />
                    Favourites ({favouriteTracks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ kind: 'recent' })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-white/85"
                  >
                    <Clock className="h-3.5 w-3.5 text-violet-300" />
                    Recently Played
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ kind: 'artists' })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-white/85"
                  >
                    Artists
                  </button>
                </div>

                {/* Recently Added Songs Shelf */}
                {recentlyAddedTracks.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="font-display text-lg font-semibold text-white">
                        Recently Added
                      </h2>
                      <span className="text-xs text-white/42 tabular-nums">
                        {recentlyAddedTracks.length}{' '}
                        {recentlyAddedTracks.length === 1 ? 'song' : 'songs'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {recentlyAddedTracks.slice(0, 4).map((track) => {
                        const active = currentTrack?.id === track.id;
                        const label = track.isLocal
                          ? 'Full local'
                          : track.isExternal
                            ? track.youtubeVideoId
                              ? 'Full song'
                              : 'Play on IKtunes'
                            : 'Full track';
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() =>
                              handlePlayOrToggleTrack(track, recentlyAddedTracks)
                            }
                            className={`group flex items-center gap-3 overflow-hidden rounded-xl border p-2 pr-3 text-left transition-colors ${
                              active
                                ? 'border-violet-400/35 bg-violet-500/[0.14]'
                                : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.07]'
                            }`}
                          >
                            <Artwork
                              src={track.coverUrl}
                              alt={track.albumTitle}
                              accentHex={track.accentHex}
                              lookupTitle={track.title}
                              lookupContext={track.movie || track.artist || track.albumTitle}
                              youtubeVideoId={track.youtubeVideoId}
                              className="h-12 w-12 shrink-0 rounded-lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-white">
                                {track.title}
                              </p>
                              <p className="truncate text-xs text-white/48">
                                {track.artist} · {label}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Playlists Section */}
                <section>
                  <h2 className="font-display text-lg font-semibold text-white mb-3">
                    Playlists
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {lib.playlists.map((pl) => {
                      const coverTrack = pl.trackIds[0]
                        ? getTrackById(pl.trackIds[0], lookupExtraTracks)
                        : undefined;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() =>
                            navigate({ kind: 'playlist', playlistId: pl.id })
                          }
                          className="flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3 text-left transition-colors hover:bg-white/[0.07]"
                        >
                          {coverTrack ? (
                            <Artwork
                              src={coverTrack.coverUrl}
                              alt={pl.name}
                              accentHex={pl.accentHex}
                              lookupTitle={coverTrack.title}
                              lookupContext={coverTrack.movie || coverTrack.artist || coverTrack.albumTitle}
                              youtubeVideoId={coverTrack.youtubeVideoId}
                              className="h-16 w-16 shrink-0 rounded-xl"
                            />
                          ) : (
                            <div
                              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-white/80"
                              style={{
                                background: `linear-gradient(135deg, ${pl.accentHex}88, #0b1c3d)`,
                              }}
                            >
                              <ListMusic className="h-7 w-7" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">
                              {pl.name}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-white/48">
                              {pl.trackIds.length}{' '}
                              {pl.trackIds.length === 1 ? 'song' : 'songs'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Full Song Catalog with Language + Genre Filters */}
                <section>
                  <div className="flex flex-col gap-3 mb-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h2 className="font-display text-lg font-semibold text-white">
                        Songs ({filteredLibraryTracks.length})
                      </h2>
                      <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] p-1 w-fit">
                        {LANGUAGES.map((lang) => (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => {
                              setSelectedLanguage(lang);
                              if (lang === 'My Files') setLibraryGenre('All');
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                              selectedLanguage === lang
                                ? 'bg-violet-500 text-white'
                                : 'text-white/60 hover:text-white'
                            }`}
                          >
                            {lang}
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedLanguage !== 'My Files' && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 ik-scroll">
                        {GENRES.map((genre) => (
                          <button
                            key={genre}
                            type="button"
                            onClick={() => setLibraryGenre(genre)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                              libraryGenre === genre
                                ? 'bg-violet-500 text-white'
                                : 'bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white'
                            }`}
                          >
                            {genre}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {filteredLibraryTracks.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] p-8 text-center">
                      <p className="text-sm font-medium text-white/80">
                        {selectedLanguage === 'My Files'
                          ? 'No personal audio files added yet'
                          : 'No songs match this filter'}
                      </p>
                      <p className="mt-1 text-xs text-white/48">
                        {selectedLanguage === 'My Files'
                          ? 'Upload your own MP3, M4A, or WAV songs (including Tamil films or private recordings) to play them with the visualizer.'
                          : 'Try switching back to All languages or clearing the genre filter.'}
                      </p>
                      {selectedLanguage === 'My Files' && (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="mt-4 inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Choose Audio Files
                        </button>
                      )}
                    </div>
                  ) : (
                    <div>
                      {filteredLibraryTracks.map((track, idx) => (
                        <div key={track.id} className="flex items-center gap-1">
                          <div className="min-w-0 flex-1">
                            <TrackRow
                              track={track}
                              index={idx}
                              isActive={currentTrack?.id === track.id}
                              isPlaying={isPlaying}
                              isFavourite={lib.favouriteIds.includes(track.id)}
                              onPlay={() =>
                                handlePlayOrToggleTrack(track, filteredLibraryTracks)
                              }
                              onToggleFavourite={() => handleToggleFavWithToast(track.id)}
                              onAddToPlaylist={() => setAddToPlaylistTrackId(track.id)}
                            />
                          </div>
                          {track.isLocal && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLocalTrack(track)}
                              aria-label={`Remove ${track.title} from this device`}
                              title="Remove from device"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-red-500/15 hover:text-red-300"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* FAVOURITES VIEW */}
            {view.kind === 'favourites' && (
              <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1200px] mx-auto">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.06]">
                  <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-950 shadow-[0_14px_34px_rgba(59,130,246,0.38)]">
                      <Heart className="h-8 w-8 text-white fill-current" />
                    </div>
                    <div>
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                        Favourite Songs
                      </h1>
                      <p className="mt-1 text-sm text-white/50 tabular-nums">
                        {favouriteTracks.length}{' '}
                        {favouriteTracks.length === 1 ? 'saved track' : 'saved tracks'}
                      </p>
                    </div>
                  </div>

                  {favouriteTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startTrack(favouriteTracks[0], favouriteTracks)}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-violet-500 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-400 transition-colors shrink-0"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Play Favourites
                    </button>
                  )}
                </div>

                {favouriteTracks.length === 0 ? (
                  <div className="mt-8 rounded-2xl border border-dashed border-white/[0.12] p-10 text-center">
                    <p className="text-base font-medium text-white/80">
                      No favourite songs yet
                    </p>
                    <p className="mt-1 text-sm text-white/48">
                      Tap the heart icon on any track to save it here.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate({ kind: 'home' })}
                      className="mt-4 rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                    >
                      Explore Music
                    </button>
                  </div>
                ) : (
                  <div className="mt-4">
                    {favouriteTracks.map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        isActive={currentTrack?.id === track.id}
                        isPlaying={isPlaying}
                        isFavourite
                        onPlay={() => handlePlayOrToggleTrack(track, favouriteTracks)}
                        onToggleFavourite={() => handleToggleFavWithToast(track.id)}
                        onAddToPlaylist={() => setAddToPlaylistTrackId(track.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* RECENTLY PLAYED VIEW */}
            {view.kind === 'recent' && (
              <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1200px] mx-auto">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.06]">
                  <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-700 to-slate-900 border border-white/[0.1]">
                      <Clock className="h-8 w-8 text-violet-200" />
                    </div>
                    <div>
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                        Recently Played
                      </h1>
                      <p className="mt-1 text-sm text-white/50 tabular-nums">
                        {recentTracks.length}{' '}
                        {recentTracks.length === 1 ? 'track' : 'tracks'} in history
                      </p>
                    </div>
                  </div>

                  {recentTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        lib.clearRecentPlays();
                        showToast('Cleared listening history');
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.14] px-4 py-2 text-xs font-medium text-white/70 hover:bg-white/[0.08] hover:text-white transition-colors shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear History
                    </button>
                  )}
                </div>

                {recentTracks.length === 0 ? (
                  <div className="mt-8 rounded-2xl border border-dashed border-white/[0.12] p-10 text-center">
                    <p className="text-base font-medium text-white/80">
                      Your listening history is empty
                    </p>
                    <p className="mt-1 text-sm text-white/48">
                      Songs you play will automatically appear here.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4">
                    {recentTracks.map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        isActive={currentTrack?.id === track.id}
                        isPlaying={isPlaying}
                        isFavourite={lib.favouriteIds.includes(track.id)}
                        onPlay={() => handlePlayOrToggleTrack(track, recentTracks)}
                        onToggleFavourite={() => handleToggleFavWithToast(track.id)}
                        onAddToPlaylist={() => setAddToPlaylistTrackId(track.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ALBUM DETAIL VIEW */}
            {view.kind === 'album' && activeAlbum && (
              <AlbumDetailView
                album={activeAlbum}
                tracks={getTracksForAlbum(activeAlbum.id)}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                favouriteIds={lib.favouriteIds}
                onBack={() => navigate({ kind: 'home' })}
                onPlayAlbum={(startIndex = 0, shouldShuffle = false) => {
                  const list = getTracksForAlbum(activeAlbum.id);
                  if (list.length === 0) return;
                  if (shouldShuffle) {
                    const shuffled = shuffleArray(list);
                    startTrack(shuffled[0], shuffled);
                  } else {
                    handlePlayOrToggleTrack(list[startIndex], list);
                  }
                }}
                onPlayTrack={handlePlayOrToggleTrack}
                onToggleFavourite={handleToggleFavWithToast}
                onAddToPlaylist={(id) => setAddToPlaylistTrackId(id)}
                onSaveAlbumAsPlaylist={() => {
                  const list = getTracksForAlbum(activeAlbum.id);
                  const created = lib.createPlaylistWithTracks(
                    activeAlbum.title,
                    `${activeAlbum.artist} · ${activeAlbum.genre} (${activeAlbum.year})`,
                    activeAlbum.accentHex,
                    list.map((t) => t.id)
                  );
                  showToast(`Saved “${created.name}” to your playlists`);
                  navigate({ kind: 'playlist', playlistId: created.id });
                }}
              />
            )}

            {/* LIVE TAMIL FM RADIO VIEW */}
            {view.kind === 'radio' && (
              <TamilRadioSection
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                externalStatus={externalStatus}
                loadingTrackId={loadingTrackId}
                favouriteIds={lib.favouriteIds}
                onPlayStation={handlePlayOrToggleTrack}
                onToggleFavourite={handleToggleFavWithToast}
                onCacheStations={cacheLiveTracks}
              />
            )}

            {/* TAMIL MOVIE SONGS CATALOGUE (0 YOUTUBE API CREDITS) */}
            {view.kind === 'tamil' && (
              <TamilCatalogueView
                songs={curatedTamilMovieSongs}
                officialTamilTracks={tamilOfficialTracks}
                officialTamilLoading={tamilOfficialLoading}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                externalStatus={externalStatus}
                loadingTrackId={loadingTrackId}
                favouriteIds={lib.favouriteIds}
                linkedLocalMap={linkedLocalMap}
                onPlayExternalSong={handlePlayOrToggleTrack}
                onToggleFavourite={handleToggleFavWithToast}
                onAddToPlaylist={(trackId, trackObj) => {
                  if (trackObj?.isExternal) cacheExternalTrack(trackObj);
                  setAddToPlaylistTrackId(trackId);
                }}
                onOpenMovie={(movieTitle) => navigate({ kind: 'movie', movieTitle })}
                onOpenArtist={(artistName) => navigate({ kind: 'artist', artistName })}
                onOpenServicesInfo={() => setServicesModalOpen(true)}
                onOpenOldTamil={() => navigate({ kind: 'old-tamil' })}
                onCacheLiveTracks={cacheLiveTracks}
                onAttachLocalFile={handleAttachLocalMp3}
              />
            )}

            {/* OLD TAMIL SONGS ARCHIVE (1950s–1990s) */}
            {view.kind === 'old-tamil' && (
              <OldTamilView
                songs={oldTamilSongs}
                officialTamilTracks={tamilOfficialTracks}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                externalStatus={externalStatus}
                loadingTrackId={loadingTrackId}
                favouriteIds={lib.favouriteIds}
                linkedLocalMap={linkedLocalMap}
                onPlayExternalSong={handlePlayOrToggleTrack}
                onToggleFavourite={handleToggleFavWithToast}
                onAddToPlaylist={(trackId, trackObj) => {
                  if (trackObj?.isExternal) cacheExternalTrack(trackObj);
                  setAddToPlaylistTrackId(trackId);
                }}
                onOpenMovie={(movieTitle) => navigate({ kind: 'movie', movieTitle })}
                onOpenArtist={(artistName) => navigate({ kind: 'artist', artistName })}
                onOpenServicesInfo={() => setServicesModalOpen(true)}
                onCacheLiveTracks={cacheLiveTracks}
                onAttachLocalFile={handleAttachLocalMp3}
              />
            )}

            {/* ALBUMS VIEW (Tamil Movie Soundtracks + IKtunes Originals) */}
            {view.kind === 'albums' && (
              <AlbumsView
                originalAlbums={ALBUMS}
                tamilSongs={curatedTamilMovieSongs}
                onOpenOriginalAlbum={(albumId) => navigate({ kind: 'album', albumId })}
                onOpenMovie={(movieTitle) => navigate({ kind: 'movie', movieTitle })}
              />
            )}

            {/* ARTISTS & COMPOSERS VIEW */}
            {view.kind === 'artists' && (
              <ArtistsView
                tamilSongs={curatedTamilMovieSongs}
                originalAlbums={ALBUMS}
                onOpenArtist={(artistName) => navigate({ kind: 'artist', artistName })}
                onOpenOriginalAlbum={(albumId) => navigate({ kind: 'album', albumId })}
              />
            )}

            {/* MOVIE SOUNDTRACK DETAIL VIEW */}
            {view.kind === 'movie' && (() => {
              const movieSongs = curatedTamilMovieSongs.filter(
                (s) => (s.movie || s.albumTitle) === view.movieTitle
              );
              const first = movieSongs[0];
              return (
                <ExternalCollectionDetailView
                  kicker="Tamil Movie Soundtrack"
                  title={view.movieTitle}
                  subtitle={
                    first
                      ? `Composed by ${first.composer ?? first.artist} · ${first.year}`
                      : 'Tamil Film Soundtrack'
                  }
                  songs={movieSongs}
                  currentTrackId={currentTrack?.id ?? null}
                  isPlaying={isPlaying}
                  externalStatus={externalStatus}
                  loadingTrackId={loadingTrackId}
                  favouriteIds={lib.favouriteIds}
                  linkedLocalMap={linkedLocalMap}
                  onBack={() => navigate({ kind: 'tamil' })}
                  onPlayExternalSong={handlePlayOrToggleTrack}
                  onToggleFavourite={handleToggleFavWithToast}
                  onAddToPlaylist={(trackId, trackObj) => {
                    if (trackObj?.isExternal) cacheExternalTrack(trackObj);
                    setAddToPlaylistTrackId(trackId);
                  }}
                  onAttachLocalFile={handleAttachLocalMp3}
                />
              );
            })()}

            {/* ARTIST / COMPOSER DETAIL VIEW */}
            {view.kind === 'artist' && (() => {
              const lower = view.artistName.toLowerCase();
              const artistSongs = curatedTamilMovieSongs.filter(
                (s) =>
                  (s.composer?.toLowerCase().includes(lower) ?? false) ||
                  (s.singer?.toLowerCase().includes(lower) ?? false)
              );
              return (
                <ExternalCollectionDetailView
                  kicker="Artist & Composer"
                  title={view.artistName}
                  subtitle="Tamil cinema catalogue · official external playback"
                  songs={artistSongs}
                  currentTrackId={currentTrack?.id ?? null}
                  isPlaying={isPlaying}
                  externalStatus={externalStatus}
                  loadingTrackId={loadingTrackId}
                  favouriteIds={lib.favouriteIds}
                  linkedLocalMap={linkedLocalMap}
                  onBack={() => navigate({ kind: 'artists' })}
                  onPlayExternalSong={handlePlayOrToggleTrack}
                  onToggleFavourite={handleToggleFavWithToast}
                  onAddToPlaylist={(trackId, trackObj) => {
                    if (trackObj?.isExternal) cacheExternalTrack(trackObj);
                    setAddToPlaylistTrackId(trackId);
                  }}
                  onAttachLocalFile={handleAttachLocalMp3}
                />
              );
            })()}

            {/* PLAYLIST DETAIL VIEW */}
            {view.kind === 'playlist' && activePlaylist && (
              <PlaylistDetailView
                playlist={activePlaylist}
                tracks={activePlaylist.trackIds
                  .map((id) => getTrackById(id, lookupExtraTracks))
                  .filter((t): t is Track => Boolean(t))}
                allCatalogTracks={[...allTracks, ...curatedTamilMovieSongs]}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                favouriteIds={lib.favouriteIds}
                onBack={() => navigate({ kind: 'library' })}
                onEdit={() => {
                  setEditingPlaylist(activePlaylist);
                  setPlaylistEditorOpen(true);
                }}
                onDuplicate={() => {
                  const copy = lib.createPlaylistWithTracks(
                    `${activePlaylist.name} (Copy)`,
                    activePlaylist.description,
                    activePlaylist.accentHex,
                    activePlaylist.trackIds
                  );
                  showToast(`Created copy “${copy.name}”`);
                  navigate({ kind: 'playlist', playlistId: copy.id });
                }}
                onDelete={() => {
                  lib.deletePlaylist(activePlaylist.id);
                  showToast(`Deleted “${activePlaylist.name}”`);
                  navigate({ kind: 'library' });
                }}
                onPlayAll={(shouldShuffle = false) => {
                  const list = activePlaylist.trackIds
                    .map((id) => getTrackById(id, lookupExtraTracks))
                    .filter((t): t is Track => Boolean(t));
                  if (list.length === 0) return;
                  if (shouldShuffle) {
                    const shuffled = shuffleArray(list);
                    startTrack(shuffled[0], shuffled);
                  } else {
                    handlePlayOrToggleTrack(list[0], list);
                  }
                }}
                onPlayTrack={handlePlayOrToggleTrack}
                onToggleFavourite={handleToggleFavWithToast}
                onAddToPlaylist={(id) => setAddToPlaylistTrackId(id)}
                onQuickAddTrack={(trackId) =>
                  handleAddTrackToPlaylist(activePlaylist.id, trackId)
                }
                onRemoveTrack={(trackId) => {
                  lib.removeTrackFromPlaylist(activePlaylist.id, trackId);
                  showToast('Removed track from playlist');
                }}
                onMoveTrack={(trackId, direction) => {
                  lib.reorderPlaylistTrack(activePlaylist.id, trackId, direction);
                }}
                onUploadToPlaylist={() => {
                  uploadTargetPlaylistIdRef.current = activePlaylist.id;
                  fileInputRef.current?.click();
                }}
              />
            )}

            {/* ADMIN API CREDIT USAGE VIEW (server-verified admin only) */}
            {view.kind === 'admin' && (
              <AdminDashboardView
                isAdmin={lib.isAdmin}
                getAuthToken={lib.getAuthToken}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
            )}
            </div>
          </main>
        </div>
      </div>

      {/* Bottom Player: Docked YouTube player for all YouTube-streamed songs, or native PlayerBar for local MP3 / Live Tamil FM */}
      {ytActive || ytLoading ? (
        <DockedYouTubePlayer
          active={ytActive}
          loading={ytLoading}
          loadingTitle={ytLoadingTitle}
          fullscreen={ytFullscreen}
          queue={queue}
          currentTrack={currentTrack}
          controllerRef={ytControllerRef}
          onProgress={(t, d) => {
            setYtTime(t);
            if (d > 0) setYtDuration(d);
          }}
          hasPrev={queue.length > 1}
          hasNext={queue.length > 1}
          volume={lib.volume}
          muted={lib.muted}
          shuffle={lib.shuffle}
          repeatMode={lib.repeatMode}
          isFavourite={
            ytActive ? lib.favouriteIds.includes(ytActive.trackId) : false
          }
          onToggleFullscreen={() => setYtFullscreen((prev) => !prev)}
          onPlayQueueTrack={(track) => startTrack(track)}
          onAddToPlaylist={(trackId) => setAddToPlaylistTrackId(trackId)}
          onPrev={handlePrev}
          onNext={() => handleNext(false)}
          onVolumeChange={lib.setVolume}
          onToggleMute={lib.toggleMute}
          onToggleShuffle={lib.toggleShuffle}
          onCycleRepeat={lib.cycleRepeat}
          onToggleFavourite={() => {
            if (ytActive) handleToggleFavWithToast(ytActive.trackId);
          }}
          onPlayingChange={(playing) => {
            setIsPlaying(playing);
            setExternalStatus(playing ? 'playing' : 'paused');
          }}
          onTryAlternate={() => {
            setYtActive((curr) => {
              if (!curr?.candidates || curr.candidates.length < 2) return curr;
              const nextIdx = ((curr.candidateIndex ?? 0) + 1) % curr.candidates.length;
              const alt = curr.candidates[nextIdx];
              const updated: ActiveYouTubeTrack = {
                ...curr,
                videoId: alt.videoId,
                title: alt.title || curr.title,
                artist: alt.channelTitle || curr.artist,
                watchUrl: alt.watchUrl,
                candidateIndex: nextIdx,
              };
              ytCacheRef.current.set(curr.trackId, updated);
              return updated;
            });
            showToast('Switched to alternate version');
          }}
          onEmbedFailed={(failed, failedVideoIds) => {
            if (!failed) return;
            const sourceTrack =
              externalSongsMap[failed.trackId] ??
              (currentTrack?.id === failed.trackId ? currentTrack : undefined);
            if (!sourceTrack) return;
            const allFailed =
              Array.isArray(failedVideoIds) && failedVideoIds.length > 0
                ? failedVideoIds
                : [failed.videoId];
            const failKey = `${failed.trackId}:${failed.videoId}`;
            const isTamilSource =
              sourceTrack.language === 'Tamil' ||
              sourceTrack.id.startsWith('tm-') ||
              sourceTrack.id.startsWith('old-') ||
              sourceTrack.id.startsWith('ot-') ||
              sourceTrack.id.startsWith('tamil-off-');
            if (!embedFallbackTriedRef.current.has(failKey) && allFailed.length <= 4) {
              embedFallbackTriedRef.current.add(failKey);
              ytCacheRef.current.delete(failed.trackId);
              showToast('Trying another stream…');
              startTrack(sourceTrack, undefined, {
                skipSavedYouTube: true,
                excludeVideoIds: allFailed,
              });
              return;
            }
            // Never play a 30s preview for Tamil tracks
            if (!isTamilSource && sourceTrack.externalPreviewUrl) {
              setYtActive(null);
              setYtLoading(false);
              void pluginRegistryRef.current.playbackEngine
                .play(sourceTrack, 0)
                .then((started) => {
                  setIsPlaying(started);
                  setExternalStatus(started ? 'playing' : 'unavailable');
                  if (started) {
                    showToast('Playing official preview audio');
                  }
                });
              return;
            }
            setIsPlaying(false);
            setExternalStatus('unavailable');
            showToast('Could not play this song right now — tap play to retry.');
          }}
          onClose={() => {
            setYtActive(null);
            setYtLoading(false);
            setYtFullscreen(false);
            setIsPlaying(false);
            setExternalStatus('paused');
          }}
        />
      ) : (
        <PlayerBar
          track={currentTrack}
          isPlaying={isPlaying}
          externalStatus={externalStatus}
          currentTime={currentTime}
          volume={lib.volume}
          muted={lib.muted}
          shuffle={lib.shuffle}
          repeatMode={lib.repeatMode}
          isFavourite={
            currentTrack ? lib.favouriteIds.includes(currentTrack.id) : false
          }
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={() => handleNext(false)}
          onSeek={handleSeek}
          onReplay={handleReplay}
          onVolumeChange={lib.setVolume}
          onToggleMute={lib.toggleMute}
          onToggleShuffle={lib.toggleShuffle}
          onCycleRepeat={lib.cycleRepeat}
          onToggleFavourite={() => {
            if (currentTrack) handleToggleFavWithToast(currentTrack.id);
          }}
          onOpenNowPlaying={openNowPlayingWithTab}
        />
      )}

      {/* Mobile Bottom Tab Bar */}
      <MobileNav view={view} onNavigate={navigate} />

      {/* Full-Screen Now Playing Sheet (Synced Lyrics + Canvas Visualizer + Queue) */}
      <NowPlayingSheet
        open={nowPlayingOpen}
        initialTab={nowPlayingTab}
        track={currentTrack}
        queue={queue}
        isPlaying={isPlaying}
        externalStatus={externalStatus}
        currentTime={currentTime}
        volume={lib.volume}
        muted={lib.muted}
        shuffle={lib.shuffle}
        repeatMode={lib.repeatMode}
        isFavourite={
          currentTrack ? lib.favouriteIds.includes(currentTrack.id) : false
        }
        onClose={() => setNowPlayingOpen(false)}
        onTabChange={setNowPlayingTab}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={() => handleNext(false)}
        onSeek={handleSeek}
        onReplay={handleReplay}
        onVolumeChange={lib.setVolume}
        onToggleMute={lib.toggleMute}
        onToggleShuffle={lib.toggleShuffle}
        onCycleRepeat={lib.cycleRepeat}
        onToggleFavourite={() => {
          if (currentTrack) handleToggleFavWithToast(currentTrack.id);
        }}
        onAddToPlaylist={(trackId) => setAddToPlaylistTrackId(trackId)}
        onPlayQueueTrack={(track) => startTrack(track)}
        onMoveQueueItem={handleMoveQueueItem}
        onRemoveQueueItem={handleRemoveQueueItem}
        onClearUpcomingQueue={handleClearUpcomingQueue}
        onAttachLocalFile={currentTrack?.isExternal ? handleAttachLocalMp3 : undefined}
      />

      {/* Playlist Creator / Editor Modal */}
      <PlaylistEditorModal
        open={playlistEditorOpen}
        initialPlaylist={editingPlaylist}
        onClose={() => {
          setPlaylistEditorOpen(false);
          setEditingPlaylist(null);
        }}
        onSave={handleSavePlaylist}
      />

      {/* Add to Playlist Modal */}
      <AddToPlaylistModal
        track={addModalTrack}
        playlists={lib.playlists}
        onClose={() => setAddToPlaylistTrackId(null)}
        onAdd={handleAddTrackToPlaylist}
        onCreateNew={() => {
          setEditingPlaylist(null);
          setPlaylistEditorOpen(true);
        }}
      />

      {/* Official Music Service Integrations Setup Modal */}
      <ExternalServicesModal
        open={servicesModalOpen}
        onClose={() => setServicesModalOpen(false)}
        pluginSnapshot={pluginRegistryRef.current.getStatusSnapshot()}
      />

      {/* Account Sign In / Sign Up / Role Modal */}
      <AuthModal
        open={authModalOpen}
        user={lib.user}
        emailVerified={lib.emailVerified}
        isAdmin={lib.isAdmin}
        authBusy={lib.authBusy}
        onClose={() => setAuthModalOpen(false)}
        onSignInWithGoogle={lib.signInWithGoogle}
        onSignUpWithEmail={lib.signUpWithEmail}
        onSignInWithEmail={lib.signInWithEmail}
        onSendPasswordReset={lib.sendPasswordReset}
        onResendVerification={lib.resendVerificationEmail}
        onRefreshVerification={lib.refreshUserVerification}
        onOpenAdmin={() => navigate({ kind: 'admin' })}
        onSignOut={lib.signOutUser}
      />

      {/* Offline status pill for mobile/Android */}
      <OfflineIndicator />

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-32 md:bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-violet-400/30 bg-[#0d1d3b]/95 px-5 py-2.5 text-xs font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-lg ik-toast-in whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
