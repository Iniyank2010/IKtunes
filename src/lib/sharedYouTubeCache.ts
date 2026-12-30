import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface SharedYouTubeCacheEntry {
  trackId: string;
  videoId: string;
  title: string;
  channelTitle: string;
  isOfficialChannel: boolean;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// In-memory negative + positive memo so a single session never re-reads the same Firestore doc
const sessionDocCache = new Map<string, SharedYouTubeCacheEntry | null>();

function toSafeCacheDocId(rawTrackId: string): string | null {
  const cleaned = rawTrackId.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 128);
  if (!cleaned || !VALID_DOC_ID_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Single-document read from the shared Firestore YouTube cache.
 * Zero YouTube API quota cost — shared across all users and devices.
 */
export async function getSharedYouTubeCache(
  rawTrackId: string
): Promise<SharedYouTubeCacheEntry | null> {
  const docId = toSafeCacheDocId(rawTrackId);
  if (!docId) return null;

  if (sessionDocCache.has(docId)) {
    return sessionDocCache.get(docId) ?? null;
  }

  const path = `youtubeCache/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'youtubeCache', docId));
    if (!snap.exists()) {
      sessionDocCache.set(docId, null);
      return null;
    }
    const data = snap.data() as Record<string, unknown>;
    const videoId = typeof data.videoId === 'string' ? data.videoId.trim() : '';
    if (!VALID_VIDEO_ID_RE.test(videoId)) {
      sessionDocCache.set(docId, null);
      return null;
    }
    const entry: SharedYouTubeCacheEntry = {
      trackId: docId,
      videoId,
      title: typeof data.title === 'string' ? data.title.slice(0, 180) : 'Song',
      channelTitle: typeof data.channelTitle === 'string' ? data.channelTitle.slice(0, 120) : 'YouTube',
      isOfficialChannel: Boolean(data.isOfficialChannel),
    };
    sessionDocCache.set(docId, entry);
    return entry;
  } catch (err) {
    // Non-blocking: cache miss must never stop song playback
    if (err instanceof Error && err.message.includes('permission-denied')) {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // Swallow after structured log so playback falls through cleanly
      }
    }
    return null;
  }
}

/**
 * Save a verified official-channel YouTube mapping to Firestore so future listeners
 * reuse it instantly with 0 YouTube API quota cost.
 */
export async function saveSharedYouTubeCache(entry: {
  trackId: string;
  videoId: string;
  title: string;
  channelTitle: string;
  isOfficialChannel: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = toSafeCacheDocId(entry.trackId);
  const videoId = entry.videoId.trim();
  if (!docId || !VALID_VIDEO_ID_RE.test(videoId)) return;

  // Never overwrite a known official match in this session with a non-official one
  const cached = sessionDocCache.get(docId);
  if (cached && (cached.videoId === videoId || (cached.isOfficialChannel && !entry.isOfficialChannel))) {
    return;
  }

  const safeTitle = (entry.title.trim() || 'Song').slice(0, 180);
  const safeChannel = (entry.channelTitle.trim() || 'YouTube').slice(0, 120);
  const payload = {
    trackId: docId,
    videoId,
    title: safeTitle,
    channelTitle: safeChannel,
    isOfficialChannel: Boolean(entry.isOfficialChannel),
    savedBy: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'youtubeCache', docId), payload);
    sessionDocCache.set(docId, {
      trackId: docId,
      videoId,
      title: safeTitle,
      channelTitle: safeChannel,
      isOfficialChannel: Boolean(entry.isOfficialChannel),
    });
  } catch (err) {
    // Non-blocking: e.g. if an official entry already exists and rules protect it from overwrite
    if (err instanceof Error && !err.message.includes('permission-denied')) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `youtubeCache/${docId}`);
      } catch {
        // Swallow after structured log
      }
    }
  }
}
