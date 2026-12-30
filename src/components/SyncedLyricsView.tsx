import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Mic2, Search } from 'lucide-react';
import { formatTime } from '../data/catalog';
import { getActiveLyricIndex, getLyricsForTrack, type LyricLine } from '../data/lyrics';
import { fetchLyricsForTrack } from '../lib/lyricsApi';
import type { Track } from '../types/music';

interface SyncedLyricsViewProps {
  track: Track;
  currentTime: number;
  duration?: number;
  onSeek: (seconds: number) => void;
  className?: string;
}

export const SyncedLyricsView: React.FC<SyncedLyricsViewProps> = ({
  track,
  currentTime,
  duration,
  onSeek,
  className = '',
}) => {
  const builtinLines = useMemo(() => getLyricsForTrack(track.id), [track.id]);
  const [remoteLines, setRemoteLines] = useState<LyricLine[]>([]);
  const [isSynced, setIsSynced] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [instrumental, setInstrumental] = useState(false);
  const [sourceMeta, setSourceMeta] = useState<{ title?: string; artist?: string } | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(false);

  const lines = builtinLines.length > 0 ? builtinLines : remoteLines;
  const activeIndex = getActiveLyricIndex(lines, currentTime);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [userScrolled, setUserScrolled] = useState(false);
  const scrollTimerRef = useRef<number | null>(null);
  const isAutoScrollingRef = useRef(false);

  // Fetch real synced lyrics automatically for every non-built-in song
  useEffect(() => {
    setUserScrolled(false);
    setManualQuery('');
    setSearchedOnce(false);
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }

    if (builtinLines.length > 0) {
      setRemoteLines([]);
      setIsSynced(true);
      setInstrumental(false);
      setLoading(false);
      setSourceMeta(null);
      return;
    }

    if (track.isLiveStream) {
      setRemoteLines([]);
      setLoading(false);
      setInstrumental(false);
      setSourceMeta(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setRemoteLines([]);
    setInstrumental(false);
    setSourceMeta(null);

    const bestArtist = track.composer || track.singer || track.artist || '';
    const bestAlbum = track.movie || track.albumTitle || '';
    const bestDur = duration && duration > 0 ? duration : track.fullDurationSec || track.durationSec;

    void fetchLyricsForTrack({
      title: track.title,
      artist: bestArtist,
      album: bestAlbum,
      durationSec: bestDur,
      signal: controller.signal,
    }).then((res) => {
      if (controller.signal.aborted) return;
      setRemoteLines(res.lines);
      setIsSynced(res.synced);
      setInstrumental(Boolean(res.instrumental));
      setSourceMeta(
        res.sourceTitle || res.sourceArtist
          ? { title: res.sourceTitle, artist: res.sourceArtist }
          : null
      );
      setLoading(false);
      setSearchedOnce(true);
    });

    return () => {
      controller.abort();
    };
  }, [
    track.id,
    track.title,
    track.artist,
    track.composer,
    track.singer,
    track.movie,
    track.albumTitle,
    track.isLiveStream,
    track.fullDurationSec,
    track.durationSec,
    builtinLines.length,
    duration,
  ]);

  const handleManualLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualQuery.trim();
    if (!q) return;
    setLoading(true);
    const res = await fetchLyricsForTrack({
      title: q,
      durationSec: duration && duration > 0 ? duration : track.durationSec,
    });
    setRemoteLines(res.lines);
    setIsSynced(res.synced);
    setInstrumental(Boolean(res.instrumental));
    setSourceMeta(
      res.sourceTitle || res.sourceArtist
        ? { title: res.sourceTitle, artist: res.sourceArtist }
        : null
    );
    setLoading(false);
    setSearchedOnce(true);
  };

  // Smoothly keep active lyric centered unless the user is browsing manually
  useEffect(() => {
    if (userScrolled || activeIndex < 0) return;
    const container = containerRef.current;
    const el = lineRefs.current[activeIndex];
    if (!container || !el) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;

    isAutoScrollingRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });

    window.setTimeout(() => {
      isAutoScrollingRef.current = false;
    }, 450);
  }, [activeIndex, userScrolled, track.id]);

  const handleManualScroll = () => {
    if (isAutoScrollingRef.current) return;
    setUserScrolled(true);
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      setUserScrolled(false);
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const jumpToCurrent = () => {
    setUserScrolled(false);
    const container = containerRef.current;
    const el = lineRefs.current[activeIndex];
    if (!container || !el) return;
    isAutoScrollingRef.current = true;
    container.scrollTo({
      top: Math.max(0, el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2),
      behavior: 'smooth',
    });
    window.setTimeout(() => {
      isAutoScrollingRef.current = false;
    }, 450);
  };

  if (loading) {
    return (
      <div className={`flex flex-col justify-center gap-4 px-6 py-12 max-w-xl mx-auto w-full ${className}`}>
        <div className="h-7 w-3/4 rounded-xl ik-shimmer" />
        <div className="h-7 w-1/2 rounded-xl ik-shimmer" />
        <div className="h-8 w-5/6 rounded-xl ik-shimmer" />
        <div className="h-7 w-2/3 rounded-xl ik-shimmer" />
        <div className="h-7 w-3/5 rounded-xl ik-shimmer" />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className={`flex flex-col items-center justify-center py-10 text-center px-4 gap-4 ${className}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/25 bg-sky-500/12 text-sky-300">
          <Mic2 className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold text-white/90">
            {track.isLiveStream
              ? 'Live FM Radio Broadcast'
              : instrumental
                ? 'Instrumental Track'
                : 'No lyrics found for this title yet'}
          </p>
          <p className="mt-1 max-w-sm text-xs text-white/50">
            {track.isLiveStream
              ? 'Search any song below to sing along, or switch to the Visualizer to watch live motion.'
              : 'Try searching just the song title below to pull synced lyrics.'}
          </p>
        </div>

        {(searchedOnce || track.isLiveStream) && (
          <form onSubmit={(e) => void handleManualLookup(e)} className="flex items-center gap-2 w-full max-w-sm">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Search song lyrics (e.g. Munbe Vaa)"
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] pl-9 pr-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-sky-400/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!manualQuery.trim()}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-45 whitespace-nowrap"
            >
              Find
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col min-h-0 ${className}`}>
      <div
        ref={containerRef}
        onScroll={handleManualScroll}
        className="ik-scroll flex-1 overflow-y-auto px-2 py-10 md:py-14 [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_84%,transparent)]"
      >
        <div className="mx-auto flex max-w-xl flex-col gap-3.5 md:gap-4.5">
          {lines.map((line, idx) => {
            const distance = Math.abs(idx - activeIndex);
            const isActive = idx === activeIndex;
            const isPast = idx < activeIndex;

            return (
              <button
                key={`${track.id}-${idx}-${line.time}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => {
                  setUserScrolled(false);
                  onSeek(line.time);
                }}
                className={`group flex w-full items-baseline justify-between gap-4 rounded-xl px-3 py-2 text-left transition-all duration-300 ease-out hover:bg-white/[0.05] focus-visible:outline-2 ${
                  isActive
                    ? 'scale-[1.01] text-white'
                    : isPast
                      ? 'text-white/42 hover:text-white/75'
                      : distance === 1
                        ? 'text-white/64 hover:text-white/88'
                        : 'text-white/32 hover:text-white/68'
                }`}
              >
                <span
                  className={`font-display leading-snug tracking-tight transition-all duration-300 ${
                    isActive
                      ? 'text-[21px] sm:text-[24px] md:text-[26px] font-semibold drop-shadow-[0_0_24px_rgba(96,165,250,0.48)]'
                      : 'text-[17px] sm:text-[20px] md:text-[21px] font-medium'
                  }`}
                >
                  {line.text}
                </span>
                <span
                  className={`tabular-nums shrink-0 text-[11px] font-medium transition-opacity duration-200 ${
                    isActive
                      ? 'text-sky-300 opacity-100'
                      : 'text-white/35 opacity-0 group-hover:opacity-100'
                  }`}
                >
                  {formatTime(line.time)}
                </span>
              </button>
            );
          })}
          <p className="mt-8 px-3 text-xs text-white/35">
            {isSynced ? 'Time-synced lyrics' : 'Lyrics (tap any line to jump)'}
            {sourceMeta?.title ? ` · ${sourceMeta.title}` : ''}
            {sourceMeta?.artist ? ` — ${sourceMeta.artist}` : ''}
          </p>
        </div>
      </div>

      {userScrolled && (
        <button
          type="button"
          onClick={jumpToCurrent}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-blue-600/95 px-4 py-2 text-xs font-medium text-white shadow-[0_8px_24px_rgba(37,99,235,0.45)] backdrop-blur-md transition-transform hover:scale-105 hover:bg-blue-500 active:scale-95"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" />
          Sync to current line
        </button>
      )}
    </div>
  );
};
