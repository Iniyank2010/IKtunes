import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Gauge,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';

interface AdminUsagePayload {
  adminEmail: string;
  youtubeApiConfigured: boolean;
  spotifyConfigured: boolean;
  quota: {
    timezone: string;
    todayDate: string;
    dailyLimit: number;
    usedToday: number;
    remainingToday: number;
    percentUsed: number;
    savedTodayByCache: number;
    cacheHitsToday: number;
    apiCallsToday: number;
    errorCountToday: number;
    cacheHitRatePct: number;
    nextResetIso: string;
    breakdownByEndpoint: Array<{
      endpoint: string;
      unitCost: number;
      calls: number;
      units: number;
    }>;
    history7Days: Array<{
      date: string;
      unitsUsed: number;
      unitsSavedByCache: number;
      apiCalls: number;
      cacheHits: number;
    }>;
    lifetime: {
      unitsUsed: number;
      unitsSaved: number;
      cacheHits: number;
    };
    recentCalls: Array<{
      ts: number;
      endpoint: string;
      cost: number;
      savedUnits: number;
      cached: boolean;
      label: string;
      status: 'ok' | 'error' | 'quota';
    }>;
  };
  catalogs: {
    tamilOfficial?: { totalPlayable: number; totalScanned: number; fetchedAt: number | null };
  };
}

interface AdminDashboardViewProps {
  isAdmin: boolean;
  getAuthToken: (forceRefresh?: boolean) => Promise<string | null>;
  onOpenAuth: () => void;
}

