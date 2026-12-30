import {
  clearAllTempCache,
  getTempCacheEntry,
  getTempCacheUsageSummary,
  listTempCacheEntries,
  purgeExpiredTempCache,
  putTempCacheEntry,
  removeTempCacheEntry,
} from '../lib/tempCacheDb';
import type {
  StorageUsageSummary,
  TemporaryCacheEntry,
  TemporaryStorageManager,
} from './types';

/**
 * Layer D: Persistent IndexedDB temporary audio cache manager.
 * Strictly enforces provider caching permissions (`allowsTemporaryCache`),
 * retention-period expiration, soft size-cap eviction, and safe error handling.
 */
class IndexedDbPolicyGuardedStorageManager implements TemporaryStorageManager {
  public readonly descriptor = {
    id: 'indexeddb-temp-storage',
    name: 'Policy-Guarded Temporary Cache',
    layer: 'storage' as const,
    version: '1.0.0',
    description:
      'Persistent IndexedDB cache with automatic retention expiry and quota protection. Stores audio ONLY when explicitly permitted by the provider.',
    enabled: true,
    priority: 100,
    authorizationNote:
      'Strictly rejects Spotify, Apple Music, and any source where allowsTemporaryCache is false.',
  };

  getEntry(key: string): Promise<TemporaryCacheEntry | null> {
    return getTempCacheEntry(key);
  }

  putEntry(
    entry: TemporaryCacheEntry,
    blob: Blob
  ): Promise<{ stored: boolean; reason?: string }> {
    return putTempCacheEntry(entry, blob);
  }

  removeEntry(key: string): Promise<void> {
    return removeTempCacheEntry(key);
  }

  purgeExpired(): Promise<number> {
    return purgeExpiredTempCache();
  }

  listEntries(): Promise<TemporaryCacheEntry[]> {
    return listTempCacheEntries();
  }

  getUsageSummary(): Promise<StorageUsageSummary> {
    return getTempCacheUsageSummary();
  }

  clearAll(): Promise<void> {
    return clearAllTempCache();
  }
}

export const temporaryStorageManager: TemporaryStorageManager =
  new IndexedDbPolicyGuardedStorageManager();
