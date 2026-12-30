// Server-side music catalogue service (Spotify Web API + Apple iTunes Search API).
// Keeps all Spotify credentials and tokens strictly in server memory.
// Never scrapes unauthorized websites or invents audio URLs.

export type CatalogueProviderName = 'spotify' | 'apple-music';
export type CatalogueSearchMode = 'all' | 'title' | 'album' | 'artist';
export type CatalogueLanguage = 'all' | 'tamil' | 'english';

export interface ProviderStatusInfo {
  id: CatalogueProviderName;
  label: string;
  status: 'ok' | 'not_configured' | 'rate_limited' | 'error';
  message?: string;
  total?: number;
}

export interface NormalizedCatalogueTrack {
  id: string;
  title: string;
  artist: string;
  movie?: string;
  singer?: string;
  albumId: string;
  albumTitle: string;
  coverUrl: string;
  durationSec: number;
  fullDurationSec?: number;
  year: number;
  releaseDate?: string;
  genre: string;
  language: 'Tamil' | 'English';
  accentHex: string;
  trackNumber: number;
  description: string;
  isExternal: true;
  externalService: CatalogueProviderName;
  externalPreviewUrl?: string;
  externalUrl?: string;
  externalAlbumUrl?: string;
  itunesTrackId?: number;
  spotifyTrackId?: string;
  spotifyUrl?: string;
  spotifyAlbumUrl?: string;
  isrc?: string;
  catalogueSources: CatalogueProviderName[];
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

export interface SearchCatalogueParams {
  query: string;
  mode: CatalogueSearchMode;
  lang: CatalogueLanguage;
  limit: number;
  offset: number;
  market: string;
}

export interface SearchCatalogueResult {
  query: string;
  mode: CatalogueSearchMode;
  lang: CatalogueLanguage;
  offset: number;
  limit: number;
  hasMore: boolean;
  total: number;
  tracks: NormalizedCatalogueTrack[];
  providers: ProviderStatusInfo[];
}

const STUB_SYNTH: NormalizedCatalogueTrack['synth'] = {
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

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let spotifyTokenCache: CachedToken | null = null;
let spotifyRateLimitUntil = 0;
let itunesRateLimitUntil = 0;

// Long-lived response cache to minimize upstream catalogue API calls (6-hour TTL)
const RESPONSE_TTL_MS = 6 * 60 * 60 * 1000;
const responseCache = new Map<string, { expiresAt: number; data: SearchCatalogueResult }>();

function safeHttpsUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function upgradeItunesArtwork(url?: string): string {
  const safe = safeHttpsUrl(url);
  if (!safe) return '';
  return safe.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
}

function cleanAlbumTitle(raw?: string): string {
  if (!raw) return 'Soundtrack';
  return raw
    .replace(/\s*\(Original Motion Picture Soundtrack\)/gi, '')
    .replace(/\s*\(Original Soundtrack\)/gi, '')
    .replace(/\s*-\s*(Single|EP)$/gi, '')
    .trim();
}

function slugId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function extractYear(releaseDate?: string): number {
  if (!releaseDate) return new Date().getFullYear();
  const match = releaseDate.match(/^(\d{4})/);
  return match ? Number(match[1]) : new Date().getFullYear();
}

function normalizeForMatch(raw?: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\(from\s+[^)]+\)/gi, ' ')
    .replace(/\(original motion picture soundtrack\)/gi, ' ')
    .replace(/\(feat\.?[^)]+\)/gi, ' ')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/[^a-z0-9\u0B80-\u0BFF]+/g, ' ')
    .trim();
}

function primaryArtistKey(artistStr?: string): string {
  if (!artistStr) return '';
  const first = artistStr.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0] ?? artistStr;
  return normalizeForMatch(first);
}

function inferLanguage(
  queryLang: CatalogueLanguage,
  title: string,
  genre: string,
  albumTitle: string
): 'Tamil' | 'English' {
  if (queryLang === 'tamil') return 'Tamil';
  if (queryLang === 'english') return 'English';
  const combined = `${title} ${genre} ${albumTitle}`.toLowerCase();
  if (/[\u0B80-\u0BFF]/.test(combined) || /\btamil\b|\bkollywood\b|\bcarnatic\b/.test(combined)) {
    return 'Tamil';
  }
  return 'English';
}

export function isSpotifyConfigured(): boolean {
  return Boolean(
    process.env.SPOTIFY_CLIENT_ID?.trim() && process.env.SPOTIFY_CLIENT_SECRET?.trim()
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getSpotifyAccessToken(): Promise<string> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('SPOTIFY_NOT_CONFIGURED');
  }

  const now = Date.now();
  if (spotifyTokenCache && spotifyTokenCache.expiresAt > now) {
    return spotifyTokenCache.accessToken;
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetchWithTimeout(
    'https://accounts.spotify.com/api/token',
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    },
    8000
  );

  if (res.status === 429) {
    const retryAfterSec = Number(res.headers.get('retry-after') || '15');
    spotifyRateLimitUntil = Date.now() + Math.max(5, Math.min(retryAfterSec, 120)) * 1000;
    throw new Error('SPOTIFY_RATE_LIMITED');
  }

  if (!res.ok) {
    throw new Error(`SPOTIFY_AUTH_FAILED_${res.status}`);
  }

  const payload = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token) {
    throw new Error('SPOTIFY_TOKEN_MISSING');
  }

  const ttlMs = Math.max(60, (payload.expires_in ?? 3600) - 60) * 1000;
  spotifyTokenCache = {
    accessToken: payload.access_token,
    expiresAt: Date.now() + ttlMs,
  };
  return payload.access_token;
}

interface SpotifyImage {
  url?: string;
  height?: number;
  width?: number;
}

interface SpotifyArtist {
  id?: string;
  name?: string;
}

interface SpotifyAlbum {
  id?: string;
  name?: string;
  release_date?: string;
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
}

interface SpotifyTrackItem {
  id?: string;
  name?: string;
  duration_ms?: number;
  track_number?: number;
  artists?: SpotifyArtist[];
  album?: SpotifyAlbum;
  external_urls?: { spotify?: string };
  external_ids?: { isrc?: string };
  preview_url?: string | null;
}

interface SpotifySearchPayload {
  tracks?: {
    total?: number;
    items?: SpotifyTrackItem[];
  };
}

