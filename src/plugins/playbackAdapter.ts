import { synthEngine } from '../audio/synthEngine';
import type { Track } from '../types/music';
import type { PlaybackEngineAdapter, PlaybackEngineCallbacks } from './types';

/**
 * Layer C: Adapts the existing IKtunes Web Audio + HTML5 Media engine
 * to the clean PlaybackEngineAdapter plugin contract without altering
 * audio behavior, visualizer analysis, or external CORS isolation.
 */
export const iktunesPlaybackAdapter: PlaybackEngineAdapter = {
  descriptor: {
    id: 'iktunes-hybrid-engine',
    name: 'IKtunes Hybrid Playback Engine',
    layer: 'playback',
    version: '1.0.0',
    description:
      'Coordinates Web Audio original playback, private local audio files with live frequency analysis, and isolated HTTPS preview streams.',
    enabled: true,
    priority: 100,
    authorizationNote: 'Keeps cross-origin previews isolated; never proxies restricted streams.',
  },

  setCallbacks(callbacks: PlaybackEngineCallbacks): void {
    synthEngine.setCallbacks(callbacks);
  },

  play(track: Track, startAtSec = 0): Promise<boolean> {
    return synthEngine.play(track, startAtSec);
  },

  pause(): void {
    synthEngine.pause();
  },

  stop(): void {
    synthEngine.stop();
  },

  seek(seconds: number): void {
    synthEngine.seek(seconds);
  },

  setVolume(volume: number, muted: boolean): void {
    synthEngine.setVolume(volume, muted);
  },

  getCurrentTime(): number {
    return synthEngine.getCurrentTime();
  },

  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    return synthEngine.getFrequencyData(target);
  },
};
