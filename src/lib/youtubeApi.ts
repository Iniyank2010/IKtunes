export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId?: string;
  thumbnailUrl: string;
  publishedAt: string;
  watchUrl: string;
  durationSec: number;
  isOfficialChannel?: boolean;
}

/**
 * Extract an 11-character YouTube video ID from any standard YouTube / YouTube Music URL
 * or direct video ID input.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Handle URLs pasted without protocol (e.g. music.youtube.com/watch?v=...)
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    // Not a valid URL
  }
  return null;
}

/** Detect if the user pasted a YouTube / YouTube Music search results URL instead of a video link. */
export function extractYouTubeSearchQuery(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
    if (
      (host === 'music.youtube.com' || host === 'youtube.com') &&
      (parsed.pathname === '/search' || parsed.pathname === '/results')
    ) {
      return parsed.searchParams.get('q') || parsed.searchParams.get('search_query') || '';
    }
  } catch {
    return null;
  }
  return null;
}

export async function fetchYouTubeApiStatus(): Promise<{ configured: boolean }> {
  try {
    const res = await fetch('/api/youtube/status');
    if (!res.ok) return { configured: false };
    const data = (await res.json()) as { configured?: boolean };
    return { configured: Boolean(data.configured) };
  } catch {
    return { configured: false };
  }
}

const YT_CLIENT_CACHE_KEY = 'iktunes_yt_api_cache_v2';
const YT_OEMBED_CACHE_KEY = 'iktunes_yt_oembed_cache_v2';
const YT_PLAYLIST_CACHE_KEY = 'iktunes_yt_playlist_cache_v1';
const YT_CLIENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const YT_EMPTY_TTL_MS = 24 * 60 * 60 * 1000;
const YT_OEMBED_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CLIENT_CACHE_ENTRIES = 250;

interface ResolvedYtPayload {
  official: YouTubeVideoResult[];
  community: YouTubeVideoResult[];
}

const resolveMemCache = new Map<string, { expiresAt: number; data: ResolvedYtPayload }>();
const resolveInFlight = new Map<string, Promise<{ official: YouTubeVideoResult[]; community: YouTubeVideoResult[]; configured: boolean; error?: string }>>();
const oembedMemCache = new Map<string, { expiresAt: number; title: string; authorName: string }>();
const oembedInFlight = new Map<string, Promise<{ title: string; authorName: string } | null>>();
const playlistMemCache = new Map<string, { expiresAt: number; videos: YouTubeVideoResult[] }>();

function normalizeClientYtKey(raw: string): string {
  const stopWords = new Set(['official', 'song', 'songs', 'video', 'audio', 'lyric', 'lyrical', '4k', 'hd', 'hq', 'full', 'music', 'tamil', 'movie', 'from', 'the']);
  const tokens = raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !stopWords.has(t));
  const sorted = [...new Set(tokens)].sort();
  return sorted.length > 0 ? sorted.join('-') : raw.toLowerCase().trim();
}

