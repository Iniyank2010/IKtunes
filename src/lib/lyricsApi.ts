import type { LyricLine } from '../data/lyrics';

export interface RemoteLyricsResponse {
  found: boolean;
  synced: boolean;
  lines: LyricLine[];
  sourceTitle?: string;
  sourceArtist?: string;
  instrumental?: boolean;
}

const STORAGE_KEY = 'iktunes_lyrics_cache_v1';
const MAX_LOCAL_CACHE = 80;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CacheEntry {
  savedAt: number;
  data: RemoteLyricsResponse;
}

const memCache = new Map<string, RemoteLyricsResponse>();

function readCache(key: string): RemoteLyricsResponse | null {
  const mem = memCache.get(key);
  if (mem) return mem;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    const entry = parsed[key];
    if (!entry || Date.now() - entry.savedAt > TTL_MS) return null;
    memCache.set(key, entry.data);
    return entry.data;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: RemoteLyricsResponse): void {
  memCache.set(key, data);
  if (!data.found) return; // Don't persist misses permanently in localStorage
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, CacheEntry>) : {};
    parsed[key] = { savedAt: Date.now(), data };
    const entries = Object.entries(parsed)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, MAX_LOCAL_CACHE);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLyricsForTrack(params: {
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<RemoteLyricsResponse> {
  const title = params.title.trim();
  if (!title) {
    return { found: false, synced: false, lines: [] };
  }
  const artist = (params.artist || '').trim();
  const album = (params.album || '').trim();
  const durationSec = Math.round(params.durationSec || 0);
  const cacheKey = `${title.toLowerCase()}|${artist.toLowerCase()}|${album.toLowerCase()}`;

  const cached = readCache(cacheKey);
  if (cached) return cached;

  const qs = new URLSearchParams({ title });
  if (artist) qs.set('artist', artist);
  if (album) qs.set('album', album);
  if (durationSec > 0) qs.set('duration', String(durationSec));

  try {
    const res = await fetch(`/api/lyrics?${qs.toString()}`, {
      signal: params.signal,
    });
    if (!res.ok) {
      return { found: false, synced: false, lines: [] };
    }
    const data = (await res.json()) as RemoteLyricsResponse;
    const normalized: RemoteLyricsResponse = {
      found: Boolean(data.found),
      synced: Boolean(data.synced),
      lines: Array.isArray(data.lines) ? data.lines : [],
      sourceTitle: data.sourceTitle,
      sourceArtist: data.sourceArtist,
      instrumental: Boolean(data.instrumental),
    };
    writeCache(cacheKey, normalized);
    return normalized;
  } catch {
    return { found: false, synced: false, lines: [] };
  }
}
