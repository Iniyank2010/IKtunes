import fs from 'fs';
import path from 'path';

export type YouTubeEndpointName =
  | 'search.list'
  | 'playlistItems.list'
  | 'videos.list';

export const YOUTUBE_DAILY_QUOTA_LIMIT = 10_000;

export const ENDPOINT_UNIT_COST: Record<YouTubeEndpointName, number> = {
  'search.list': 100,
  'playlistItems.list': 1,
  'videos.list': 1,
};

export interface QuotaRecentCall {
  ts: number;
  endpoint: YouTubeEndpointName;
  cost: number;
  savedUnits: number;
  cached: boolean;
  label: string;
  status: 'ok' | 'error' | 'quota';
}

interface DayBucket {
  date: string; // YYYY-MM-DD in America/Los_Angeles (YouTube reset timezone)
  unitsUsed: number;
  unitsSavedByCache: number;
  cacheHits: number;
  apiCalls: number;
  errorCount: number;
  byEndpoint: Record<YouTubeEndpointName, { calls: number; units: number }>;
}

interface QuotaStore {
  version: 1;
  lifetimeUnitsUsed: number;
  lifetimeUnitsSaved: number;
  lifetimeCacheHits: number;
  days: Record<string, DayBucket>;
  recentCalls: QuotaRecentCall[];
}

export interface QuotaSummaryResponse {
  timezone: 'America/Los_Angeles';
  todayDate: string;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  percentUsed: number;
  savedTodayByCache: number;
  cacheHitsToday: number;
  apiCallsToday: number;
  errorCountToday: number;
  cacheHitRatePct: number;
  nextResetIso: string;
  breakdownByEndpoint: Array<{
    endpoint: YouTubeEndpointName;
    unitCost: number;
    calls: number;
    units: number;
  }>;
  history7Days: Array<{
    date: string;
    unitsUsed: number;
    unitsSavedByCache: number;
    apiCalls: number;
    cacheHits: number;
  }>;
  lifetime: {
    unitsUsed: number;
    unitsSaved: number;
    cacheHits: number;
  };
  recentCalls: QuotaRecentCall[];
}

const QUOTA_FILE_PATH = path.resolve(process.cwd(), '.cache', 'youtube-quota.json');
const MAX_DAYS_RETAINED = 14;
const MAX_RECENT_CALLS = 30;

function getPacificDateKey(nowMs = Date.now()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

/**
 * Estimates the next midnight Pacific Time (when YouTube Data API v3 resets daily quota).
 */
function getNextPacificMidnightIso(nowMs = Date.now()): string {
  try {
    const now = new Date(nowMs);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value || '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    const s = Number(parts.find((p) => p.type === 'second')?.value || '0');
    const secondsElapsed = h * 3600 + m * 60 + s;
    const secondsLeft = Math.max(60, 86400 - secondsElapsed);
    return new Date(nowMs + secondsLeft * 1000).toISOString();
  } catch {
    return new Date(nowMs + 86400 * 1000).toISOString();
  }
}

function createEmptyDay(date: string): DayBucket {
  return {
    date,
    unitsUsed: 0,
    unitsSavedByCache: 0,
    cacheHits: 0,
    apiCalls: 0,
    errorCount: 0,
    byEndpoint: {
      'search.list': { calls: 0, units: 0 },
      'playlistItems.list': { calls: 0, units: 0 },
      'videos.list': { calls: 0, units: 0 },
    },
  };
}

function createEmptyStore(): QuotaStore {
  return {
    version: 1,
    lifetimeUnitsUsed: 0,
    lifetimeUnitsSaved: 0,
    lifetimeCacheHits: 0,
    days: {},
    recentCalls: [],
  };
}

let store: QuotaStore | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function ensureStoreLoaded(): QuotaStore {
  if (store) return store;
  try {
    if (fs.existsSync(QUOTA_FILE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(QUOTA_FILE_PATH, 'utf8')) as Partial<QuotaStore>;
      if (raw && raw.version === 1 && raw.days && typeof raw.days === 'object') {
        store = {
          version: 1,
          lifetimeUnitsUsed: Number(raw.lifetimeUnitsUsed) || 0,
          lifetimeUnitsSaved: Number(raw.lifetimeUnitsSaved) || 0,
          lifetimeCacheHits: Number(raw.lifetimeCacheHits) || 0,
          days: raw.days as Record<string, DayBucket>,
          recentCalls: Array.isArray(raw.recentCalls)
            ? raw.recentCalls.slice(0, MAX_RECENT_CALLS)
            : [],
        };
        return store;
      }
    }
  } catch {
    // Corrupted quota file — start fresh without crashing server
  }
  store = createEmptyStore();
  return store;
}

function pruneOldDays(s: QuotaStore): void {
  const keys = Object.keys(s.days).sort();
  if (keys.length <= MAX_DAYS_RETAINED) return;
  const toDelete = keys.slice(0, keys.length - MAX_DAYS_RETAINED);
  for (const k of toDelete) {
    delete s.days[k];
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!store) return;
    try {
      const dir = path.dirname(QUOTA_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      pruneOldDays(store);
      fs.writeFileSync(QUOTA_FILE_PATH, JSON.stringify(store), 'utf8');
    } catch {
      // Non-fatal: continue tracking in memory
    }
  }, 1200);
}