function buildSpotifyQuery(params: SearchCatalogueParams): string {
  const cleaned = params.query.replace(/"/g, ' ').trim();
  const formatted = cleaned.includes(' ') ? `"${cleaned}"` : cleaned;
  const fieldPrefix =
    params.mode === 'title'
      ? `track:${formatted}`
      : params.mode === 'album'
        ? `album:${formatted}`
        : params.mode === 'artist'
          ? `artist:${formatted}`
          : cleaned;

  if (params.lang === 'tamil' && !cleaned.toLowerCase().includes('tamil')) {
    return `${fieldPrefix} tamil`;
  }
  return fieldPrefix;
}

function mapSpotifyTrack(
  item: SpotifyTrackItem,
  langHint: CatalogueLanguage
): NormalizedCatalogueTrack | null {
  if (!item.id || !item.name) return null;

  const artistNames = (item.artists ?? [])
    .map((a) => a.name?.trim())
    .filter((n): n is string => Boolean(n));
  const artistJoined = artistNames.length > 0 ? artistNames.join(', ') : 'Unknown Artist';
  const rawAlbumName = item.album?.name ?? 'Single';
  const albumTitle = cleanAlbumTitle(rawAlbumName);
  const releaseDate = item.album?.release_date;
  const year = extractYear(releaseDate);
  const sortedImages = [...(item.album?.images ?? [])].sort(
    (a, b) => (b.width ?? 0) - (a.width ?? 0)
  );
  const coverUrl = safeHttpsUrl(sortedImages[0]?.url) ?? '';
  const spotifyUrl = safeHttpsUrl(item.external_urls?.spotify);
  const spotifyAlbumUrl = safeHttpsUrl(item.album?.external_urls?.spotify);
  const previewUrl = safeHttpsUrl(item.preview_url);
  const fullDurationSec = Math.max(1, Math.round((item.duration_ms ?? 210000) / 1000));
  const language = inferLanguage(langHint, item.name, '', albumTitle);

  return {
    id: `sp-${item.id}`,
    title: item.name.trim(),
    artist: artistJoined,
    singer: artistJoined,
    movie: language === 'Tamil' ? albumTitle : undefined,
    albumId: `sp-alb-${item.album?.id ?? slugId(albumTitle)}`,
    albumTitle,
    coverUrl,
    durationSec: previewUrl ? 30 : fullDurationSec,
    fullDurationSec,
    year,
    releaseDate,
    genre: language === 'Tamil' ? 'Tamil Soundtrack' : 'Music',
    language,
    accentHex: '#8b5cf6',
    trackNumber: item.track_number ?? 1,
    description: previewUrl
      ? 'Metadata from Spotify Web API with authorized 30-second preview.'
      : 'Metadata from Spotify Web API. Open Spotify or connect a supported audio provider for full playback.',
    isExternal: true,
    externalService: 'spotify',
    externalPreviewUrl: previewUrl,
    externalUrl: spotifyUrl,
    externalAlbumUrl: spotifyAlbumUrl,
    spotifyTrackId: item.id,
    spotifyUrl,
    spotifyAlbumUrl,
    isrc: item.external_ids?.isrc?.toUpperCase(),
    catalogueSources: ['spotify'],
    synth: STUB_SYNTH,
  };
}

async function searchSpotify(
  params: SearchCatalogueParams
): Promise<{ tracks: NormalizedCatalogueTrack[]; status: ProviderStatusInfo }> {
  if (!isSpotifyConfigured()) {
    return {
      tracks: [],
      status: {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'not_configured',
        message: 'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Secrets to enable live Spotify metadata.',
      },
    };
  }

  if (Date.now() < spotifyRateLimitUntil) {
    return {
      tracks: [],
      status: {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'rate_limited',
        message: 'Spotify rate limit reached briefly. Please try again in a moment.',
      },
    };
  }

  try {
    const token = await getSpotifyAccessToken();
    const runSpotifyRequest = async (reqLimit: number) => {
      const url = new URL('https://api.spotify.com/v1/search');
      url.searchParams.set('q', buildSpotifyQuery(params));
      url.searchParams.set('type', 'track');
      url.searchParams.set('market', params.market);
      url.searchParams.set('limit', String(Math.max(1, Math.min(reqLimit, 50))));
      url.searchParams.set('offset', String(Math.min(params.offset, 500)));

      return fetchWithTimeout(
        url.toString(),
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        8000
      );
    };

    let res = await runSpotifyRequest(params.limit);

    // Spotify Development Mode apps may enforce limit <= 10 on /v1/search
    if (res.status === 400 && params.limit > 10) {
      res = await runSpotifyRequest(10);
    }

    if (res.status === 401) {
      // Token may have been revoked early; clear cache once
      spotifyTokenCache = null;
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'error',
          message: 'Spotify authentication expired. Please retry.',
        },
      };
    }

    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get('retry-after') || '15');
      spotifyRateLimitUntil = Date.now() + Math.max(5, Math.min(retryAfterSec, 120)) * 1000;
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'rate_limited',
          message: 'Spotify rate limit hit. Showing available Apple Music results.',
        },
      };
    }

    if (!res.ok) {
      let detail = '';
      try {
        const rawText = (await res.text()).trim();
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText) as { error?: { message?: string } | string };
            detail =
              typeof parsed.error === 'string'
                ? parsed.error
                : parsed.error?.message || rawText;
          } catch {
            detail = rawText;
          }
        }
      } catch {
        detail = '';
      }
      const cleanDetail = detail.slice(0, 220);
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'error',
          message:
            res.status === 403
              ? cleanDetail ||
                'Spotify access restricted (HTTP 403). Check your Spotify Developer app settings and Premium status.'
              : cleanDetail
                ? `Spotify search unavailable (HTTP ${res.status}): ${cleanDetail}`
                : `Spotify search unavailable (HTTP ${res.status}).`,
        },
      };
    }

    const data = (await res.json()) as SpotifySearchPayload;
    const items = Array.isArray(data.tracks?.items) ? data.tracks!.items : [];
    const tracks = items
      .map((item) => mapSpotifyTrack(item, params.lang))
      .filter((t): t is NormalizedCatalogueTrack => Boolean(t));

    return {
      tracks,
      status: {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'ok',
        total: data.tracks?.total ?? tracks.length,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'SPOTIFY_NOT_CONFIGURED') {
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'not_configured',
          message: 'Spotify credentials are not configured on the server yet.',
        },
      };
    }
    if (msg === 'SPOTIFY_RATE_LIMITED') {
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'rate_limited',
          message: 'Spotify rate limit hit. Please retry shortly.',
        },
      };
    }
    const authCodeMatch = msg.match(/^SPOTIFY_AUTH_FAILED_(\d{3})$/);
    if (authCodeMatch) {
      return {
        tracks: [],
        status: {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'error',
          message: `Spotify authentication failed (HTTP ${authCodeMatch[1]}). Verify SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.`,
        },
      };
    }
    return {
      tracks: [],
      status: {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'error',
        message: 'Could not reach Spotify Web API right now.',
      },
    };
  }
}

