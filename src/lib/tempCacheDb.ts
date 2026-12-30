import type { StorageUsageSummary, TemporaryCacheEntry } from '../plugins/types';

const DB_NAME = 'iktunes_temp_cache_v1';
const STORE_NAME = 'temp_audio_blobs';
const DB_VERSION = 1;
const SETTINGS_KEY = 'iktunes_temp_cache_settings_v1';

export const DEFAULT_RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours
export const DEFAULT_MAX_BYTES = 50 * 1024 * 1024; // 50 MB soft cap

export const RETENTION_OPTIONS: { label: string; ms: number }[] = [
  { label: '1 hour', ms: 60 * 60 * 1000 },
  { label: '24 hours', ms: 24 * 60 * 60 * 1000 },
  { label: '3 days', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
];

interface StoredTempRecord extends TemporaryCacheEntry {
  blob: Blob;
  title?: string;
}

interface CacheSettings {
  retentionMs: number;
  maxBytes: number;
}

export interface TempDownloadResult {
  stored: boolean;
  entry?: TemporaryCacheEntry;
  objectUrl?: string;
  reason?: string;
}

export function loadCacheSettings(): CacheSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { retentionMs: DEFAULT_RETENTION_MS, maxBytes: DEFAULT_MAX_BYTES };
    const parsed = JSON.parse(raw) as Partial<CacheSettings>;
    const validRetention =
      typeof parsed.retentionMs === 'number' && parsed.retentionMs >= 60_000
        ? Math.min(parsed.retentionMs, 30 * 24 * 60 * 60 * 1000)
        : DEFAULT_RETENTION_MS;
    const validMaxBytes =
      typeof parsed.maxBytes === 'number' && parsed.maxBytes >= 1024 * 1024
        ? Math.min(parsed.maxBytes, 250 * 1024 * 1024)
        : DEFAULT_MAX_BYTES;
    return { retentionMs: validRetention, maxBytes: validMaxBytes };
  } catch {
    return { retentionMs: DEFAULT_RETENTION_MS, maxBytes: DEFAULT_MAX_BYTES };
  }
}

export function saveCacheRetentionMs(retentionMs: number): void {
  try {
    const current = loadCacheSettings();
    const clamped = Math.max(60_000, Math.min(retentionMs, 30 * 24 * 60 * 60 * 1000));
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ ...current, retentionMs: clamped })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.indexedDB);
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open temporary cache DB.'));
  });
}

function stripBlob(record: StoredTempRecord): TemporaryCacheEntry {
  return {
    key: record.key,
    trackId: record.trackId,
    providerId: record.providerId,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    allowsTemporaryCache: record.allowsTemporaryCache,
  };
}

function isAuthorizedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

/** In-memory fallback for environments where IndexedDB is unavailable/blocked */
const memoryFallback = new Map<string, StoredTempRecord>();

export async function purgeExpiredTempCache(): Promise<number> {
  const now = Date.now();
  let removed = 0;

  for (const [k, v] of memoryFallback.entries()) {
    if (v.expiresAt <= now) {
      memoryFallback.delete(k);
      removed += 1;
    }
  }

  if (!isIndexedDbAvailable()) return removed;

  try {
    const db = await openCacheDb();
    const records = await new Promise<StoredTempRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTempRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    const expiredKeys = records.filter((r) => r.expiresAt <= now).map((r) => r.key);
    if (expiredKeys.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        expiredKeys.forEach((k) => store.delete(k));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      removed += expiredKeys.length;
    }
    db.close();
  } catch {
    // Ignore cleanup errors gracefully
  }

  return removed;
}

export async function getTempCacheEntry(key: string): Promise<TemporaryCacheEntry | null> {
  await purgeExpiredTempCache();
  if (!isIndexedDbAvailable()) {
    const hit = memoryFallback.get(key);
    return hit ? stripBlob(hit) : null;
  }

  try {
    const db = await openCacheDb();
    const record = await new Promise<StoredTempRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as StoredTempRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record || record.expiresAt <= Date.now()) return null;
    return stripBlob(record);
  } catch {
    const hit = memoryFallback.get(key);
    return hit ? stripBlob(hit) : null;
  }
}

export async function getCachedAudioObjectUrl(key: string): Promise<string | null> {
  await purgeExpiredTempCache();
  if (!isIndexedDbAvailable()) {
    const hit = memoryFallback.get(key);
    return hit ? URL.createObjectURL(hit.blob) : null;
  }

  try {
    const db = await openCacheDb();
    const record = await new Promise<StoredTempRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as StoredTempRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record || record.expiresAt <= Date.now()) return null;
    return URL.createObjectURL(record.blob);
  } catch {
    return null;
  }
}

export async function listTempCacheEntries(): Promise<TemporaryCacheEntry[]> {
  await purgeExpiredTempCache();
  if (!isIndexedDbAvailable()) {
    return Array.from(memoryFallback.values()).map(stripBlob);
  }

  try {
    const db = await openCacheDb();
    const records = await new Promise<StoredTempRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTempRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(stripBlob);
  } catch {
    return Array.from(memoryFallback.values()).map(stripBlob);
  }
}