function sanitizeLabel(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/key=[^&\s]+/gi, 'key=[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

function getOrCreateToday(s: QuotaStore): DayBucket {
  const dateKey = getPacificDateKey();
  if (!s.days[dateKey]) {
    s.days[dateKey] = createEmptyDay(dateKey);
  }
  if (!s.days[dateKey].byEndpoint) {
    s.days[dateKey].byEndpoint = createEmptyDay(dateKey).byEndpoint;
  }
  return s.days[dateKey];
}

/**
 * Records an outbound live YouTube Data API v3 request and its official quota unit cost.
 */
export function recordYouTubeApiCall(
  endpoint: YouTubeEndpointName,
  label: string,
  status: 'ok' | 'error' | 'quota' = 'ok'
): void {
  const s = ensureStoreLoaded();
  const day = getOrCreateToday(s);
  const cost = ENDPOINT_UNIT_COST[endpoint];

  day.apiCalls += 1;
  day.unitsUsed += cost;
  if (status !== 'ok') {
    day.errorCount += 1;
  }
  if (!day.byEndpoint[endpoint]) {
    day.byEndpoint[endpoint] = { calls: 0, units: 0 };
  }
  day.byEndpoint[endpoint].calls += 1;
  day.byEndpoint[endpoint].units += cost;

  s.lifetimeUnitsUsed += cost;
  s.recentCalls.unshift({
    ts: Date.now(),
    endpoint,
    cost,
    savedUnits: 0,
    cached: false,
    label: sanitizeLabel(label),
    status,
  });
  if (s.recentCalls.length > MAX_RECENT_CALLS) {
    s.recentCalls.length = MAX_RECENT_CALLS;
  }
  scheduleFlush();
}

/**
 * Records a cache hit that avoided making a live YouTube Data API v3 call.
 */
export function recordYouTubeCacheHit(
  endpoint: YouTubeEndpointName,
  label: string,
  savedUnits = ENDPOINT_UNIT_COST[endpoint]
): void {
  const s = ensureStoreLoaded();
  const day = getOrCreateToday(s);

  day.cacheHits += 1;
  day.unitsSavedByCache += savedUnits;
  s.lifetimeCacheHits += 1;
  s.lifetimeUnitsSaved += savedUnits;

  s.recentCalls.unshift({
    ts: Date.now(),
    endpoint,
    cost: 0,
    savedUnits,
    cached: true,
    label: sanitizeLabel(label),
    status: 'ok',
  });
  if (s.recentCalls.length > MAX_RECENT_CALLS) {
    s.recentCalls.length = MAX_RECENT_CALLS;
  }
  scheduleFlush();
}

/**
 * Returns how many live calls have been made today (Pacific Time) for the given endpoint.
 */
export function getTodayEndpointCalls(endpoint: YouTubeEndpointName): number {
  const s = ensureStoreLoaded();
  const todayKey = getPacificDateKey();
  return s.days[todayKey]?.byEndpoint?.[endpoint]?.calls ?? 0;
}

/**
 * Returns the daily quota summary and 7-day trend for the Admin Dashboard.
 */
export function getYouTubeQuotaSummary(): QuotaSummaryResponse {
  const s = ensureStoreLoaded();
  const todayKey = getPacificDateKey();
  const today = s.days[todayKey] ?? createEmptyDay(todayKey);

  const history7Days: QuotaSummaryResponse['history7Days'] = [];
  const now = Date.now();
  for (let i = 6; i >= 0; i--) {
    const dayKey = getPacificDateKey(now - i * 86_400_000);
    const bucket = s.days[dayKey] ?? createEmptyDay(dayKey);
    history7Days.push({
      date: dayKey,
      unitsUsed: bucket.unitsUsed,
      unitsSavedByCache: bucket.unitsSavedByCache,
      apiCalls: bucket.apiCalls,
      cacheHits: bucket.cacheHits,
    });
  }

  const totalRequestsToday = today.apiCalls + today.cacheHits;
  const cacheHitRatePct =
    totalRequestsToday > 0
      ? Math.round((today.cacheHits / totalRequestsToday) * 100)
      : 100;

  const endpoints: YouTubeEndpointName[] = [
    'search.list',
    'playlistItems.list',
    'videos.list',
  ];

  return {
    timezone: 'America/Los_Angeles',
    todayDate: todayKey,
    dailyLimit: YOUTUBE_DAILY_QUOTA_LIMIT,
    usedToday: today.unitsUsed,
    remainingToday: Math.max(0, YOUTUBE_DAILY_QUOTA_LIMIT - today.unitsUsed),
    percentUsed: Math.min(
      100,
      Number(((today.unitsUsed / YOUTUBE_DAILY_QUOTA_LIMIT) * 100).toFixed(2))
    ),
    savedTodayByCache: today.unitsSavedByCache,
    cacheHitsToday: today.cacheHits,
    apiCallsToday: today.apiCalls,
    errorCountToday: today.errorCount,
    cacheHitRatePct,
    nextResetIso: getNextPacificMidnightIso(now),
    breakdownByEndpoint: endpoints.map((endpoint) => ({
      endpoint,
      unitCost: ENDPOINT_UNIT_COST[endpoint],
      calls: today.byEndpoint?.[endpoint]?.calls ?? 0,
      units: today.byEndpoint?.[endpoint]?.units ?? 0,
    })),
    history7Days,
    lifetime: {
      unitsUsed: s.lifetimeUnitsUsed,
      unitsSaved: s.lifetimeUnitsSaved,
      cacheHits: s.lifetimeCacheHits,
    },
    recentCalls: s.recentCalls.slice(0, MAX_RECENT_CALLS),
  };
}
