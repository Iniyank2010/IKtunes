import type { Track } from '../types/music';

interface OfficialTamilChannelMeta {
  id: string;
  name: string;
}

interface CompactTamilCatalogEntry {
  id: string;
  t: string;
  c: number;
  d: number;
  y: number;
}

interface TamilOfficialCatalogPayload {
  fetchedAt: number;
  totalScanned: number;
  totalPlayable: number;
  channels: OfficialTamilChannelMeta[];
  items: CompactTamilCatalogEntry[];
}

const STUB_SYNTH: Track['synth'] = {
  style: 'ambient',
  bpm: 92,
  chords: [[60, 64, 67, 71]],
  melodyScale: [60, 62, 64, 67, 69],
  seed: 3,
  brightness: 1500,
  swing: 0,
  drumLevel: 0,
  arpLevel: 0,
};

const CHANNEL_ACCENTS: Record<string, string> = {
  'Think Music India': '#8b5cf6',
  'Sony Music South': '#3b82f6',
  'Saregama Tamil': '#f59e0b',
  'T-Series Tamil': '#ef4444',
  'Divo Music': '#ec4899',
  Ayngaran: '#10b981',
  'Ilaiyaraaja Official': '#eab308',
  'Pyramid Music': '#06b6d4',
  'Sun Music': '#f97316',
  'Star Music Tamil': '#6366f1',
  'Pyramid Glitz Music': '#14b8a6',
  'AP International': '#0ea5e9',
};

const CLASSIC_CHANNELS = new Set([
  'Ilaiyaraaja Official',
  'Ayngaran',
  'Pyramid Music',
  'Saregama Tamil',
  'AP International',
]);

export function isNonSongTamilVideoTitle(title?: string | null): boolean {
  if (!title) return false;
  if (
    /''/.test(title) &&
    !/\b(song|songs|lyric|lyrical|audio|music|bgm|ost|melody|anthem|theme)\b/i.test(title)
  ) {
    return true;
  }
  return NOISE_TITLE_RE.test(title);
}

const NOISE_TITLE_RE =
  /\b(sneak\s*pe[ae]k|teaser|trailer|promo|glimpse|title\s*announcement|single\s*announcement|release\s*date\s*announcement|announcement\s*video|releasing\s*tomorrow|out\s*now|artist\s*reveal|title\s*reveal|first\s*look|motion\s*poster|documentary|whatsapp\s*status|status\s*video|interview|spot\s*light|full\s*show|talk\s*show|podcast|vlog|reaction|review|unboxing|speech|press\s*meet|audio\s*launch|success\s*meet|pre[\s-]*release|launch\s*event|making(\s+of|\s+video|\s*\|)?|behind\s+the\s+scenes|bts|pooja\s*ceremony|celebrat(ing|ion)|birthday\s*(special|wish|wishes|mashup|tribute)|happy\s*birthday|100\s*days(\s+of)?|one\s*year(\s+of)?|\d+\s*(year|years|days|million)\s*(of|special|celebration)|anniversary|fans?\s*(dance|celebration|edit|made|tribute)|dance\s*(cover|challenge|tutorial)|hook\s*step|choreography|tutorial|lesson|(best|comedy|climax|interval|mass|love|fight|emotional|action|movie|4k|deleted)\s+scenes?|scenes?\s*(part|\|)|4k\s*best\s*scenes?|full\s*(movie|album|jukebox)|jukebox|mash\s*up|dialogues?|short\s*film|web\s*series|episode\s*\d+|season\s*\d+|first\s*strike|firststrike|special\s*duty|siya\s*entry|prologue|original\s*score|background\s*score|bgm|part\s*-\s*\d+|fun\s*with|bloopers?|rehearsals?|soundcheck|music\s*video\s*from|video\s*from\s*\d+|shorts|(best|top)\s*\d+\s*(songs|hits)|non[\s-]*stop|back\s*to\s*back|compilation|medley)\b|\bscene\s*\||devotional|bakthi|bhakti|bhakthi|sthothram|stotram|stotra|ashtakam|bujangam|bhujangam|panchatcharam|panchaksharam|thiruvasagam|geetha\s*mala|ilaiyaraajavin\s+geethanjali|kashi\s+vishwanath\s+temple|lord\s+(ayyappan|shiva|siva|murugan|ganesha|vinayagar|krishna|vishnu|rama|hanuman|lakshmi)|murugan\s+song|ayyappan?\s+song|shiva\s+song|sivan\s+song|amman\s+song|vinayagar\s+song|suprabhatam|suprabatham|kavasam|thiruppavai|thiruppugazh|thevaram|devaram|om\s+nam+a[h]?\s*shivaya|om\s+namo\s+bhagavate|janani\s+janani|munthi\s+munthi\s+vinayagare|swamiye\s+saranam|பக்தி|சுவாமியே\s*சரணம்|மந்திரம்|சுப்ரபாதம்|கவசம்|திருப்பாவை|திருப்புகழ்|தேவாரம்|திருவாசகம்|ஸ்லோகம்|ஆரத்தி|பஜனை/i;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b([a-z])\.([a-z])\b/g, '$1$2')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ')
    .replace(
      /\b(official|lyric|lyrical|video|audio|4k|hd|hq|full|song|songs|music|tamil|version|remastered|reupload)\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function phonetic(word: string): string {
  return word
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'e')
    .replace(/oo/g, 'o')
    .replace(/ii/g, 'i')
    .replace(/uu/g, 'u')
    .replace(/zh/g, 'l')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/sh/g, 's')
    .replace(/([a-z])\1+/g, '$1');
}

