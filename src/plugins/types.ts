/**
 * IKtunes Independent Music-Source Plugin Architecture
 *
 * Inspired by the clean separation of concerns between metadata catalogues,
 * audio sources, playback engines, and temporary storage managers (as popularized
 * by open music architectures such as Spotube). This implementation is written
 * 100% independently from scratch for IKtunes and contains NO code copied or
 * derived from Spotube (AGPL-3.0).
 */

import type {
  CatalogueLanguage,
  CatalogueSearchMode,
  ExternalPlaybackStatus,
  ProviderStatusInfo,
  Track,
} from '../types/music';

export type PluginLayer = 'catalogue' | 'audio' | 'playback' | 'storage';

export interface PluginDescriptor {
  id: string;
  name: string;
  layer: PluginLayer;
  version: string;
  description: string;
  enabled: boolean;
  priority: number;
  authorizationNote: string;
}

/* -------------------------------------------------------------------------- */
/* Layer A: Catalogue Provider                                                */
/* -------------------------------------------------------------------------- */

export interface CatalogueQueryRequest {
  query: string;
  mode: CatalogueSearchMode;
  lang: CatalogueLanguage;
  limit?: number;
  offset?: number;
  market?: string;
  signal?: AbortSignal;
}

export interface CatalogueQueryResult {
  tracks: Track[];
  hasMore: boolean;
  total: number;
  providers: ProviderStatusInfo[];
  error?: string;
}

export interface CatalogueProvider {
  readonly descriptor: PluginDescriptor;
  search(request: CatalogueQueryRequest): Promise<CatalogueQueryResult>;
  matchTrack(track: Track): Promise<Track | null>;
  getHealth(): Promise<{ available: boolean; detail: string }>;
}

/* -------------------------------------------------------------------------- */
/* Layer B: Audio Provider                                                    */
/* -------------------------------------------------------------------------- */

export interface AudioProviderCapabilities {
  supportsFullLength: boolean;
  supportsSeeking: boolean;
  allowsTemporaryCache: boolean;
  requiresUserAuth: boolean;
  supportsVisualizerAnalysis: boolean;
}

export interface AudioSourceCandidate {
  id: string;
  providerId: string;
  title: string;
  artist: string;
  albumTitle?: string;
  durationSec?: number;
  previewDurationSec?: number;
  isFullLength: boolean;
  url?: string;
  externalOpenUrl?: string;
  allowsTemporaryCache: boolean;
  attribution: string;
  matchedTrack?: Track;
}

export interface AudioSourceMatch {
  candidate: AudioSourceCandidate;
  score: number;
  reasons: string[];
}

export type PlaybackSourceMode =
  | 'full-local'
  | 'full-original'
  | 'preview-30s'
  | 'unavailable';

export interface ResolvedPlaybackSource {
  trackId: string;
  providerId: string;
  providerName: string;
  mode: PlaybackSourceMode;
  isFullLength: boolean;
  allowsTemporaryCache: boolean;
  durationSec: number;
  url?: string;
  track: Track;
  attribution: string;
  unavailableReason?: string;
}

export interface FullTrackAvailability {
  trackId: string;
  fullTrackAvailable: boolean;
  previewAvailable: boolean;
  bestMode: PlaybackSourceMode;
  providerId: string;
  providerName: string;
  explanation: string;
}

export interface AudioProvider {
  readonly descriptor: PluginDescriptor;
  readonly capabilities: AudioProviderCapabilities;
  /** Return whether this provider can potentially service the given catalogue track. */
  canHandle(track: Track): boolean;
  /** Search authorized audio candidates matching a catalogue track. */
  searchAudioSources(track: Track): Promise<AudioSourceCandidate[]>;
  /** Deterministically score and match candidates back to the catalogue track. */
  matchRecording(track: Track, candidates: AudioSourceCandidate[]): AudioSourceMatch | null;
  /** Retrieve an authorized playback source without bypassing provider restrictions. */
  resolvePlaybackSource(track: Track): Promise<ResolvedPlaybackSource>;
  /** Check honestly whether full-length playback is authorized for this track. */
  checkFullTrackAvailability(track: Track): Promise<FullTrackAvailability>;
}

/* -------------------------------------------------------------------------- */
/* Layer C: Playback Engine                                                   */
/* -------------------------------------------------------------------------- */

export interface PlaybackEngineCallbacks {
  onTimeUpdate: (currentTime: number) => void;
  onEnded: () => void;
  onExternalStatus?: (status: ExternalPlaybackStatus) => void;
}

export interface PlaybackEngineAdapter {
  readonly descriptor: PluginDescriptor;
  setCallbacks(callbacks: PlaybackEngineCallbacks): void;
  play(track: Track, startAtSec?: number): Promise<boolean>;
  pause(): void;
  stop(): void;
  seek(seconds: number): void;
  setVolume(volume: number, muted: boolean): void;
  getCurrentTime(): number;
  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean;
}

/* -------------------------------------------------------------------------- */
/* Layer D: Temporary Storage Manager                                         */
/* -------------------------------------------------------------------------- */

export interface TemporaryCacheEntry {
  key: string;
  trackId: string;
  providerId: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  expiresAt: number;
  allowsTemporaryCache: boolean;
}

export interface StorageUsageSummary {
  entryCount: number;
  totalBytes: number;
  maxBytes: number;
  retentionMs: number;
}

export interface TemporaryStorageManager {
  readonly descriptor: PluginDescriptor;
  getEntry(key: string): Promise<TemporaryCacheEntry | null>;
  putEntry(entry: TemporaryCacheEntry, data: Blob): Promise<{ stored: boolean; reason?: string }>;
  removeEntry(key: string): Promise<void>;
  purgeExpired(): Promise<number>;
  listEntries(): Promise<TemporaryCacheEntry[]>;
  getUsageSummary(): Promise<StorageUsageSummary>;
  clearAll(): Promise<void>;
}

export interface PluginStatusSnapshot {
  catalogueProviders: PluginDescriptor[];
  audioProviders: Array<PluginDescriptor & { capabilities: AudioProviderCapabilities }>;
  playbackEngine: PluginDescriptor;
  storageManager: PluginDescriptor;
}
