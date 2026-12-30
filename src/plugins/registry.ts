import type { Track } from '../types/music';
import {
  applePreviewAudioProvider,
  createLocalDeviceAudioProvider,
  iktunesOriginalAudioProvider,
} from './audioProviders';
import {
  appleItunesCatalogueProvider,
  curatedTamilCatalogueProvider,
  unifiedCatalogueProvider,
} from './catalogueProviders';
import { iktunesPlaybackAdapter } from './playbackAdapter';
import { temporaryStorageManager } from './storageContract';
import type {
  AudioProvider,
  CatalogueProvider,
  FullTrackAvailability,
  PlaybackEngineAdapter,
  PluginStatusSnapshot,
  ResolvedPlaybackSource,
  TemporaryStorageManager,
} from './types';

export class IKtunesPluginRegistry {
  private catalogueProviders: CatalogueProvider[] = [];
  private audioProviders: AudioProvider[] = [];
  public readonly playbackEngine: PlaybackEngineAdapter;
  public readonly storageManager: TemporaryStorageManager;

  constructor(
    playbackEngine: PlaybackEngineAdapter,
    storageManager: TemporaryStorageManager
  ) {
    this.playbackEngine = playbackEngine;
    this.storageManager = storageManager;
  }

  registerCatalogueProvider(provider: CatalogueProvider): void {
    this.catalogueProviders = [
      ...this.catalogueProviders.filter((p) => p.descriptor.id !== provider.descriptor.id),
      provider,
    ].sort((a, b) => b.descriptor.priority - a.descriptor.priority);
  }

  registerAudioProvider(provider: AudioProvider): void {
    this.audioProviders = [
      ...this.audioProviders.filter((p) => p.descriptor.id !== provider.descriptor.id),
      provider,
    ].sort((a, b) => b.descriptor.priority - a.descriptor.priority);
  }

  getCatalogueProviders(): CatalogueProvider[] {
    return [...this.catalogueProviders];
  }

  getAudioProviders(): AudioProvider[] {
    return [...this.audioProviders];
  }

  /**
   * Resolve the highest-priority AUTHORIZED playback source for a track.
   * Priority: Local device file (full) -> IKtunes Original (full) -> Apple 30s preview -> Unavailable.
   */
  async resolveBestPlaybackSource(track: Track): Promise<ResolvedPlaybackSource> {
    const eligible = this.audioProviders.filter(
      (provider) => provider.descriptor.enabled && provider.canHandle(track)
    );

    for (const provider of eligible) {
      const resolved = await provider.resolvePlaybackSource(track);
      if (resolved.mode !== 'unavailable') {
        return resolved;
      }
    }

    return {
      trackId: track.id,
      providerId: 'none',
      providerName: 'No authorized audio source',
      mode: 'unavailable',
      isFullLength: false,
      allowsTemporaryCache: false,
      durationSec: track.durationSec,
      track,
      attribution: 'Open official service or attach a local MP3',
      unavailableReason:
        'No authorized audio stream is available for this track right now.',
    };
  }

  /**
   * Check honestly whether full-length playback is authorized for a given track.
   */
  async checkAvailability(track: Track): Promise<FullTrackAvailability> {
    const eligible = this.audioProviders.filter(
      (provider) => provider.descriptor.enabled && provider.canHandle(track)
    );

    for (const provider of eligible) {
      const status = await provider.checkFullTrackAvailability(track);
      if (status.fullTrackAvailable || status.previewAvailable) {
        return status;
      }
    }

    return {
      trackId: track.id,
      fullTrackAvailable: false,
      previewAvailable: false,
      bestMode: 'unavailable',
      providerId: 'none',
      providerName: 'Unavailable',
      explanation:
        'No full track or authorized preview is available. Open Spotify or Apple Music, or attach a local MP3 you own.',
    };
  }

  getStatusSnapshot(): PluginStatusSnapshot {
    return {
      catalogueProviders: this.catalogueProviders.map((p) => p.descriptor),
      audioProviders: this.audioProviders.map((p) => ({
        ...p.descriptor,
        capabilities: p.capabilities,
      })),
      playbackEngine: this.playbackEngine.descriptor,
      storageManager: this.storageManager.descriptor,
    };
  }
}

export function createDefaultPluginRegistry(
  getLinkedLocalMap: () => Record<string, Track>
): IKtunesPluginRegistry {
  const registry = new IKtunesPluginRegistry(
    iktunesPlaybackAdapter,
    temporaryStorageManager
  );

  // Layer A: Catalogue Providers
  registry.registerCatalogueProvider(unifiedCatalogueProvider);
  registry.registerCatalogueProvider(appleItunesCatalogueProvider);
  registry.registerCatalogueProvider(curatedTamilCatalogueProvider);

  // Layer B: Audio Providers (strictly authorized)
  registry.registerAudioProvider(createLocalDeviceAudioProvider(getLinkedLocalMap));
  registry.registerAudioProvider(iktunesOriginalAudioProvider);
  registry.registerAudioProvider(applePreviewAudioProvider);

  return registry;
}