interface ItunesItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  collectionViewUrl?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackTimeMillis?: number;
  trackNumber?: number;
  kind?: string;
}

interface ItunesResponse {
  resultCount?: number;
  results?: ItunesItem[];
}

function mapItunesItem(
  item: ItunesItem,
  langHint: CatalogueLanguage
): NormalizedCatalogueTrack | null {
  if (item.kind && item.kind !== 'song') return null;
  if (!item.trackId || !item.trackName) return null;

  const albumTitle = cleanAlbumTitle(item.collectionName);
  const releaseDate = item.releaseDate ? item.releaseDate.slice(0, 10) : undefined;
  const year = extractYear(item.releaseDate);
  const previewUrl = safeHttpsUrl(item.previewUrl);
  const trackUrl = safeHttpsUrl(item.trackViewUrl);
  const albumUrl = safeHttpsUrl(item.collectionViewUrl);
  const coverUrl = upgradeItunesArtwork(item.artworkUrl100);
  const artistName = (item.artistName || 'Unknown Artist').trim();
  const genre = (item.primaryGenreName || (langHint === 'tamil' ? 'Tamil' : 'Music')).trim();
  const language = inferLanguage(langHint, item.trackName, genre, albumTitle);
  const fullDurationSec = Math.max(1, Math.round((item.trackTimeMillis ?? 240000) / 1000));

  return {
    id: `it-${item.trackId}`,
    title: item.trackName.trim(),
    artist: artistName,
    singer: artistName,
    movie: language === 'Tamil' ? albumTitle : undefined,
    albumId: `tm-movie-${slugId(albumTitle) || item.trackId}`,
    albumTitle,
    coverUrl,
    durationSec: previewUrl ? 30 : fullDurationSec,
    fullDurationSec,
    year,
    releaseDate,
    genre,
    language,
    accentHex: '#8b5cf6',
    trackNumber: item.trackNumber ?? 1,
    description: previewUrl
      ? 'Official 30-second preview provided by Apple Music / iTunes Search API.'
      : 'Metadata from Apple Music / iTunes Search API. Open the official service for full playback.',
    isExternal: true,
    externalService: 'apple-music',
    externalPreviewUrl: previewUrl,
    externalUrl: trackUrl,
    externalAlbumUrl: albumUrl,
    itunesTrackId: item.trackId,
    catalogueSources: ['apple-music'],
    synth: STUB_SYNTH,
  };
}

async function searchItunes(
  params: SearchCatalogueParams
): Promise<{ tracks: NormalizedCatalogueTrack[]; status: ProviderStatusInfo; rawCount: number }> {
  if (Date.now() < itunesRateLimitUntil) {
    return {
      tracks: [],
      rawCount: 0,
      status: {
        id: 'apple-music',
        label: 'Apple iTunes Search',
        status: 'rate_limited',
        message: 'Apple iTunes rate limit reached briefly. Please retry shortly.',
      },
    };
  }

  try {
    const cleaned = params.query.trim();
    const attribute =
      params.mode === 'title'
        ? 'songTerm'
        : params.mode === 'album'
          ? 'albumTerm'
          : params.mode === 'artist'
            ? 'artistTerm'
            : undefined;

    // Only append 'tamil' when searching across all fields — appending it with
    // songTerm/albumTerm/artistTerm forces Apple iTunes to require "tamil" inside
    // the song title/album/artist itself, returning wrong or empty results!
    const term =
      !attribute && params.lang === 'tamil' && !cleaned.toLowerCase().includes('tamil')
        ? `${cleaned} tamil`
        : cleaned;

    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('term', term);
    url.searchParams.set('country', params.market);
    url.searchParams.set('media', 'music');
    url.searchParams.set('entity', 'song');
    url.searchParams.set('limit', String(Math.min(params.limit, 50)));
    url.searchParams.set('offset', String(Math.min(params.offset, 200)));
    if (attribute) {
      url.searchParams.set('attribute', attribute);
    }

    const res = await fetchWithTimeout(url.toString(), { method: 'GET' }, 8000);
    if (res.status === 429) {
      itunesRateLimitUntil = Date.now() + 20_000;
      return {
        tracks: [],
        rawCount: 0,
        status: {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'rate_limited',
          message: 'Apple iTunes search is temporarily rate limited.',
        },
      };
    }

    if (!res.ok) {
      return {
        tracks: [],
        rawCount: 0,
        status: {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'error',
          message: 'Could not reach Apple iTunes Search API.',
        },
      };
    }

    const data = (await res.json()) as ItunesResponse;
    const results = Array.isArray(data.results) ? data.results : [];
    const tracks = results
      .map((item) => mapItunesItem(item, params.lang))
      .filter((t): t is NormalizedCatalogueTrack => Boolean(t));

    return {
      tracks,
      rawCount: results.length,
      status: {
        id: 'apple-music',
        label: 'Apple iTunes Search',
        status: 'ok',
        total: data.resultCount ?? tracks.length,
      },
    };
  } catch {
    return {
      tracks: [],
      rawCount: 0,
      status: {
        id: 'apple-music',
        label: 'Apple iTunes Search',
        status: 'error',
        message: 'Could not reach Apple Music / iTunes right now.',
      },
    };
  }
}

function buildDedupeKeys(track: NormalizedCatalogueTrack): string[] {
  const keys: string[] = [];
  if (track.isrc) {
    keys.push(`isrc:${track.isrc}`);
  }
  const titleKey = normalizeForMatch(track.title);
  const artistKey = primaryArtistKey(track.singer || track.artist);
  if (titleKey && artistKey) {
    keys.push(`ta:${titleKey}::${artistKey}`);
  }
  const albumKey = normalizeForMatch(track.albumTitle);
  if (titleKey && albumKey) {
    keys.push(`talb:${titleKey}::${albumKey}::${track.year}`);
  }
  return keys;
}

