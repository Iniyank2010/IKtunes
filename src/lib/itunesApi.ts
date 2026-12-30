import type { Track } from '../types/music';

interface ItunesSearchResultItem {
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

interface ItunesSearchResponse {
  resultCount?: number;
  results?: ItunesSearchResultItem[];
}

export interface OfficialServiceLinks {
  appleMusic: string;
  spotify: string;
  youtubeMusic: string;
}

const META_CACHE_KEY = 'iktunes_external_meta_v1';
const SEARCH_CACHE = new Map<string, Track[]>();
const MATCH_CACHE = new Map<string, Track | null>();

const DUMMY_SYNTH: Track['synth'] = {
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

/** Ensure any external link is strictly HTTPS before opening or linking. */
export function safeHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Upgrade official Apple CDN artwork from 100px thumbnail to crisp 600px square. */
export function upgradeItunesArtwork(url?: string): string {
  const safe = safeHttpsUrl(url);
  if (!safe) return '';
  return safe.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
}

/** Build official, honest listening links for authorized streaming services. */
export function buildOfficialServiceLinks(track: {
  title: string;
  movie?: string;
  artist?: string;
  composer?: string;
  externalUrl?: string;
  spotifyUrl?: string;
}): OfficialServiceLinks {
  const queryParts = [track.title, track.movie || track.composer || track.artist]
    .filter(Boolean)
    .join(' ');
  const encoded = encodeURIComponent(queryParts.trim());
  const directApple =
    track.externalUrl && track.externalUrl.includes('music.apple.com')
      ? safeHttpsUrl(track.externalUrl)
      : undefined;
  const directSpotify =
    safeHttpsUrl(track.spotifyUrl) ??
    (track.externalUrl && track.externalUrl.includes('open.spotify.com')
      ? safeHttpsUrl(track.externalUrl)
      : undefined);

  return {
    appleMusic: directApple ?? `https://music.apple.com/in/search?term=${encoded}`,
    spotify: directSpotify ?? `https://open.spotify.com/search/${encoded}`,
    youtubeMusic: `https://music.youtube.com/search?q=${encoded}`,
  };
}

function cleanAlbumTitle(raw?: string): string {
  if (!raw) return 'Tamil Soundtrack';
  return raw
    .replace(/\s*\(Original Motion Picture Soundtrack\)/gi, '')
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

export function mapItunesItemToTrack(item: ItunesSearchResultItem): Track | null {
  if (item.kind && item.kind !== 'song') return null;
  if (!item.trackId || !item.trackName) return null;

  const albumTitle = cleanAlbumTitle(item.collectionName);
  const year = extractYear(item.releaseDate);
  const previewUrl = safeHttpsUrl(item.previewUrl);
  const trackUrl = safeHttpsUrl(item.trackViewUrl);
  const albumUrl = safeHttpsUrl(item.collectionViewUrl);
  const coverUrl = upgradeItunesArtwork(item.artworkUrl100);
  const artistName = (item.artistName || 'Unknown Artist').trim();

  return {
    id: `it-${item.trackId}`,
    title: item.trackName.trim(),
    artist: artistName,
    singer: artistName,
    movie: albumTitle,
    albumId: `tm-movie-${slugId(albumTitle) || item.trackId}`,
    albumTitle,
    coverUrl,
    durationSec: previewUrl ? 30 : Math.round((item.trackTimeMillis ?? 240000) / 1000),
    year,
    genre: (item.primaryGenreName || 'Tamil').trim(),
    language: 'Tamil',
    accentHex: '#3b82f6',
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
    synth: DUMMY_SYNTH,
  };
}

/** Persist lightweight metadata-only records so favourited external songs survive refresh. */
export function loadExternalMetaCache(): Record<string, Track> {
  try {
    const raw = window.localStorage.getItem(META_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Track>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveExternalTrackMeta(track: Track): void {
  if (!track.isExternal) return;
  try {
    const current = loadExternalMetaCache();
    current[track.id] = {
      ...track,
      // Never cache temporary blobs; keep only verified official HTTPS URLs
      externalPreviewUrl: safeHttpsUrl(track.externalPreviewUrl),
      externalUrl: safeHttpsUrl(track.externalUrl),
      externalAlbumUrl: safeHttpsUrl(track.externalAlbumUrl),
    };
    // Cap metadata cache to 120 most recent items
    const keys = Object.keys(current);
    if (keys.length > 120) {
      keys.slice(0, keys.length - 120).forEach((k) => {
        delete current[k];
      });
    }
    window.localStorage.setItem(META_CACHE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Search the official Apple iTunes Search API (India storefront) for Tamil songs.
 * Zero API key required; returns official metadata, artwork, links, and authorized 30s previews.
 */
export async function searchItunesTamil(
  rawQuery: string,
  limit = 24
): Promise<{ tracks: Track[]; error?: string }> {
  const cleaned = rawQuery.trim();
  if (!cleaned) return { tracks: [] };

  const cacheKey = `${cleaned.toLowerCase()}::${limit}`;
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached) return { tracks: cached };

  const encoded = encodeURIComponent(cleaned);
  const url = `https://itunes.apple.com/search?term=${encoded}&country=IN&media=music&entity=song&limit=${limit}`;

  try {
    const data = await fetchJsonWithTimeout<ItunesSearchResponse>(url, 8000);
    const items = Array.isArray(data.results) ? data.results : [];
    const mapped = items
      .map(mapItunesItemToTrack)
      .filter((t): t is Track => Boolean(t));
    SEARCH_CACHE.set(cacheKey, mapped);
    return { tracks: mapped };
  } catch {
    return {
      tracks: [],
      error:
        'Could not reach Apple Music / iTunes right now. Check your internet connection or use the official listening links.',
    };
  }
}

/**
 * Look up a specific curated Tamil movie song on the official Apple iTunes Search API
 * to retrieve verified album artwork, official Apple Music link, and authorized 30s preview.
 */
export async function lookupSongOnItunes(track: Track): Promise<Track | null> {
  if (track.externalPreviewUrl || track.externalUrl) {
    return track;
  }
  const cacheKey = `${track.id}`;
  if (MATCH_CACHE.has(cacheKey)) {
    return MATCH_CACHE.get(cacheKey) ?? null;
  }

  const searchTerm = `${track.title} ${track.movie ?? ''} ${track.composer ?? ''}`.trim();
  const { tracks } = await searchItunesTamil(searchTerm, 6);
  if (tracks.length === 0) {
    MATCH_CACHE.set(cacheKey, null);
    return null;
  }

  const targetTitle = track.title.toLowerCase();
  const targetMovie = (track.movie ?? '').toLowerCase();

  const best =
    tracks.find(
      (cand) =>
        cand.title.toLowerCase().includes(targetTitle) &&
        (!targetMovie || cand.albumTitle.toLowerCase().includes(targetMovie.slice(0, 6)))
    ) ??
    tracks.find((cand) => cand.title.toLowerCase().includes(targetTitle)) ??
    tracks[0];

  const merged: Track = {
    ...track,
    coverUrl: best.coverUrl || track.coverUrl,
    externalPreviewUrl: best.externalPreviewUrl,
    externalUrl: best.externalUrl,
    externalAlbumUrl: best.externalAlbumUrl,
    itunesTrackId: best.itunesTrackId,
    durationSec: best.externalPreviewUrl ? 30 : track.durationSec,
    isExternal: true,
    externalService: 'apple-music',
    description: best.externalPreviewUrl
      ? 'Official 30-second preview via Apple Music / iTunes Search API.'
      : 'Open the official service link to listen to the full track.',
  };

  MATCH_CACHE.set(cacheKey, merged);
  saveExternalTrackMeta(merged);
  return merged;
}
