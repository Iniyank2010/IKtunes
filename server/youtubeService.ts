import fs from 'fs';
import path from 'path';
import {
  getTodayEndpointCalls,
  recordYouTubeApiCall,
  recordYouTubeCacheHit,
} from './quotaTracker.ts';

// Persistent 30-day cache survives restarts and slashes YouTube Data API v3 quota usage dramatically.
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 48 * 60 * 60 * 1000;
const _rawMaxSearches = Number(process.env.YOUTUBE_MAX_DAILY_SEARCHES);
const MAX_DAILY_LIVE_SEARCHES =
  process.env.YOUTUBE_MAX_DAILY_SEARCHES !== undefined &&
  process.env.YOUTUBE_MAX_DAILY_SEARCHES.trim() !== '' &&
  Number.isFinite(_rawMaxSearches)
    ? Math.max(0, Math.floor(_rawMaxSearches))
    : 20;
const MAX_SEARCH_CACHE_ENTRIES = 2000;
const MAX_PLAYLIST_CACHE_ENTRIES = 300;
const COOLDOWN_MS_ON_QUOTA = 15 * 60 * 1000;
const DISK_CACHE_PATH = path.resolve(process.cwd(), '.cache', 'youtube-cache.json');

// Filter very short clips/teasers while keeping shorter OSTs and theme tracks.
export const MIN_MUSIC_DURATION_SEC = 60;

export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  publishedAt: string;
  watchUrl: string;
  durationSec: number;
  isOfficialChannel?: boolean;
}

interface YouTubeSearchResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      channelId?: string;
      publishedAt?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
}

interface CacheBucket {
  expiresAt: number;
  videos: YouTubeVideoResult[];
}

const cache = new Map<string, CacheBucket>();
const rawSearchCache = new Map<string, CacheBucket>();
const inFlightRaw = new Map<string, Promise<YouTubeVideoResult[]>>();
let quotaCooldownUntil = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let diskCacheLoaded = false;

function loadDiskCacheOnce(): void {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  try {
    if (!fs.existsSync(DISK_CACHE_PATH)) return;
    const raw = fs.readFileSync(DISK_CACHE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as {
      rawSearch?: Array<[string, CacheBucket]>;
      playlists?: Array<[string, CacheBucket]>;
    };
    const now = Date.now();
    if (Array.isArray(parsed.rawSearch)) {
      for (const [k, v] of parsed.rawSearch.slice(-MAX_SEARCH_CACHE_ENTRIES)) {
        if (typeof k === 'string' && v && v.expiresAt > now && Array.isArray(v.videos)) {
          rawSearchCache.set(k, v);
        }
      }
    }
    if (Array.isArray(parsed.playlists)) {
      for (const [k, v] of parsed.playlists.slice(-MAX_PLAYLIST_CACHE_ENTRIES)) {
        if (typeof k === 'string' && v && v.expiresAt > now && Array.isArray(v.videos)) {
          cache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupted cache file; fresh entries will overwrite it
  }
}

function scheduleDiskFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      const dir = path.dirname(DISK_CACHE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const now = Date.now();
      const rawEntries = [...rawSearchCache.entries()]
        .filter(([, v]) => v.expiresAt > now)
        .slice(-MAX_SEARCH_CACHE_ENTRIES);
      const playlistEntries = [...cache.entries()]
        .filter(([k, v]) => k.startsWith('pl::') && v.expiresAt > now)
        .slice(-MAX_PLAYLIST_CACHE_ENTRIES);
      fs.writeFileSync(
        DISK_CACHE_PATH,
        JSON.stringify({ rawSearch: rawEntries, playlists: playlistEntries }),
        'utf8'
      );
    } catch {
      // Non-fatal: keep running with in-memory cache
    }
  }, 1500);
}

/**
 * Canonicalize queries so minor word-order or filler differences share one cache entry
 * (e.g. "Rise of Dragon Tamil song" and "Dragon Rise of Dragon" hit the same key).
 */
function normalizeCacheQueryKey(raw: string): string {
  const stopWords = new Set([
    'official', 'song', 'songs', 'video', 'audio', 'lyric', 'lyrical',
    '4k', 'hd', 'hq', 'full', 'music', 'tamil', 'movie', 'from', 'the',
  ]);
  const tokens = raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !stopWords.has(t));
  const uniqueSorted = [...new Set(tokens)].sort();
  return uniqueSorted.length > 0
    ? uniqueSorted.join('-')
    : raw.toLowerCase().trim().replace(/\s+/g, '-');
}

export function isYouTubeApiConfigured(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY?.trim());
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

// Exact reviewed channel IDs. Never trust a channel name alone.
// These are official label/distributor channels with Tamil music catalogues.
export const APPROVED_TAMIL_MUSIC_CHANNELS = [
  { id: 'UCLbdVvreihwZRL6kwuEUYsA', name: 'Think Music India' },
  { id: 'UCn4rEMqKtwBQ6-oEwbd4PcA', name: 'Sony Music South' },
  { id: 'UCLpTl1OxHZnEOJj8gjAycdw', name: 'Sun Music' },
  { id: 'UC5rGGthSt-CQue8V0bj1bWg', name: 'Divo Music' },
  { id: 'UCzee67JnEcuvjErRyWP3GpQ', name: 'Saregama Tamil' },
  { id: 'UCAEv0ANkT221wXsTnxFnBsQ', name: 'T-Series Tamil' },
  { id: 'UCnSqxrSfo1sK4WZ7nBpYW1Q', name: 'Lahari Music' },
  { id: 'UChRi1dpwnsZcIo1LSwzY0Iw', name: 'Muzik247' },
  { id: 'UCGjn3ZbkkNcQaj00qwJ0DYQ', name: 'Ayngaran' },
  // Verified classic Tamil film & music-label channels (1950s–1990s catalogues)
  { id: 'UCyyLMu6nnp0w2TaF5_kNBkg', name: 'Pyramid Music' },
  { id: 'UCU0aMvYEzWRR2tV0UD8e2Og', name: 'Pyramid Glitz Music' },
  { id: 'UCVlWr_LN9y80smEMr0KTBOA', name: 'Ilaiyaraaja Official' },
  { id: 'UCRpec2a6kGoJc9fQsmXXGhw', name: 'Star Music Tamil' },
  { id: 'UChtEvBpe2GQkVzzxvMLLUHA', name: 'AP International' },
  { id: 'UCfwKuT0Iet1-t_0iNaDWPJg', name: 'Modern Cinema' },
] as const;

