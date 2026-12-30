import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  HardDrive,
  Info,
  Layers,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { fetchCatalogueBackendStatus } from '../lib/catalogueApi';
import { fetchYouTubeApiStatus } from '../lib/youtubeApi';
import {
  clearAllTempCache,
  getTempCacheUsageSummary,
  listTempCacheEntries,
  purgeExpiredTempCache,
  RETENTION_OPTIONS,
  saveCacheRetentionMs,
} from '../lib/tempCacheDb';
import type {
  PluginStatusSnapshot,
  StorageUsageSummary,
  TemporaryCacheEntry,
} from '../plugins/types';
import type { CatalogueBackendStatus } from '../types/music';

interface ExternalServicesModalProps {
  open: boolean;
  onClose: () => void;
  pluginSnapshot?: PluginStatusSnapshot;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExternalServicesModal: React.FC<ExternalServicesModalProps> = ({
  open,
  onClose,
  pluginSnapshot,
}) => {
  const [status, setStatus] = useState<CatalogueBackendStatus | null>(null);
  const [ytConfigured, setYtConfigured] = useState<boolean | null>(null);
  const [tab, setTab] = useState<'services' | 'plugins' | 'cache'>('services');
  const [cacheSummary, setCacheSummary] = useState<StorageUsageSummary | null>(null);
  const [cacheEntries, setCacheEntries] = useState<TemporaryCacheEntry[]>([]);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  const refreshCacheInfo = useCallback(async () => {
    const [summary, entries] = await Promise.all([
      getTempCacheUsageSummary(),
      listTempCacheEntries(),
    ]);
    setCacheSummary(summary);
    setCacheEntries(entries);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([
      fetchCatalogueBackendStatus(),
      fetchYouTubeApiStatus(),
    ]).then(([cat, yt]) => {
      if (!active) return;
      setStatus(cat);
      setYtConfigured(yt.configured);
    });
    void refreshCacheInfo();
    return () => {
      active = false;
    };
  }, [open, refreshCacheInfo]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="External Music Service Integrations"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto ik-scroll rounded-2xl border border-white/[0.1] bg-[#100a1d] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Music Service Integrations
            </h2>
            <p className="mt-1 text-xs text-white/55">
              IKtunes only uses authorized APIs and official listening links. It never
              downloads, extracts, or proxies copyrighted audio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/55 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 inline-flex flex-wrap items-center gap-1 rounded-xl bg-white/[0.05] p-1">
          <button
            type="button"
            onClick={() => setTab('services')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === 'services'
                ? 'bg-violet-500 text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Services
          </button>
          {pluginSnapshot && (
            <button
              type="button"
              onClick={() => setTab('plugins')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === 'plugins'
                  ? 'bg-violet-500 text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Plugin Architecture
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('cache');
              void refreshCacheInfo();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === 'cache'
                ? 'bg-violet-500 text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            Temporary Cache
          </button>
        </div>

        {tab === 'cache' ? (
          <div className="mt-5 space-y-4">
            <p className="text-xs text-white/58 leading-relaxed">
              Temporary storage accepts audio <strong>only</strong> when the connected provider
              explicitly authorizes caching. Spotify and Apple Music streams are always excluded.
            </p>

            {/* Usage summary */}
            <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/70 font-medium">Storage Used</span>
                <span className="tabular-nums text-white font-semibold">
                  {cacheSummary
                    ? `${formatBytes(cacheSummary.totalBytes)} / ${formatBytes(cacheSummary.maxBytes)}`
                    : 'Loading...'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-violet-500 transition-all"
                  style={{
                    width: `${
                      cacheSummary && cacheSummary.maxBytes > 0
                        ? Math.min(100, (cacheSummary.totalBytes / cacheSummary.maxBytes) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-white/48 tabular-nums">
                {cacheEntries.length}{' '}
                {cacheEntries.length === 1 ? 'cached item' : 'cached items'} · Automatic cleanup
                runs when entries expire
              </p>
            </div>

            {/* Retention period */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-white/75">Retention Period</p>
              <div className="flex flex-wrap gap-1.5">
                {RETENTION_OPTIONS.map((opt) => {
                  const selected = cacheSummary?.retentionMs === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => {
                        saveCacheRetentionMs(opt.ms);
                        setCacheNotice(`Retention updated to ${opt.label}`);
                        void refreshCacheInfo();
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'bg-violet-500 text-white'
                          : 'border border-white/[0.1] bg-white/[0.04] text-white/65 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void purgeExpiredTempCache().then((removed) => {
                    setCacheNotice(
                      removed > 0
                        ? `Removed ${removed} expired ${removed === 1 ? 'item' : 'items'}`
                        : 'No expired items found'
                    );
                    void refreshCacheInfo();
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-white/85 hover:bg-white/[0.11]"
              >
                Purge Expired
              </button>
              <button
                type="button"
                onClick={() => {
                  void clearAllTempCache().then(() => {
                    setCacheNotice('Temporary cache cleared');
                    void refreshCacheInfo();
                  });
                }}
                disabled={cacheEntries.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-400/25 bg-red-500/[0.08] px-4 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/[0.16] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Cache
              </button>
            </div>

            {cacheNotice && (
              <p className="text-xs text-violet-200/90">{cacheNotice}</p>
            )}

            {/* Entries list */}
            {cacheEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] p-4 text-center text-xs text-white/48">
                No temporary audio files cached yet. Authorized files downloaded from
                cache-permitted providers will appear here until they expire.
              </div>
            ) : (
              <div className="space-y-1.5">
                {cacheEntries.map((entry) => (
                  <div
                    key={entry.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{entry.trackId}</p>
                      <p className="text-[11px] text-white/48 tabular-nums">
                        {entry.providerId} · {formatBytes(entry.sizeBytes)} · expires{' '}
                        {new Date(entry.expiresAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'plugins' && pluginSnapshot ? (
          <div className="mt-5 space-y-5">
            <p className="text-xs text-white/55 leading-relaxed">
              Independent 4-layer architecture separating metadata catalogues, authorized audio
              providers, playback engine, and policy-guarded temporary storage.
            </p>

            {/* Layer A */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300/90">
                A · Catalogue Providers
              </h3>
              {pluginSnapshot.catalogueProviders.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{p.name}</p>
                    <span className="text-[11px] text-white/45 tabular-nums">
                      Priority {p.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-white/58 leading-relaxed">
                    {p.description}
                  </p>
                </div>
              ))}
            </div>

            {/* Layer B */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300/90">
                B · Authorized Audio Providers
              </h3>
              {pluginSnapshot.audioProviders.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{p.name}</p>
                    <span className="text-[11px] text-white/45 tabular-nums">
                      Priority {p.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-white/58 leading-relaxed">
                    {p.description}
                  </p>
                  <p className="mt-1.5 text-[11px] text-white/46">
                    {p.capabilities.supportsFullLength ? 'Full-length' : '30s preview only'}
                    <span aria-hidden="true"> · </span>
                    {p.capabilities.allowsTemporaryCache ? 'Cache permitted' : 'No temp caching'}
                    <span aria-hidden="true"> · </span>
                    {p.capabilities.supportsVisualizerAnalysis ? 'Live visualizer' : 'Isolated audio'}
                  </p>
                </div>
              ))}
            </div>

            {/* Layer C & D */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300/90">
                  C · Playback Engine
                </h3>
                <p className="mt-1 text-sm font-semibold text-white">
                  {pluginSnapshot.playbackEngine.name}
                </p>
                <p className="mt-1 text-xs text-white/55 leading-relaxed">
                  {pluginSnapshot.playbackEngine.description}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300/90">
                  D · Storage Manager
                </h3>
                <p className="mt-1 text-sm font-semibold text-white">
                  {pluginSnapshot.storageManager.name}
                </p>
                <p className="mt-1 text-xs text-white/55 leading-relaxed">
                  {pluginSnapshot.storageManager.description}
                </p>
              </div>
            </div>
          </div>
        ) : (
        <div className="mt-5 space-y-4">
          {/* Apple Music / iTunes Search API */}
          <div className="rounded-xl border border-violet-400/25 bg-violet-500/[0.08] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <CheckCircle2 className="h-4 w-4 text-violet-300 shrink-0" />
                <span>Apple Music / iTunes Search API</span>
              </div>
              <span className="text-xs font-medium text-violet-200">Active</span>
            </div>
            <p className="mt-1.5 text-xs text-white/65 leading-relaxed">
              Provides official Tamil and English song metadata, album artwork, Apple Music links,
              and authorized 30-second previews through the IKtunes backend proxy. No API key required.
            </p>
          </div>

          {/* Spotify Web API */}
          <div
            className={`rounded-xl border p-4 ${
              status?.spotifyConfigured
                ? 'border-emerald-400/25 bg-emerald-500/[0.08]'
                : 'border-white/[0.09] bg-white/[0.03]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                {status?.spotifyConfigured ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                ) : (
                  <Info className="h-4 w-4 text-amber-300/80 shrink-0" />
                )}
                <span>Spotify Web API</span>
              </div>
              <span
                className={`text-xs font-medium ${
                  status?.spotifyConfigured ? 'text-emerald-200' : 'text-white/55'
                }`}
              >
                {status === null
                  ? 'Checking...'
                  : status.spotifyConfigured
                    ? 'Active'
                    : 'oEmbed active · Key optional'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-white/60 leading-relaxed">
              {status?.spotifyConfigured
                ? 'Live Spotify metadata search and track, album, and playlist link syncing are active through the IKtunes backend proxy.'
                : 'Single Spotify track links sync via official oEmbed now. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in server Secrets to unlock full Spotify search and album/playlist tracklist sync.'}
            </p>
          </div>

          {/* YouTube Music & Data API v3 */}
          <div
            className={`rounded-xl border p-4 ${
              ytConfigured
                ? 'border-emerald-400/25 bg-emerald-500/[0.08]'
                : 'border-white/[0.09] bg-white/[0.03]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                {ytConfigured ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                ) : (
                  <Info className="h-4 w-4 text-white/60 shrink-0" />
                )}
                <span>YouTube Music &amp; Link Sync</span>
              </div>
              <span
                className={`text-xs font-medium ${
                  ytConfigured ? 'text-emerald-200' : 'text-white/55'
                }`}
              >
                {ytConfigured === null
                  ? 'Checking...'
                  : ytConfigured
                    ? 'Active'
                    : 'Official links only'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-white/60 leading-relaxed">
              Prioritizes verified official music-label YouTube uploads inside the official
              embedded player, supports playlist sync and manual link attachment, and never
              extracts or proxies copyrighted audio.
            </p>
          </div>

          {/* Unavailable Regional Services */}
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white/80">
                <XCircle className="h-4 w-4 text-white/40 shrink-0" />
                <span>JioSaavn, Gaana &amp; Wynk</span>
              </div>
              <span className="text-xs text-white/40">Unavailable</span>
            </div>
            <p className="mt-1.5 text-xs text-white/48 leading-relaxed">
              These services do not offer an authorized public API for third-party web
              streaming integrations.
            </p>
          </div>
        </div>
        )}

        <div className="mt-5 pt-4 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
