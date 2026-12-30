export type SynthStyle =
  | 'ambient'
  | 'lofi'
  | 'downtempo'
  | 'deephouse'
  | 'synthwave'
  | 'piano'
  | 'carnatic';

export type TrackLanguage = 'English' | 'Tamil' | 'My Files';

export interface SynthProfile {
  style: SynthStyle;
  bpm: number;
  /** MIDI root notes for each bar's chord */
  chords: number[][];
  /** Scale intervals relative to root for melody/arpeggio generation */
  melodyScale: number[];
  /** Seed for deterministic melodic variation */
  seed: number;
  /** Low-pass filter cutoff in Hz */
  brightness: number;
  /** Swing ratio (0 = straight, 0.08 = subtle groove) */
  swing: number;
  /** Drum density 0..1 */
  drumLevel: number;
  /** Arpeggio presence 0..1 */
  arpLevel: number;
}

export type ExternalService = 'apple-music' | 'spotify' | 'radio';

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

export interface CatalogueSearchResponse {
  query: string;
  mode: CatalogueSearchMode;
  lang: CatalogueLanguage;
  offset: number;
  limit: number;
  hasMore: boolean;
  total: number;
  tracks: Track[];
  providers: ProviderStatusInfo[];
}

export interface CatalogueBackendStatus {
  spotifyConfigured: boolean;
  itunesAvailable: boolean;
}

export type ExternalPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'unavailable';

export interface Track {
  id: string;
  title: string;
  subtitle?: string;
  artist: string;
  movie?: string;
  composer?: string;
  singer?: string;
  actor?: string;
  decade?: string;
  era?: string;
  lyricist?: string;
  officialLabelHint?: string;
  albumId: string;
  albumTitle: string;
  coverUrl: string;
  durationSec: number;
  fullDurationSec?: number;
  year: number;
  releaseDate?: string;
  genre: string;
  language: TrackLanguage;
  raga?: string;
  accentHex: string;
  trackNumber: number;
  description: string;
  isLocal?: boolean;
  localAudioUrl?: string;
  linkedExternalId?: string;
  isExternal?: boolean;
  isLiveStream?: boolean;
  externalService?: ExternalService;
  externalPreviewUrl?: string;
  externalUrl?: string;
  externalAlbumUrl?: string;
  itunesTrackId?: number;
  spotifyTrackId?: string;
  spotifyUrl?: string;
  spotifyAlbumUrl?: string;
  isrc?: string;
  catalogueSources?: CatalogueProviderName[];
  youtubeVideoId?: string;
  youtubeUrl?: string;
  youtubeChannel?: string;
  youtubeSyncedAt?: number;
  youtubeVerifiedOfficial?: boolean;
  synth: SynthProfile;
}

export interface Album {
  id: string;
  title: string;
  subtitle?: string;
  artist: string;
  year: number;
  genre: string;
  language: 'English' | 'Tamil';
  coverUrl: string;
  accentHex: string;
  description: string;
  featured?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  accentHex: string;
  createdAt: number;
  updatedAt: number;
  isSystem?: boolean;
}

export interface RecentPlayEntry {
  trackId: string;
  playedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type AppView =
  | { kind: 'home' }
  | { kind: 'tamil' }
  | { kind: 'old-tamil' }
  | { kind: 'radio' }
  | { kind: 'albums' }
  | { kind: 'artists' }
  | { kind: 'artist'; artistName: string }
  | { kind: 'movie'; movieTitle: string }
  | { kind: 'search' }
  | { kind: 'library' }
  | { kind: 'favourites' }
  | { kind: 'recent' }
  | { kind: 'album'; albumId: string }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'admin' };
