import { searchItunesTamil } from './itunesApi';
import type {
  CatalogueBackendStatus,
  CatalogueLanguage,
  CatalogueSearchMode,
  CatalogueSearchResponse,
} from '../types/music';

export interface CatalogueQueryOptions {
  query: string;
  mode: CatalogueSearchMode;
  lang: CatalogueLanguage;
  limit?: number;
  offset?: number;
  market?: string;
  signal?: AbortSignal;
}

const DEFAULT_LIMIT = 20;
const CATALOGUE_CACHE_KEY = 'iktunes_catalogue_cache_v2';
const RESOLVED_LINK_CACHE_KEY = 'iktunes_resolved_links_v1';
const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LATEST_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const OLD_TAMIL_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LINK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CATALOGUE_CACHE_ENTRIES = 80;

const catalogueMemCache = new Map<string, { expiresAt: number; data: CatalogueSearchResponse }>();
const catalogueInFlight = new Map<string, Promise<{ data: CatalogueSearchResponse | null; error?: string }>>();
let catalogueHydrated = false;

function hydrateCatalogueCache(): void {
  if (catalogueHydrated) return;
  catalogueHydrated = true;
  try {
    const raw = window.localStorage.getItem(CATALOGUE_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, { expiresAt: number; data: CatalogueSearchResponse }]>;
    const now = Date.now();
    if (Array.isArray(entries)) {
      for (const [k, v] of entries.slice(-MAX_CATALOGUE_CACHE_ENTRIES)) {
        if (typeof k === 'string' && v && v.expiresAt > now && v.data) {
          catalogueMemCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage issues
  }
}

function setCatalogueCache(key: string, data: CatalogueSearchResponse, ttlMs: number): void {
  if (catalogueMemCache.size >= MAX_CATALOGUE_CACHE_ENTRIES) {
    catalogueMemCache.delete(catalogueMemCache.keys().next().value!);
  }
  catalogueMemCache.set(key, { expiresAt: Date.now() + ttlMs, data });
  try {
    const now = Date.now();
    const entries = [...catalogueMemCache.entries()]
      .filter(([, v]) => v.expiresAt > now)
      .slice(-MAX_CATALOGUE_CACHE_ENTRIES);
    window.localStorage.setItem(CATALOGUE_CACHE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

let statusCache: { expiresAt: number; data: CatalogueBackendStatus } | null = null;

export async function fetchCatalogueBackendStatus(): Promise<CatalogueBackendStatus> {
  if (statusCache && statusCache.expiresAt > Date.now()) {
    return statusCache.data;
  }
  try {
    const res = await fetch('/api/catalogue/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { spotifyConfigured: false, itunesAvailable: true };
    }
    const data = (await res.json()) as Partial<CatalogueBackendStatus>;
    const status = {
      spotifyConfigured: Boolean(data.spotifyConfigured),
      itunesAvailable: data.itunesAvailable !== false,
    };
    statusCache = { expiresAt: Date.now() + 60 * 60 * 1000, data: status };
    return status;
  } catch {
    return { spotifyConfigured: false, itunesAvailable: true };
  }
}

export async function searchUnifiedCatalogue(
  options: CatalogueQueryOptions
): Promise<{ data: CatalogueSearchResponse | null; error?: string }> {
  const cleaned = options.query.trim();
  if (!cleaned) {
    return { data: null };
  }

  const limit = options.limit ?? DEFAULT_LIMIT;
  const offset = options.offset ?? 0;
  const market = options.market ?? 'IN';
  const cacheKey = `q::${cleaned.toLowerCase()}::${options.mode}::${options.lang}::${limit}::${offset}::${market}`;

  hydrateCatalogueCache();
  const cached = catalogueMemCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { data: cached.data };
  }

  const inflight = catalogueInFlight.get(cacheKey);
  if (inflight && !options.signal) {
    return inflight;
  }

  const url = new URL('/api/catalogue/search', window.location.origin);
  url.searchParams.set('q', cleaned);
  url.searchParams.set('mode', options.mode);
  url.searchParams.set('lang', options.lang);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  url.searchParams.set('market', market);

  const task = (async (): Promise<{ data: CatalogueSearchResponse | null; error?: string }> => {
    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });

      if (res.status === 429) {
        const retry = res.headers.get('retry-after');
        return {
          data: null,
          error: retry
            ? `Rate limit reached. Please wait ${retry} seconds and try again.`
            : 'Too many searches in a moment. Please wait a few seconds and retry.',
        };
      }

      if (!res.ok) {
        if (offset === 0) {
          return await fallbackClientItunesSearch(cleaned, options.mode, options.lang, limit);
        }
        return {
          data: null,
          error: 'Could not load more results right now. Please try again.',
        };
      }

      const data = (await res.json()) as CatalogueSearchResponse;
      if (data.tracks.length > 0) {
        setCatalogueCache(cacheKey, data, SEARCH_CACHE_TTL_MS);
      }
      return { data };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { data: null };
      }
      if (offset === 0) {
        return await fallbackClientItunesSearch(cleaned, options.mode, options.lang, limit);
      }
      return {
        data: null,
        error: 'Network error while searching music catalogue. Check your connection.',
      };
    } finally {
      catalogueInFlight.delete(cacheKey);
    }
  })();

  if (!options.signal) {
    catalogueInFlight.set(cacheKey, task);
  }
  return task;
}

export async function fetchLatestTamilCatalogue(options: {
  market?: string;
  limit?: number;
  signal?: AbortSignal;
} = {}): Promise<{ data: CatalogueSearchResponse | null; error?: string }> {
  const limit = options.limit ?? 48;
  const market = options.market ?? 'IN';
  const cacheKey = `latest::${market}::${limit}`;

  hydrateCatalogueCache();
  const cached = catalogueMemCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { data: cached.data };
  }

  const inflight = catalogueInFlight.get(cacheKey);
  if (inflight && !options.signal) {
    return inflight;
  }

  const url = new URL('/api/catalogue/latest-tamil', window.location.origin);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('market', market);

  const task = (async (): Promise<{ data: CatalogueSearchResponse | null; error?: string }> => {
    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });
      if (!res.ok) {
        return await fallbackClientItunesSearch('tamil 2026 2025', 'all', 'tamil', 32);
      }
      const data = (await res.json()) as CatalogueSearchResponse;
      if (data.tracks.length > 0) {
        setCatalogueCache(cacheKey, data, LATEST_CACHE_TTL_MS);
      }
      return { data };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { data: null };
      }
      return await fallbackClientItunesSearch('tamil 2026 2025', 'all', 'tamil', 32);
    } finally {
      catalogueInFlight.delete(cacheKey);
    }
  })();

  if (!options.signal) {
    catalogueInFlight.set(cacheKey, task);
  }
  return task;
}