function mergeTracks(
  primary: NormalizedCatalogueTrack,
  secondary: NormalizedCatalogueTrack
): NormalizedCatalogueTrack {
  const sources = Array.from(
    new Set([...primary.catalogueSources, ...secondary.catalogueSources])
  );
  const previewUrl = primary.externalPreviewUrl || secondary.externalPreviewUrl;
  const externalService: CatalogueProviderName = primary.externalPreviewUrl
    ? primary.externalService
    : secondary.externalPreviewUrl
      ? secondary.externalService
      : primary.externalService;

  const fullDurationSec = primary.fullDurationSec ?? secondary.fullDurationSec;

  return {
    ...primary,
    coverUrl: primary.coverUrl || secondary.coverUrl,
    releaseDate: primary.releaseDate || secondary.releaseDate,
    isrc: primary.isrc || secondary.isrc,
    itunesTrackId: primary.itunesTrackId ?? secondary.itunesTrackId,
    spotifyTrackId: primary.spotifyTrackId ?? secondary.spotifyTrackId,
    spotifyUrl: primary.spotifyUrl || secondary.spotifyUrl,
    spotifyAlbumUrl: primary.spotifyAlbumUrl || secondary.spotifyAlbumUrl,
    externalUrl: primary.externalUrl || secondary.externalUrl,
    externalAlbumUrl: primary.externalAlbumUrl || secondary.externalAlbumUrl,
    externalPreviewUrl: previewUrl,
    externalService,
    durationSec: previewUrl ? 30 : fullDurationSec ?? primary.durationSec,
    fullDurationSec,
    catalogueSources: sources,
    description: previewUrl
      ? 'Combined catalogue metadata with authorized 30-second preview.'
      : 'Combined catalogue metadata. Open an official music service for full playback.',
  };
}

function deduplicateTracks(
  spotifyTracks: NormalizedCatalogueTrack[],
  itunesTracks: NormalizedCatalogueTrack[]
): NormalizedCatalogueTrack[] {
  const merged: NormalizedCatalogueTrack[] = [];
  const indexByKey = new Map<string, number>();

  const ingest = (track: NormalizedCatalogueTrack) => {
    const keys = buildDedupeKeys(track);
    let existingIdx: number | undefined;
    for (const k of keys) {
      const hit = indexByKey.get(k);
      if (hit !== undefined) {
        existingIdx = hit;
        break;
      }
    }

    if (existingIdx !== undefined) {
      const combined = mergeTracks(merged[existingIdx], track);
      merged[existingIdx] = combined;
      buildDedupeKeys(combined).forEach((k) => indexByKey.set(k, existingIdx!));
      return;
    }

    const idx = merged.length;
    merged.push(track);
    keys.forEach((k) => indexByKey.set(k, idx));
  };

  // Prefer Spotify metadata ordering first when configured, then merge iTunes artwork/previews
  spotifyTracks.forEach(ingest);
  itunesTracks.forEach(ingest);

  return merged;
}

const SECONDARY_TRACK_RE =
  /\b(karaoke|instrumental|ringtone|8d\s+audio|slowed|reverb|lofi|lo-fi|tribute|cover\s+version|in\s+the\s+style\s+of|originally\s+performed\s+by|mashup|medley|jukebox|bgm|dialogue)\b/i;

function scoreTrackRelevance(
  track: NormalizedCatalogueTrack,
  rawQuery: string,
  mode: CatalogueSearchMode
): number {
  const qLower = rawQuery.trim().toLowerCase();
  const qNorm = normalizeForMatch(rawQuery);
  if (!qNorm && !qLower) return 0;

  const titleNorm = normalizeForMatch(track.title);
  const albumNorm = normalizeForMatch(track.albumTitle || track.movie || '');
  const artistNorm = normalizeForMatch([track.singer, track.artist].filter(Boolean).join(' '));
  const titleLower = track.title.toLowerCase();
  const qTokens = Array.from(new Set(qNorm.split(' ').filter(Boolean)));

  const fieldNorm =
    mode === 'title'
      ? titleNorm
      : mode === 'album'
        ? albumNorm
        : mode === 'artist'
          ? artistNorm
          : `${titleNorm} ${albumNorm} ${artistNorm}`.trim();

  const paddedTitle = titleNorm ? ` ${titleNorm} ` : ' ';
  const paddedField = fieldNorm ? ` ${fieldNorm} ` : ' ';

  let score = 0;
  if (titleNorm === qNorm || titleLower === qLower) score += 200;
  else if (qNorm && titleNorm.startsWith(qNorm)) score += 155;
  else if (qNorm && paddedTitle.includes(` ${qNorm} `)) score += 130;
  else if (titleLower.includes(qLower)) score += 105;

  if (mode === 'album') {
    if (albumNorm === qNorm) score += 180;
    else if (qNorm && albumNorm.startsWith(qNorm)) score += 120;
    else if (qNorm && albumNorm.includes(qNorm)) score += 90;
  } else if (mode === 'artist') {
    if (artistNorm === qNorm) score += 180;
    else if (qNorm && artistNorm.includes(qNorm)) score += 110;
  } else if (qNorm && paddedField.includes(` ${qNorm} `)) {
    score += 45;
  }

  if (qTokens.length > 0) {
    const fieldTokens = new Set(fieldNorm.split(' ').filter(Boolean));
    const titleTokens = new Set(titleNorm.split(' ').filter(Boolean));
    let fieldHits = 0;
    let titleHits = 0;
    for (const tk of qTokens) {
      if (fieldTokens.has(tk) || fieldNorm.includes(tk)) fieldHits++;
      if (titleTokens.has(tk) || titleNorm.includes(tk)) titleHits++;
    }
    score += (fieldHits / qTokens.length) * 55;
    score += (titleHits / qTokens.length) * 35;
  }

  // Prefer original songs over karaoke/covers/ringtones/slowed edits unless requested
  if (SECONDARY_TRACK_RE.test(track.title) && !SECONDARY_TRACK_RE.test(qLower)) {
    score -= 75;
  }

  // Slight tiebreaker for tracks with playable preview audio & cleaner shorter titles
  if (track.externalPreviewUrl) score += 6;
  const extraTitleWords = Math.max(0, titleNorm.split(' ').filter(Boolean).length - qTokens.length);
  if (extraTitleWords > 5 && mode !== 'artist') {
    score -= Math.min(20, (extraTitleWords - 5) * 2);
  }

  return score;
}