function hydrateResolveCacheOnce(): void {
  if (resolveMemCache.size > 0) return;
  try {
    const raw = window.localStorage.getItem(YT_CLIENT_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, { expiresAt: number; data: ResolvedYtPayload }]>;
    const now = Date.now();
    if (Array.isArray(entries)) {
      for (const [k, v] of entries.slice(-MAX_CLIENT_CACHE_ENTRIES)) {
        if (typeof k === 'string' && v && v.expiresAt > now && v.data) {
          resolveMemCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage issues
  }
}

function persistResolveCache(): void {
  try {
    const now = Date.now();
    const entries = [...resolveMemCache.entries()]
      .filter(([, v]) => v.expiresAt > now)
      .slice(-MAX_CLIENT_CACHE_ENTRIES);
    window.localStorage.setItem(YT_CLIENT_CACHE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Single-call client resolver backed by 24h localStorage cache, in-flight coalescing,
 * and the server's persistent /api/youtube/resolve cache.
 */
export async function resolveYouTubeVideos(
  query: string,
  officialLimit = 12,
  communityLimit = 16
): Promise<{
  official: YouTubeVideoResult[];
  community: YouTubeVideoResult[];
  configured: boolean;
  error?: string;
}> {
  const cleaned = query.trim();
  if (!cleaned) return { official: [], community: [], configured: true };

  hydrateResolveCacheOnce();
  const key = normalizeClientYtKey(cleaned);
  const cached = resolveMemCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      official: cached.data.official.slice(0, officialLimit),
      community: cached.data.community.slice(0, communityLimit),
      configured: true,
    };
  }

  const inflight = resolveInFlight.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    const url = new URL('/api/youtube/resolve', window.location.origin);
    url.searchParams.set('q', cleaned);
    url.searchParams.set('officialLimit', String(officialLimit));
    url.searchParams.set('communityLimit', String(communityLimit));
    try {
      const res = await fetch(url.toString());
      if (res.status === 501) {
        return { official: [], community: [], configured: false };
      }
      if (!res.ok) {
        let serverError = 'Could not search YouTube Music right now.';
        try {
          const errData = (await res.json()) as { error?: string };
          if (typeof errData?.error === 'string' && errData.error.trim()) {
            serverError = errData.error.trim();
          }
        } catch {
          // Keep default
        }
        return { official: [], community: [], configured: true, error: serverError };
      }
      const data = (await res.json()) as Partial<ResolvedYtPayload>;
      const payload: ResolvedYtPayload = {
        official: Array.isArray(data.official) ? data.official : [],
        community: Array.isArray(data.community) ? data.community : [],
      };
      const hasResults = payload.official.length > 0 || payload.community.length > 0;
      resolveMemCache.set(key, {
        expiresAt: Date.now() + (hasResults ? YT_CLIENT_TTL_MS : YT_EMPTY_TTL_MS),
        data: payload,
      });
      persistResolveCache();
      return { official: payload.official, community: payload.community, configured: true };
    } catch {
      return {
        official: [],
        community: [],
        configured: true,
        error: 'Network error while searching YouTube.',
      };
    } finally {
      resolveInFlight.delete(key);
    }
  })();

  resolveInFlight.set(key, task);
  return task;
}

export interface PlayableAlternateVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSec: number;
  isOfficialChannel: boolean;
  watchUrl: string;
}

/**
 * Zero-YouTube-API-credit fallback resolver: finds an embed-verified alternate upload
 * when a song is missing from the local catalog or triggers a player error in the user's region.
 */
export async function resolvePlayableAlternate(
  query: string,
  excludeIds: string[] = []
): Promise<PlayableAlternateVideo | null> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return null;
  try {
    const url = new URL('/api/youtube/resolve-playable', window.location.origin);
    url.searchParams.set('q', cleaned);
    const safeExclude = excludeIds
      .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))
      .slice(0, 12);
    if (safeExclude.length > 0) {
      url.searchParams.set('exclude', safeExclude.join(','));
    }
    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const data = (await res.json()) as {
      found?: boolean;
      video?: PlayableAlternateVideo | null;
    };
    if (data?.found && data.video?.videoId && /^[A-Za-z0-9_-]{11}$/.test(data.video.videoId)) {
      return data.video;
    }
    return null;
  } catch {
    return null;
  }
}

export async function searchYouTubeVideos(
  query: string,
  limit = 12,
  signal?: AbortSignal,
  source: 'official' | 'community' = 'official'
): Promise<{ videos: YouTubeVideoResult[]; configured: boolean; error?: string }> {
  const cleaned = query.trim();
  if (!cleaned) return { videos: [], configured: true };

  // Reuse 24h client resolve cache whenever populated to avoid redundant API calls
  hydrateResolveCacheOnce();
  const key = normalizeClientYtKey(cleaned);
  const cached = resolveMemCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    const list = source === 'official' ? cached.data.official : cached.data.community;
    return { videos: list.slice(0, limit), configured: true };
  }

  const url = new URL('/api/youtube/search', window.location.origin);
  url.searchParams.set('q', cleaned);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('source', source);

  try {
    const res = await fetch(url.toString(), { signal });
    if (res.status === 501) {
      return { videos: [], configured: false };
    }
    if (!res.ok) {
      let serverError = 'Could not search YouTube Music right now.';
      try {
        const errData = (await res.json()) as { error?: string };
        if (typeof errData?.error === 'string' && errData.error.trim()) {
          serverError = errData.error.trim();
        }
      } catch {
        // Keep default message
      }
      return {
        videos: [],
        configured: true,
        error: serverError,
      };
    }
    const data = (await res.json()) as { videos?: YouTubeVideoResult[] };
    return {
      videos: Array.isArray(data.videos) ? data.videos : [],
      configured: true,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { videos: [], configured: true };
    }
    return {
      videos: [],
      configured: true,
      error: 'Network error while searching YouTube.',
    };
  }
}

