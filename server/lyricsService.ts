export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResult {
  found: boolean;
  synced: boolean;
  lines: LyricLine[];
  sourceTitle?: string;
  sourceArtist?: string;
  instrumental?: boolean;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const LRCLIB_BASE = 'https://lrclib.net/api';
const CACHE_TTL_HIT_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MISS_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 600;

const lyricsCache = new Map<string, { expiresAt: number; data: LyricsResult }>();

const NOISE_SUFFIX_RE =
  /\s*[\(\[](?:from\s+["'“”]?[^)\]]+|official\s+(?:video|audio|music\s+video|lyric(?:al)?\s+video)|lyric(?:al)?\s*(?:video|song)?|full\s+(?:video\s+)?song|video\s+song|audio\s+song|4k|8k|hd|hq|60\s*fps|remaster(?:ed)?|tamil|telugu|hindi|malayalam|kannada|stereo|dolby|atmos|original\s+motion\s+picture\s+soundtrack|ost|theme|bgm|feat\.?[^)\]]*|ft\.?[^)\]]*)[\)\]]/gi;

const PIPE_SPLIT_RE = /\s*[|｜]\s*/;

export function cleanTrackTitle(raw: string): string {
  let title = raw.trim();
  if (PIPE_SPLIT_RE.test(title)) {
    title = title.split(PIPE_SPLIT_RE)[0]?.trim() || title;
  }
  title = title.replace(NOISE_SUFFIX_RE, ' ');
  title = title.replace(/\s*-\s*(?:official|full\s+song|lyric(?:al)?|video|audio|tamil|4k).*$/i, '');
  title = title.replace(/\s*["'“”]+/g, ' ').replace(/\s+/g, ' ').trim();
  return title.slice(0, 100);
}

export function cleanArtistName(raw: string): string {
  let artist = raw.trim();
  // Take first credited artist/composer for cleaner LRCLIB matching
  artist = artist.replace(NOISE_SUFFIX_RE, ' ');
  artist = artist.split(/[,&·•\/;|]/)[0]?.trim() || '';
  // Skip generic label/channel names that hurt matching
  if (
    /^(?:sun\s*tv|think\s*music|sony\s*music|aditya\s*music|saregama|lahari|junglee|t-?series|zee\s*music|divo|eros|tips|star\s*music|ayngaran|pyramid|iktunes|live\s*fm)/i.test(
      artist
    )
  ) {
    return '';
  }
  return artist.replace(/\s+/g, ' ').trim().slice(0, 80);
}

function normalizeForScore(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSyncedLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const rawLines = lrc.split(/\r?\n/);
  const timestampRe = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const raw of rawLines) {
    const matches = [...raw.matchAll(timestampRe)];
    if (matches.length === 0) continue;
    const text = raw.replace(timestampRe, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const mins = Number(m[1] || 0);
      const secs = Number(m[2] || 0);
      const fracStr = m[3] || '0';
      const frac =
        fracStr.length === 1
          ? Number(fracStr) / 10
          : fracStr.length === 2
            ? Number(fracStr) / 100
            : Number(fracStr) / 1000;
      const time = Math.max(0, mins * 60 + secs + frac);
      if (Number.isFinite(time)) {
        lines.push({ time: Math.round(time * 100) / 100, text });
      }
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

export function buildTimedFromPlain(plain: string, durationSec: number): LyricLine[] {
  const rawLines = plain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^\[.*\]$/.test(line));
  if (rawLines.length === 0) return [];

  const totalDur = durationSec >= 30 && durationSec <= 1200 ? durationSec : 220;
  // Leave a brief intro and outro buffer so lines scroll comfortably across the track
  const introOffset = Math.min(12, totalDur * 0.05);
  const usableDur = Math.max(20, totalDur - introOffset - Math.min(10, totalDur * 0.04));
  const step = usableDur / Math.max(1, rawLines.length);

  return rawLines.slice(0, 180).map((text, idx) => ({
    time: Math.round((introOffset + idx * step) * 10) / 10,
    text,
  }));
}

function scoreCandidate(
  rec: LrcLibRecord,
  normTitle: string,
  normArtist: string,
  normAlbum: string,
  durationSec: number
): number {
  const recTitle = normalizeForScore(rec.trackName || '');
  const recArtist = normalizeForScore(rec.artistName || '');
  const recAlbum = normalizeForScore(rec.albumName || '');
  if (!recTitle) return -999;

  let score = 0;
  if (recTitle === normTitle) score += 100;
  else if (recTitle.includes(normTitle) || normTitle.includes(recTitle)) score += 60;
  else {
    const tokens = normTitle.split(' ').filter((t) => t.length > 2);
    const hits = tokens.filter((t) => recTitle.includes(t)).length;
    if (tokens.length > 0) {
      const ratio = hits / tokens.length;
      if (ratio < 0.5) return -100;
      score += Math.round(ratio * 50);
    }
  }

  if (normArtist && recArtist) {
    if (recArtist.includes(normArtist) || normArtist.includes(recArtist)) {
      score += 35;
    } else {
      const aTokens = normArtist.split(' ').filter((t) => t.length > 2);
      const aHits = aTokens.filter((t) => recArtist.includes(t)).length;
      if (aHits > 0) score += 18;
    }
  }

  if (normAlbum && recAlbum && (recAlbum.includes(normAlbum) || normAlbum.includes(recAlbum))) {
    score += 20;
  }

  if (durationSec > 30 && typeof rec.duration === 'number' && rec.duration > 30) {
    const diff = Math.abs(rec.duration - durationSec);
    if (diff <= 6) score += 25;
    else if (diff <= 20) score += 12;
    else if (diff > 60) score -= 18;
  }

  if (rec.syncedLyrics && rec.syncedLyrics.trim()) score += 40;
  else if (rec.plainLyrics && rec.plainLyrics.trim()) score += 15;
  else if (!rec.instrumental) score -= 40;

  return score;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'IKtunes/1.0 (https://iktunes.ai.studio)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function recordToResult(rec: LrcLibRecord, durationSec: number): LyricsResult | null {
  if (rec.instrumental && !rec.syncedLyrics && !rec.plainLyrics) {
    return {
      found: true,
      synced: false,
      instrumental: true,
      lines: [],
      sourceTitle: rec.trackName,
      sourceArtist: rec.artistName,
    };
  }
  if (rec.syncedLyrics && rec.syncedLyrics.trim()) {
    const parsed = parseSyncedLrc(rec.syncedLyrics);
    if (parsed.length > 0) {
      return {
        found: true,
        synced: true,
        lines: parsed,
        sourceTitle: rec.trackName,
        sourceArtist: rec.artistName,
      };
    }
  }
  if (rec.plainLyrics && rec.plainLyrics.trim()) {
    const lines = buildTimedFromPlain(rec.plainLyrics, durationSec || rec.duration || 220);
    if (lines.length > 0) {
      return {
        found: true,
        synced: false,
        lines,
        sourceTitle: rec.trackName,
        sourceArtist: rec.artistName,
      };
    }
  }
  return null;
}

function setCachedLyrics(key: string, data: LyricsResult): void {
  if (lyricsCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = lyricsCache.keys().next().value;
    if (firstKey) lyricsCache.delete(firstKey);
  }
  lyricsCache.set(key, {
    expiresAt: Date.now() + (data.found ? CACHE_TTL_HIT_MS : CACHE_TTL_MISS_MS),
    data,
  });
}

export async function lookupLyrics(params: {
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
}): Promise<LyricsResult> {
  const title = cleanTrackTitle(params.title);
  if (!title) {
    return { found: false, synced: false, lines: [] };
  }
  const artist = cleanArtistName(params.artist || '');
  const album = cleanTrackTitle(params.album || '');
  const durationSec =
    typeof params.durationSec === 'number' && Number.isFinite(params.durationSec)
      ? Math.max(0, Math.min(1800, Math.round(params.durationSec)))
      : 0;

  const normTitle = normalizeForScore(title);
  const normArtist = normalizeForScore(artist);
  const normAlbum = normalizeForScore(album);
  const cacheKey = `${normTitle}|${normArtist}|${normAlbum}`;

  const cached = lyricsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Try ordered search queries so Tamil hits, classics, and English singles match accurately
  const queries: string[] = [];
  if (artist) {
    queries.push(
      `${LRCLIB_BASE}/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`
    );
  }
  if (album && album.toLowerCase() !== artist.toLowerCase() && album.toLowerCase() !== title.toLowerCase()) {
    queries.push(`${LRCLIB_BASE}/search?q=${encodeURIComponent(`${title} ${album}`)}`);
  }
  queries.push(`${LRCLIB_BASE}/search?track_name=${encodeURIComponent(title)}`);

  let bestResult: LyricsResult | null = null;
  let bestScore = -1;

  for (const url of queries) {
    const list = await fetchJsonWithTimeout<LrcLibRecord[]>(url);
    if (!Array.isArray(list) || list.length === 0) continue;

    for (const rec of list) {
      const score = scoreCandidate(rec, normTitle, normArtist, normAlbum, durationSec);
      if (score <= bestScore || score < 35) continue;
      const converted = recordToResult(rec, durationSec);
      if (converted) {
        bestScore = score;
        bestResult = converted;
      }
    }

    // Stop early when we have a strong synced match
    if (bestResult?.synced && bestScore >= 130) break;
  }

  const finalResult: LyricsResult = bestResult ?? { found: false, synced: false, lines: [] };
  setCachedLyrics(cacheKey, finalResult);
  return finalResult;
}
