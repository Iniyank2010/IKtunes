import type { Track } from '../types/music';
import type { AudioSourceCandidate, AudioSourceMatch } from './types';

export const MIN_MATCH_CONFIDENCE = 0.55;

export function normalizeMatchText(raw?: string): string {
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

function tokenOverlapScore(a: string, b: string): number {
  const normA = normalizeMatchText(a);
  const normB = normalizeMatchText(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;

  const setA = new Set(normA.split(' ').filter(Boolean));
  const setB = new Set(normB.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;

  let shared = 0;
  setA.forEach((tok) => {
    if (setB.has(tok)) shared += 1;
  });
  return shared / Math.max(setA.size, setB.size);
}

/**
 * Deterministic scoring engine matching an audio candidate to a catalogue track.
 * Weights: Title (45%), Artist/Singer (25%), Album/Movie (15%), Duration (15%).
 */
export function scoreRecordingMatch(
  track: Track,
  candidate: AudioSourceCandidate
): AudioSourceMatch {
  const reasons: string[] = [];

  const titleScore = tokenOverlapScore(track.title, candidate.title);
  if (titleScore >= 0.85) reasons.push('exact/near-exact title match');
  else if (titleScore >= 0.5) reasons.push('partial title match');

  const trackArtist = track.singer || track.artist || '';
  const artistScore = tokenOverlapScore(trackArtist, candidate.artist);
  if (artistScore >= 0.6) reasons.push('artist match');

  const trackAlbum = track.movie || track.albumTitle || '';
  const albumScore = candidate.albumTitle
    ? tokenOverlapScore(trackAlbum, candidate.albumTitle)
    : 0;
  if (albumScore >= 0.6) reasons.push('album/movie match');

  let durationScore = 0.5; // Neutral when full duration metadata is absent
  const targetFullDuration = track.fullDurationSec ?? (!track.isExternal ? track.durationSec : undefined);
  if (targetFullDuration && candidate.durationSec && candidate.isFullLength) {
    const diff = Math.abs(targetFullDuration - candidate.durationSec);
    if (diff <= 3) {
      durationScore = 1;
      reasons.push('duration matches within 3s');
    } else if (diff <= 10) {
      durationScore = 0.8;
      reasons.push('duration matches within 10s');
    } else if (diff <= 25) {
      durationScore = 0.45;
    } else {
      durationScore = 0.1;
    }
  } else if (!candidate.isFullLength && candidate.previewDurationSec) {
    durationScore = 0.6;
    reasons.push(`authorized ${candidate.previewDurationSec}s preview`);
  }

  const score = Number(
    (
      titleScore * 0.45 +
      artistScore * 0.25 +
      albumScore * 0.15 +
      durationScore * 0.15
    ).toFixed(3)
  );

  return { candidate, score, reasons };
}

export function rankAudioCandidates(
  track: Track,
  candidates: AudioSourceCandidate[],
  minScore = MIN_MATCH_CONFIDENCE
): AudioSourceMatch | null {
  if (candidates.length === 0) return null;
  const scored = candidates
    .map((candidate) => scoreRecordingMatch(track, candidate))
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  return best && best.score >= minScore ? best : null;
}