export async function searchCombinedCatalogue(
  params: SearchCatalogueParams
): Promise<SearchCatalogueResult> {
  const cacheKey = `${params.mode}::${params.lang}::${params.market}::${params.limit}::${params.offset}::${isSpotifyConfigured() ? 'sp1' : 'sp0'}::${params.query.toLowerCase()}`;
  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const [spotifyRes, itunesRes] = await Promise.all([
    searchSpotify(params),
    searchItunes(params),
  ]);

  const tracks = deduplicateTracks(spotifyRes.tracks, itunesRes.tracks)
    .map((track, originalIdx) => ({
      track,
      originalIdx,
      score: scoreTrackRelevance(track, params.query, params.mode),
    }))
    .sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx)
    .map((entry) => entry.track);
  const itunesHasMore =
    itunesRes.status.status === 'ok' &&
    itunesRes.rawCount >= params.limit &&
    params.offset + params.limit < 200;
  const spotifyHasMore =
    spotifyRes.status.status === 'ok' &&
    (spotifyRes.status.total ?? 0) > params.offset + spotifyRes.tracks.length &&
    params.offset + params.limit < 500;

  const result: SearchCatalogueResult = {
    query: params.query,
    mode: params.mode,
    lang: params.lang,
    offset: params.offset,
    limit: params.limit,
    hasMore: itunesHasMore || spotifyHasMore,
    total: Math.max(
      params.offset + tracks.length,
      spotifyRes.status.total ?? 0,
      params.offset + itunesRes.rawCount
    ),
    tracks,
    providers: [spotifyRes.status, itunesRes.status],
  };

  // Do not cache responses where an active provider experienced a transient error or rate limit
  const hasTransientFailure =
    itunesRes.status.status === 'error' ||
    itunesRes.status.status === 'rate_limited' ||
    spotifyRes.status.status === 'error' ||
    spotifyRes.status.status === 'rate_limited';

  if (!hasTransientFailure && (itunesRes.status.status === 'ok' || spotifyRes.status.status === 'ok')) {
    if (responseCache.size > 150) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
    responseCache.set(cacheKey, {
      expiresAt: Date.now() + RESPONSE_TTL_MS,
      data: result,
    });
  }

  return result;
}

// Separate 2-hour cache for the latest Tamil releases discovery feed
const LATEST_TAMIL_TTL_MS = 2 * 60 * 60 * 1000;
const latestTamilCache = new Map<string, { expiresAt: number; data: SearchCatalogueResult }>();

const LATEST_TAMIL_QUERIES = [
  'tamil 2026',
  'tamil 2025',
  'anirudh ravichander tamil',
  'sai abhyankkar',
  'jana nayagan',
  'coolie tamil',
  'thug life tamil',
  'retro tamil',
];

export async function getLatestTamilCatalogue(options: {
  market?: string;
  limit?: number;
} = {}): Promise<SearchCatalogueResult> {
  const market = options.market || 'IN';
  const limit = Math.max(10, Math.min(options.limit ?? 48, 80));
  const cacheKey = `${market}::${limit}::${isSpotifyConfigured() ? 'sp1' : 'sp0'}`;
  const cached = latestTamilCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const itunesCalls = LATEST_TAMIL_QUERIES.map((query) =>
    searchItunes({
      query,
      mode: 'all',
      lang: 'tamil',
      limit: 16,
      offset: 0,
      market,
    })
  );

  const spotifyCalls = isSpotifyConfigured()
    ? LATEST_TAMIL_QUERIES.slice(0, 4).map((query) =>
        searchSpotify({
          query,
          mode: 'all',
          lang: 'tamil',
          limit: 12,
          offset: 0,
          market,
        })
      )
    : [];

  const [itunesResults, spotifyResults] = await Promise.all([
    Promise.all(itunesCalls),
    Promise.all(spotifyCalls),
  ]);

  const combinedItunes = itunesResults.flatMap((r) => r.tracks);
  const combinedSpotify = spotifyResults.flatMap((r) => r.tracks);
  const allTracks = deduplicateTracks(combinedSpotify, combinedItunes);

  // Prefer recent releases (2023+) and sort newest releaseDate first
  const recentFiltered = allTracks.filter((t) => t.year >= 2023);
  const pool = recentFiltered.length >= 12 ? recentFiltered : allTracks;
  pool.sort((a, b) => {
    const dateA = a.releaseDate || `${a.year}-01-01`;
    const dateB = b.releaseDate || `${b.year}-01-01`;
    if (dateB !== dateA) return dateB.localeCompare(dateA);
    // Prefer tracks that include an authorized preview
    const prevA = a.externalPreviewUrl ? 1 : 0;
    const prevB = b.externalPreviewUrl ? 1 : 0;
    return prevB - prevA;
  });

  const tracks = pool.slice(0, limit);
  const okItunes = itunesResults.filter((r) => r.status.status === 'ok').length;
  const itunesStatus: ProviderStatusInfo =
    okItunes > 0
      ? {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'ok',
          total: combinedItunes.length,
        }
      : itunesResults[0]?.status ?? {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'error',
          message: 'Could not reach Apple iTunes Search API.',
        };

  const okSpotify = spotifyResults.filter((r) => r.status.status === 'ok').length;
  const spotifyStatus: ProviderStatusInfo = !isSpotifyConfigured()
    ? {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'not_configured',
        message: 'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Secrets to include live Spotify results.',
      }
    : okSpotify > 0
      ? {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'ok',
          total: combinedSpotify.length,
        }
      : spotifyResults[0]?.status ?? {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'error',
          message: 'Could not reach Spotify Web API.',
        };

  const result: SearchCatalogueResult = {
    query: 'Latest Tamil Releases',
    mode: 'all',
    lang: 'tamil',
    offset: 0,
    limit,
    hasMore: false,
    total: pool.length,
    tracks,
    providers: [spotifyStatus, itunesStatus],
  };

  if (tracks.length > 0 && (okItunes > 0 || okSpotify > 0)) {
    latestTamilCache.set(cacheKey, {
      expiresAt: Date.now() + LATEST_TAMIL_TTL_MS,
      data: result,
    });
  }

  return result;
}

// =============================================================================
// Old Tamil Songs Multi-Source Archive (1950s–1990s) — Spotify + Apple Music
// =============================================================================

