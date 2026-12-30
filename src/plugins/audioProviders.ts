import { lookupSongOnItunes, safeHttpsUrl } from '../lib/itunesApi';
import type { Track } from '../types/music';
import { rankAudioCandidates } from './matcher';
import type {
  AudioProvider,
  AudioSourceCandidate,
  FullTrackAvailability,
  ResolvedPlaybackSource,
} from './types';

/**
 * Layer B Provider 1: User-owned local MP3 / M4A / WAV / OGG / FLAC files.
 * Full-length playback works offline & privately inside the browser via IndexedDB.
 */
export function createLocalDeviceAudioProvider(
  getLinkedLocalMap: () => Record<string, Track>
): AudioProvider {
  const descriptor = {
    id: 'local-device-audio',
    name: 'Local Device Audio Files',
    layer: 'audio' as const,
    version: '1.0.0',
    description:
      'Plays user-selected MP3, M4A, WAV, OGG, or FLAC files stored privately on this device, including files attached to Tamil catalogue songs.',
    enabled: true,
    priority: 100,
    authorizationNote: 'User-owned local files only; never uploaded to any server.',
  };

  const capabilities = {
    supportsFullLength: true,
    supportsSeeking: true,
    allowsTemporaryCache: false, // Already persistently stored on user device
    requiresUserAuth: false,
    supportsVisualizerAnalysis: true,
  };

  const resolveLocalTrack = (track: Track): Track | undefined => {
    if (track.isLocal && track.localAudioUrl) return track;
    return getLinkedLocalMap()[track.id];
  };

  return {
    descriptor,
    capabilities,

    canHandle(track: Track): boolean {
      return Boolean(resolveLocalTrack(track));
    },

    async searchAudioSources(track: Track): Promise<AudioSourceCandidate[]> {
      const local = resolveLocalTrack(track);
      if (!local) return [];
      return [
        {
          id: local.id,
          providerId: descriptor.id,
          title: local.title,
          artist: local.artist,
          albumTitle: local.albumTitle,
          durationSec: local.durationSec,
          isFullLength: true,
          url: local.localAudioUrl,
          allowsTemporaryCache: false,
          attribution: 'Full-length local file · Saved privately on device',
          matchedTrack: local,
        },
      ];
    },

    matchRecording(track, candidates) {
      return rankAudioCandidates(track, candidates, 0.35);
    },

    async resolvePlaybackSource(track: Track): Promise<ResolvedPlaybackSource> {
      const local = resolveLocalTrack(track);
      if (!local || !local.localAudioUrl) {
        return {
          trackId: track.id,
          providerId: descriptor.id,
          providerName: descriptor.name,
          mode: 'unavailable',
          isFullLength: false,
          allowsTemporaryCache: false,
          durationSec: track.durationSec,
          track,
          attribution: 'No local file attached',
          unavailableReason: 'Attach a local audio file you own to play full length.',
        };
      }

      return {
        trackId: local.id,
        providerId: descriptor.id,
        providerName: descriptor.name,
        mode: 'full-local',
        isFullLength: true,
        allowsTemporaryCache: false,
        durationSec: local.durationSec,
        url: local.localAudioUrl,
        track: local,
        attribution: 'Full-length local file · Saved privately on device',
      };
    },

    async checkFullTrackAvailability(track: Track): Promise<FullTrackAvailability> {
      const local = resolveLocalTrack(track);
      return {
        trackId: track.id,
        fullTrackAvailable: Boolean(local?.localAudioUrl),
        previewAvailable: false,
        bestMode: local?.localAudioUrl ? 'full-local' : 'unavailable',
        providerId: descriptor.id,
        providerName: descriptor.name,
        explanation: local?.localAudioUrl
          ? 'Your attached local audio file plays full-length with seeking and visualizer.'
          : 'No local file is attached to this track yet.',
      };
    },
  };
}

/**
 * Layer B Provider 2: Built-in IKtunes Original synthesized tracks.
 * Full-length, royalty-free, and safe for offline/visualizer playback.
 */
export const iktunesOriginalAudioProvider: AudioProvider = {
  descriptor: {
    id: 'iktunes-original-synth',
    name: 'IKtunes Original Audio Engine',
    layer: 'audio',
    version: '1.0.0',
    description:
      'Plays built-in original royalty-free Tamil and English compositions with real-time synced lyrics and frequency-reactive visualizer.',
    enabled: true,
    priority: 90,
    authorizationNote: 'Original royalty-free audio synthesized locally inside IKtunes.',
  },

  capabilities: {
    supportsFullLength: true,
    supportsSeeking: true,
    allowsTemporaryCache: true,
    requiresUserAuth: false,
    supportsVisualizerAnalysis: true,
  },

  canHandle(track: Track): boolean {
    return !track.isExternal && !track.isLocal;
  },

  async searchAudioSources(track: Track): Promise<AudioSourceCandidate[]> {
    if (!this.canHandle(track)) return [];
    return [
      {
        id: track.id,
        providerId: this.descriptor.id,
        title: track.title,
        artist: track.artist,
        albumTitle: track.albumTitle,
        durationSec: track.durationSec,
        isFullLength: true,
        allowsTemporaryCache: true,
        attribution: 'Full-length track · IKtunes Original',
        matchedTrack: track,
      },
    ];
  },

  matchRecording(track, candidates) {
    return rankAudioCandidates(track, candidates, 0.5);
  },

  async resolvePlaybackSource(track: Track): Promise<ResolvedPlaybackSource> {
    if (!this.canHandle(track)) {
      return {
        trackId: track.id,
        providerId: this.descriptor.id,
        providerName: this.descriptor.name,
        mode: 'unavailable',
        isFullLength: false,
        allowsTemporaryCache: false,
        durationSec: track.durationSec,
        track,
        attribution: 'Not an IKtunes Original track',
        unavailableReason: 'Track is external or local.',
      };
    }

    return {
      trackId: track.id,
      providerId: this.descriptor.id,
      providerName: this.descriptor.name,
      mode: 'full-original',
      isFullLength: true,
      allowsTemporaryCache: true,
      durationSec: track.durationSec,
      track,
      attribution: 'Full-length track · IKtunes Original',
    };
  },

  async checkFullTrackAvailability(track: Track): Promise<FullTrackAvailability> {
    const handled = this.canHandle(track);
    return {
      trackId: track.id,
      fullTrackAvailable: handled,
      previewAvailable: false,
      bestMode: handled ? 'full-original' : 'unavailable',
      providerId: this.descriptor.id,
      providerName: this.descriptor.name,
      explanation: handled
        ? 'Full-length royalty-free IKtunes Original track.'
        : 'Handled by external or local provider.',
    };
  },
};

