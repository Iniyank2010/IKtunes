// Zero-YouTube-quota smart thumbnail enricher using Apple's public iTunes Search API.
// Caches found & missed lookups in localStorage (30-day TTL for hits, 24h for misses)
// and throttles concurrency so scrolling stays buttery-smooth with minimal network calls.

const ARTWORK_CACHE_KEY = 'iktunes_artwork_cache_v1';
const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1500;
const MAX_CONCURRENT = 1;

interface CacheEntry {
  url: string;
  expiresAt: number;
}

const memCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string>>();
const queue: Array<() => void> = [];
let activeCount = 0;
let hydrated = false;
let persistTimer: number | null = null;

function hydrateOnce(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(ARTWORK_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, CacheEntry]>;
    const now = Date.now();
    if (Array.isArray(entries)) {
      for (const [k, v] of entries.slice(-MAX_CACHE_ENTRIES)) {
        if (typeof k === 'string' && v && typeof v.url === 'string' && v.expiresAt > now) {
          memCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage issues
  }
}

function schedulePersist(): void {
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const now = Date.now();
      const entries = [...memCache.entries()]
        .filter(([, v]) => v.expiresAt > now)
        .slice(-MAX_CACHE_ENTRIES);
      window.localStorage.setItem(ARTWORK_CACHE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore quota errors
    }
  }, 1200);
}

function normalizeArtworkKey(title: string, context?: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const t = clean(title);
  const c = clean(context || '').split(' ').slice(0, 2).join(' ');
  return `${t}::${c}`.slice(0, 120);
}

function safeHttpsArtwork(raw?: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().replace(/\/\d+x\d+bb\./i, '/600x600bb.');
  } catch {
    return '';
  }
}

function runNext(): void {
  while (activeCount < MAX_CONCURRENT && queue.length > 0) {
    const job = queue.shift();
    if (!job) break;
    activeCount += 1;
    job();
  }
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    queue.push(() => {
      void fn()
        .then(resolve, reject)
        .finally(() => {
          activeCount = Math.max(0, activeCount - 1);
          window.setTimeout(runNext, 150);
        });
    });
    runNext();
  });
}

async function fetchItunesThumb(term: string): Promise<string> {
  const cleaned = term
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  if (cleaned.length < 2) return '';

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('country', 'IN');
  url.searchParams.set('limit', '3');
  url.searchParams.set('term', cleaned);

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return '';
    const data = (await res.json()) as {
      results?: Array<{ artworkUrl100?: string; artworkUrl60?: string }>;
    };
    const first = data.results?.[0];
    return safeHttpsArtwork(first?.artworkUrl100 || first?.artworkUrl60);
  } catch {
    return '';
  }
}

/** Synchronously return a cached thumbnail URL if already resolved. */
export function getCachedArtworkUrl(title?: string, context?: string): string | null {
  if (!title) return null;
  hydrateOnce();
  const key = normalizeArtworkKey(title, context);
  const hit = memCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.url;
  return null;
}

/**
 * Resolve an official or closest-matching album/movie thumbnail using free Apple iTunes Search.
 * Zero YouTube API quota cost; cached permanently for 30 days in localStorage.
 */
export async function resolveSmartArtworkUrl(
  title: string,
  context?: string
): Promise<string> {
  const cleanedTitle = title.trim();
  if (cleanedTitle.length < 2) return '';

  hydrateOnce();
  const key = normalizeArtworkKey(cleanedTitle, context);
  const cached = memCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  const existingPromise = inFlight.get(key);
  if (existingPromise) return existingPromise;

  const task = enqueue(async () => {
    const primaryArtist = (context || '').split(/[,&·]/)[0]?.trim() || '';
    const primaryTerm = [cleanedTitle, primaryArtist].filter(Boolean).join(' ');
    // Strict single-request cap cuts artwork API traffic by up to 3x
    const found = await fetchItunesThumb(primaryTerm);

    if (memCache.size >= MAX_CACHE_ENTRIES) {
      memCache.delete(memCache.keys().next().value!);
    }
    memCache.set(key, {
      url: found,
      expiresAt: Date.now() + (found ? HIT_TTL_MS : MISS_TTL_MS),
    });
    schedulePersist();
    return found;
  }).finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, task);
  return task;
}

/** Extract clean 1–2 letter monogram initials for the bespoke vinyl fallback poster. */
export function getArtworkMonogram(label: string): string {
  const words = label
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'IK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