export type OldTamilDecadeParam = 'All' | '1950s' | '1960s' | '1970s' | '1980s' | '1990s';

export interface OldTamilNormalizedTrack extends NormalizedCatalogueTrack {
  decade: string;
  era: string;
}

const OLD_TAMIL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const oldTamilCache = new Map<string, { expiresAt: number; data: SearchCatalogueResult }>();

const OLD_TAMIL_DECADE_QUERIES: Record<Exclude<OldTamilDecadeParam, 'All'>, string[]> = {
  '1950s': [
    'T. M. Soundararajan 1950 tamil',
    'P. Susheela M. G. R. tamil',
    'G. Ramanathan tamil classic',
    'A. M. Rajah tamil',
    'Viswanathan Ramamoorthy 1950s',
    'Sivaji Ganesan old tamil',
  ],
  '1960s': [
    'M. S. Viswanathan tamil',
    'Viswanathan Ramamoorthy tamil',
    'T. M. Soundararajan P. Susheela',
    'K. V. Mahadevan tamil',
    'P. B. Sreenivas tamil',
    'Gemini Ganesan tamil classic',
  ],
  '1970s': [
    'Ilaiyaraaja 1970s tamil',
    'K. J. Yesudas tamil classic',
    'S. Janaki M. S. Viswanathan tamil',
    'Vani Jairam tamil',
    'Malaysia Vasudevan tamil',
    'Kamal Haasan 1970s tamil',
  ],
  '1980s': [
    'Ilaiyaraaja 1980s tamil',
    'S. P. Balasubrahmanyam S. Janaki tamil',
    'K. S. Chithra Ilaiyaraaja tamil',
    'Rajinikanth Ilaiyaraaja tamil',
    'Mouna Ragam Nayagan tamil',
    'Punnagai Mannan Agni Natchathiram',
  ],
  '1990s': [
    'A. R. Rahman 1990s tamil',
    'Roja Bombay Kadhalan tamil',
    'Ilaiyaraaja 1990s tamil',
    'Deva 1990s tamil',
    'Thalapathi Baasha tamil',
    'Alai Payuthey Minsara Kanavu',
  ],
};

function getDecadeBounds(decade: OldTamilDecadeParam): { min: number; max: number } {
  switch (decade) {
    case '1950s':
      return { min: 1950, max: 1959 };
    case '1960s':
      return { min: 1960, max: 1969 };
    case '1970s':
      return { min: 1970, max: 1979 };
    case '1980s':
      return { min: 1980, max: 1989 };
    case '1990s':
      return { min: 1990, max: 1999 };
    default:
      return { min: 1950, max: 1999 };
  }
}

function inferDecadeLabel(year: number): string {
  if (year < 1960) return '1950s';
  if (year < 1970) return '1960s';
  if (year < 1980) return '1970s';
  if (year < 1990) return '1980s';
  if (year < 2000) return '1990s';
  return `${Math.floor(year / 10) * 10}s`;
}

function inferOldTamilEra(track: NormalizedCatalogueTrack): string {
  const text = `${track.title} ${track.albumTitle} ${track.artist}`.toLowerCase();
  if (/\bmgr\b|m\.\s*g\.\s*r|engal veettu|ayirathil|anbe vaa|nadodi mannan|ulagam sutrum|rickshawkaran/.test(text)) {
    return 'MGR Era';
  }
  if (/\bsivaji\b|pasamalar|karnan|parasakthi|navarathri|thillana|deivamagan|thiruvilaiyadal/.test(text)) {
    return 'Sivaji Ganesan Era';
  }
  if (/\bgemini\b|missiamma|kalyana parisu|nenjil or aalayam|bama vijayam/.test(text)) {
    return 'Gemini Ganesan Era';
  }
  if (/\brajini|baasha|thalapathi|muthu|annamalai|padayappa|billa|mullum malarum|moondru mugam|ejaman/.test(text)) {
    return 'Rajinikanth Era';
  }
  if (/\bkamal|nayagan|moondram pirai|punnagai mannan|salangai oli|apoorva|thevar magan|hey ram|indian|michael madana/.test(text)) {
    return 'Kamal Haasan Era';
  }
  return 'Evergreen Classics';
}