export interface ResolvedExternalLinkClientResult {
  source: 'spotify' | 'apple-music';
  kind: 'track' | 'album' | 'playlist';
  title: string;
  tracks: import('../types/music').Track[];
  needsCredentials?: boolean;
  message?: string;
}

export async function fetchOldTamilCatalogue(options: {
  decade?: 'All' | '1950s' | '1960s' | '1970s' | '1980s' | '1990s';
  limit?: number;
  offset?: number;
  market?: string;
  signal?: AbortSignal;
} = {}): Promise<{ data: CatalogueSearchResponse | null; error?: string }> {
  const decade = options.decade ?? 'All';
  const limit = options.limit ?? 80;
  const offset = options.offset ?? 0;
  const market = options.market ?? 'IN';

  const cacheKey = `old::${decade}::${market}::${limit}::${offset}`;
  hydrateCatalogueCache();
  const cached = catalogueMemCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { data: cached.data };
  }
  const inflight = catalogueInFlight.get(cacheKey);
  if (inflight && !options.signal) {
    return inflight;
  }

  const url = new URL('/api/catalogue/old-tamil', window.location.origin);
  url.searchParams.set('decade', decade);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  url.searchParams.set('market', market);

  const task = (async (): Promise<{ data: CatalogueSearchResponse | null; error?: string }> => {
    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });
      if (res.status === 429) {
        return {
          data: null,
          error: 'Too many requests in a moment. Please wait a few seconds and try again.',
        };
      }
      if (!res.ok) {
        return {
          data: null,
          error: 'Could not load Old Tamil songs from Spotify and Apple Music right now.',
        };
      }
      const data = (await res.json()) as CatalogueSearchResponse;
      if (data.tracks.length > 0) {
        setCatalogueCache(cacheKey, data, OLD_TAMIL_CACHE_TTL_MS);
      }
      return { data };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { data: null };
      }
      return {
        data: null,
        error: 'Network error while loading Old Tamil songs.',
      };
    } finally {
      catalogueInFlight.delete(cacheKey);
    }
  })();

  if (!options.signal) {
    catalogueInFlight.set(cacheKey, task);
  }
  return task;
}

