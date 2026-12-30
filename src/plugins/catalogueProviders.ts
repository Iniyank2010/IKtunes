import { TAMIL_MOVIE_SONGS } from '../data/tamilMovieCatalog';
import {
  fetchCatalogueBackendStatus,
  searchUnifiedCatalogue,
} from '../lib/catalogueApi';
import { lookupSongOnItunes, searchItunesTamil } from '../lib/itunesApi';
import type { Track } from '../types/music';
import type {
  CatalogueProvider,
  CatalogueQueryRequest,
  CatalogueQueryResult,
} from './types';

export const unifiedCatalogueProvider: CatalogueProvider = {
  descriptor: {
    id: 'unified-catalogue',
    name: 'Unified Catalogue (Spotify + Apple iTunes)',
    layer: 'catalogue',
    version: '1.0.0',
    description:
      'Queries Spotify Web API (when server credentials are set) and Apple iTunes Search via the IKtunes backend proxy with ISRC and title/artist deduplication.',
    enabled: true,
    priority: 100,
    authorizationNote: 'Official Spotify Web API & Apple iTunes Search API metadata only.',
  },

  async search(request: CatalogueQueryRequest): Promise<CatalogueQueryResult> {
    const res = await searchUnifiedCatalogue({
      query: request.query,
      mode: request.mode,
      lang: request.lang,
      limit: request.limit,
      offset: request.offset,
      market: request.market,
      signal: request.signal,
    });

    if (res.error || !res.data) {
      return {
        tracks: [],
        hasMore: false,
        total: 0,
        providers: [],
        error: res.error,
      };
    }

    return {
      tracks: res.data.tracks,
      hasMore: res.data.hasMore,
      total: res.data.total,
      providers: res.data.providers,
    };
  },

  async matchTrack(track: Track): Promise<Track | null> {
    return lookupSongOnItunes(track);
  },

  async getHealth(): Promise<{ available: boolean; detail: string }> {
    const status = await fetchCatalogueBackendStatus();
    if (status.spotifyConfigured) {
      return {
        available: true,
        detail: 'Spotify Web API and Apple iTunes Search are both active.',
      };
    }
    return {
      available: status.itunesAvailable,
      detail: 'Apple iTunes Search is active. Spotify awaits server credentials.',
    };
  },
};

export const appleItunesCatalogueProvider: CatalogueProvider = {
  descriptor: {
    id: 'apple-itunes-catalogue',
    name: 'Apple iTunes Search API',
    layer: 'catalogue',
    version: '1.0.0',
    description:
      'Zero-key official Apple Music / iTunes metadata lookup (India storefront) for songs, movies, albums, and artwork.',
    enabled: true,
    priority: 80,
    authorizationNote: 'Official public Apple iTunes Search API.',
  },

  async search(request: CatalogueQueryRequest): Promise<CatalogueQueryResult> {
    const term =
      request.lang === 'tamil' && !request.query.toLowerCase().includes('tamil')
        ? `${request.query.trim()} tamil`
        : request.query.trim();
    const res = await searchItunesTamil(term, request.limit ?? 20);
    return {
      tracks: res.tracks,
      hasMore: false,
      total: res.tracks.length,
      providers: [
        {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: res.error ? 'error' : 'ok',
          total: res.tracks.length,
          message: res.error,
        },
      ],
      error: res.error,
    };
  },

  async matchTrack(track: Track): Promise<Track | null> {
    return lookupSongOnItunes(track);
  },

  async getHealth(): Promise<{ available: boolean; detail: string }> {
    return {
      available: true,
      detail: 'Public Apple iTunes Search API reachable.',
    };
  },
};

export const curatedTamilCatalogueProvider: CatalogueProvider = {
  descriptor: {
    id: 'curated-tamil-index',
    name: 'IKtunes Curated Tamil Index',
    layer: 'catalogue',
    version: '1.0.0',
    description:
      'Curated offline-safe Tamil movie song index spanning 1980s classics to 2024 releases. Contains metadata only — zero fake audio URLs.',
    enabled: true,
    priority: 60,
    authorizationNote: 'Metadata index only; playback delegates to authorized providers.',
  },

  async search(request: CatalogueQueryRequest): Promise<CatalogueQueryResult> {
    const q = request.query.trim().toLowerCase();
    const matches = TAMIL_MOVIE_SONGS.filter((song) => {
      if (!q) return true;
      if (request.mode === 'title') return song.title.toLowerCase().includes(q);
      if (request.mode === 'album') return (song.movie ?? song.albumTitle).toLowerCase().includes(q);
      if (request.mode === 'artist') {
        return (
          (song.singer?.toLowerCase().includes(q) ?? false) ||
          (song.composer?.toLowerCase().includes(q) ?? false)
        );
      }
      return (
        song.title.toLowerCase().includes(q) ||
        (song.movie?.toLowerCase().includes(q) ?? false) ||
        (song.singer?.toLowerCase().includes(q) ?? false) ||
        (song.composer?.toLowerCase().includes(q) ?? false) ||
        String(song.year).includes(q)
      );
    });

    const offset = request.offset ?? 0;
    const limit = request.limit ?? 20;
    const paged = matches.slice(offset, offset + limit);

    return {
      tracks: paged,
      hasMore: offset + limit < matches.length,
      total: matches.length,
      providers: [],
    };
  },

  async matchTrack(track: Track): Promise<Track | null> {
    const q = track.title.toLowerCase();
    return (
      TAMIL_MOVIE_SONGS.find(
        (song) => song.id === track.id || song.title.toLowerCase() === q
      ) ?? null
    );
  },

  async getHealth(): Promise<{ available: boolean; detail: string }> {
    return {
      available: true,
      detail: `${TAMIL_MOVIE_SONGS.length} curated Tamil movie song entries available offline.`,
    };
  },
};
