import { getOldTamilDecade, normalizeOldTamilKey } from '../data/oldTamilCatalog';
import type { Track } from '../types/music';
import { safeHttpsUrl } from './itunesApi';
import type { YouTubeVideoResult } from './youtubeApi';

export interface SyncedYouTubeLink {
  videoId: string;
  watchUrl: string;
  title: string;
  channelTitle: string;
  isOfficialChannel?: boolean;
  manual?: boolean;
  verifiedFallback?: boolean;
  syncedAt: number;
}

const SYNCED_OLD_TAMIL_KEY = 'iktunes_old_tamil_synced_v1';
const SYNCED_YT_LINKS_KEY = 'iktunes_yt_links_v1';
const MAX_SYNCED_TRACKS = 600;
const MAX_SYNCED_LINKS = 1200;

const STUB_SYNTH: Track['synth'] = {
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

export function loadSyncedOldTamilTracks(): Track[] {
  try {
    const raw = window.localStorage.getItem(SYNCED_OLD_TAMIL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Track =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Track).id === 'string' &&
        typeof (item as Track).title === 'string'
    );
  } catch {
    return [];
  }
}

export function saveSyncedOldTamilTracks(tracks: Track[]): void {
  try {
    const cleaned = tracks.slice(0, MAX_SYNCED_TRACKS).map((t) => ({
      ...t,
      externalPreviewUrl: safeHttpsUrl(t.externalPreviewUrl),
      externalUrl: safeHttpsUrl(t.externalUrl),
      externalAlbumUrl: safeHttpsUrl(t.externalAlbumUrl),
      spotifyUrl: safeHttpsUrl(t.spotifyUrl),
      spotifyAlbumUrl: safeHttpsUrl(t.spotifyAlbumUrl),
      youtubeUrl: safeHttpsUrl(t.youtubeUrl),
    }));
    window.localStorage.setItem(SYNCED_OLD_TAMIL_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeUniqueOldTamilTracks(existing: Track[], incoming: Track[]): {
  merged: Track[];
  addedCount: number;
} {
  const byKey = new Map<string, number>();
  const result: Track[] = [...existing];

  result.forEach((t, idx) => {
    byKey.set(normalizeOldTamilKey(t.title, t.movie || t.albumTitle), idx);
  });

  let addedCount = 0;
  for (const track of incoming) {
    const key = normalizeOldTamilKey(track.title, track.movie || track.albumTitle);
    if (!key) continue;
    const hitIdx = byKey.get(key);
    if (hitIdx !== undefined) {
      const prev = result[hitIdx];
      const sources = Array.from(
        new Set([...(prev.catalogueSources ?? []), ...(track.catalogueSources ?? [])])
      );
      result[hitIdx] = {
        ...prev,
        coverUrl: prev.coverUrl || track.coverUrl,
        externalPreviewUrl: prev.externalPreviewUrl || track.externalPreviewUrl,
        externalUrl: prev.externalUrl || track.externalUrl,
        externalAlbumUrl: prev.externalAlbumUrl || track.externalAlbumUrl,
        spotifyTrackId: prev.spotifyTrackId || track.spotifyTrackId,
        spotifyUrl: prev.spotifyUrl || track.spotifyUrl,
        spotifyAlbumUrl: prev.spotifyAlbumUrl || track.spotifyAlbumUrl,
        itunesTrackId: prev.itunesTrackId ?? track.itunesTrackId,
        isrc: prev.isrc || track.isrc,
        youtubeVideoId: prev.youtubeVideoId || track.youtubeVideoId,
        youtubeUrl: prev.youtubeUrl || track.youtubeUrl,
        youtubeChannel: prev.youtubeChannel || track.youtubeChannel,
        youtubeSyncedAt: prev.youtubeSyncedAt || track.youtubeSyncedAt,
        youtubeVerifiedOfficial: prev.youtubeVerifiedOfficial ?? track.youtubeVerifiedOfficial,
        catalogueSources: sources.length > 0 ? sources : undefined,
      };
      continue;
    }
    byKey.set(key, result.length);
    result.push({
      ...track,
      decade: track.decade || getOldTamilDecade(track.year),
      era: track.era || 'Evergreen Classics',
    });
    addedCount += 1;
  }

  return { merged: result.slice(0, MAX_SYNCED_TRACKS), addedCount };
}

export function loadSyncedYouTubeLinks(): Record<string, SyncedYouTubeLink> {
  try {
    const raw = window.localStorage.getItem(SYNCED_YT_LINKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const safe: Record<string, SyncedYouTubeLink> = {};
    for (const [trackId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<SyncedYouTubeLink>;
      if (typeof e.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(e.videoId)) {
        safe[trackId] = {
          videoId: e.videoId,
          watchUrl:
            safeHttpsUrl(e.watchUrl) ||
            `https://music.youtube.com/watch?v=${encodeURIComponent(e.videoId)}`,
          title: typeof e.title === 'string' ? e.title : '',
          channelTitle: typeof e.channelTitle === 'string' ? e.channelTitle : 'YouTube',
          isOfficialChannel: Boolean(e.isOfficialChannel),
          manual: Boolean(e.manual),
          verifiedFallback: Boolean(e.verifiedFallback),
          syncedAt: typeof e.syncedAt === 'number' ? e.syncedAt : Date.now(),
        };
      }
    }
    return safe;
  } catch {
    return {};
  }
}

export function saveSyncedYouTubeLinks(map: Record<string, SyncedYouTubeLink>): void {
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > MAX_SYNCED_LINKS
        ? Object.fromEntries(
            entries
              .sort((a, b) => b[1].syncedAt - a[1].syncedAt)
              .slice(0, MAX_SYNCED_LINKS)
          )
        : map;
    window.localStorage.setItem(SYNCED_YT_LINKS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

/** Detect whether a pasted link is a Spotify or Apple Music URL. */
export function isSpotifyOrAppleMusicUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    return (
      host === 'open.spotify.com' ||
      host === 'music.apple.com' ||
      host === 'itunes.apple.com'
    );
  } catch {
    return false;
  }
}

/** Clean common noise suffixes from YouTube music titles when importing. */
function cleanYouTubeSongTitle(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((official|lyric|lyrical|video|audio|4k|hd|hq|full song|remastered)[^)]*\)/gi, ' ')
    .replace(/\|\s*(official|full song|hd|4k|tamil|lyric|video|audio).*$/i, '')
    .replace(/\s*-\s*(official|full song|lyric|video|audio).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Try to extract a 4-digit classic year (1950–1999) from a YouTube title or date. */
function inferYearFromText(title: string, publishedAt?: string): number {
  const match = title.match(/\b(19[5-9]\d)\b/);
  if (match) return Number(match[1]);
  const pubYear = publishedAt ? Number(publishedAt.slice(0, 4)) : 0;
  if (pubYear >= 1950 && pubYear <= 1999) return pubYear;
  return 1985;
}

/** Build a clean Track entry from a synced YouTube video URL or playlist item. */
export function buildTrackFromYouTubeVideo(
  video: YouTubeVideoResult,
  decadeHint?: string
): Track {
  const cleanedTitle = cleanYouTubeSongTitle(video.title) || video.title;
  const parts = cleanedTitle.split(/\s+[-–|]\s+/).map((p) => p.trim()).filter(Boolean);
  const title = parts[0] || cleanedTitle;
  const movieOrArtist = parts[1] || video.channelTitle || 'YouTube Sync';
  const year = inferYearFromText(video.title, video.publishedAt);
  const decade =
    decadeHint && decadeHint !== 'All' ? decadeHint : getOldTamilDecade(year);

  return {
    id: `yt-${video.videoId}`,
    title,
    artist: video.channelTitle || 'YouTube',
    singer: video.channelTitle || undefined,
    movie: movieOrArtist,
    albumId: `yt-sync-${video.videoId}`,
    albumTitle: movieOrArtist,
    coverUrl: safeHttpsUrl(video.thumbnailUrl) || '',
    durationSec: video.durationSec > 0 ? video.durationSec : 240,
    fullDurationSec: video.durationSec > 0 ? video.durationSec : undefined,
    year,
    decade,
    era: 'Evergreen Classics',
    genre: 'Old Tamil Classic',
    language: 'Tamil',
    accentHex: '#3b82f6',
    trackNumber: 1,
    description: video.isOfficialChannel
      ? `Synced from verified official YouTube label: ${video.channelTitle}.`
      : `Synced from YouTube (${video.channelTitle}). Plays via official YouTube embed.`,
    isExternal: true,
    externalUrl: safeHttpsUrl(video.watchUrl),
    youtubeVideoId: video.videoId,
    youtubeUrl: safeHttpsUrl(video.watchUrl),
    youtubeChannel: video.channelTitle,
    youtubeSyncedAt: Date.now(),
    youtubeVerifiedOfficial: Boolean(video.isOfficialChannel),
    synth: STUB_SYNTH,
  };
}

/**
 * Shared phonetic Tamil video matcher used by both playback and batch YouTube link sync.
 * Prioritizes exact title match, movie/composer/singer context, and verified official labels.
 */
export function rankYouTubeVideosForTrack(
  track: Pick<Track, 'title' | 'movie' | 'albumTitle' | 'singer' | 'artist' | 'composer'>,
  videos: YouTubeVideoResult[]
) {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/\b([a-z])\.([a-z])\b/g, '$1$2')
      .replace(/\([^)]*\)|\[[^]]*\]/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(
        /\b(official|lyric|lyrical|video|audio|4k|hd|hq|full|song|songs|music|tamil|reupload|reuploaded|remastered)\b/g,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim();

  const phonetic = (word: string) =>
    word
      .replace(/aa/g, 'a')
      .replace(/ee/g, 'e')
      .replace(/oo/g, 'o')
      .replace(/ii/g, 'i')
      .replace(/uu/g, 'u')
      .replace(/zh/g, 'l')
      .replace(/th/g, 't')
      .replace(/dh/g, 'd')
      .replace(/sh/g, 's');

  const noiseRe =
    /\b(karaoke|cover|whatsapp\s*status|mashup|ringtone|reaction|interview|speech|comedy\s*scene|dialogue|tribute|remake|trailer|teaser|behind\s*the\s*scenes)\b/i;

  const titleTokens = [
    ...new Set(
      normalize(track.title)
        .split(' ')
        .filter((t) => t.length > 1)
    ),
  ];
  const movieTokens = [
    ...new Set(
      normalize(track.movie || track.albumTitle || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];
  const artistTokens = [
    ...new Set(
      normalize(track.singer || track.artist || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];
  const composerTokens = [
    ...new Set(
      normalize(track.composer || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];

  return videos
    .filter((v) => !noiseRe.test(v.title))
    .map((v) => {
      const title = normalize(v.title);
      const words = title.split(' ').filter(Boolean);
      const phoneticWords = new Set(words.map(phonetic));
      const paddedTitle = ` ${title} `;
      const matchedTitleTokens = titleTokens.filter(
        (t) => paddedTitle.includes(` ${t} `) || phoneticWords.has(phonetic(t))
      );
      const overlap = matchedTitleTokens.length / Math.max(titleTokens.length, 1);
      const exactTitle = titleTokens.length > 0 && overlap === 1;
      const movieMatch =
        movieTokens.length > 0 &&
        movieTokens.some(
          (t) => paddedTitle.includes(` ${t} `) || phoneticWords.has(phonetic(t))
        );
      const artistMatch =
        artistTokens.length > 0 &&
        artistTokens.some(
          (t) => paddedTitle.includes(` ${t} `) || phoneticWords.has(phonetic(t))
        );
      const composerMatch =
        composerTokens.length > 0 &&
        composerTokens.some(
          (t) => paddedTitle.includes(` ${t} `) || phoneticWords.has(phonetic(t))
        );
      const score =
        (exactTitle ? 100 : overlap * 75) +
        (movieMatch ? 18 : 0) +
        (artistMatch ? 6 : 0) +
        (composerMatch ? 6 : 0) +
        (v.isOfficialChannel ? 10 : 0);

      return {
        video: v,
        overlap,
        exactTitle,
        movieMatch,
        artistMatch,
        composerMatch,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);
}