export async function resolveExternalMusicLink(
  rawUrl: string,
  market = 'IN'
): Promise<{ data: ResolvedExternalLinkClientResult | null; error?: string }> {
  const trimmed = rawUrl.trim();
  const linkKey = `${market}::${trimmed}`;
  try {
    const raw = window.localStorage.getItem(RESOLVED_LINK_CACHE_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<
        string,
        { expiresAt: number; data: ResolvedExternalLinkClientResult }
      >;
      const hit = map[linkKey];
      if (hit && hit.expiresAt > Date.now()) {
        return { data: hit.data };
      }
    }
  } catch {
    // Ignore storage issues
  }

  const url = new URL('/api/catalogue/resolve-link', window.location.origin);
  url.searchParams.set('url', trimmed);
  url.searchParams.set('market', market);

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const payload = (await res.json()) as Partial<ResolvedExternalLinkClientResult> & {
      error?: string;
    };
    if (!res.ok) {
      return {
        data: null,
        error: payload.error || 'Could not resolve that music link.',
      };
    }
    const resolved: ResolvedExternalLinkClientResult = {
      source: payload.source === 'spotify' ? 'spotify' : 'apple-music',
      kind:
        payload.kind === 'album' || payload.kind === 'playlist'
          ? payload.kind
          : 'track',
      title: typeof payload.title === 'string' ? payload.title : 'Synced Track',
      tracks: Array.isArray(payload.tracks) ? payload.tracks : [],
      needsCredentials: Boolean(payload.needsCredentials),
      message: typeof payload.message === 'string' ? payload.message : undefined,
    };
    try {
      const raw = window.localStorage.getItem(RESOLVED_LINK_CACHE_KEY);
      const map = raw
        ? (JSON.parse(raw) as Record<string, { expiresAt: number; data: ResolvedExternalLinkClientResult }>)
        : {};
      map[linkKey] = { expiresAt: Date.now() + LINK_CACHE_TTL_MS, data: resolved };
      const keys = Object.keys(map);
      if (keys.length > 40) {
        keys.slice(0, keys.length - 40).forEach((k) => delete map[k]);
      }
      window.localStorage.setItem(RESOLVED_LINK_CACHE_KEY, JSON.stringify(map));
    } catch {
      // Ignore
    }
    return { data: resolved };
  } catch {
    return {
      data: null,
      error: 'Network error while resolving that link. Please try again.',
    };
  }
}

async function fallbackClientItunesSearch(
  query: string,
  mode: CatalogueSearchMode,
  lang: CatalogueLanguage,
  limit: number
): Promise<{ data: CatalogueSearchResponse | null; error?: string }> {
  const term =
    lang === 'tamil' && !query.toLowerCase().includes('tamil')
      ? `${query} tamil`
      : query;
  const fallback = await searchItunesTamil(term, limit);
  if (fallback.error && fallback.tracks.length === 0) {
    return { data: null, error: fallback.error };
  }

  return {
    data: {
      query,
      mode,
      lang,
      offset: 0,
      limit,
      hasMore: false,
      total: fallback.tracks.length,
      tracks: fallback.tracks.map((t) => ({
        ...t,
        catalogueSources: ['apple-music'],
        language: lang === 'english' ? 'English' : t.language,
      })),
      providers: [
        {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'not_configured',
          message: 'Backend catalogue proxy unavailable; showing Apple iTunes fallback.',
        },
        {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: fallback.error ? 'error' : 'ok',
          total: fallback.tracks.length,
          message: fallback.error,
        },
      ],
    },
  };
}