async function fetchRawYouTubeMusicCandidates(
  cleaned: string,
  apiKey: string
): Promise<YouTubeVideoResult[]> {
  loadDiskCacheOnce();
  const rawKey = `${normalizeCacheQueryKey(cleaned)}::v6-smart`;
  const rawHit = rawSearchCache.get(rawKey);
  if (rawHit && rawHit.expiresAt > Date.now()) {
    recordYouTubeCacheHit('search.list', cleaned, 101);
    return rawHit.videos;
  }

  // Coalesce concurrent identical searches into a single YouTube API request
  const inflight = inFlightRaw.get(rawKey);
  if (inflight) return inflight;

  // Avoid hammering YouTube while cooling down from a recent 403 quota / 429 rate limit
  if (Date.now() < quotaCooldownUntil) {
    throw new Error('YOUTUBE_API_HTTP_429');
  }

  // Strict hard safety cap on expensive 100-credit search.list calls per day
  if (getTodayEndpointCalls('search.list') >= MAX_DAILY_LIVE_SEARCHES) {
    throw new Error('YOUTUBE_DAILY_SEARCH_CAP_REACHED');
  }

  const task = (async (): Promise<YouTubeVideoResult[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      // Do NOT force videoCategoryId=10 because official Tamil labels like Think Music India
      // frequently upload video songs under Entertainment (24) or Film (1).
      // Results are strictly checked against APPROVED_TAMIL_MUSIC_CHANNELS by exact channel ID.
      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('videoEmbeddable', 'true');
      url.searchParams.set('safeSearch', 'moderate');
      url.searchParams.set('maxResults', '50');
      url.searchParams.set('q', cleaned);
      url.searchParams.set('key', apiKey);
      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) {
        recordYouTubeApiCall(
          'search.list',
          cleaned,
          res.status === 403 || res.status === 429 ? 'quota' : 'error'
        );
        if (res.status === 403 || res.status === 429) {
          quotaCooldownUntil = Date.now() + COOLDOWN_MS_ON_QUOTA;
        }
        throw new Error(`YOUTUBE_API_HTTP_${res.status}`);
      }
      recordYouTubeApiCall('search.list', cleaned, 'ok');
      const data = (await res.json()) as YouTubeSearchResponse;
      const approvedById = new Map<string, (typeof APPROVED_TAMIL_MUSIC_CHANNELS)[number]>(
        APPROVED_TAMIL_MUSIC_CHANNELS.map((channel) => [channel.id, channel] as const)
      );
      type RawYouTubeVideo = Omit<YouTubeVideoResult, 'durationSec'>;
      const rawVideos: RawYouTubeVideo[] = (data.items ?? []).flatMap((item) => {
        const videoId = item.id?.videoId?.trim();
        const title = item.snippet?.title?.trim();
        const channelId = item.snippet?.channelId?.trim();
        const approvedChannel = channelId ? approvedById.get(channelId) : undefined;
        if (!videoId || !title || !channelId) return [];
        // Avoid trailers, promos, Shorts, status edits, karaoke, reactions, and non-song clips.
        if (/\b(teaser|trailer|promo|shorts?|whatsapp\s*status|karaoke|reaction|interview|speech|comedy\s*scene)\b/i.test(title)) return [];
        const thumb =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        return [{
          videoId,
          title: decodeHtmlEntities(title),
          channelTitle: decodeHtmlEntities(item.snippet?.channelTitle?.trim() || approvedChannel?.name || 'YouTube creator'),
          channelId,
          thumbnailUrl: thumb,
          publishedAt: (item.snippet?.publishedAt || '').slice(0, 10),
          watchUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
          isOfficialChannel: Boolean(approvedChannel),
        }];
      });

      if (!rawVideos.length) {
        if (rawSearchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
          rawSearchCache.delete(rawSearchCache.keys().next().value!);
        }
        rawSearchCache.set(rawKey, { expiresAt: Date.now() + EMPTY_CACHE_TTL_MS, videos: [] });
        scheduleDiskFlush();
        return [];
      }

      const checkUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      checkUrl.searchParams.set('part', 'status,contentDetails');
      checkUrl.searchParams.set('id', rawVideos.map((v) => v.videoId).join(','));
      checkUrl.searchParams.set('key', apiKey);
      const checkRes = await fetch(checkUrl.toString(), { signal: controller.signal });
      if (!checkRes.ok) {
        recordYouTubeApiCall(
          'videos.list',
          `verify ${rawVideos.length} videos`,
          checkRes.status === 403 || checkRes.status === 429 ? 'quota' : 'error'
        );
        if (checkRes.status === 403 || checkRes.status === 429) {
          quotaCooldownUntil = Date.now() + COOLDOWN_MS_ON_QUOTA;
        }
        throw new Error(`YOUTUBE_VIDEO_CHECK_HTTP_${checkRes.status}`);
      }
      recordYouTubeApiCall('videos.list', `verify ${rawVideos.length} videos`, 'ok');
      const checkData = (await checkRes.json()) as {
        items?: Array<{
          id?: string;
          status?: { embeddable?: boolean; privacyStatus?: string };
          contentDetails?: { duration?: string; regionRestriction?: { blocked?: string[]; allowed?: string[] } };
        }>;
      };
      const allowed = new Map<string, number>();
      const parseDuration = (value = '') => {
        const m = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
        return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
      };
      for (const item of checkData.items ?? []) {
        if (!item.id || item.status?.embeddable === false || item.status?.privacyStatus !== 'public') continue;
        const restriction = item.contentDetails?.regionRestriction;
        if (restriction?.blocked?.includes('IN') || (restriction?.allowed && !restriction.allowed.includes('IN'))) continue;
        allowed.set(item.id, parseDuration(item.contentDetails?.duration));
      }

      const eligible = rawVideos
        .filter((v) => allowed.has(v.videoId))
        .map((v) => ({ ...v, durationSec: allowed.get(v.videoId) || 0 }))
        .filter((v) => v.durationSec >= MIN_MUSIC_DURATION_SEC);

      if (rawSearchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
        rawSearchCache.delete(rawSearchCache.keys().next().value!);
      }
      rawSearchCache.set(rawKey, {
        expiresAt: Date.now() + (eligible.length > 0 ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS),
        videos: eligible,
      });
      scheduleDiskFlush();
      return eligible;
    } finally {
      clearTimeout(timer);
      inFlightRaw.delete(rawKey);
    }
  })();

  inFlightRaw.set(rawKey, task);
  return task;
}