function parseTitleAndMovie(rawTitle: string, channelName: string): {
  title: string;
  movie: string;
  artist: string;
} {
  const cleaned = rawTitle
    .replace(/\u200b/g, '')
    .replace(/\([^)]*(official|lyric|lyrical|video|audio|4k|hd|hq|full\s+song|remastered)[^)]*\)/gi, '')
    .replace(/\[[^\]]*(official|lyric|lyrical|video|audio|4k|hd|hq|full\s+song|remastered)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Split on pipes first so "@SaiAbhyankkar - Katchi Sera | ... | Think Indie" keeps the artist+title pair intact
  const pipeSegments = cleaned
    .split(/\s*\|\s*/)
    .map((s) =>
      s
        .replace(/\b(official\s+)?(lyric(?:al)?|video|audio|full\s+song|4k|hd|hq)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.length >= 2);

  const isThinkIndie = /think\s*indie/i.test(cleaned);
  const firstPipe = pipeSegments[0] || cleaned || rawTitle;
  const artistSongMatch = firstPipe.match(/^(@?[A-Za-z0-9_.\s&]+?)\s*[-–—]\s+(.+)$/);
  if (artistSongMatch && (firstPipe.trimStart().startsWith('@') || isThinkIndie)) {
    const rawArtist = artistSongMatch[1]
      .replace(/^@/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .trim();
    const songTitle = artistSongMatch[2].trim();
    return {
      title: songTitle || firstPipe,
      movie: isThinkIndie
        ? 'Think Indie'
        : pipeSegments[1] && pipeSegments[1].length <= 48
          ? pipeSegments[1]
          : channelName,
      artist: rawArtist || channelName,
    };
  }

  const segments = cleaned
    .split(/\s*(?:\||—|–|-\s+)\s*/)
    .map((s) =>
      s
        .replace(/\b(official\s+)?(lyric(?:al)?|video|audio|full\s+song|4k|hd|hq)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.length >= 2);

  const title = segments[0] || cleaned || rawTitle;
  const movie =
    segments[1] && segments[1].length <= 48 ? segments[1] : channelName;
  const artist =
    segments[2] && segments[2].length <= 44 ? segments[2] : channelName;

  return { title, movie, artist };
}

function entryToTrack(
  entry: CompactTamilCatalogEntry,
  channels: OfficialTamilChannelMeta[]
): Track | null {
  if (!entry || !entry.id || !/^[A-Za-z0-9_-]{11}$/.test(entry.id)) return null;
  if (!entry.t || NOISE_TITLE_RE.test(entry.t)) return null;
  if (entry.d > 0 && (entry.d < 75 || entry.d > 720)) return null;

  const channelName = channels[entry.c]?.name || 'Official Tamil Music';
  const parsed = parseTitleAndMovie(entry.t, channelName);
  const accentHex = CHANNEL_ACCENTS[channelName] || '#7c3aed';
  const isClassic = CLASSIC_CHANNELS.has(channelName);
  const watchUrl = `https://music.youtube.com/watch?v=${encodeURIComponent(entry.id)}`;

  return {
    id: `tamil-off-${entry.id}`,
    title: parsed.title,
    artist: parsed.artist,
    singer: parsed.artist !== channelName ? parsed.artist : undefined,
    movie: parsed.movie !== channelName ? parsed.movie : undefined,
    albumId: `tamil-off-ch-${entry.c}`,
    albumTitle: parsed.movie !== channelName ? parsed.movie : channelName,
    coverUrl: `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`,
    durationSec: entry.d > 0 ? entry.d : 240,
    fullDurationSec: entry.d > 0 ? entry.d : undefined,
    year: entry.y >= 1950 && entry.y <= 2030 ? entry.y : 2025,
    era: isClassic ? 'Evergreen Classics' : 'Latest Official',
    genre: isClassic ? 'Classic Tamil' : 'Tamil Movie Song',
    language: 'Tamil',
    accentHex,
    trackNumber: 1,
    description: `${entry.t} · Official release from ${channelName}.`,
    isExternal: true,
    externalUrl: watchUrl,
    youtubeVideoId: entry.id,
    youtubeUrl: watchUrl,
    youtubeChannel: channelName,
    youtubeVerifiedOfficial: true,
    synth: STUB_SYNTH,
  };
}

let cachedTracks: Track[] | null = null;
let cachedRawCount = 0;
let inFlightPromise: Promise<Track[]> | null = null;

interface IndexedTrack {
  track: Track;
  normTitle: string;
  paddedTitle: string;
  normMovie: string;
  paddedMovie: string;
  normArtist: string;
  paddedArtist: string;
  normChannel: string;
  normFull: string;
  paddedFull: string;
  titleWords: Set<string>;
  movieWords: Set<string>;
  artistWords: Set<string>;
  allWords: Set<string>;
  isMashupOrCover: boolean;
}

export interface ScoredCatalogMatch {
  track: Track;
  score: number;
  strong: boolean;
}

const SECONDARY_VERSION_RE =
  /\b(mashup|jukebox|medley|karaoke|instrumental|ringtone|bgm|background\s+score|8d\s+audio|slowed|reverb|lofi|lo-fi|whatsapp\s+status|cover\s+version|unplugged\s+cover|status\s+video|dialogue)\b/i;

function isSecondaryVersion(title: string, queryLower: string): boolean {
  if (!SECONDARY_VERSION_RE.test(title)) return false;
  // Don't penalize if the user explicitly asked for that version
  return !SECONDARY_VERSION_RE.test(queryLower);
}

let cachedIndex: IndexedTrack[] | null = null;

function toWordSet(norm: string): Set<string> {
  const words = new Set<string>();
  for (const w of norm.split(' ')) {
    if (!w) continue;
    words.add(w);
    words.add(phonetic(w));
  }
  return words;
}

function ensureIndex(tracks: Track[]): IndexedTrack[] {
  if (cachedIndex && cachedIndex.length === tracks.length) return cachedIndex;
  cachedIndex = tracks.map((track) => {
    // IMPORTANT: Never index boilerplate `track.description` (contains words like
    // "verified", "official", "upload", "zero", "api", "credits", "used").
    const rawMovie = track.movie || (track.albumTitle !== track.youtubeChannel ? track.albumTitle : '') || '';
    const rawArtist = [
      track.singer,
      track.composer,
      track.artist !== track.youtubeChannel ? track.artist : '',
    ]
      .filter(Boolean)
      .join(' ');
    const normTitle = normalizeText(track.title);
    const normMovie = normalizeText(rawMovie);
    const normArtist = normalizeText(rawArtist);
    const normChannel = normalizeText(track.youtubeChannel || '');
    const normFull = [normTitle, normMovie, normArtist, normChannel]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const titleWords = toWordSet(normTitle);
    const movieWords = toWordSet(normMovie);
    const artistWords = toWordSet(normArtist);
    const allWords = new Set<string>([
      ...titleWords,
      ...movieWords,
      ...artistWords,
      ...toWordSet(normChannel),
    ]);

    return {
      track,
      normTitle,
      paddedTitle: normTitle ? ` ${normTitle} ` : ' ',
      normMovie,
      paddedMovie: normMovie ? ` ${normMovie} ` : ' ',
      normArtist,
      paddedArtist: normArtist ? ` ${normArtist} ` : ' ',
      normChannel,
      normFull,
      paddedFull: normFull ? ` ${normFull} ` : ' ',
      titleWords,
      movieWords,
      artistWords,
      allWords,
      isMashupOrCover: SECONDARY_VERSION_RE.test(track.title),
    };
  });
  return cachedIndex;
}

/**
 * Load the pre-verified official Tamil music label catalog (~4,100+ songs)
 * from local static JSON (/data/tamil-official-catalog.json).
 * Zero YouTube Data API credits are ever consumed by loading, browsing, searching, or playing these songs.
 */
export async function loadTamilOfficialCatalog(): Promise<Track[]> {
  if (cachedTracks && cachedTracks.length > 0) return cachedTracks;
  if (inFlightPromise) return inFlightPromise;

  inFlightPromise = (async () => {
    const endpoints = [
      '/data/tamil-official-catalog.json?v=20261229b',
      '/api/youtube/tamil-catalog',
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) continue;
        const payload = (await res.json()) as TamilOfficialCatalogPayload;
        if (!payload || !Array.isArray(payload.items) || !Array.isArray(payload.channels)) {
          continue;
        }
        const seen = new Set<string>();
        const parsed: Track[] = [];
        for (const item of payload.items) {
          if (!item || seen.has(item.id)) continue;
          const track = entryToTrack(item, payload.channels);
          if (!track) continue;
          seen.add(item.id);
          parsed.push(track);
        }
        if (parsed.length > 0) {
          // Deduplicate duplicate uploads of the same song (same title + movie/channel),
          // keeping the original full-length playback version by format & duration.
          const deduped = deduplicateOfficialTamilTracks(parsed);
          cachedTracks = deduped;
          cachedRawCount = deduped.length;
          cachedIndex = null;
          ensureIndex(deduped);
          return deduped;
        }
      } catch {
        // Try next endpoint
      }
    }
    return [];
  })();

  try {
    return await inFlightPromise;
  } finally {
    inFlightPromise = null;
  }
}

const CURATED_PRIMARY_YT_IDS = new Set([
  'jR3rWCBeO6M', // Radhimaa
  'b68HETiNO98', // Pavazha Malli
  '_e45NEdNMXE', // Vizhi Veekura
  'PqVvrF7pwDQ', // Sithira Puthiri
  'a3Ue-LN5B9U', // Aasa Kooda
  'VU23OPQ1Pmc', // Katchi Sera
]);

function dedupeNormKey(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\u200b/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(
      /\b(official|lyric(?:al)?|video|audio|full\s+song|song|songs|music|4k|8k|60\s*fps|hd|hq|remastered|reupload|version|tamil|telugu|hindi|malayalam|kannada|sing\s*along|unplugged|acoustic|reprise|visualizer|stereo|mono|dolby|atmos|eclipsa|performance|live|original|movie)\b/g,
      ' '
    )
    .replace(/[^a-z0-9\u0B80-\u0BFF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreOriginalVersion(track: Track, maxStudioDur: number): number {
  const t = track.description || track.title;
  const d = track.durationSec || 0;
  let score = 0;

  if (track.youtubeVideoId && CURATED_PRIMARY_YT_IDS.has(track.youtubeVideoId)) {
    score += 250;
  }

  const hasDub = /\b(telugu|malayalam|kannada|hindi)\b/i.test(t);
  const hasTamil = /\btamil\b/i.test(t);
  if (hasTamil) score += 45;
  else if (!hasDub) score += 20;
  else score -= 40;

  if (/\baudio\s*song\b|\bfull\s*audio\b|\bfull\s*song\b/i.test(t)) score += 46;
  else if (/\bmusic\s*video\b/i.test(t)) score += 40;
  else if (/\blyric(al)?(\s*video)?\b/i.test(t)) score += 36;
  else if (/\bvideo\s*song\b|\bofficial\s*video\b/i.test(t)) score += 34;

  if (/\b(8k|4k|hd|remastered)\b/i.test(t)) score += 6;
  if (/\beclipsa\s*audio\b/i.test(t)) score -= 28;
  if (/\bunplugged\b|\bacoustic\b/i.test(t)) score -= 36;
  if (/\breprise\b/i.test(t)) score -= 28;
  if (/\bperformance\b|\blive\b|\bstage\b|\bconcert\b/i.test(t)) score -= 50;
  if (/\bsing\s*along\b/i.test(t)) score -= 32;
  if (/\bvisualizer\b/i.test(t)) score -= 18;
  if (/\b(karaoke|instrumental|slowed|reverb|lofi|lo-fi|remix)\b/i.test(t)) score -= 55;

  if (d >= 160 && d <= 420) score += 26;
  else if (d >= 120 && d < 160) score += 8;
  else if (d > 420 && d <= 540) score += 10;
  else if (d > 0 && d < 110) score -= 30;
  else if (d > 540) score -= 22;

  if (maxStudioDur >= 170 && d > 0 && d < maxStudioDur * 0.8) {
    score -= 65;
  }
  if (d > 0 && d <= 450) {
    score += d / 35;
  }

  return score;
}

export function deduplicateOfficialTamilTracks(tracks: Track[]): Track[] {
  const groups = new Map<string, Track[]>();
  const ungrouped: Track[] = [];

  for (const track of tracks) {
    const titleKey = dedupeNormKey(track.title);
    const movieKey = dedupeNormKey(track.movie || track.albumTitle || track.youtubeChannel);
    if (!titleKey || titleKey.length < 2) {
      ungrouped.push(track);
      continue;
    }
    const key = `${titleKey}::${movieKey || dedupeNormKey(track.youtubeChannel)}`;
    const arr = groups.get(key) || [];
    arr.push(track);
    groups.set(key, arr);
  }

  const keepIds = new Set(ungrouped.map((t) => t.id));
  for (const arr of groups.values()) {
    if (arr.length === 1) {
      keepIds.add(arr[0].id);
      continue;
    }
    const studioDurs = arr
      .filter(
        (t) =>
          !/\b(performance|live|concert|stage)\b/i.test(t.description || t.title) &&
          t.durationSec > 0 &&
          t.durationSec <= 480
      )
      .map((t) => t.durationSec);
    const maxStudioDur = studioDurs.length > 0 ? Math.max(...studioDurs) : 0;

    let best = arr[0];
    let bestScore = scoreOriginalVersion(best, maxStudioDur);
    for (let i = 1; i < arr.length; i++) {
      const sc = scoreOriginalVersion(arr[i], maxStudioDur);
      if (sc > bestScore) {
        best = arr[i];
        bestScore = sc;
      }
    }
    keepIds.add(best.id);
  }

  return tracks.filter((t) => keepIds.has(t.id));
}

export function getTamilOfficialCatalogCount(): number {
  return cachedRawCount;
}

/**
 * Match a curated Tamil movie song or Old Tamil classic against the pre-verified
 * official local Tamil YouTube catalog using strict title-first phonetic matching.
 * Uses 0 YouTube API credits.
 */
export function findLocalOfficialYouTubeMatch(
  track: Pick<Track, 'title' | 'movie' | 'albumTitle' | 'singer' | 'artist' | 'composer'>,
  catalogTracks: Track[],
  excludeVideoIds?: Set<string>
): Track | null {
  if (!catalogTracks.length || !track.title) return null;
  const idx = ensureIndex(catalogTracks);

  const normQueryTitle = normalizeText(track.title);
  const titleTokens = [
    ...new Set(normQueryTitle.split(' ').filter((t) => t.length > 1)),
  ];
  if (titleTokens.length === 0) return null;

  const movieTokens = [
    ...new Set(
      normalizeText(track.movie || track.albumTitle || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];
  const composerTokens = [
    ...new Set(
      normalizeText(track.composer || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];
  const singerTokens = [
    ...new Set(
      normalizeText(track.singer || track.artist || '')
        .split(' ')
        .filter((t) => t.length > 2)
    ),
  ];

  const queryTitleLower = track.title.toLowerCase();
  let bestScore = 0;
  let bestTrack: Track | null = null;

  for (const row of idx) {
    if (
      excludeVideoIds &&
      excludeVideoIds.size > 0 &&
      row.track.youtubeVideoId &&
      excludeVideoIds.has(row.track.youtubeVideoId)
    ) {
      continue;
    }
    // Match title tokens strictly against the song title (not channel/movie boilerplate)
    let matchedTitle = 0;
    for (const tk of titleTokens) {
      if (row.titleWords.has(tk) || row.titleWords.has(phonetic(tk))) {
        matchedTitle++;
      }
    }
    if (matchedTitle === 0) continue;
    const overlap = matchedTitle / titleTokens.length;
    if (overlap < 0.8) continue;

    let movieMatch = false;
    for (const mk of movieTokens) {
      if (
        row.movieWords.has(mk) ||
        row.movieWords.has(phonetic(mk)) ||
        row.titleWords.has(mk) ||
        row.titleWords.has(phonetic(mk))
      ) {
        movieMatch = true;
        break;
      }
    }
    let composerMatch = false;
    for (const ck of composerTokens) {
      if (row.allWords.has(ck) || row.allWords.has(phonetic(ck))) {
        composerMatch = true;
        break;
      }
    }
    let singerMatch = false;
    for (const sk of singerTokens) {
      if (row.allWords.has(sk) || row.allWords.has(phonetic(sk))) {
        singerMatch = true;
        break;
      }
    }

    // For short 1-word titles, require movie, composer, or singer confirmation to prevent false hits
    if (titleTokens.length === 1 && !movieMatch && !composerMatch && !singerMatch) {
      continue;
    }

    const exactTitlePhrase =
      row.normTitle === normQueryTitle ||
      row.paddedTitle.includes(` ${normQueryTitle} `);
    const variantPenalty =
      (isSecondaryVersion(row.track.title, queryTitleLower) ? 45 : 0) +
      (/\b(unplugged|acoustic|reprise)\b/i.test(row.track.title) &&
      !/\b(unplugged|acoustic|reprise)\b/i.test(queryTitleLower)
        ? 18
        : 0);
    const fullSongBonus = row.track.durationSec >= 150 && row.track.durationSec <= 480 ? 8 : 0;

    const score =
      (row.normTitle === normQueryTitle ? 130 : exactTitlePhrase ? 110 : overlap * 85) +
      (movieMatch ? 28 : 0) +
      (composerMatch ? 12 : 0) +
      (singerMatch ? 8 : 0) +
      fullSongBonus -
      variantPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestTrack = row.track;
    }
  }

  return bestScore >= 85 ? bestTrack : null;
}

function tokenMatchesField(word: string, fieldNorm: string, fieldWords: Set<string>): boolean {
  if (fieldWords.has(word) || fieldWords.has(phonetic(word))) return true;
  // Allow safe prefix matching only for longer query words (>= 4 chars)
  if (word.length >= 4 && fieldNorm.includes(word)) return true;
  return false;
}

/**
 * Scored, mode-aware zero-API search across all pre-verified official Tamil uploads.
 * Returns tracks sorted by field-weighted relevance with a `strong` flag indicating
 * whether the match is an exact/full-token hit suitable for skipping external search.
 */
export function searchLocalTamilCatalogScored(
  query: string,
  catalogTracks: Track[],
  limit = 40,
  mode: 'all' | 'title' | 'album' | 'artist' = 'all'
): ScoredCatalogMatch[] {
  const rawLower = query.trim().toLowerCase();
  const cleaned = normalizeText(query);
  if (!rawLower || catalogTracks.length === 0) return [];

  // If the query only contained stopwords (e.g., "official", "song", "tamil"),
  // match literally against clean title/channel instead of returning everything.
  const queryNorm = cleaned || rawLower.replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!queryNorm) return [];
  const tokens = [...new Set(queryNorm.split(' ').filter((t) => t.length > 0))];
  if (tokens.length === 0) return [];

  const idx = ensureIndex(catalogTracks);
  const scored: ScoredCatalogMatch[] = [];

  for (const row of idx) {
    const titleLower = row.track.title.toLowerCase();
    const movieLower = (row.track.movie || '').toLowerCase();
    const artistLower = [row.track.singer, row.track.composer, row.track.artist]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    let fieldNorm = row.normFull;
    let fieldPadded = row.paddedFull;
    let fieldWords = row.allWords;
    let fieldRawLower = `${titleLower} ${movieLower} ${artistLower}`;

    if (mode === 'title') {
      fieldNorm = row.normTitle;
      fieldPadded = row.paddedTitle;
      fieldWords = row.titleWords;
      fieldRawLower = titleLower;
    } else if (mode === 'album') {
      fieldNorm = row.normMovie;
      fieldPadded = row.paddedMovie;
      fieldWords = row.movieWords;
      fieldRawLower = movieLower;
    } else if (mode === 'artist') {
      fieldNorm = [row.normArtist, row.normChannel].filter(Boolean).join(' ').trim();
      fieldPadded = fieldNorm ? ` ${fieldNorm} ` : ' ';
      fieldWords = new Set([...row.artistWords, ...toWordSet(row.normChannel)]);
      fieldRawLower = `${artistLower} ${(row.track.youtubeChannel || '').toLowerCase()}`;
    }

    if (!fieldNorm && !fieldRawLower.trim()) continue;

    // If user typed only stripped stopwords (like "official" or "music"), only match exact
    // literal channel/movie/title occurrences — never match boilerplate.
    if (!cleaned) {
      if (fieldRawLower.includes(rawLower)) {
        const isExact = titleLower === rawLower || movieLower === rawLower;
        scored.push({
          track: row.track,
          score: isExact ? 120 : titleLower.startsWith(rawLower) ? 95 : 55,
          strong: false,
        });
      }
      continue;
    }

    const exactFieldMatch = fieldNorm === queryNorm || titleLower === rawLower;
    const exactPhraseInField =
      fieldPadded.includes(` ${queryNorm} `) ||
      fieldRawLower.includes(rawLower);

    let matchedInField = 0;
    let matchedInTitle = 0;
    let matchedInMovie = 0;
    let matchedInArtist = 0;

    for (const tk of tokens) {
      if (tokenMatchesField(tk, fieldNorm, fieldWords)) matchedInField++;
      if (tokenMatchesField(tk, row.normTitle, row.titleWords)) matchedInTitle++;
      if (tokenMatchesField(tk, row.normMovie, row.movieWords)) matchedInMovie++;
      if (tokenMatchesField(tk, row.normArtist, row.artistWords)) matchedInArtist++;
    }

    if (matchedInField === 0 && !exactPhraseInField) continue;

    const allMatchedInField = matchedInField === tokens.length;
    const allMatchedInTitle = matchedInTitle === tokens.length;
    const allMatchedInMovie = matchedInMovie === tokens.length;
    const allMatchedInArtist = matchedInArtist === tokens.length;

    // Require strong token coverage for multi-word queries to avoid unrelated partial noise
    if (tokens.length >= 2 && !exactPhraseInField && !allMatchedInField) {
      const minNeeded = tokens.length === 2 ? 2 : Math.ceil(tokens.length * 0.75);
      if (matchedInField < minNeeded) continue;
    }

    const versionPenalty = isSecondaryVersion(row.track.title, rawLower) ? 40 : 0;

    let score = 0;
    if (exactFieldMatch) {
      score += 180;
    } else if (row.normTitle === queryNorm) {
      score += 170;
    } else if (row.normTitle.startsWith(queryNorm)) {
      score += 140;
    } else if (row.paddedTitle.includes(` ${queryNorm} `)) {
      score += 125;
    } else if (allMatchedInTitle) {
      score += 110;
    } else if (row.normMovie === queryNorm || allMatchedInMovie) {
      score += 95;
    } else if (allMatchedInArtist) {
      score += 88;
    } else if (exactPhraseInField) {
      score += 80;
    } else if (allMatchedInField) {
      score += 72;
    } else {
      score += (matchedInField / tokens.length) * 55;
    }

    if (titleLower.startsWith(rawLower)) score += 20;
    else if (titleLower.includes(rawLower)) score += 10;
    if (matchedInTitle > 0 && mode === 'all') {
      score += (matchedInTitle / tokens.length) * 18;
    }
    // Slight preference for tighter titles (e.g., actual song over long jukebox title)
    const extraWords = Math.max(0, row.normTitle.split(' ').filter(Boolean).length - tokens.length);
    if (mode !== 'artist' && extraWords > 4) {
      score -= Math.min(18, (extraWords - 4) * 3);
    }
    score -= versionPenalty;

    if (score < 32) continue;

    // A "strong" match means we genuinely have the right song (or right movie/artist in filtered modes)
    const strong =
      !isSecondaryVersion(row.track.title, rawLower) &&
      (mode === 'artist'
        ? allMatchedInArtist || row.normArtist.includes(queryNorm)
        : mode === 'album'
          ? allMatchedInMovie || row.normMovie.includes(queryNorm)
          : row.normTitle === queryNorm ||
            row.paddedTitle.includes(` ${queryNorm} `) ||
            (tokens.length >= 2 && allMatchedInTitle));

    scored.push({ track: row.track, score, strong });
  }

  return scored
    .sort((a, b) => b.score - a.score || (b.track.year ?? 0) - (a.track.year ?? 0))
    .slice(0, limit);
}

/**
 * Instant zero-API search across all pre-verified official Tamil uploads.
 */
export function searchLocalTamilCatalog(
  query: string,
  catalogTracks: Track[],
  limit = 40,
  mode: 'all' | 'title' | 'album' | 'artist' = 'all'
): Track[] {
  return searchLocalTamilCatalogScored(query, catalogTracks, limit, mode).map((x) => x.track);
}

export interface CuratedTamilVerifiedEntry {
  id: string; // 11-char YouTube videoId (oEmbed-verified embeddable)
  d: number;  // full song duration in seconds
  c: string;  // channel name
  t: string;  // verified YouTube video title
  o: boolean; // true if official label/topic/artist channel
}

let cachedCuratedMap: Record<string, CuratedTamilVerifiedEntry> | null = null;
let curatedInFlight: Promise<Record<string, CuratedTamilVerifiedEntry>> | null = null;

/**
 * Load the pre-verified curated Tamil YouTube mapping (100% of TAMIL_MOVIE_SONGS
 * and OLD_TAMIL_SONGS) from static JSON — 0 YouTube API credits on every play!
 */
export async function loadCuratedTamilVerifiedMap(): Promise<
  Record<string, CuratedTamilVerifiedEntry>
> {
  if (cachedCuratedMap) return cachedCuratedMap;
  if (curatedInFlight) return curatedInFlight;
  curatedInFlight = (async () => {
    try {
      const res = await fetch('/data/tamil-curated-verified.json?v=20261229b', {
        cache: 'no-cache',
      });
      if (!res.ok) return {};
      const data = (await res.json()) as {
        items?: Record<string, CuratedTamilVerifiedEntry>;
      };
      const items = data?.items && typeof data.items === 'object' ? data.items : {};
      cachedCuratedMap = items;
      return items;
    } catch {
      return {};
    } finally {
      curatedInFlight = null;
    }
  })();
  return curatedInFlight;
}
