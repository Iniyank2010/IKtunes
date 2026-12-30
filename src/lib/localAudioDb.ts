import type { Track } from '../types/music';

interface StoredAudioRecord {
  id: string;
  title: string;
  artist: string;
  albumTitle: string;
  coverUrl?: string;
  linkedExternalId?: string;
  durationSec: number;
  year: number;
  blob: Blob;
  addedAt: number;
}

const DB_NAME = 'iktunes_device_library_v1';
const STORE_NAME = 'audio_files';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function toTrack(record: StoredAudioRecord): Track {
  const objectUrl = URL.createObjectURL(record.blob);
  return {
    id: record.id,
    title: record.title,
    artist: record.artist || 'My Device',
    albumId: 'local-files',
    albumTitle: record.albumTitle || 'Saved on Device',
    coverUrl: record.coverUrl || '',
    linkedExternalId: record.linkedExternalId,
    durationSec: record.durationSec || 180,
    year: record.year || new Date().getFullYear(),
    genre: 'Personal Audio',
    language: 'My Files',
    accentHex: '#60a5fa',
    trackNumber: 1,
    description: 'Full-length local audio saved privately on this device.',
    isLocal: true,
    localAudioUrl: objectUrl,
    synth: {
      style: 'ambient',
      bpm: 90,
      chords: [[60, 64, 67, 71]],
      melodyScale: [60, 62, 64, 67, 69],
      seed: 1,
      brightness: 1400,
      swing: 0,
      drumLevel: 0,
      arpLevel: 0,
    },
  };
}

export async function saveDeviceAudioFile(params: {
  id: string;
  title: string;
  artist?: string;
  albumTitle?: string;
  coverUrl?: string;
  linkedExternalId?: string;
  durationSec: number;
  blob: Blob;
}): Promise<Track> {
  const db = await openDb();
  const record: StoredAudioRecord = {
    id: params.id,
    title: params.title,
    artist: params.artist || 'My Device',
    albumTitle: params.albumTitle || 'Saved on Device',
    coverUrl: params.coverUrl,
    linkedExternalId: params.linkedExternalId,
    durationSec: params.durationSec,
    year: new Date().getFullYear(),
    blob: params.blob,
    addedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return toTrack(record);
}

export async function loadAllDeviceAudioTracks(): Promise<Track[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredAudioRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredAudioRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records.sort((a, b) => b.addedAt - a.addedAt).map(toTrack);
  } catch {
    return [];
  }
}

export async function deleteDeviceAudioTrack(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage error cleanly
  }
}