function dedupeAndSortVideos(eligible: YouTubeVideoResult[], safeLimit: number): YouTubeVideoResult[] {
  const normalizeSongTitle = (value: string) =>
    value
      .toLowerCase()
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\b(official|lyric|video|audio|4k|hd|full|song|music|tamil|version|reupload|reuploaded)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const unique = new Map<string, YouTubeVideoResult>();
  for (const video of eligible) {
    const titleKey = normalizeSongTitle(video.title);
    const key = titleKey || video.videoId;
    const previous = unique.get(key);
    if (
      !previous ||
      (video.isOfficialChannel && !previous.isOfficialChannel) ||
      (Boolean(video.isOfficialChannel) === Boolean(previous.isOfficialChannel) &&
        video.durationSec > previous.durationSec)
    ) {
      unique.set(key, video);
    }
  }
  return [...unique.values()]
    .sort((a, b) => Number(Boolean(b.isOfficialChannel)) - Number(Boolean(a.isOfficialChannel)))
    .slice(0, safeLimit);
}

/**
 * Single-call resolver returning both official and community video matches from ONE
 * shared cached YouTube search.list call (absolute minimum API quota cost).
 */
export async function resolveYouTubeMusicVideos(
  query: string,
  officialLimit = 12,
  communityLimit = 16
): Promise<{ official: YouTubeVideoResult[]; community: YouTubeVideoResult[] }> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) throw new Error('YOUTUBE_NOT_CONFIGURED');

  const cleaned = query.trim();
  if (!cleaned) return { official: [], community: [] };

  const eligibleAll = await fetchRawYouTubeMusicCandidates(cleaned, apiKey);
  const safeOff = Math.max(3, Math.min(officialLimit, 24));
  const safeCom = Math.max(3, Math.min(communityLimit, 24));
  return {
    official: dedupeAndSortVideos(
      eligibleAll.filter((v) => v.isOfficialChannel),
      safeOff
    ),
    community: dedupeAndSortVideos(eligibleAll, safeCom),
  };
}

export async function searchYouTubeMusicVideos(
  query: string,
  limit = 12,
  source: 'official' | 'community' = 'official'
): Promise<YouTubeVideoResult[]> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) throw new Error('YOUTUBE_NOT_CONFIGURED');

  const cleaned = query.trim();
  if (!cleaned) return [];
  const safeLimit = Math.max(3, Math.min(limit, 24));
  const cacheKey = `${normalizeCacheQueryKey(cleaned)}::${safeLimit}::${source}-v6-smart`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.videos;

  const eligibleAll = await fetchRawYouTubeMusicCandidates(cleaned, apiKey);
  const eligible =
    source === 'official'
      ? eligibleAll.filter((v) => v.isOfficialChannel)
      : eligibleAll;
  const videos = dedupeAndSortVideos(eligible, safeLimit);

  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, videos });
  return videos;
}

interface YouTubePlaylistItemResponse {
  items?: Array<{
    snippet?: {
      title?: string;
      channelTitle?: string;
      videoOwnerChannelTitle?: string;
      videoOwnerChannelId?: string;
      publishedAt?: string;
      resourceId?: { videoId?: string };
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
}

/**
 * Fetch embeddable public tracks from a user-supplied YouTube playlist ID
 * using official YouTube Data API v3 playlistItems + videos endpoints.
 */
export async function fetchYouTubePlaylistVideos(
  playlistId: string,
  limit = 50
): Promise<YouTubeVideoResult[]> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) throw new Error('YOUTUBE_NOT_CONFIGURED');