export async function getOldTamilCatalogue(options: {
  decade?: OldTamilDecadeParam;
  limit?: number;
  offset?: number;
  market?: string;
} = {}): Promise<SearchCatalogueResult> {
  const decade: OldTamilDecadeParam = options.decade || 'All';
  const market = options.market || 'IN';
  const limit = Math.max(12, Math.min(options.limit ?? 80, 120));
  const offset = Math.max(0, Math.min(options.offset ?? 0, 150));
  const cacheKey = `${decade}::${market}::${limit}::${offset}::${isSpotifyConfigured() ? 'sp1' : 'sp0'}`;
  const hit = oldTamilCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const queries =
    decade === 'All'
      ? [
          OLD_TAMIL_DECADE_QUERIES['1950s'][0],
          OLD_TAMIL_DECADE_QUERIES['1950s'][1],
          OLD_TAMIL_DECADE_QUERIES['1960s'][0],
          OLD_TAMIL_DECADE_QUERIES['1960s'][2],
          OLD_TAMIL_DECADE_QUERIES['1970s'][0],
          OLD_TAMIL_DECADE_QUERIES['1970s'][1],
          OLD_TAMIL_DECADE_QUERIES['1980s'][0],
          OLD_TAMIL_DECADE_QUERIES['1980s'][1],
          OLD_TAMIL_DECADE_QUERIES['1990s'][0],
          OLD_TAMIL_DECADE_QUERIES['1990s'][2],
        ]
      : OLD_TAMIL_DECADE_QUERIES[decade];

  const perQueryLimit = decade === 'All' ? 25 : 35;

  const itunesCalls = queries.map((query) =>
    searchItunes({
      query,
      mode: 'all',
      lang: 'tamil',
      limit: perQueryLimit,
      offset,
      market,
    })
  );

  const spotifyCalls = isSpotifyConfigured()
    ? queries.map((query) =>
        searchSpotify({
          query: decade === 'All' ? query : `${query} year:${getDecadeBounds(decade).min}-${getDecadeBounds(decade).max}`,
          mode: 'all',
          lang: 'tamil',
          limit: 20,
          offset,
          market,
        })
      )
    : [];

  const [itunesResults, spotifyResults] = await Promise.all([
    Promise.all(itunesCalls),
    Promise.all(spotifyCalls),
  ]);

  const combinedItunes = itunesResults.flatMap((r) => r.tracks);
  const combinedSpotify = spotifyResults.flatMap((r) => r.tracks);
  const merged = deduplicateTracks(combinedSpotify, combinedItunes);

  const bounds = getDecadeBounds(decade);
  // Keep tracks inside the requested decade range (or 1950–1999 for All).
  // Many classic albums on streaming services get reissued with a later compilation year,
  // so allow those if their query explicitly targeted the decade and they aren't modern 2020s pop.
  const strict = merged.filter((t) => t.year >= bounds.min && t.year <= bounds.max);
  const relaxed =
    strict.length >= 20
      ? strict
      : [
          ...strict,
          ...merged.filter(
            (t) =>
              t.year < 2015 &&
              !strict.some((s) => s.id === t.id) &&
              /(classic|evergreen|greatest|hits|soundtrack|ilaiyaraaja|viswanathan|soundararajan|susheela|janaki|yesudas|mahadevan|ramamoorthy|rahman|chithra|balasubrahmanyam|sreenivas|vasudevan)/i.test(
                `${t.title} ${t.albumTitle} ${t.artist}`
              )
          ),
        ];

  const enriched: OldTamilNormalizedTrack[] = relaxed.slice(0, limit).map((t) => ({
    ...t,
    decade: t.year >= 1950 && t.year <= 1999 ? inferDecadeLabel(t.year) : decade === 'All' ? 'Classic' : decade,
    era: inferOldTamilEra(t),
  }));

  enriched.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));

  const okItunes = itunesResults.filter((r) => r.status.status === 'ok').length;
  const itunesStatus: ProviderStatusInfo =
    okItunes > 0
      ? {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'ok',
          total: combinedItunes.length,
        }
      : itunesResults[0]?.status ?? {
          id: 'apple-music',
          label: 'Apple iTunes Search',
          status: 'error',
          message: 'Could not reach Apple iTunes Search API.',
        };

  const okSpotify = spotifyResults.filter((r) => r.status.status === 'ok').length;
  const spotifyStatus: ProviderStatusInfo = !isSpotifyConfigured()
    ? {
        id: 'spotify',
        label: 'Spotify Web API',
        status: 'not_configured',
        message: 'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Secrets to sync full Spotify old-song catalogues.',
      }
    : okSpotify > 0
      ? {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'ok',
          total: combinedSpotify.length,
        }
      : spotifyResults[0]?.status ?? {
          id: 'spotify',
          label: 'Spotify Web API',
          status: 'error',
          message: 'Could not reach Spotify Web API.',
        };

  const result: SearchCatalogueResult = {
    query: decade === 'All' ? 'Old Tamil Songs (1950s–1990s)' : `Old Tamil Songs (${decade})`,
    mode: 'all',
    lang: 'tamil',
    offset,
    limit,
    hasMore: relaxed.length >= Math.min(limit, 30) && offset + perQueryLimit < 150,
    total: relaxed.length,
    tracks: enriched,
    providers: [spotifyStatus, itunesStatus],
  };

  if (enriched.length > 0 && (okItunes > 0 || okSpotify > 0)) {
    if (oldTamilCache.size > 40) {
      const oldest = oldTamilCache.keys().next().value;
      if (oldest) oldTamilCache.delete(oldest);
    }
    oldTamilCache.set(cacheKey, {
      expiresAt: Date.now() + OLD_TAMIL_CACHE_TTL_MS,
      data: result,
    });
  }

  return result;
}

// =============================================================================
// Official External Link Resolver (SSRF-safe allowlist: Spotify & Apple Music)
// =============================================================================

export interface ResolvedExternalLinkResult {
  source: 'spotify' | 'apple-music';
  kind: 'track' | 'album' | 'playlist';
  title: string;
  tracks: NormalizedCatalogueTrack[];
  needsCredentials?: boolean;
  message?: string;
}