export async function getTempCacheUsageSummary(): Promise<StorageUsageSummary> {
  const settings = loadCacheSettings();
  const entries = await listTempCacheEntries();
  const totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0);
  return {
    entryCount: entries.length,
    totalBytes,
    maxBytes: settings.maxBytes,
    retentionMs: settings.retentionMs,
  };
}

export async function removeTempCacheEntry(key: string): Promise<void> {
  memoryFallback.delete(key);
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore deletion errors
  }
}

export async function clearAllTempCache(): Promise<void> {
  memoryFallback.clear();
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore clear errors
  }
}

export async function putTempCacheEntry(
  entry: TemporaryCacheEntry,
  blob: Blob
): Promise<{ stored: boolean; reason?: string }> {
  // Hard policy gate: never cache restricted/copyrighted provider streams
  if (!entry.allowsTemporaryCache) {
    return {
      stored: false,
      reason: 'Provider does not permit temporary caching or downloading of this audio.',
    };
  }

  const settings = loadCacheSettings();
  if (blob.size > settings.maxBytes) {
    return {
      stored: false,
      reason: 'Audio file exceeds the configured temporary cache size limit.',
    };
  }

  await purgeExpiredTempCache();

  const record: StoredTempRecord = {
    ...entry,
    sizeBytes: blob.size,
    expiresAt: entry.expiresAt > 0 ? entry.expiresAt : Date.now() + settings.retentionMs,
    blob,
  };

  if (!isIndexedDbAvailable()) {
    memoryFallback.set(record.key, record);
    return { stored: true };
  }

  try {
    const db = await openCacheDb();

    // Evict oldest temporary entries until the new blob fits cleanly within maxBytes
    const existing = await new Promise<StoredTempRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTempRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    const sortedOldest = existing
      .filter((r) => r.key !== record.key)
      .sort((a, b) => a.createdAt - b.createdAt);
    let currentBytes = sortedOldest.reduce((acc, item) => acc + item.sizeBytes, 0);
    const toEvict: string[] = [];

    for (const item of sortedOldest) {
      if (currentBytes + record.sizeBytes <= settings.maxBytes) break;
      toEvict.push(item.key);
      currentBytes -= item.sizeBytes;
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      toEvict.forEach((k) => store.delete(k));
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();
    return { stored: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22);
    if (isQuota) {
      return {
        stored: false,
        reason: 'Browser storage is full. Clear old cached items or free device space.',
      };
    }
    return {
      stored: false,
      reason: 'Could not save audio to temporary storage on this device.',
    };
  }
}

/**
 * Safely download and temporarily cache audio ONLY when explicitly permitted by the provider.
 * Handles interrupted/aborted downloads without committing partial/corrupt files.
 */
export async function downloadAuthorizedTempAudio(params: {
  trackId: string;
  providerId: string;
  url: string;
  allowsTemporaryCache: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<TempDownloadResult> {
  if (!params.allowsTemporaryCache) {
    return {
      stored: false,
      reason: 'Caching blocked: this provider does not authorize temporary downloads.',
    };
  }

  if (!isAuthorizedUrl(params.url)) {
    return {
      stored: false,
      reason: 'Invalid or non-HTTPS audio URL rejected.',
    };
  }

  try {
    const res = await fetch(params.url, {
      method: 'GET',
      signal: params.signal,
    });

    if (!res.ok) {
      return {
        stored: false,
        reason: `Download failed with status ${res.status}.`,
      };
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    if (
      contentType &&
      !contentType.startsWith('audio/') &&
      !contentType.startsWith('application/octet-stream')
    ) {
      return {
        stored: false,
        reason: 'Server did not return a valid audio stream.',
      };
    }

    const totalHeader = Number(res.headers.get('content-length') || '0');
    const chunks: BlobPart[] = [];
    let received = 0;

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (totalHeader > 0 && params.onProgress) {
            params.onProgress(Math.min(99, Math.round((received / totalHeader) * 100)));
          }
        }
      }
    } else {
      const blob = await res.blob();
      chunks.push(blob);
      received = blob.size;
    }

    if (params.signal?.aborted) {
      return {
        stored: false,
        reason: 'Download was interrupted and discarded safely.',
      };
    }

    const mimeType = contentType.startsWith('audio/') ? contentType : 'audio/mpeg';
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size === 0) {
      return {
        stored: false,
        reason: 'Downloaded audio file was empty and discarded.',
      };
    }

    const settings = loadCacheSettings();
    const now = Date.now();
    const key = `${params.providerId}:${params.trackId}`;
    const entry: TemporaryCacheEntry = {
      key,
      trackId: params.trackId,
      providerId: params.providerId,
      mimeType,
      sizeBytes: blob.size,
      createdAt: now,
      expiresAt: now + settings.retentionMs,
      allowsTemporaryCache: true,
    };

    const result = await putTempCacheEntry(entry, blob);
    if (!result.stored) {
      return { stored: false, reason: result.reason };
    }

    params.onProgress?.(100);
    return {
      stored: true,
      entry,
      objectUrl: URL.createObjectURL(blob),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        stored: false,
        reason: 'Download cancelled cleanly; partial file discarded.',
      };
    }
    return {
      stored: false,
      reason: 'Network error interrupted the authorized audio download.',
    };
  }
}
