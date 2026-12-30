import { useCallback, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PLAYLISTS } from '../data/catalog';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { Playlist, RecentPlayEntry, RepeatMode } from '../types/music';

const STORAGE_KEYS = {
  favourites: 'iktunes_favourites_v1',
  recent: 'iktunes_recent_v1',
  playlists: 'iktunes_playlists_v1',
  volume: 'iktunes_volume_v1',
  muted: 'iktunes_muted_v1',
  shuffle: 'iktunes_shuffle_v1',
  repeat: 'iktunes_repeat_v1',
};

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const HEX_REGEX = /^#[0-9a-fA-F]{6}$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || `id-${Date.now()}`;
}

function sanitizeHex(raw: string): string {
  return HEX_REGEX.test(raw) ? raw : '#3b82f6';
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or private mode fallback
  }
}

export function useLibraryState() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);
  const [, setProfileVersion] = useState(0);

  const [localFavouriteIds, setLocalFavouriteIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favourites, [])
  );
  const [localRecentPlays, setLocalRecentPlays] = useState<RecentPlayEntry[]>(() =>
    readStorage<RecentPlayEntry[]>(STORAGE_KEYS.recent, [])
  );
  const [localPlaylists, setLocalPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>(STORAGE_KEYS.playlists, DEFAULT_PLAYLISTS)
  );

  // Cloud-mirrored state when signed in
  const [cloudFavouriteIds, setCloudFavouriteIds] = useState<string[]>([]);
  const [cloudRecentPlays, setCloudRecentPlays] = useState<RecentPlayEntry[]>([]);
  const [cloudPlaylists, setCloudPlaylists] = useState<Playlist[]>([]);

  // Device audio preferences stay local
  const [volume, setVolumeState] = useState<number>(() =>
    readStorage<number>(STORAGE_KEYS.volume, 0.78)
  );
  const [muted, setMutedState] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.muted, false)
  );
  const [shuffle, setShuffleState] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.shuffle, false)
  );
  const [repeatMode, setRepeatModeState] = useState<RepeatMode>(() =>
    readStorage<RepeatMode>(STORAGE_KEYS.repeat, 'off')
  );

  // Verify user role against server using Firebase ID token (never trust client alone)
  const checkServerRole = useCallback(async (targetUser: User | null, forceRefresh = false) => {
    if (!targetUser) {
      setIsAdmin(false);
      return false;
    }
    try {
      const token = await targetUser.getIdToken(forceRefresh);
      const res = await fetch('/api/auth/role', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setIsAdmin(false);
        return false;
      }
      const data = (await res.json()) as { isAdmin?: boolean; emailVerified?: boolean };
      const admin = Boolean(data.isAdmin);
      setIsAdmin(admin);
      if (typeof data.emailVerified === 'boolean') {
        setEmailVerifiedFlag(data.emailVerified);
      }
      return admin;
    } catch {
      setIsAdmin(false);
      return false;
    }
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setEmailVerifiedFlag(Boolean(nextUser?.emailVerified));
      setAuthReady(true);
      if (!nextUser) {
        setCloudSynced(false);
        setIsAdmin(false);
        setCloudFavouriteIds([]);
        setCloudRecentPlays([]);
        setCloudPlaylists([]);
      } else {
        void checkServerRole(nextUser, false);
      }
    });
    return unsub;
  }, [checkServerRole]);

  // Upsert private minimal user profile document on sign-in
  const uid = user?.uid ?? null;
  const displayName = (user?.displayName || 'IKtunes Listener').slice(0, 80);

  useEffect(() => {
    if (!authReady || !uid) return;
    if (!auth.currentUser?.emailVerified) return;
    const profilePath = `users/${uid}`;
    void setDoc(
      doc(db, 'users', uid),
      {
        uid,
        displayName,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch((error) => {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    });
  }, [authReady, uid, displayName]);

  // Attach bounded real-time Firestore listeners ONLY when authenticated & email-verified
  useEffect(() => {
    if (!authReady || !uid || !emailVerifiedFlag) return;

    const playlistsPath = `users/${uid}/playlists`;
    const favsPath = `users/${uid}/favourites`;
    const recentPath = `users/${uid}/recent`;

    let readyPlaylists = false;
    let readyFavs = false;
    let readyRecent = false;
    const markReady = () => {
      if (readyPlaylists && readyFavs && readyRecent) {
        setCloudSynced(true);
      }
    };

    const unsubPlaylists = onSnapshot(
      query(
        collection(db, playlistsPath),
        where('ownerId', '==', uid),
        limit(50)
      ),
      (snap) => {
        const items: Playlist[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: typeof data.name === 'string' ? data.name : 'Untitled',
              description: typeof data.description === 'string' ? data.description : '',
              trackIds: Array.isArray(data.trackIds)
                ? data.trackIds.filter((x): x is string => typeof x === 'string')
                : [],
              accentHex: sanitizeHex(
                typeof data.accentHex === 'string' ? data.accentHex : '#3b82f6'
              ),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setCloudPlaylists(items);
        readyPlaylists = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, playlistsPath);
      }
    );

    const unsubFavs = onSnapshot(
      query(
        collection(db, favsPath),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const sorted = snap.docs
          .map((d) => ({
            trackId: d.id,
            addedAt: toMillis(d.data().addedAt),
          }))
          .sort((a, b) => b.addedAt - a.addedAt)
          .map((entry) => entry.trackId);
        setCloudFavouriteIds(sorted);
        readyFavs = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, favsPath);
      }
    );

    const unsubRecent = onSnapshot(
      query(
        collection(db, recentPath),
        where('ownerId', '==', uid),
        limit(30)
      ),
      (snap) => {
        const items: RecentPlayEntry[] = snap.docs
          .map((d) => ({
            trackId: d.id,
            playedAt: toMillis(d.data().playedAt),
          }))
          .sort((a, b) => b.playedAt - a.playedAt);
        setCloudRecentPlays(items);
        readyRecent = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, recentPath);
      }
    );

    return () => {
      unsubPlaylists();
      unsubFavs();
      unsubRecent();
    };
  }, [authReady, uid, emailVerifiedFlag]);

  // Persist local guest library & preferences
  useEffect(() => {
    writeStorage(STORAGE_KEYS.favourites, localFavouriteIds);
  }, [localFavouriteIds]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.recent, localRecentPlays);
  }, [localRecentPlays]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.playlists, localPlaylists);
  }, [localPlaylists]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.volume, volume);
  }, [volume]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.muted, muted);
  }, [muted]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.shuffle, shuffle);
  }, [shuffle]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.repeat, repeatMode);
  }, [repeatMode]);

  // Active collections switch transparently to cloud when signed in & verified
  const cloudActive = Boolean(uid && emailVerifiedFlag);
  const favouriteIds = cloudActive ? cloudFavouriteIds : localFavouriteIds;
  const recentPlays = cloudActive ? cloudRecentPlays : localRecentPlays;
  const playlists = cloudActive ? cloudPlaylists : localPlaylists;

  const mapFriendlyAuthError = (error: unknown, fallback: string): string => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    switch (code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return '';
      case 'auth/popup-blocked':
        return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
      case 'auth/unauthorized-domain':
        return 'This domain is not yet authorized for sign-in in Firebase Authentication settings.';
      case 'auth/account-exists-with-different-credential':
        return 'An account already exists with this email using a different sign-in method. Try Continue with Google.';
      case 'auth/operation-not-allowed':
        return 'EMAIL_PASSWORD_DISABLED';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for help.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Switch to Sign In instead.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email or password. Please try again.';
      case 'auth/missing-password':
        return 'Please enter your password.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/network-request-failed':
        return 'Network issue while contacting sign-in service. Check your connection.';
      default:
        return error instanceof Error ? error.message : fallback;
    }
  };

  const signInWithGoogle = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const desktopBridge =
        typeof window !== 'undefined' ? window.iktunesDesktopAuth : undefined;
      const cred =
        typeof desktopBridge?.startGoogleSignIn === 'function'
          ? await (async () => {
              const idToken = await desktopBridge.startGoogleSignIn();
              if (typeof idToken !== 'string' || idToken.trim().length === 0) {
                throw new Error('Desktop Google sign-in did not return a valid token.');
              }
              return signInWithCredential(
                auth,
                GoogleAuthProvider.credential(idToken.trim())
              );
            })()
          : await signInWithPopup(auth, googleProvider);
      await checkServerRole(cred.user, false);
      return { ok: true };
    } catch (error) {
      const msg = mapFriendlyAuthError(error, 'Unable to sign in with Google.');
      if (msg) setAuthError(msg);
      return { ok: false, error: msg || undefined };
    } finally {
      setAuthBusy(false);
    }
  }, [checkServerRole]);

  const signUpWithEmail = useCallback(
    async (
      name: string,
      email: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; needsVerification?: boolean }> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        const cleanedEmail = email.trim();
        const cleanedName = (name.trim() || 'IKtunes Listener').slice(0, 80);
        const cred = await createUserWithEmailAndPassword(auth, cleanedEmail, password);
        await updateProfile(cred.user, { displayName: cleanedName });
        try {
          await reload(cred.user);
        } catch {
          // Non-fatal
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if email verification rate-limits temporarily
        }
        // Never spread a Firebase User instance (spreading destroys prototype methods like getIdToken)
        const current = auth.currentUser ?? cred.user;
        setUser(current);
        setProfileVersion((v) => v + 1);
        setEmailVerifiedFlag(Boolean(current.emailVerified));
        await checkServerRole(current, true);
        return { ok: true, needsVerification: !current.emailVerified };
      } catch (error) {
        const msg = mapFriendlyAuthError(error, 'Could not create your account.');
        if (msg && msg !== 'EMAIL_PASSWORD_DISABLED') setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setAuthBusy(false);
      }
    },
    [checkServerRole]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        setEmailVerifiedFlag(Boolean(cred.user.emailVerified));
        await checkServerRole(cred.user, true);
        return { ok: true };
      } catch (error) {
        const msg = mapFriendlyAuthError(error, 'Unable to sign in.');
        if (msg && msg !== 'EMAIL_PASSWORD_DISABLED') setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setAuthBusy(false);
      }
    },
    [checkServerRole]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        return { ok: true };
      } catch (error) {
        const msg = mapFriendlyAuthError(error, 'Could not send password reset email.');
        return { ok: false, error: msg };
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!auth.currentUser) return { ok: false, error: 'Please sign in first.' };
    setAuthBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true };
    } catch (error) {
      const msg = mapFriendlyAuthError(error, 'Could not resend verification email.');
      return { ok: false, error: msg };
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshUserVerification = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthBusy(true);
    try {
      await reload(auth.currentUser);
      const refreshed = auth.currentUser;
      setUser(refreshed);
      setProfileVersion((v) => v + 1);
      const verified = Boolean(refreshed.emailVerified);
      setEmailVerifiedFlag(verified);
      await checkServerRole(refreshed, true);
      return verified;
    } catch {
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [checkServerRole]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signOut(auth);
      setIsAdmin(false);
      setEmailVerifiedFlag(false);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const getAuthToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  // Optional user-triggered one-click import from local library into cloud
  const importLocalToCloud = useCallback(async (): Promise<number> => {
    if (!uid || !auth.currentUser?.emailVerified) return 0;
    const batch = writeBatch(db);
    let count = 0;

    localPlaylists.slice(0, 10).forEach((pl) => {
      const id = sanitizeId(pl.id);
      if (cloudPlaylists.some((existing) => existing.id === id)) return;
      const safeName = (pl.name.trim() || 'Untitled Playlist').slice(0, 60);
      const safeDesc = pl.description.trim().slice(0, 180);
      const safeTracks = pl.trackIds
        .filter((tid) => ID_REGEX.test(tid) && tid.length <= 64)
        .slice(0, 100);
      batch.set(doc(db, 'users', uid, 'playlists', id), {
        ownerId: uid,
        name: safeName,
        description: safeDesc,
        accentHex: sanitizeHex(pl.accentHex),
        trackIds: safeTracks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count += 1;
    });

    localFavouriteIds.slice(0, 25).forEach((rawTrackId) => {
      const trackId = sanitizeId(rawTrackId);
      if (cloudFavouriteIds.includes(trackId)) return;
      batch.set(doc(db, 'users', uid, 'favourites', trackId), {
        ownerId: uid,
        trackId,
        addedAt: serverTimestamp(),
      });
      count += 1;
    });

    if (count === 0) return 0;
    try {
      await batch.commit();
      return count;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }, [uid, localPlaylists, localFavouriteIds, cloudPlaylists, cloudFavouriteIds]);

  const toggleFavourite = useCallback(
    (trackId: string): boolean => {
      const safeTrackId = sanitizeId(trackId);
      if (cloudActive && uid) {
        const exists = cloudFavouriteIds.includes(safeTrackId);
        const path = `users/${uid}/favourites/${safeTrackId}`;
        if (exists) {
          void deleteDoc(doc(db, 'users', uid, 'favourites', safeTrackId)).catch(
            (error) => handleFirestoreError(error, OperationType.DELETE, path)
          );
          return false;
        }
        void setDoc(doc(db, 'users', uid, 'favourites', safeTrackId), {
          ownerId: uid,
          trackId: safeTrackId,
          addedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.CREATE, path)
        );
        return true;
      }

      let added = false;
      setLocalFavouriteIds((prev) => {
        if (prev.includes(trackId)) {
          added = false;
          return prev.filter((id) => id !== trackId);
        }
        added = true;
        return [trackId, ...prev];
      });
      return added;
    },
    [cloudActive, uid, cloudFavouriteIds]
  );

  const recordRecentPlay = useCallback(
    (trackId: string) => {
      if (cloudActive && uid) {
        const safeTrackId = sanitizeId(trackId);
        const path = `users/${uid}/recent/${safeTrackId}`;
        void setDoc(doc(db, 'users', uid, 'recent', safeTrackId), {
          ownerId: uid,
          trackId: safeTrackId,
          playedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.WRITE, path)
        );
        return;
      }

      setLocalRecentPlays((prev) => {
        const filtered = prev.filter((item) => item.trackId !== trackId);
        return [{ trackId, playedAt: Date.now() }, ...filtered].slice(0, 30);
      });
    },
    [cloudActive, uid]
  );

  const clearRecentPlays = useCallback(() => {
    if (cloudActive && uid) {
      const batch = writeBatch(db);
      cloudRecentPlays.forEach((entry) => {
        batch.delete(doc(db, 'users', uid, 'recent', sanitizeId(entry.trackId)));
      });
      void batch.commit().catch((error) =>
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/recent`)
      );
      return;
    }
    setLocalRecentPlays([]);
  }, [cloudActive, uid, cloudRecentPlays]);

  const createPlaylist = useCallback(
    (name: string, description: string, accentHex: string): Playlist => {
      const now = Date.now();
      const id = `pl-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const safeName = (name.trim() || 'Untitled Playlist').slice(0, 60);
      const safeDesc = description.trim().slice(0, 180);
      const safeHex = sanitizeHex(accentHex);

      const created: Playlist = {
        id,
        name: safeName,
        description: safeDesc,
        trackIds: [],
        accentHex: safeHex,
        createdAt: now,
        updatedAt: now,
      };

      if (cloudActive && uid) {
        const path = `users/${uid}/playlists/${id}`;
        void setDoc(doc(db, 'users', uid, 'playlists', id), {
          ownerId: uid,
          name: safeName,
          description: safeDesc,
          accentHex: safeHex,
          trackIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.CREATE, path)
        );
        return created;
      }

      setLocalPlaylists((prev) => [created, ...prev]);
      return created;
    },
    [cloudActive, uid]
  );

  const createPlaylistWithTracks = useCallback(
    (
      name: string,
      description: string,
      accentHex: string,
      trackIds: string[]
    ): Playlist => {
      const now = Date.now();
      const id = `pl-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const safeName = (name.trim() || 'Untitled Playlist').slice(0, 60);
      const safeDesc = description.trim().slice(0, 180);
      const safeHex = sanitizeHex(accentHex);
      const uniqueSafeTracks = Array.from(
        new Set(
          trackIds
            .map((tid) => tid.trim())
            .filter((tid) => ID_REGEX.test(tid) && tid.length <= 64)
        )
      ).slice(0, 100);

      const created: Playlist = {
        id,
        name: safeName,
        description: safeDesc,
        trackIds: uniqueSafeTracks,
        accentHex: safeHex,
        createdAt: now,
        updatedAt: now,
      };

      if (cloudActive && uid) {
        const path = `users/${uid}/playlists/${id}`;
        void setDoc(doc(db, 'users', uid, 'playlists', id), {
          ownerId: uid,
          name: safeName,
          description: safeDesc,
          accentHex: safeHex,
          trackIds: uniqueSafeTracks,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.CREATE, path)
        );
        return created;
      }

      setLocalPlaylists((prev) => [created, ...prev]);
      return created;
    },
    [cloudActive, uid]
  );

  const updatePlaylist = useCallback(
    (
      id: string,
      patch: { name?: string; description?: string; accentHex?: string }
    ) => {
      if (cloudActive && uid) {
        const existing = cloudPlaylists.find((p) => p.id === id);
        if (!existing) return;
        const safeName =
          patch.name !== undefined
            ? (patch.name.trim() || existing.name).slice(0, 60)
            : existing.name.slice(0, 60);
        const safeDesc =
          patch.description !== undefined
            ? patch.description.trim().slice(0, 180)
            : existing.description.slice(0, 180);
        const safeHex = sanitizeHex(patch.accentHex ?? existing.accentHex);
        const path = `users/${uid}/playlists/${id}`;
        void updateDoc(doc(db, 'users', uid, 'playlists', id), {
          name: safeName,
          description: safeDesc,
          accentHex: safeHex,
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.UPDATE, path)
        );
        return;
      }

      setLocalPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === id
            ? {
                ...pl,
                name:
                  patch.name !== undefined
                    ? patch.name.trim() || pl.name
                    : pl.name,
                description:
                  patch.description !== undefined
                    ? patch.description.trim()
                    : pl.description,
                accentHex: patch.accentHex ?? pl.accentHex,
                updatedAt: Date.now(),
              }
            : pl
        )
      );
    },
    [cloudActive, uid, cloudPlaylists]
  );

  const deletePlaylist = useCallback(
    (id: string) => {
      if (cloudActive && uid) {
        const path = `users/${uid}/playlists/${id}`;
        void deleteDoc(doc(db, 'users', uid, 'playlists', id)).catch((error) =>
          handleFirestoreError(error, OperationType.DELETE, path)
        );
        return;
      }
      setLocalPlaylists((prev) => prev.filter((pl) => pl.id !== id));
    },
    [cloudActive, uid]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string): boolean => {
      const safeTrackId = sanitizeId(trackId);
      if (cloudActive && uid) {
        const pl = cloudPlaylists.find((p) => p.id === playlistId);
        if (!pl || pl.trackIds.includes(safeTrackId) || pl.trackIds.length >= 100) {
          return false;
        }
        const path = `users/${uid}/playlists/${playlistId}`;
        void updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
          trackIds: arrayUnion(safeTrackId),
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.UPDATE, path)
        );
        return true;
      }

      let didAdd = false;
      setLocalPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.trackIds.includes(trackId)) return pl;
          didAdd = true;
          return {
            ...pl,
            trackIds: [...pl.trackIds, trackId],
            updatedAt: Date.now(),
          };
        })
      );
      return didAdd;
    },
    [cloudActive, uid, cloudPlaylists]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      if (cloudActive && uid) {
        const pl = cloudPlaylists.find((p) => p.id === playlistId);
        if (!pl) return;
        const path = `users/${uid}/playlists/${playlistId}`;
        void updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
          trackIds: pl.trackIds.filter((id) => id !== trackId),
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.UPDATE, path)
        );
        return;
      }

      setLocalPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((id) => id !== trackId),
                updatedAt: Date.now(),
              }
            : pl
        )
      );
    },
    [cloudActive, uid, cloudPlaylists]
  );

  const reorderPlaylistTrack = useCallback(
    (playlistId: string, trackId: string, direction: 'up' | 'down') => {
      const reorder = (ids: string[]): string[] | null => {
        const idx = ids.indexOf(trackId);
        if (idx === -1) return null;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= ids.length) return null;
        const next = [...ids];
        [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
        return next;
      };

      if (cloudActive && uid) {
        const pl = cloudPlaylists.find((p) => p.id === playlistId);
        if (!pl) return;
        const nextIds = reorder(pl.trackIds);
        if (!nextIds) return;
        const path = `users/${uid}/playlists/${playlistId}`;
        void updateDoc(doc(db, 'users', uid, 'playlists', playlistId), {
          trackIds: nextIds,
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          handleFirestoreError(error, OperationType.UPDATE, path)
        );
        return;
      }

      setLocalPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const nextIds = reorder(pl.trackIds);
          if (!nextIds) return pl;
          return {
            ...pl,
            trackIds: nextIds,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [cloudActive, uid, cloudPlaylists]
  );

  const setVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    setVolumeState(clamped);
    if (clamped > 0) setMutedState(false);
  }, []);

  const toggleMute = useCallback(() => {
    setMutedState((prev) => !prev);
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffleState((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatModeState((prev) =>
      prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'
    );
  }, []);

  const hasLocalToImport =
    Boolean(uid) &&
    cloudSynced &&
    (localPlaylists.some((lp) => !cloudPlaylists.some((cp) => cp.id === sanitizeId(lp.id))) ||
      localFavouriteIds.some((id) => !cloudFavouriteIds.includes(sanitizeId(id))));

  return {
    user,
    authReady,
    cloudSynced,
    authBusy,
    authError,
    isAdmin,
    emailVerified: emailVerifiedFlag,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshUserVerification,
    getAuthToken,
    signOutUser,
    hasLocalToImport,
    importLocalToCloud,
    favouriteIds,
    recentPlays,
    playlists,
    volume,
    muted,
    shuffle,
    repeatMode,
    toggleFavourite,
    recordRecentPlay,
    clearRecentPlays,
    createPlaylist,
    createPlaylistWithTracks,
    updatePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTrack,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  };
}