/**
 * Layer B Provider 3: Official Apple Music / iTunes 30-second previews.
 * Strictly enforces NO temporary caching and honest 30-second preview labeling.
 */
export const applePreviewAudioProvider: AudioProvider = {
  descriptor: {
    id: 'apple-music-preview',
    name: 'Apple Music Authorized Previews',
    layer: 'audio',
    version: '1.0.0',
    description:
      'Streams official 30-second previews authorized by Apple iTunes Search API. Never cached, downloaded, or misrepresented as full-length audio.',
    enabled: true,
    priority: 50,
    authorizationNote: 'Official 30-second HTTPS previews only; caching disabled per provider terms.',
  },

  capabilities: {
    supportsFullLength: false,
    supportsSeeking: true,
    allowsTemporaryCache: false,
    requiresUserAuth: false,
    supportsVisualizerAnalysis: false,
  },

  canHandle(track: Track): boolean {
    return Boolean(track.isExternal);
  },

  async searchAudioSources(track: Track): Promise<AudioSourceCandidate[]> {
    if (!track.isExternal) return [];
    const resolved = track.externalPreviewUrl ? track : await lookupSongOnItunes(track);
    const previewUrl = safeHttpsUrl(resolved?.externalPreviewUrl);
    if (!resolved || !previewUrl) return [];

    return [
      {
        id: `preview-${resolved.id}`,
        providerId: this.descriptor.id,
        title: resolved.title,
        artist: resolved.singer || resolved.artist,
        albumTitle: resolved.movie || resolved.albumTitle,
        durationSec: resolved.fullDurationSec,
        previewDurationSec: 30,
        isFullLength: false,
        url: previewUrl,
        externalOpenUrl: safeHttpsUrl(resolved.externalUrl),
        allowsTemporaryCache: false,
        attribution: '30-second preview · Apple Music',
        matchedTrack: resolved,
      },
    ];
  },

  matchRecording(track, candidates) {
    return rankAudioCandidates(track, candidates, 0.5);
  },

  async resolvePlaybackSource(track: Track): Promise<ResolvedPlaybackSource> {
    if (!track.isExternal) {
      return {
        trackId: track.id,
        providerId: this.descriptor.id,
        providerName: this.descriptor.name,
        mode: 'unavailable',
        isFullLength: false,
        allowsTemporaryCache: false,
        durationSec: track.durationSec,
        track,
        attribution: 'Not an external track',
        unavailableReason: 'Preview provider applies only to external catalogue entries.',
      };
    }

    const candidates = await this.searchAudioSources(track);
    const match = this.matchRecording(track, candidates);
    const candidate = match?.candidate;

    if (!candidate || !candidate.url) {
      return {
        trackId: track.id,
        providerId: this.descriptor.id,
        providerName: this.descriptor.name,
        mode: 'unavailable',
        isFullLength: false,
        allowsTemporaryCache: false,
        durationSec: track.durationSec,
        track,
        attribution: 'Preview unavailable · Open official service',
        unavailableReason:
          'No authorized 30-second preview is available. Open Apple Music or Spotify, or attach your own MP3.',
      };
    }

    return {
      trackId: track.id,
      providerId: this.descriptor.id,
      providerName: this.descriptor.name,
      mode: 'preview-30s',
      isFullLength: false,
      allowsTemporaryCache: false,
      durationSec: 30,
      url: candidate.url,
      track: candidate.matchedTrack ?? {
        ...track,
        externalPreviewUrl: candidate.url,
        durationSec: 30,
      },
      attribution: '30-second preview · Apple Music',
    };
  },

  async checkFullTrackAvailability(track: Track): Promise<FullTrackAvailability> {
    const previewAvailable = Boolean(safeHttpsUrl(track.externalPreviewUrl));
    return {
      trackId: track.id,
      fullTrackAvailable: false,
      previewAvailable,
      bestMode: previewAvailable ? 'preview-30s' : 'unavailable',
      providerId: this.descriptor.id,
      providerName: this.descriptor.name,
      explanation: previewAvailable
        ? 'Apple Music authorizes a 30-second preview only. Attach a local MP3 you own or open an official service for full playback.'
        : 'Preview not loaded yet or unavailable. Open Apple Music or Spotify for full listening.',
    };
  },
};