  const safeId = playlistId.trim();
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(safeId)) {
    throw new Error('INVALID_PLAYLIST_ID');
  }
  const safeLimit = Math.max(5, Math.min(limit, 50));
  const cacheKey = `pl::${safeId}::${safeLimit}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    recordYouTubeCacheHit('playlistItems.list', safeId, 2);
    return hit.videos;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('playlistId', safeId);
    url.searchParams.set('maxResults', String(safeLimit));
    url.searchParams.set('key', apiKey);

    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      recordYouTubeApiCall(
        'playlistItems.list',
        safeId,
        res.status === 403 || res.status === 429 ? 'quota' : 'error'
      );
      throw new Error(`YOUTUBE_PLAYLIST_HTTP_${res.status}`);
    }
    recordYouTubeApiCall('playlistItems.list', safeId, 'ok');
    const data = (await res.json()) as YouTubePlaylistItemResponse;

    const approvedById = new Map<string, (typeof APPROVED_TAMIL_MUSIC_CHANNELS)[number]>(
      APPROVED_TAMIL_MUSIC_CHANNELS.map((c) => [c.id, c] as const)
    );

    const rawVideos: Array<Omit<YouTubeVideoResult, 'durationSec'>> = (data.items ?? []).flatMap((item) => {
      const videoId = item.snippet?.resourceId?.videoId?.trim();
      const title = item.snippet?.title?.trim();
      if (!videoId || !title || title === 'Deleted video' || title === 'Private video') return [];
      const channelId = item.snippet?.videoOwnerChannelId?.trim() || '';
      const approved = channelId ? approvedById.get(channelId) : undefined;
      const thumb =
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      return [
        {
          videoId,
          title: decodeHtmlEntities(title),
          channelTitle: decodeHtmlEntities(
            item.snippet?.videoOwnerChannelTitle?.trim() ||
              item.snippet?.channelTitle?.trim() ||
              approved?.name ||
              'YouTube'
          ),
          channelId,
          thumbnailUrl: thumb,
          publishedAt: (item.snippet?.publishedAt || '').slice(0, 10),
          watchUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
          isOfficialChannel: Boolean(approved),
        },
      ];
    });

    if (!rawVideos.length) {
      cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, videos: [] });
      return [];
    }

    const checkUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    checkUrl.searchParams.set('part', 'status,contentDetails');
    checkUrl.searchParams.set('id', rawVideos.map((v) => v.videoId).join(','));
    checkUrl.searchParams.set('key', apiKey);
    const checkRes = await fetch(checkUrl.toString(), { signal: controller.signal });
    if (!checkRes.ok) {
      recordYouTubeApiCall(
        'videos.list',
        `playlist ${safeId}`,
        checkRes.status === 403 || checkRes.status === 429 ? 'quota' : 'error'
      );
      throw new Error(`YOUTUBE_VIDEO_CHECK_HTTP_${checkRes.status}`);
    }
    recordYouTubeApiCall('videos.list', `playlist ${safeId}`, 'ok');
    const checkData = (await checkRes.json()) as {
      items?: Array<{
        id?: string;
        status?: { embeddable?: boolean; privacyStatus?: string };
        contentDetails?: { duration?: string; regionRestriction?: { blocked?: string[]; allowed?: string[] } };
      }>;
    };

    const allowed = new Map<string, number>();
    const parseDuration = (value = '') => {
      const m = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
      return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
    };
    for (const item of checkData.items ?? []) {
      if (!item.id || item.status?.embeddable === false || item.status?.privacyStatus !== 'public') continue;
      const restriction = item.contentDetails?.regionRestriction;
      if (restriction?.blocked?.includes('IN') || (restriction?.allowed && !restriction.allowed.includes('IN'))) continue;
      allowed.set(item.id, parseDuration(item.contentDetails?.duration));
    }

    const seen = new Set<string>();
    const videos: YouTubeVideoResult[] = [];
    for (const v of rawVideos) {
      if (!allowed.has(v.videoId) || seen.has(v.videoId)) continue;
      seen.add(v.videoId);
      videos.push({ ...v, durationSec: allowed.get(v.videoId) || 0 });
    }

    if (cache.size > 150) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, videos });
    scheduleDiskFlush();
    return videos;
  } finally {
    clearTimeout(timer);
  }
}

export interface OfficialTamilChannelMeta {
  id: string;
  name: string;
}

export interface CompactTamilCatalogEntry {
  id: string; // 11-char YouTube videoId
  t: string;  // decoded video title
  c: number;  // index into channels array
  d: number;  // duration in seconds
  y: number;  // publish year
}

export interface TamilOfficialCatalogFile {
  fetchedAt: number;
  totalScanned: number;
  totalPlayable: number;
  channels: OfficialTamilChannelMeta[];
  items: CompactTamilCatalogEntry[];
}

export const OFFICIAL_TAMIL_LABEL_CHANNELS: ReadonlyArray<{
  id: string;
  playlistId: string;
  name: string;
  defaultMax: number;
}> = [
  { id: 'UCLbdVvreihwZRL6kwuEUYsA', playlistId: 'UULbdVvreihwZRL6kwuEUYsA', name: 'Think Music India', defaultMax: 600 },
  { id: 'UCn4rEMqKtwBQ6-oEwbd4PcA', playlistId: 'UUn4rEMqKtwBQ6-oEwbd4PcA', name: 'Sony Music South', defaultMax: 600 },
  { id: 'UCzee67JnEcuvjErRyWP3GpQ', playlistId: 'UUzee67JnEcuvjErRyWP3GpQ', name: 'Saregama Tamil', defaultMax: 600 },
  { id: 'UCAEv0ANkT221wXsTnxFnBsQ', playlistId: 'UUAEv0ANkT221wXsTnxFnBsQ', name: 'T-Series Tamil', defaultMax: 450 },
  { id: 'UC5rGGthSt-CQue8V0bj1bWg', playlistId: 'UU5rGGthSt-CQue8V0bj1bWg', name: 'Divo Music', defaultMax: 450 },
  { id: 'UCGjn3ZbkkNcQaj00qwJ0DYQ', playlistId: 'UUGjn3ZbkkNcQaj00qwJ0DYQ', name: 'Ayngaran', defaultMax: 450 },
  { id: 'UCVlWr_LN9y80smEMr0KTBOA', playlistId: 'UUVlWr_LN9y80smEMr0KTBOA', name: 'Ilaiyaraaja Official', defaultMax: 500 },
  { id: 'UCyyLMu6nnp0w2TaF5_kNBkg', playlistId: 'UUyyLMu6nnp0w2TaF5_kNBkg', name: 'Pyramid Music', defaultMax: 450 },
  { id: 'UCLpTl1OxHZnEOJj8gjAycdw', playlistId: 'UULpTl1OxHZnEOJj8gjAycdw', name: 'Sun Music', defaultMax: 400 },
  { id: 'UCRpec2a6kGoJc9fQsmXXGhw', playlistId: 'UURpec2a6kGoJc9fQsmXXGhw', name: 'Star Music Tamil', defaultMax: 400 },
];

const TAMIL_CATALOG_NOISE_RE =
  /\b(sneak\s*pe[ae]k|teaser|trailer|promo|glimpse|title\s*announcement|single\s*announcement|release\s*date\s*announcement|announcement\s*video|releasing\s*tomorrow|out\s*now|artist\s*reveal|title\s*reveal|first\s*look|motion\s*poster|documentary|whatsapp\s*status|status\s*video|interview|spot\s*light|full\s*show|talk\s*show|podcast|vlog|reaction|review|unboxing|speech|press\s*meet|audio\s*launch|success\s*meet|pre[\s-]*release|launch\s*event|making(\s+of|\s+video|\s*\|)?|behind\s+the\s+scenes|bts|pooja\s*ceremony|celebrat(ing|ion)|birthday\s*(special|wish|wishes|mashup|tribute)|happy\s*birthday|100\s*days(\s+of)?|one\s*year(\s+of)?|\d+\s*(year|years|days|million)\s*(of|special|celebration)|anniversary|fans?\s*(dance|celebration|edit|made|tribute)|dance\s*(cover|challenge|tutorial)|hook\s*step|choreography|tutorial|lesson|(best|comedy|climax|interval|mass|love|fight|emotional|action|movie|4k|deleted)\s+scenes?|scenes?\s*(part|\|)|4k\s*best\s*scenes?|full\s*(movie|album|jukebox)|jukebox|mash\s*up|dialogues?|short\s*film|web\s*series|episode\s*\d+|season\s*\d+|first\s*strike|firststrike|special\s*duty|siya\s*entry|prologue|original\s*score|background\s*score|bgm|part\s*-\s*\d+|fun\s*with|bloopers?|rehearsals?|soundcheck|music\s*video\s*from|video\s*from\s*\d+|shorts|(best|top)\s*\d+\s*(songs|hits)|non[\s-]*stop|back\s*to\s*back|compilation|medley)\b|\bscene\s*\||devotional|bakthi|bhakti|bhakthi|sthothram|stotram|stotra|ashtakam|bujangam|bhujangam|panchatcharam|panchaksharam|thiruvasagam|geetha\s*mala|ilaiyaraajavin\s+geethanjali|kashi\s+vishwanath\s+temple|lord\s+(ayyappan|shiva|siva|murugan|ganesha|vinayagar|krishna|vishnu|rama|hanuman|lakshmi)|murugan\s+song|ayyappan?\s+song|shiva\s+song|sivan\s+song|amman\s+song|vinayagar\s+song|suprabhatam|suprabatham|kavasam|thiruppavai|thiruppugazh|thevaram|devaram|om\s+nam+a[h]?\s*shivaya|om\s+namo\s+bhagavate|janani\s+janani|munthi\s+munthi\s+vinayagare|swamiye\s+saranam|பக்தி|சுவாமியே\s*சரணம்|மந்திரம்|சுப்ரபாதம்|கவசம்|திருப்பாவை|திருப்புகழ்|தேவாரம்|திருவாசகம்|ஸ்லோகம்|ஆரத்தி|பஜனை/i;

const MAX_TAMIL_SONG_DURATION_SEC = 720; // 12 min max skips full albums, shows & scores

let tamilCatalogInFlight: Promise<TamilOfficialCatalogFile> | null = null;

export function getTamilOfficialCatalogPath(): string {
  return path.resolve(process.cwd(), 'public', 'data', 'tamil-official-catalog.json');
}

export function readTamilOfficialCatalogFromDisk(): TamilOfficialCatalogFile | null {
  try {
    const filePath = getTamilOfficialCatalogPath();
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as TamilOfficialCatalogFile;
    if (!parsed || !Array.isArray(parsed.items) || !Array.isArray(parsed.channels)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Paginate the uploads playlists (UU...) of verified official Tamil movie music labels
 * in 50-video batches (only 2 quota units per 50 videos!), verify embeddable + public + IN-playable,
 * and write compact static JSON to /public/data/tamil-official-catalog.json for 0-credit browsing,
 * searching, and playback across all Tamil songs.
 */
export async function crawlOfficialTamilCatalog(
  perChannelMaxOverride?: number,
  force = false
): Promise<TamilOfficialCatalogFile> {
  const existing = readTamilOfficialCatalogFromDisk();
  if (
    !force &&
    existing &&
    existing.items.length >= 500 &&
    Date.now() - existing.fetchedAt < CACHE_TTL_MS
  ) {
    return existing;
  }

  if (tamilCatalogInFlight) return tamilCatalogInFlight;

  const task = (async (): Promise<TamilOfficialCatalogFile> => {
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    if (!apiKey) throw new Error('YOUTUBE_NOT_CONFIGURED');

    const parseDuration = (value = '') => {
      const m = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
      return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
    };

    const channels: OfficialTamilChannelMeta[] = OFFICIAL_TAMIL_LABEL_CHANNELS.map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const items: CompactTamilCatalogEntry[] = [];
    const seenVideoIds = new Set<string>();
    let totalScanned = 0;

    for (let chIdx = 0; chIdx < OFFICIAL_TAMIL_LABEL_CHANNELS.length; chIdx++) {
      const cfg = OFFICIAL_TAMIL_LABEL_CHANNELS[chIdx];
      const safeMax = Math.max(
        50,
        Math.min(perChannelMaxOverride ?? cfg.defaultMax, 1500)
      );
      // Scan up to 1.5x pages to compensate for filtered trailers/teasers/shorts
      const maxPages = Math.ceil((safeMax * 1.5) / 50);
      let pageToken = '';
      let chCount = 0;
      let hitQuota = false;

      for (let page = 0; page < maxPages; page++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const plUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
          plUrl.searchParams.set('part', 'snippet');
          plUrl.searchParams.set('playlistId', cfg.playlistId);
          plUrl.searchParams.set('maxResults', '50');
          if (pageToken) plUrl.searchParams.set('pageToken', pageToken);
          plUrl.searchParams.set('key', apiKey);

          const plRes = await fetch(plUrl.toString(), { signal: controller.signal });
          if (!plRes.ok) {
            recordYouTubeApiCall(
              'playlistItems.list',
              `Tamil:${cfg.name} p${page + 1}`,
              plRes.status === 403 || plRes.status === 429 ? 'quota' : 'error'
            );
            if (plRes.status === 403 || plRes.status === 429) {
              quotaCooldownUntil = Date.now() + COOLDOWN_MS_ON_QUOTA;
              hitQuota = true;
            }
            break;
          }
          recordYouTubeApiCall('playlistItems.list', `Tamil:${cfg.name} p${page + 1}`, 'ok');
          const plData = (await plRes.json()) as YouTubePlaylistItemResponse & {
            nextPageToken?: string;
          };

          const batch: Array<{ id: string; title: string; publishedAt: string }> = [];
          for (const item of plData.items ?? []) {
            totalScanned++;
            const videoId = item.snippet?.resourceId?.videoId?.trim();
            const title = item.snippet?.title?.trim();
            const ownerId = item.snippet?.videoOwnerChannelId?.trim() || '';
            if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || seenVideoIds.has(videoId)) {
              continue;
            }
            if (!title || title === 'Deleted video' || title === 'Private video') continue;
            if (ownerId && ownerId !== cfg.id) continue;
            if (TAMIL_CATALOG_NOISE_RE.test(title)) continue;
            seenVideoIds.add(videoId);
            batch.push({
              id: videoId,
              title: decodeHtmlEntities(title).replace(/\s+/g, ' ').trim(),
              publishedAt: (item.snippet?.publishedAt || '').slice(0, 10),
            });
          }

          if (batch.length > 0) {
            const checkUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
            checkUrl.searchParams.set('part', 'status,contentDetails');
            checkUrl.searchParams.set('id', batch.map((b) => b.id).join(','));
            checkUrl.searchParams.set('key', apiKey);
            const checkRes = await fetch(checkUrl.toString(), { signal: controller.signal });
            if (checkRes.ok) {
              recordYouTubeApiCall('videos.list', `Tamil:${cfg.name} verify p${page + 1}`, 'ok');
              const checkData = (await checkRes.json()) as {
                items?: Array<{
                  id?: string;
                  status?: { embeddable?: boolean; privacyStatus?: string };
                  contentDetails?: {
                    duration?: string;
                    regionRestriction?: { blocked?: string[]; allowed?: string[] };
                  };
                }>;
              };
              const allowed = new Map<string, number>();
              for (const c of checkData.items ?? []) {
                if (!c.id || c.status?.embeddable === false || c.status?.privacyStatus !== 'public') {
                  continue;
                }
                const restriction = c.contentDetails?.regionRestriction;
                if (
                  restriction?.blocked?.includes('IN') ||
                  (restriction?.allowed && !restriction.allowed.includes('IN'))
                ) {
                  continue;
                }
                allowed.set(c.id, parseDuration(c.contentDetails?.duration));
              }
              for (const b of batch) {
                const dur = allowed.get(b.id);
                if (!dur || dur < MIN_MUSIC_DURATION_SEC || dur > MAX_TAMIL_SONG_DURATION_SEC) {
                  continue;
                }
                const year = Number(b.publishedAt.slice(0, 4)) || 2020;
                items.push({ id: b.id, t: b.title, c: chIdx, d: dur, y: year });
                chCount++;
              }
            } else if (checkRes.status === 403 || checkRes.status === 429) {
              recordYouTubeApiCall('videos.list', `Tamil:${cfg.name} verify p${page + 1}`, 'quota');
              quotaCooldownUntil = Date.now() + COOLDOWN_MS_ON_QUOTA;
              hitQuota = true;
              break;
            } else {
              recordYouTubeApiCall('videos.list', `Tamil:${cfg.name} verify p${page + 1}`, 'error');
            }
          }

          if (!plData.nextPageToken || chCount >= safeMax) break;
          pageToken = plData.nextPageToken;
        } finally {
          clearTimeout(timer);
        }
      }

      if (hitQuota) break;
    }

    const result: TamilOfficialCatalogFile = {
      fetchedAt: Date.now(),
      totalScanned,
      totalPlayable: items.length,
      channels,
      items,
    };

    try {
      const filePath = getTamilOfficialCatalogPath();
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(result), 'utf8');
    } catch {
      // Non-fatal: still return in-memory result
    }

    return result;
  })();

  tamilCatalogInFlight = task;
  try {
    return await task;
  } finally {
    tamilCatalogInFlight = null;
  }
}

const TAMIL_PLAYLIST_PRIORITY_RE =
  /\b(hits?|classics?|evergreen|best\s+of|super\s*hits?|melod(?:y|ies)|golden|ilaiyara?aja|rahman|a\.?\s*r\.?\s*r|anirudh|yuvan|harris|mgr|sivaji|rajini|kamal|msv|spb|janaki|susheela|tms|yesudas|chithra|50s|60s|70s|80s|90s|2000s?|2010s?|202[0-6]|love|romantic|kuthu|dance|duet|top|chartbuster|blockbuster|santhosh|vidyasagar|deva|imman|prakash|vijay|ajith|suriya|dhanush|vikram|retro|old\s+tamil)\b/i;

/**
 * Enrich public/data/tamil-official-catalog.json with curated evergreen & hit playlists
 * directly from the official Tamil music label channels (1950s–2026 classics, composers & stars).
 * Uses playlists.list (1 unit/channel) + playlistItems/videos (2 units/50 songs) — ~50x cheaper than search!
 */
export async function enrichTamilCatalogWithOfficialPlaylists(
  playlistsPerChannel = 10
): Promise<{ added: number; totalPlayable: number; playlistsScanned: number }> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) throw new Error('YOUTUBE_NOT_CONFIGURED');

  const existing = readTamilOfficialCatalogFromDisk() ?? {
    fetchedAt: Date.now(),
    totalScanned: 0,
    totalPlayable: 0,
    channels: OFFICIAL_TAMIL_LABEL_CHANNELS.map((c) => ({ id: c.id, name: c.name })),
    items: [],
  };

  // Also remove any previously crawled sneak-peak / scene noise items
  const cleanedExisting = existing.items.filter((it) => !TAMIL_CATALOG_NOISE_RE.test(it.t));
  const seenIds = new Set(cleanedExisting.map((it) => it.id));
  const channels = [...existing.channels];
  const chIndexById = new Map(channels.map((c, idx) => [c.id, idx] as const));

  const parseDuration = (value = '') => {
    const m = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
  };

  const playlistSources = [
    ...OFFICIAL_TAMIL_LABEL_CHANNELS.map((c) => ({ id: c.id, name: c.name })),
    { id: 'UCU0aMvYEzWRR2tV0UD8e2Og', name: 'Pyramid Glitz Music' },
    { id: 'UChtEvBpe2GQkVzzxvMLLUHA', name: 'AP International' },
  ];

  let added = 0;
  let playlistsScanned = 0;
  let totalScanned = existing.totalScanned;
  const safePerCh = Math.max(1, Math.min(playlistsPerChannel, 18));

  for (const src of playlistSources) {
    if (!chIndexById.has(src.id)) {
      chIndexById.set(src.id, channels.length);
      channels.push({ id: src.id, name: src.name });
    }
    const chIdx = chIndexById.get(src.id)!;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let chosenPlaylists: Array<{ id: string; title: string }> = [];
    try {
      const listUrl = new URL('https://www.googleapis.com/youtube/v3/playlists');
      listUrl.searchParams.set('part', 'snippet,contentDetails');
      listUrl.searchParams.set('channelId', src.id);
      listUrl.searchParams.set('maxResults', '50');
      listUrl.searchParams.set('key', apiKey);
      const listRes = await fetch(listUrl.toString(), { signal: controller.signal });
      if (!listRes.ok) {
        recordYouTubeApiCall(
          'videos.list',
          `playlists:${src.name}`,
          listRes.status === 403 || listRes.status === 429 ? 'quota' : 'error'
        );
        if (listRes.status === 403 || listRes.status === 429) break;
        continue;
      }
      recordYouTubeApiCall('videos.list', `playlists:${src.name}`, 'ok');
      const listData = (await listRes.json()) as {
        items?: Array<{
          id?: string;
          snippet?: { title?: string };
          contentDetails?: { itemCount?: number };
        }>;
      };
      const candidates = (listData.items ?? [])
        .map((p) => ({
          id: p.id || '',
          title: decodeHtmlEntities(p.snippet?.title || ''),
          count: p.contentDetails?.itemCount || 0,
        }))
        .filter((p) => p.id && p.count >= 10 && !/\b(telugu|malayalam|kannada|hindi|bengali|comedy|movie|trailer|teaser|serial|news|short)\b/i.test(p.title))
        .sort((a, b) => {
          const ap = TAMIL_PLAYLIST_PRIORITY_RE.test(a.title) ? 1 : 0;
          const bp = TAMIL_PLAYLIST_PRIORITY_RE.test(b.title) ? 1 : 0;
          if (ap !== bp) return bp - ap;
          return Math.min(b.count, 100) - Math.min(a.count, 100);
        });
      chosenPlaylists = candidates.slice(0, safePerCh).map((c) => ({ id: c.id, title: c.title }));
    } finally {
      clearTimeout(timer);
    }

    for (const pl of chosenPlaylists) {
      playlistsScanned++;
      const pController = new AbortController();
      const pTimer = setTimeout(() => pController.abort(), 15000);
      try {
        const plUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
        plUrl.searchParams.set('part', 'snippet');
        plUrl.searchParams.set('playlistId', pl.id);
        plUrl.searchParams.set('maxResults', '50');
        plUrl.searchParams.set('key', apiKey);
        const plRes = await fetch(plUrl.toString(), { signal: pController.signal });
        if (!plRes.ok) {
          recordYouTubeApiCall(
            'playlistItems.list',
            `TamilPL:${pl.title.slice(0, 30)}`,
            plRes.status === 403 || plRes.status === 429 ? 'quota' : 'error'
          );
          if (plRes.status === 403 || plRes.status === 429) break;
          continue;
        }
        recordYouTubeApiCall('playlistItems.list', `TamilPL:${pl.title.slice(0, 30)}`, 'ok');
        const plData = (await plRes.json()) as YouTubePlaylistItemResponse;
        const batch: Array<{ id: string; title: string; publishedAt: string }> = [];
        for (const item of plData.items ?? []) {
          totalScanned++;
          const videoId = item.snippet?.resourceId?.videoId?.trim();
          const title = item.snippet?.title?.trim();
          if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || seenIds.has(videoId)) continue;
          if (!title || title === 'Deleted video' || title === 'Private video') continue;
          if (TAMIL_CATALOG_NOISE_RE.test(title)) continue;
          seenIds.add(videoId);
          batch.push({
            id: videoId,
            title: decodeHtmlEntities(title).replace(/\s+/g, ' ').trim(),
            publishedAt: (item.snippet?.publishedAt || '').slice(0, 10),
          });
        }
        if (batch.length === 0) continue;

        const checkUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        checkUrl.searchParams.set('part', 'status,contentDetails');
        checkUrl.searchParams.set('id', batch.map((b) => b.id).join(','));
        checkUrl.searchParams.set('key', apiKey);
        const checkRes = await fetch(checkUrl.toString(), { signal: pController.signal });
        if (!checkRes.ok) {
          recordYouTubeApiCall(
            'videos.list',
            `TamilPL verify:${pl.title.slice(0, 24)}`,
            checkRes.status === 403 || checkRes.status === 429 ? 'quota' : 'error'
          );
          if (checkRes.status === 403 || checkRes.status === 429) break;
          continue;
        }
        recordYouTubeApiCall('videos.list', `TamilPL verify:${pl.title.slice(0, 24)}`, 'ok');
        const checkData = (await checkRes.json()) as {
          items?: Array<{
            id?: string;
            status?: { embeddable?: boolean; privacyStatus?: string };
            contentDetails?: {
              duration?: string;
              regionRestriction?: { blocked?: string[]; allowed?: string[] };
            };
          }>;
        };
        const allowed = new Map<string, number>();
        for (const c of checkData.items ?? []) {
          if (!c.id || c.status?.embeddable === false || c.status?.privacyStatus !== 'public') continue;
          const restriction = c.contentDetails?.regionRestriction;
          if (
            restriction?.blocked?.includes('IN') ||
            (restriction?.allowed && !restriction.allowed.includes('IN'))
          ) {
            continue;
          }
          allowed.set(c.id, parseDuration(c.contentDetails?.duration));
        }
        for (const b of batch) {
          const dur = allowed.get(b.id);
          if (!dur || dur < MIN_MUSIC_DURATION_SEC || dur > MAX_TAMIL_SONG_DURATION_SEC) continue;
          const year = Number(b.publishedAt.slice(0, 4)) || 2020;
          cleanedExisting.push({ id: b.id, t: b.title, c: chIdx, d: dur, y: year });
          added++;
        }
      } finally {
        clearTimeout(pTimer);
      }
    }
  }

  const updated: TamilOfficialCatalogFile = {
    fetchedAt: Date.now(),
    totalScanned,
    totalPlayable: cleanedExisting.length,
    channels,
    items: cleanedExisting,
  };
  const filePath = getTamilOfficialCatalogPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(updated), 'utf8');

  return { added, totalPlayable: updated.totalPlayable, playlistsScanned };
}

export interface PlayableAlternateResult {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSec: number;
  isOfficialChannel: boolean;
  watchUrl: string;
}

const ALT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ALT_CACHE_MAX = 500;
const altResolveCache = new Map<
  string,
  { expiresAt: number; result: PlayableAlternateResult | null }
>();

const ALT_OFFICIAL_CHANNEL_RE =
  /think music|sony music|saregama|t-series|divo|ayngaran|ilaiyaraaja|pyramid|sun music|star music|ap international|lahari|junglee|trend music|aditya music|ar rahman|anirudh|vevo|sai abhyankkar|zeemusic|zee music|yuvan|music india|spe music|starvijay|topic$/i;

const ALT_STOP_WORDS = new Set([
  'the',
  'and',
  'from',
  'song',
  'songs',
  'video',
  'lyric',
  'lyrics',
  'lyrical',
  'official',
  'audio',
  'full',
  'tamil',
  'movie',
  'film',
  '4k',
  'hd',
  'remastered',
  'hits',
  'hit',
  'music',
  'with',
  'version',
]);

function extractBalancedJsonObject(str: string, startIdx: number): string | null {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return str.slice(startIdx, i + 1);
    }
  }
  return null;
}

function parseClockDurationSec(txt: string): number {
  if (!txt) return 0;
  const parts = txt.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function normalizeAltTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 3 && !ALT_STOP_WORDS.has(w));
}

async function verifyEmbedPlayable(videoId: string): Promise<{ ok: boolean; durationSec: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const rawOrigin = (process.env.APP_URL || '').trim();
    const safeReferer =
      rawOrigin.startsWith('https://') || rawOrigin.startsWith('http://')
        ? rawOrigin.endsWith('/')
          ? rawOrigin
          : `${rawOrigin}/`
        : 'https://ais-pre-rtl45naot6a3yrqh7bc2qj-1047661257856.asia-southeast1.run.app/';
    const res = await fetch(`https://www.youtube.com/embed/${encodeURIComponent(videoId)}`, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: safeReferer,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return { ok: false, durationSec: 0 };
    const html = await res.text();
    const match = html.match(/"embedded_player_response":"((?:[^"\\]|\\.)*)"/);
    if (!match) return { ok: false, durationSec: 0 };
    const unescaped = JSON.parse(`"${match[1]}"`) as string;
    const parsed = JSON.parse(unescaped) as {
      previewPlayabilityStatus?: { status?: string; playableInEmbed?: boolean };
      videoFlags?: { playableInEmbed?: boolean };
      embedPreview?: { thumbnailPreviewRenderer?: { videoDurationSeconds?: string | number } };
    };
    const pps = parsed.previewPlayabilityStatus;
    const embedAllowed = pps?.playableInEmbed ?? parsed.videoFlags?.playableInEmbed;
    const ok = pps?.status === 'OK' && embedAllowed !== false;
    const durationSec = Number(
      parsed.embedPreview?.thumbnailPreviewRenderer?.videoDurationSeconds || 0
    );
    return { ok, durationSec: Number.isFinite(durationSec) ? durationSec : 0 };
  } catch {
    return { ok: false, durationSec: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Zero-API-credit fallback resolver: searches public YouTube HTML and verifies that the
 * top matching full-length upload actually allows embedded playback (no Error 101/150/geo-block).
 */
export async function resolvePlayableYouTubeAlternate(
  query: string,
  excludeIds: string[] = []
): Promise<PlayableAlternateResult | null> {
  const cleaned = query.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (cleaned.length < 2) return null;

  const excludeSet = new Set(
    excludeIds.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))
  );
  const cacheKey = `${cleaned.toLowerCase()}::${[...excludeSet].sort().join(',')}`;
  const cached = altResolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let candidates: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    durationSec: number;
  }> = [];

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleaned)}&hl=en`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const marker = 'var ytInitialData = ';
    const idx = html.indexOf(marker);
    if (idx === -1) return null;
    const rawJson = extractBalancedJsonObject(html, idx + marker.length);
    if (!rawJson) return null;
    const data = JSON.parse(rawJson) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    for (const sec of sections) {
      for (const item of sec.itemSectionRenderer?.contents ?? []) {
        const v = item.videoRenderer;
        if (!v?.videoId || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) continue;
        if (excludeSet.has(v.videoId)) continue;
        const title = (v.title?.runs ?? []).map((r) => r.text || '').join('').trim();
        const channelTitle = (v.ownerText?.runs ?? []).map((r) => r.text || '').join('').trim();
        const durationSec = parseClockDurationSec(v.lengthText?.simpleText || '');
        if (!title || durationSec < 70 || durationSec > 600) continue;
        if (TAMIL_CATALOG_NOISE_RE.test(title)) continue;
        candidates.push({ videoId: v.videoId, title, channelTitle, durationSec });
      }
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }

  const queryTokens = normalizeAltTokens(cleaned);
  const scored = candidates
    .map((c) => {
      const hay = `${c.title} ${c.channelTitle}`.toLowerCase();
      const hits = queryTokens.filter(
        (tk) => hay.includes(tk) || (tk.length >= 5 && hay.includes(tk.slice(0, 4)))
      ).length;
      const ratio = queryTokens.length > 0 ? hits / queryTokens.length : 0.5;
      const isOff = ALT_OFFICIAL_CHANNEL_RE.test(c.channelTitle);
      const durBonus = c.durationSec >= 130 && c.durationSec <= 450 ? 15 : 0;
      return {
        ...c,
        ratio,
        isOff,
        score: ratio * 100 + (isOff ? 25 : 0) + durBonus,
      };
    })
    .filter((c) => c.ratio >= 0.4 || candidates.length <= 3)
    .sort((a, b) => b.score - a.score);

  let found: PlayableAlternateResult | null = null;
  for (const cand of scored.slice(0, 6)) {
    const check = await verifyEmbedPlayable(cand.videoId);
    if (check.ok) {
      const dur = check.durationSec >= 60 ? check.durationSec : cand.durationSec;
      found = {
        videoId: cand.videoId,
        title: cand.title,
        channelTitle: cand.channelTitle || 'YouTube',
        durationSec: dur,
        isOfficialChannel: cand.isOff,
        watchUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(cand.videoId)}`,
      };
      break;
    }
  }

  if (altResolveCache.size >= ALT_CACHE_MAX) {
    const oldestKey = altResolveCache.keys().next().value;
    if (oldestKey) altResolveCache.delete(oldestKey);
  }
  altResolveCache.set(cacheKey, {
    expiresAt: Date.now() + (found ? ALT_CACHE_TTL_MS : 10 * 60 * 1000),
    result: found,
  });

  return found;
}