function formatResetCountdown(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Resetting soon';
  const totalMin = Math.floor(diffMs / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${m}m (Midnight PT)`;
}

function formatTimeShort(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '--:--';
  }
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  isAdmin,
  getAuthToken,
  onOpenAuth,
}) => {
  const [data, setData] = useState<AdminUsagePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = useCallback(async (forceToken = false) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken(forceToken);
      if (!token) {
        setError('Please sign in with your verified admin account to view API credit usage.');
        setData(null);
        return;
      }
      const res = await fetch('/api/admin/youtube-usage', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Admin access is required to view API credit usage.');
        setData(null);
        return;
      }
      const payload = (await res.json()) as AdminUsagePayload;
      setData(payload);
    } catch {
      setError('Could not load API usage metrics right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [getAuthToken]);

  useEffect(() => {
    if (isAdmin) {
      void fetchUsage(false);
    }
  }, [isAdmin, fetchUsage]);

  if (!isAdmin) {
    return (
      <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-12 pb-16 max-w-xl mx-auto text-center space-y-4">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/25 bg-blue-500/12 text-sky-300">
          <ShieldCheck className="h-8 w-8" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">
          Admin Access Required
        </h1>
        <p className="text-sm text-white/55 leading-relaxed">
          API credit and quota usage metrics are strictly restricted to the verified IKtunes administrator account.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
        >
          Sign in as Admin
        </button>
      </div>
    );
  }

  const quota = data?.quota;
  const pct = quota?.percentUsed ?? 0;
  const gaugeColor =
    pct >= 85
      ? 'from-rose-500 to-amber-400'
      : pct >= 60
        ? 'from-amber-400 to-sky-400'
        : 'from-blue-500 to-cyan-300';

  const maxDayVal = Math.max(
    100,
    ...(quota?.history7Days.map((d) => Math.max(d.unitsUsed, d.unitsSavedByCache)) ?? [100])
  );

  const totalCatalogSongs = data?.catalogs.tamilOfficial?.totalPlayable ?? 0;

  return (
    <div className="ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-16 max-w-[1200px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Admin Console · Verified Session</span>
          </div>
          <h1 className="font-display mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            API Credit Usage
          </h1>
          <p className="mt-1 text-sm text-white/52">
            Live YouTube Data API v3 daily quota tracking, smart cache savings, and verified Tamil catalog totals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchUsage(true)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/15 px-4 py-2 text-xs font-semibold text-sky-100 hover:bg-blue-500/25 transition-colors disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing…' : 'Refresh Metrics'}</span>
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-400/30 bg-red-500/12 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-white/55">
          <Loader2 className="h-8 w-8 animate-spin text-sky-300" />
          <p className="text-sm">Loading real-time quota metrics…</p>
        </div>
      ) : data && quota ? (
        <>
          {/* Top KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-blue-400/20 bg-gradient-to-br from-[#0e2249]/90 to-[#060f22]/90 p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-white/55">
                <span>Credits Used Today</span>
                <Gauge className="h-4 w-4 text-sky-300" />
              </div>
              <p className="font-display text-3xl font-bold tabular-nums text-white">
                {quota.usedToday.toLocaleString()}
                <span className="text-sm font-medium text-white/40 ml-1">
                  / {quota.dailyLimit.toLocaleString()}
                </span>
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.1]">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${gaugeColor} transition-all duration-500`}
                  style={{ width: `${Math.max(quota.usedToday > 0 ? 2 : 0, pct)}%` }}
                />
              </div>
              <p className="text-[11px] text-white/48 tabular-nums">
                {pct}% used · Resets in {formatResetCountdown(quota.nextResetIso)}
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-white/55">
                <span>Credits Remaining</span>
                <Zap className="h-4 w-4 text-emerald-300" />
              </div>
              <p className="font-display text-3xl font-bold tabular-nums text-emerald-200">
                {quota.remainingToday.toLocaleString()}
              </p>
              <p className="text-[11px] text-white/45">
                ~{Math.floor(quota.remainingToday / 101)} live searches left today
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-white/55">
                <span>Saved by Smart Cache</span>
                <Sparkles className="h-4 w-4 text-sky-300" />
              </div>
              <p className="font-display text-3xl font-bold tabular-nums text-sky-200">
                {quota.savedTodayByCache.toLocaleString()}
              </p>
              <p className="text-[11px] text-white/45 tabular-nums">
                {quota.cacheHitsToday} hits today · {quota.cacheHitRatePct}% hit rate
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-white/55">
                <span>Zero-Quota Songs</span>
                <Database className="h-4 w-4 text-blue-300" />
              </div>
              <p className="font-display text-3xl font-bold tabular-nums text-white">
                {totalCatalogSongs.toLocaleString()}
              </p>
              <p className="text-[11px] text-white/45 tabular-nums">
                {(data.catalogs.tamilOfficial?.totalPlayable ?? 0).toLocaleString()} verified official Tamil songs
              </p>
            </div>
          </div>

          {/* 7-Day Trend + Endpoint Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    7-Day Credit Trend
                  </h2>
                  <p className="text-[11px] text-white/45">
                    Daily units consumed vs units avoided via disk cache ({quota.timezone})
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-white/55">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
                    Used
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-cyan-300/80" />
                    Saved
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
                {quota.history7Days.map((day) => {
                  const usedH = Math.round((day.unitsUsed / maxDayVal) * 100);
                  const savedH = Math.round((day.unitsSavedByCache / maxDayVal) * 100);
                  const label = day.date.slice(5);
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                      <div className="flex items-end justify-center gap-1 w-full h-32">
                        <div
                          title={`${day.date}: ${day.unitsUsed} units used`}
                          className="w-3 sm:w-4 rounded-t-md bg-gradient-to-t from-blue-600 to-blue-400 transition-all duration-300"
                          style={{ height: `${Math.max(day.unitsUsed > 0 ? 6 : 2, usedH)}%` }}
                        />
                        <div
                          title={`${day.date}: ${day.unitsSavedByCache} units saved`}
                          className="w-3 sm:w-4 rounded-t-md bg-gradient-to-t from-cyan-500/70 to-cyan-200/90 transition-all duration-300"
                          style={{
                            height: `${Math.max(day.unitsSavedByCache > 0 ? 6 : 2, savedH)}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-white/45 tabular-nums">{label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Breakdown by Endpoint
                </h2>
                <p className="text-[11px] text-white/45">
                  Official YouTube Data API v3 unit cost per request
                </p>
              </div>
              <div className="space-y-3">
                {quota.breakdownByEndpoint.map((ep) => {
                  const share =
                    quota.usedToday > 0 ? Math.round((ep.units / quota.usedToday) * 100) : 0;
                  return (
                    <div
                      key={ep.endpoint}
                      className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{ep.endpoint}</span>
                        <span className="tabular-nums text-white/55">
                          {ep.unitCost} unit{ep.unitCost === 1 ? '' : 's'}/call
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-blue-400 transition-all duration-300"
                          style={{ width: `${Math.max(ep.units > 0 ? 4 : 0, share)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-white/48 tabular-nums">
                        <span>{ep.calls} live calls</span>
                        <span className="text-sky-200">{ep.units.toLocaleString()} units</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-white/45 tabular-nums">
                <span>Lifetime saved by cache</span>
                <span className="text-cyan-200 font-semibold">
                  {quota.lifetime.unitsSaved.toLocaleString()} units ({quota.lifetime.cacheHits} hits)
                </span>
              </div>
            </section>
          </div>

          {/* Recent API Activity */}
          <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-sky-300" />
                <h2 className="font-display text-base font-semibold text-white">
                  Recent Activity
                </h2>
              </div>
              <span className="text-[11px] text-white/45">
                {data.youtubeApiConfigured ? 'Live API Key Active' : 'No YouTube Key'} ·{' '}
                {data.spotifyConfigured ? 'Spotify Connected' : 'Spotify Optional'}
              </span>
            </div>

            {quota.recentCalls.length === 0 ? (
              <div className="p-8 text-center text-xs text-white/45">
                No YouTube API calls recorded yet today. All Tamil browsing, search, and playback run at 0 YouTube API credit cost from verified cached catalogs.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[11px] text-white/40 uppercase tracking-wider">
                      <th className="px-5 py-2.5 font-medium">Time</th>
                      <th className="px-4 py-2.5 font-medium">Endpoint</th>
                      <th className="px-4 py-2.5 font-medium">Query / Item</th>
                      <th className="px-4 py-2.5 font-medium">Source</th>
                      <th className="px-5 py-2.5 font-medium text-right">Credits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {quota.recentCalls.map((call, idx) => (
                      <tr key={`${call.ts}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-2.5 tabular-nums text-white/48 whitespace-nowrap">
                          {formatTimeShort(call.ts)}
                        </td>
                        <td className="px-4 py-2.5 text-white/85 whitespace-nowrap">
                          {call.endpoint}
                        </td>
                        <td className="px-4 py-2.5 text-white/65 max-w-[260px] truncate">
                          {call.label}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {call.cached ? (
                            <span className="inline-flex rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                              Cache Hit
                            </span>
                          ) : call.status === 'ok' ? (
                            <span className="inline-flex rounded-md bg-blue-500/18 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                              Live API
                            </span>
                          ) : (
                            <span className="inline-flex rounded-md bg-rose-500/18 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                              {call.status === 'quota' ? 'Quota' : 'Error'}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums whitespace-nowrap">
                          {call.cached ? (
                            <span className="text-cyan-300">0 (-{call.savedUnits} saved)</span>
                          ) : (
                            <span className="text-white/85">+{call.cost}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
