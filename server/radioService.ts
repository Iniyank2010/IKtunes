// Official public Radio Browser API service for live 24/7 Tamil FM radio streams.
// No API key or user subscription required.

const RADIO_HOSTS = [
  'https://de1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
  'https://all.api.radio-browser.info',
];

const CACHE_TTL_MS = 60 * 60 * 1000;

interface RadioBrowserStation {
  stationuuid?: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  homepage?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  state?: string;
  language?: string;
  bitrate?: number;
  codec?: string;
  clickcount?: number;
  votes?: number;
  ssl_error?: number;
}

export interface NormalizedRadioTrack {
  id: string;
  title: string;
  artist: string;
  albumId: string;
  albumTitle: string;
  coverUrl: string;
  durationSec: number;
  year: number;
  genre: string;
  language: 'Tamil';
  accentHex: string;
  trackNumber: number;
  description: string;
  isExternal: true;
  isLiveStream: true;
  externalService: 'radio';
  externalPreviewUrl: string;
  externalUrl?: string;
  synth: {
    style: 'ambient';
    bpm: number;
    chords: number[][];
    melodyScale: number[];
    seed: number;
    brightness: number;
    swing: number;
    drumLevel: number;
    arpLevel: number;
  };
}

const STUB_SYNTH: NormalizedRadioTrack['synth'] = {
  style: 'ambient',
  bpm: 90,
  chords: [[60, 64, 67, 71]],
  melodyScale: [60, 62, 64, 67, 69],
  seed: 1,
  brightness: 1400,
  swing: 0,
  drumLevel: 0,
  arpLevel: 0,
};

const cache = new Map<string, { expiresAt: number; stations: NormalizedRadioTrack[] }>();

function safeHttpsUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function cleanStationName(raw?: string): string {
  if (!raw) return 'Tamil Radio';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 72);
}

function mapStation(s: RadioBrowserStation, idx: number): NormalizedRadioTrack | null {
  if (!s.stationuuid || !s.name) return null;
  // Require HTTPS streams to avoid browser mixed-content blocking & SSL errors
  if (s.ssl_error === 1) return null;
  const streamUrl = safeHttpsUrl(s.url_resolved) || safeHttpsUrl(s.url);
  if (!streamUrl) return null;

  const name = cleanStationName(s.name);
  const bitratePart = s.bitrate && s.bitrate > 0 ? `${s.bitrate} kbps` : 'Live';
  const locPart = [s.state?.trim(), s.country?.trim()].filter(Boolean).join(', ') || 'Tamil FM';
  const codecPart = s.codec ? s.codec.toUpperCase() : 'STREAM';
  const tagGenre = (s.tags || '')
    .split(',')
    .map((t) => t.trim())
    .find((t) => t && !/^tamil$/i.test(t) && t.length <= 24);

  return {
    id: `rad-${s.stationuuid}`,
    title: name,
    artist: `${bitratePart} · ${locPart}`,
    albumId: 'live-tamil-fm',
    albumTitle: 'Live Tamil FM Radio',
    coverUrl: safeHttpsUrl(s.favicon) || '',
    durationSec: 0,
    year: new Date().getFullYear(),
    genre: tagGenre ? `Tamil · ${tagGenre}` : `Tamil FM · ${codecPart}`,
    language: 'Tamil',
    accentHex: '#8b5cf6',
    trackNumber: idx + 1,
    description: `Live 24/7 radio stream (${bitratePart} ${codecPart}) via Radio Browser.`,
    isExternal: true,
    isLiveStream: true,
    externalService: 'radio',
    externalPreviewUrl: streamUrl,
    externalUrl: safeHttpsUrl(s.homepage),
    synth: STUB_SYNTH,
  };
}

async function fetchFromRadioHosts(pathWithQuery: string): Promise<RadioBrowserStation[]> {
  let lastErr: unknown;
  for (const host of RADIO_HOSTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${host}${pathWithQuery}`, {
        headers: { 'User-Agent': 'IKtunes/1.0' },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as RadioBrowserStation[];
      if (Array.isArray(data)) return data;
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Radio Browser unavailable');
}

export async function getTamilRadioStations(options: {
  query?: string;
  limit?: number;
} = {}): Promise<NormalizedRadioTrack[]> {
  const cleanedQuery = (options.query || '').trim().toLowerCase();
  const limit = Math.max(8, Math.min(options.limit ?? 36, 80));
  const cacheKey = `${cleanedQuery}::${limit}`;

  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.stations;
  }

  const params = new URLSearchParams({
    language: 'tamil',
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true',
    limit: String(Math.min(limit * 2, 100)),
  });
  if (cleanedQuery) {
    params.set('name', cleanedQuery);
  }

  const raw = await fetchFromRadioHosts(`/json/stations/search?${params.toString()}`);

  // Also fallback to tag search when a composer/category query returns too few name hits
  let combined = raw;
  if (cleanedQuery && raw.length < 6) {
    try {
      const tagParams = new URLSearchParams({
        tag: cleanedQuery,
        language: 'tamil',
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
        limit: '30',
      });
      const tagHits = await fetchFromRadioHosts(`/json/stations/search?${tagParams.toString()}`);
      combined = [...raw, ...tagHits];
    } catch {
      // Keep name hits
    }
  }

  const seenUrls = new Set<string>();
  const seenNames = new Set<string>();
  const stations: NormalizedRadioTrack[] = [];

  for (const item of combined) {
    const mapped = mapStation(item, stations.length);
    if (!mapped) continue;
    const urlKey = mapped.externalPreviewUrl.toLowerCase();
    const nameKey = mapped.title.toLowerCase();
    if (seenUrls.has(urlKey) || seenNames.has(nameKey)) continue;
    seenUrls.add(urlKey);
    seenNames.add(nameKey);
    stations.push(mapped);
    if (stations.length >= limit) break;
  }

  if (cache.size > 60) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    stations,
  });

  return stations;
}