export async function resolveExternalMusicLink(
  rawUrl: string,
  market = 'IN'
): Promise<ResolvedExternalLinkResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('INVALID_LINK');
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('INVALID_LINK');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('INVALID_LINK');
  }

  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

  // ---- Apple Music / iTunes (works without any API key via official iTunes Lookup API) ----
  if (host === 'music.apple.com' || host === 'itunes.apple.com') {
    const queryTrackId = parsed.searchParams.get('i');
    const pathIdMatch = parsed.pathname.match(/\/(\d{6,14})(?:\/|$)/);
    const lookupId =
      queryTrackId && /^\d{6,14}$/.test(queryTrackId)
        ? queryTrackId
        : pathIdMatch?.[1];

    if (!lookupId) {
      throw new Error('APPLE_ID_NOT_FOUND');
    }

    const url = new URL('https://itunes.apple.com/lookup');
    url.searchParams.set('id', lookupId);
    url.searchParams.set('country', market);
    url.searchParams.set('entity', 'song');
    url.searchParams.set('limit', '50');

    const res = await fetchWithTimeout(url.toString(), { method: 'GET' }, 8000);
    if (!res.ok) {
      throw new Error('APPLE_LOOKUP_FAILED');
    }
    const data = (await res.json()) as ItunesResponse;
    const rows = Array.isArray(data.results) ? data.results : [];
    const collectionRow = rows.find((r) => (r as { wrapperType?: string }).wrapperType === 'collection');
    const tracks = rows
      .map((item) => mapItunesItem(item, 'all'))
      .filter((t): t is NormalizedCatalogueTrack => Boolean(t));

    if (tracks.length === 0) {
      throw new Error('APPLE_NO_TRACKS');
    }

    const isAlbum = !queryTrackId && tracks.length > 1;
    return {
      source: 'apple-music',
      kind: isAlbum ? 'album' : 'track',
      title: isAlbum
        ? cleanAlbumTitle(collectionRow?.collectionName || tracks[0].albumTitle)
        : tracks[0].title,
      tracks,
      message: isAlbum
        ? `Loaded ${tracks.length} songs from Apple Music album.`
        : `Resolved “${tracks[0].title}” from Apple Music.`,
    };
  }

  // ---- Spotify (full API when configured, official public oEmbed fallback otherwise) ----
  if (host === 'open.spotify.com') {
    const match = parsed.pathname.match(
      /^\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?:\/|$)/i
    );
    if (!match) {
      throw new Error('SPOTIFY_ID_NOT_FOUND');
    }
    const kind = match[1].toLowerCase() as 'track' | 'album' | 'playlist';
    const spotifyId = match[2];
    const canonicalUrl = `https://open.spotify.com/${kind}/${spotifyId}`;

    if (isSpotifyConfigured()) {
      try {
        const token = await getSpotifyAccessToken();
        if (kind === 'track') {
          const res = await fetchWithTimeout(
            `https://api.spotify.com/v1/tracks/${spotifyId}?market=${encodeURIComponent(market)}`,
            { headers: { Authorization: `Bearer ${token}` } },
            8000
          );
          if (res.ok) {
            const item = (await res.json()) as SpotifyTrackItem;
            const mapped = mapSpotifyTrack(item, 'all');
            if (mapped) {
              return {
                source: 'spotify',
                kind: 'track',
                title: mapped.title,
                tracks: [mapped],
                message: `Resolved “${mapped.title}” from Spotify Web API.`,
              };
            }
          }
        } else if (kind === 'album') {
          const res = await fetchWithTimeout(
            `https://api.spotify.com/v1/albums/${spotifyId}?market=${encodeURIComponent(market)}`,
            { headers: { Authorization: `Bearer ${token}` } },
            8000
          );
          if (res.ok) {
            const album = (await res.json()) as SpotifyAlbum & {
              tracks?: { items?: SpotifyTrackItem[] };
            };
            const items = Array.isArray(album.tracks?.items) ? album.tracks!.items : [];
            const tracks = items
              .map((item) =>
                mapSpotifyTrack(
                  { ...item, album: { id: album.id, name: album.name, release_date: album.release_date, images: album.images, external_urls: album.external_urls } },
                  'all'
                )
              )
              .filter((t): t is NormalizedCatalogueTrack => Boolean(t));
            if (tracks.length > 0) {
              return {
                source: 'spotify',
                kind: 'album',
                title: cleanAlbumTitle(album.name),
                tracks,
                message: `Loaded ${tracks.length} songs from Spotify album.`,
              };
            }
          }
        } else if (kind === 'playlist') {
          const res = await fetchWithTimeout(
            `https://api.spotify.com/v1/playlists/${spotifyId}?market=${encodeURIComponent(market)}&fields=name,tracks.items(track(id,name,duration_ms,track_number,artists(id,name),album(id,name,release_date,images,external_urls),external_urls,external_ids,preview_url))`,
            { headers: { Authorization: `Bearer ${token}` } },
            10000
          );
          if (res.ok) {
            const pl = (await res.json()) as {
              name?: string;
              tracks?: { items?: Array<{ track?: SpotifyTrackItem | null }> };
            };
            const rawItems = Array.isArray(pl.tracks?.items) ? pl.tracks!.items : [];
            const tracks = rawItems
              .map((entry) => (entry.track ? mapSpotifyTrack(entry.track, 'all') : null))
              .filter((t): t is NormalizedCatalogueTrack => Boolean(t));
            if (tracks.length > 0) {
              return {
                source: 'spotify',
                kind: 'playlist',
                title: (pl.name || 'Spotify Playlist').trim(),
                tracks,
                message: `Loaded ${tracks.length} songs from Spotify playlist.`,
              };
            }
          }
        }
      } catch {
        // Fall through to public official oEmbed metadata
      }
    }

    // Official public Spotify oEmbed (no API key needed for verified title/artwork)
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
    const oembedRes = await fetchWithTimeout(oembedUrl, { method: 'GET' }, 8000);
    if (!oembedRes.ok) {
      throw new Error('SPOTIFY_LOOKUP_FAILED');
    }
    const meta = (await oembedRes.json()) as { title?: string; thumbnail_url?: string };
    const cleanTitle = (meta.title || 'Spotify Song').trim();
    const coverUrl = safeHttpsUrl(meta.thumbnail_url) || '';

    if (kind === 'track') {
      // Enrich with Apple iTunes metadata match when available so we get artist/year/movie/preview!
      const enriched = await searchItunes({
        query: `${cleanTitle} tamil`,
        mode: 'title',
        lang: 'tamil',
        limit: 3,
        offset: 0,
        market,
      });
      const bestMatch = enriched.tracks.find((t) =>
        normalizeForMatch(t.title).includes(normalizeForMatch(cleanTitle).slice(0, 12))
      );
      const track: NormalizedCatalogueTrack = bestMatch
        ? {
            ...bestMatch,
            id: `sp-${spotifyId}`,
            spotifyTrackId: spotifyId,
            spotifyUrl: canonicalUrl,
            coverUrl: coverUrl || bestMatch.coverUrl,
            catalogueSources: Array.from(new Set(['spotify', ...bestMatch.catalogueSources])),
            description: 'Synced from official Spotify link with verified metadata.',
          }
        : {
            id: `sp-${spotifyId}`,
            title: cleanTitle,
            artist: 'Spotify Track',
            albumId: `sp-link-${spotifyId}`,
            albumTitle: 'Spotify Link',
            coverUrl,
            durationSec: 240,
            year: 1990,
            genre: 'Tamil Classic',
            language: 'Tamil',
            accentHex: '#10b981',
            trackNumber: 1,
            description: 'Synced from official Spotify link. Auto-matched for official YouTube playback.',
            isExternal: true,
            externalService: 'spotify',
            externalUrl: canonicalUrl,
            spotifyTrackId: spotifyId,
            spotifyUrl: canonicalUrl,
            catalogueSources: ['spotify'],
            synth: STUB_SYNTH,
          };

      return {
        source: 'spotify',
        kind: 'track',
        title: track.title,
        tracks: [track],
        needsCredentials: !isSpotifyConfigured(),
        message: `Synced “${track.title}” from Spotify${!isSpotifyConfigured() ? ' (add Spotify API secrets for full album/playlist tracklists)' : ''}.`,
      };
    }

    return {
      source: 'spotify',
      kind,
      title: cleanTitle,
      tracks: [],
      needsCredentials: !isSpotifyConfigured(),
      message: isSpotifyConfigured()
        ? `Could not read tracks from this Spotify ${kind} (it may be private or restricted).`
        : `Detected Spotify ${kind} “${cleanTitle}”. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in server Secrets to import its full tracklist automatically.`,
    };
  }

  throw new Error('UNSUPPORTED_HOST');
}

