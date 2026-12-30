import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  Heart,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { fetchTamilRadioStations } from '../lib/radioApi';
import type { ExternalPlaybackStatus, Track } from '../types/music';
import { Artwork } from './Artwork';

interface TamilRadioSectionProps {
  currentTrackId: string | null;
  isPlaying: boolean;
  externalStatus: ExternalPlaybackStatus;
  loadingTrackId: string | null;
  favouriteIds: string[];
  compact?: boolean;
  onPlayStation: (station: Track, queue: Track[]) => void;
  onToggleFavourite: (trackId: string, track?: Track) => void;
  onCacheStations: (stations: Track[]) => void;
  onOpenFullRadio?: () => void;
}

const RADIO_CATEGORIES = [
  { label: 'All Tamil FM', query: '' },
  { label: 'Melodies', query: 'melody' },
  { label: 'Ilaiyaraaja', query: 'ilaiyaraaja' },
  { label: 'A.R. Rahman', query: 'rahman' },
  { label: '90s Hits', query: '90s' },
  { label: 'Chennai', query: 'chennai' },
  { label: 'News', query: 'news' },
] as const;

export const TamilRadioSection: React.FC<TamilRadioSectionProps> = ({
  currentTrackId,
  isPlaying,
  externalStatus,
  loadingTrackId,
  favouriteIds,
  compact = false,
  onPlayStation,
  onToggleFavourite,
  onCacheStations,
  onOpenFullRadio,
}) => {
  const [selectedQuery, setSelectedQuery] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [stations, setStations] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStations = useCallback(
    async (q: string) => {
      setLoading(true);
      setError(null);
      const res = await fetchTamilRadioStations({
        query: q,
        limit: compact ? 8 : 40,
      });
      setLoading(false);
      if (res.error) {
        setError(res.error);
        setStations([]);
      } else {
        setStations(res.stations);
        onCacheStations(res.stations);
      }
    },
    [compact, onCacheStations]
  );

  useEffect(() => {
    void loadStations(selectedQuery);
  }, [selectedQuery, loadStations]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadStations(searchInput.trim());
  };

  return (
    <section
      className={
        compact
          ? 'rounded-2xl border border-violet-400/20 bg-gradient-to-b from-violet-500/[0.08] to-white/[0.02] p-4 sm:p-5 space-y-4'
          : 'ik-animate-in px-4 sm:px-6 lg:px-8 pt-6 pb-12 max-w-[1240px] mx-auto space-y-6'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-400/30 text-rose-300">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              {compact ? (
                <h2 className="font-display text-lg font-semibold text-white">
                  Live Tamil FM Radio
                </h2>
              ) : (
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  Live Tamil FM Radio
                </h1>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                Live · Free
              </span>
            </div>
            <p className="text-xs sm:text-sm text-white/55 mt-0.5">
              24/7 Tamil movie hits, classics, Ilaiyaraaja &amp; A.R. Rahman stations — free with no login required.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStations(searchInput.trim() || selectedQuery)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/[0.1] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {compact && onOpenFullRadio && (
            <button
              type="button"
              onClick={onOpenFullRadio}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
            >
              See all FM
            </button>
          )}
        </div>
      </div>

      {/* Category pills + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 overflow-x-auto ik-scroll rounded-xl bg-white/[0.05] p-1 w-fit max-w-full">
          {RADIO_CATEGORIES.slice(0, compact ? 5 : RADIO_CATEGORIES.length).map((cat) => (
            <button
              key={cat.label}
              type="button"
              onClick={() => {
                setSearchInput('');
                setSelectedQuery(cat.query);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                !searchInput.trim() && selectedQuery === cat.query
                  ? 'bg-rose-500 text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {!compact && (
          <form onSubmit={handleSearch} className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Tamil FM stations..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#050a16]/80 pl-8 pr-8 py-2 text-xs text-white placeholder:text-white/38 focus:border-sky-400/60 focus:outline-none transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  void loadStations(selectedQuery);
                }}
                aria-label="Clear station search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-white/45 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
        )}
      </div>

      {loading && stations.length === 0 ? (
        <div className="flex items-center gap-2 py-8 text-xs text-white/60">
          <Loader2 className="h-4 w-4 animate-spin text-rose-300" />
          <span>Tuning in live Tamil FM stations...</span>
        </div>
      ) : error && stations.length === 0 ? (
        <p className="py-4 text-xs text-amber-200/90">{error}</p>
      ) : stations.length === 0 ? (
        <p className="py-4 text-xs text-white/55">
          No live HTTPS Tamil FM stations matched that filter. Try “All Tamil FM”.
        </p>
      ) : (
        <div
          className={
            compact
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
          }
        >
          {stations.map((station) => {
            const isCurrent = currentTrackId === station.id;
            const isRowLoading =
              loadingTrackId === station.id || (isCurrent && externalStatus === 'loading');
            const isRowPlaying =
              isCurrent && isPlaying && externalStatus === 'playing';
            const isFav = favouriteIds.includes(station.id);

            return (
              <div
                key={station.id}
                className={`group flex items-center gap-3 rounded-2xl border p-3 transition-all ${
                  isCurrent
                    ? 'border-rose-400/40 bg-rose-500/[0.12]'
                    : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.07]'
                }`}
              >
                <div className="relative shrink-0">
                  {station.coverUrl ? (
                    <Artwork
                      src={station.coverUrl}
                      alt={station.title}
                      accentHex="#e11d48"
                      className="h-12 w-12 rounded-xl"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500/35 to-violet-900/80 text-rose-200">
                      <Radio className="h-5 w-5" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onPlayStation(station, stations)}
                    aria-label={isRowPlaying ? `Stop ${station.title}` : `Listen live to ${station.title}`}
                    className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 text-white hover:bg-black/60"
                  >
                    {isRowLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-rose-200" />
                    ) : isRowPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onPlayStation(station, stations)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-semibold text-white">{station.title}</p>
                  <p className="truncate text-xs text-white/52">{station.artist}</p>
                  {isRowPlaying && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                      Streaming Live
                    </p>
                  )}
                </button>

                {!compact && (
                  <div className="flex items-center gap-1 shrink-0">
                    {station.externalUrl && (
                      <a
                        href={station.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Station website"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-white/40 hover:bg-white/[0.08] hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleFavourite(station.id, station)}
                      aria-label={isFav ? 'Remove from favourites' : 'Save station'}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        isFav
                          ? 'text-rose-300 bg-rose-500/15'
                          : 'text-white/40 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