/** Extract a YouTube / YouTube Music playlist ID (`list=...`) if present. */
export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
    if (host === 'youtube.com' || host === 'music.youtube.com') {
      const list = parsed.searchParams.get('list')?.trim() ?? '';
      if (/^[A-Za-z0-9_-]{10,64}$/.test(list)) {
        return list;
      }
    }
  } catch {
    // Not a URL
  }
  return null;
}

/** Look up verified title and channel name via official YouTube oEmbed endpoint (7-day cached). */
export async function fetchYouTubeOEmbed(
  videoId: string
): Promise<{ title: string; authorName: string } | null> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;

  if (oembedMemCache.size === 0) {
    try {
      const raw = window.localStorage.getItem(YT_OEMBED_CACHE_KEY);
      if (raw) {
        const list = JSON.parse(raw) as Array<[string, { expiresAt: number; title: string; authorName: string }]>;
        const now = Date.now();
        for (const [k, v] of list.slice(-200)) {
          if (v && v.expiresAt > now) oembedMemCache.set(k, v);
        }
      }
    } catch {
      // Ignore
    }
  }

  const cached = oembedMemCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return { title: cached.title, authorName: cached.authorName };
  }

  const pending = oembedInFlight.get(videoId);
  if (pending) return pending;

  const task = (async () => {
    try {
      const res = await fetch(
        `/api/youtube/oembed?videoId=${encodeURIComponent(videoId)}`
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { title?: string; authorName?: string };
      const result = {
        title: typeof data.title === 'string' ? data.title.trim() : '',
        authorName: typeof data.authorName === 'string' ? data.authorName.trim() : '',
      };
      oembedMemCache.set(videoId, { ...result, expiresAt: Date.now() + YT_OEMBED_TTL_MS });
      try {
        window.localStorage.setItem(
          YT_OEMBED_CACHE_KEY,
          JSON.stringify([...oembedMemCache.entries()].slice(-250))
        );
      } catch {
        // Ignore
      }
      return result;
    } catch {
      return null;
    } finally {
      oembedInFlight.delete(videoId);
    }
  })();

  oembedInFlight.set(videoId, task);
  return task;
}

/** Fetch public embeddable videos from a YouTube playlist using the server API (30-day cached). */
export async function fetchYouTubePlaylist(
  playlistId: string,
  limit = 50
): Promise<{ videos: YouTubeVideoResult[]; configured: boolean; error?: string }> {
  const safeId = playlistId.trim();
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(safeId)) {
    return { videos: [], configured: true, error: 'Invalid YouTube playlist ID.' };
  }

  const plKey = `${safeId}::${limit}`;
  if (playlistMemCache.size === 0) {
    try {
      const raw = window.localStorage.getItem(YT_PLAYLIST_CACHE_KEY);
      if (raw) {
        const list = JSON.parse(raw) as Array<[string, { expiresAt: number; videos: YouTubeVideoResult[] }]>;
        const now = Date.now();
        for (const [k, v] of list.slice(-40)) {
          if (v && v.expiresAt > now && Array.isArray(v.videos)) {
            playlistMemCache.set(k, v);
          }
        }
      }
    } catch {
      // Ignore
    }
  }
  const hit = playlistMemCache.get(plKey);
  if (hit && hit.expiresAt > Date.now()) {
    return { videos: hit.videos, configured: true };
  }

  const url = new URL('/api/youtube/playlist', window.location.origin);
  url.searchParams.set('playlistId', safeId);
  url.searchParams.set('limit', String(limit));

  try {
    const res = await fetch(url.toString());
    if (res.status === 501) {
      return {
        videos: [],
        configured: false,
        error: 'Add YOUTUBE_API_KEY in server Secrets to sync YouTube playlists.',
      };
    }
    const data = (await res.json()) as {
      videos?: YouTubeVideoResult[];
      error?: string;
    };
    if (!res.ok) {
      return {
        videos: [],
        configured: true,
        error: data.error || 'Could not load that YouTube playlist right now.',
      };
    }
    const videos = Array.isArray(data.videos) ? data.videos : [];
    if (videos.length > 0) {
      playlistMemCache.set(plKey, { expiresAt: Date.now() + YT_CLIENT_TTL_MS, videos });
      try {
        window.localStorage.setItem(
          YT_PLAYLIST_CACHE_KEY,
          JSON.stringify([...playlistMemCache.entries()].slice(-40))
        );
      } catch {
        // Ignore
      }
    }
    return { videos, configured: true };
  } catch {
    return {
      videos: [],
      configured: true,
      error: 'Network error while syncing YouTube playlist.',
    };
  }
}
