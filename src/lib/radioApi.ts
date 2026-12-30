import type { Track } from '../types/music';

interface RadioApiResponse {
  stations?: Track[];
  error?: string;
}

const RADIO_CACHE_KEY = 'iktunes_radio_cache_v1';
const RADIO_CACHE_TTL_MS = 60 * 60 * 1000;
const radioMemCache = new Map<string, { expiresAt: number; stations: Track[] }>();
const radioInFlight = new Map<string, Promise<{ stations: Track[]; error?: string }>>();
let hydrated = false;

function hydrateOnce(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(RADIO_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, { expiresAt: number; stations: Track[] }]>;
    const now = Date.now();
    if (Array.isArray(entries)) {
      for (const [k, v] of entries.slice(-20)) {
        if (typeof k === 'string' && v && v.expiresAt > now && Array.isArray(v.stations)) {
          radioMemCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage issues
  }
}

export async function fetchTamilRadioStations(options: {
  query?: string;
  limit?: number;
  signal?: AbortSignal;
} = {}): Promise<{ stations: Track[]; error?: string }> {
  const limit = options.limit ?? 36;
  const q = options.query?.trim() ?? '';
  const cacheKey = `${q.toLowerCase()}::${limit}`;

  hydrateOnce();
  const hit = radioMemCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return { stations: hit.stations };
  }
  const pending = radioInFlight.get(cacheKey);
  if (pending && !options.signal) {
    return pending;
  }

  const url = new URL('/api/radio/tamil', window.location.origin);
  url.searchParams.set('limit', String(limit));
  if (q) {
    url.searchParams.set('q', q);
  }

  const task = (async (): Promise<{ stations: Track[]; error?: string }> => {
    try {
      const res = await fetch(url.toString(), { signal: options.signal });
      if (!res.ok) {
        return { stations: [], error: 'Could not load live Tamil FM stations right now.' };
      }
      const data = (await res.json()) as RadioApiResponse;
      const stations = Array.isArray(data.stations) ? data.stations : [];
      if (stations.length > 0) {
        radioMemCache.set(cacheKey, { expiresAt: Date.now() + RADIO_CACHE_TTL_MS, stations });
        try {
          window.localStorage.setItem(
            RADIO_CACHE_KEY,
            JSON.stringify([...radioMemCache.entries()].slice(-20))
          );
        } catch {
          // Ignore storage quota errors
        }
      }
      return { stations };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { stations: [] };
      }
      return { stations: [], error: 'Could not reach live radio right now. Try again shortly.' };
    } finally {
      radioInFlight.delete(cacheKey);
    }
  })();

  if (!options.signal) {
    radioInFlight.set(cacheKey, task);
  }
  return task;
}
