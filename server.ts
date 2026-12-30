import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getLatestTamilCatalogue,
  getOldTamilCatalogue,
  isSpotifyConfigured,
  resolveExternalMusicLink,
  searchCombinedCatalogue,
  type CatalogueLanguage,
  type CatalogueSearchMode,
  type OldTamilDecadeParam,
} from './server/catalogueService.ts';
import { getTamilRadioStations } from './server/radioService.ts';
import {
  crawlOfficialTamilCatalog,
  enrichTamilCatalogWithOfficialPlaylists,
  fetchYouTubePlaylistVideos,
  isYouTubeApiConfigured,
  readTamilOfficialCatalogFromDisk,
  resolvePlayableYouTubeAlternate,
  resolveYouTubeMusicVideos,
  searchYouTubeMusicVideos,
} from './server/youtubeService.ts';
import {
  isDecodedTokenAdmin,
  requireVerifiedAdmin,
  verifyBearerToken,
  type AuthenticatedAdminRequest,
} from './server/adminAuth.ts';
import { getYouTubeQuotaSummary } from './server/quotaTracker.ts';
import { lookupLyrics } from './server/lyricsService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Lightweight per-IP sliding-window rate limiter for catalogue proxy endpoints
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;
const ipBuckets = new Map<string, number[]>();

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const history = (ipBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);

  if (history.length >= RATE_MAX_REQUESTS) {
    const oldest = history[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    ipBuckets.set(ip, history);
    return { allowed: false, retryAfterSec };
  }

  history.push(now);
  ipBuckets.set(ip, history);

  // Prevent unbounded memory growth
  if (ipBuckets.size > 1000) {
    for (const [key, times] of ipBuckets.entries()) {
      if (times.every((ts) => ts <= cutoff)) {
        ipBuckets.delete(key);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function sanitizeQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function parseMode(raw: unknown): CatalogueSearchMode {
  if (raw === 'title' || raw === 'album' || raw === 'artist' || raw === 'all') {
    return raw;
  }
  return 'all';
}

function parseLang(raw: unknown): CatalogueLanguage {
  if (raw === 'tamil' || raw === 'english' || raw === 'all') {
    return raw;
  }
  return 'all';
}

function parseMarket(raw: unknown): string {
  if (typeof raw === 'string' && /^[A-Za-z]{2}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return 'IN';
}

function parseIntClamped(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.get('/api/catalogue/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      spotifyConfigured: isSpotifyConfigured(),
      itunesAvailable: true,
    });
  });

  app.get('/api/catalogue/search', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        error: 'Too many search requests. Please wait a few seconds and try again.',
      });
      return;
    }

    const query = sanitizeQuery(req.query.q);
    if (!query) {
      res.status(400).json({ error: 'Search query (q) is required.' });
      return;
    }

    const mode = parseMode(req.query.mode);
    const lang = parseLang(req.query.lang);
    const market = parseMarket(req.query.market);
    const limit = parseIntClamped(req.query.limit, 20, 1, 40);
    const offset = parseIntClamped(req.query.offset, 0, 0, 500);

    try {
      const result = await searchCombinedCatalogue({
        query,
        mode,
        lang,
        market,
        limit,
        offset,
      });
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(result);
    } catch {
      res.status(502).json({
        error: 'Could not reach the music catalogue providers right now.',
      });
    }
  });

  app.get('/api/catalogue/latest-tamil', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a few seconds and try again.',
      });
      return;
    }

    const market = parseMarket(req.query.market);
    const limit = parseIntClamped(req.query.limit, 48, 10, 80);

    try {
      const result = await getLatestTamilCatalogue({ market, limit });
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json(result);
    } catch {
      res.status(502).json({
        error: 'Could not reach the music catalogue providers right now.',
      });
    }
  });

  // Multi-source Old Tamil Songs archive (1950s–1990s) from Spotify Web API + Apple Music / iTunes
  app.get('/api/catalogue/old-tamil', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a few seconds and try again.',
      });
      return;
    }

    const rawDecade = typeof req.query.decade === 'string' ? req.query.decade.trim() : 'All';
    const allowedDecades: OldTamilDecadeParam[] = ['All', '1950s', '1960s', '1970s', '1980s', '1990s'];
    const decade: OldTamilDecadeParam = allowedDecades.includes(rawDecade as OldTamilDecadeParam)
      ? (rawDecade as OldTamilDecadeParam)
      : 'All';
    const market = parseMarket(req.query.market);
    const limit = parseIntClamped(req.query.limit, 80, 12, 120);
    const offset = parseIntClamped(req.query.offset, 0, 0, 150);

    try {
      const result = await getOldTamilCatalogue({ decade, market, limit, offset });
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(result);
    } catch {
      res.status(502).json({
        error: 'Could not load Old Tamil songs from music providers right now.',
      });
    }
  });

  // Resolve official Spotify or Apple Music track/album/playlist URL (SSRF-safe allowlist)
  app.get('/api/catalogue/resolve-link', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim().slice(0, 500) : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'A valid Spotify or Apple Music link is required.' });
      return;
    }
    const market = parseMarket(req.query.market);

    try {
      const resolved = await resolveExternalMusicLink(rawUrl, market);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(resolved);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_LINK' || code === 'UNSUPPORTED_HOST') {
        res.status(400).json({
          error: 'Paste a valid open.spotify.com or music.apple.com link.',
        });
        return;
      }
      if (code === 'APPLE_ID_NOT_FOUND' || code === 'SPOTIFY_ID_NOT_FOUND') {
        res.status(400).json({
          error: 'Could not find a track, album, or playlist ID in that link.',
        });
        return;
      }
      if (code === 'APPLE_NO_TRACKS') {
        res.status(404).json({ error: 'No songs found at that Apple Music link.' });
        return;
      }
      res.status(502).json({
        error: 'Could not resolve that music link right now. Please try again.',
      });
    }
  });

  app.get('/api/radio/tamil', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const query = sanitizeQuery(req.query.q);
    const limit = parseIntClamped(req.query.limit, 36, 8, 80);
    try {
      const stations = await getTamilRadioStations({ query, limit });
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json({ stations });
    } catch {
      res.status(502).json({ error: 'Could not reach Radio Browser right now.' });
    }
  });

  app.get('/api/youtube/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: isYouTubeApiConfigured() });
  });

  // Official public YouTube oEmbed metadata lookup (title & channel only — 24h server-cached)
  const oembedServerCache = new Map<
    string,
    { expiresAt: number; title: string; authorName: string }
  >();
  app.get('/api/youtube/oembed', async (req, res) => {
    const rawId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(rawId)) {
      res.status(400).json({ error: 'Valid 11-character videoId is required.' });
      return;
    }
    const cached = oembedServerCache.get(rawId);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ title: cached.title, authorName: cached.authorName });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${rawId}`
      )}&format=json`;
      const upstream = await fetch(target, { signal: controller.signal });
      if (!upstream.ok) {
        res.status(404).json({ error: 'Metadata unavailable.' });
        return;
      }
      const data = (await upstream.json()) as { title?: string; author_name?: string };
      const payload = {
        title: typeof data.title === 'string' ? data.title.trim() : '',
        authorName: typeof data.author_name === 'string' ? data.author_name.trim() : '',
      };
      if (oembedServerCache.size > 500) {
        oembedServerCache.delete(oembedServerCache.keys().next().value!);
      }
      oembedServerCache.set(rawId, { ...payload, expiresAt: Date.now() + 86_400_000 });
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Could not fetch video metadata right now.' });
    } finally {
      clearTimeout(timer);
    }
  });

  // Combined single-call resolver returning official + community from one cached YouTube search
  app.get('/api/youtube/resolve', async (req, res) => {
    if (!isYouTubeApiConfigured()) {
      res.status(501).json({
        error: 'Add YOUTUBE_API_KEY in server .env to enable live YouTube search.',
      });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const query = sanitizeQuery(req.query.q);
    if (!query) {
      res.status(400).json({ error: 'Search query (q) is required.' });
      return;
    }
    const officialLimit = parseIntClamped(req.query.officialLimit, 12, 4, 24);
    const communityLimit = parseIntClamped(req.query.communityLimit, 16, 4, 24);
    try {
      const result = await resolveYouTubeMusicVideos(query, officialLimit, communityLimit);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isCap = msg.includes('YOUTUBE_DAILY_SEARCH_CAP_REACHED');
      const isQuota = msg.includes('403') || msg.toLowerCase().includes('quota');
      const isRateLimit = msg.includes('429');
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(isCap || isRateLimit ? 429 : 502).json({
        error: isCap
          ? 'Daily live YouTube search safety cap reached to preserve API quota.'
          : isQuota
            ? 'YouTube API daily quota limit reached. Please try again later.'
            : isRateLimit
              ? 'YouTube API rate limit reached briefly. Please try again in a moment.'
              : isTimeout
                ? 'YouTube search timed out. Please retry.'
                : 'Could not reach YouTube Data API right now.',
      });
    }
  });

  app.get('/api/youtube/search', async (req, res) => {
    if (!isYouTubeApiConfigured()) {
      res.status(501).json({
        error: 'Add YOUTUBE_API_KEY in server .env to enable live YouTube search.',
      });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const query = sanitizeQuery(req.query.q);
    if (!query) {
      res.status(400).json({ error: 'Search query (q) is required.' });
      return;
    }
    const limit = parseIntClamped(req.query.limit, 12, 4, 24);
    try {
      const source = req.query.source === 'community' ? 'community' : 'official';
      const videos = await searchYouTubeMusicVideos(query, limit, source);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ videos });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isCap = msg.includes('YOUTUBE_DAILY_SEARCH_CAP_REACHED');
      const isQuota = msg.includes('403') || msg.toLowerCase().includes('quota');
      const isRateLimit = msg.includes('429');
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(isCap || isRateLimit ? 429 : 502).json({
        error: isCap
          ? 'Daily live YouTube search safety cap reached to preserve API quota.'
          : isQuota
            ? 'YouTube Data API v3 quota or access denied (HTTP 403).'
            : isRateLimit
              ? 'YouTube API rate limit reached briefly. Please try again in a moment.'
              : isTimeout
                ? 'YouTube Data API timed out. Please retry.'
                : 'Could not reach YouTube Data API right now.',
      });
    }
  });

  // Official YouTube Data API v3 playlist sync endpoint (embeddable public videos only)
  app.get('/api/youtube/playlist', async (req, res) => {
    if (!isYouTubeApiConfigured()) {
      res.status(501).json({
        error: 'Add YOUTUBE_API_KEY in server Secrets to sync YouTube playlists.',
      });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const playlistId = typeof req.query.playlistId === 'string' ? req.query.playlistId.trim() : '';
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(playlistId)) {
      res.status(400).json({ error: 'Valid YouTube playlist ID is required.' });
      return;
    }
    const limit = parseIntClamped(req.query.limit, 50, 5, 50);
    try {
      const videos = await fetchYouTubePlaylistVideos(playlistId, limit);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ videos });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(502).json({
        error: msg.includes('404')
          ? 'Playlist not found or is private.'
          : 'Could not load that YouTube playlist right now.',
      });
    }
  });

  // Full official Tamil music label catalogue (served from disk JSON, 0 API quota on read!)
  app.get('/api/youtube/tamil-catalog', (_req, res) => {
    const existing = readTamilOfficialCatalogFromDisk();
    if (!existing) {
      res.status(404).json({ error: 'Tamil official catalog file not yet generated.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.json(existing);
  });

  // Zero-API-credit embed-verified alternate resolver for playback error recovery & Tamil lookups
  app.get('/api/youtube/resolve-playable', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const q = sanitizeQuery(req.query.q);
    if (q.length < 2) {
      res.status(400).json({ error: 'Query must be at least 2 characters.' });
      return;
    }
    const rawExclude = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const excludeIds = rawExclude
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[A-Za-z0-9_-]{11}$/.test(s))
      .slice(0, 12);

    try {
      const result = await resolvePlayableYouTubeAlternate(q, excludeIds);
      if (!result) {
        res.setHeader('Cache-Control', 'public, max-age=120');
        res.json({ found: false, video: null });
        return;
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ found: true, video: result });
    } catch {
      res.status(502).json({ found: false, video: null });
    }
  });

  // Strictly loopback-or-verified-admin crawler endpoint (only ~2 units per 50 official Tamil videos)
  app.get('/api/youtube/tamil-sync', async (req, res) => {
    const remote = req.socket.remoteAddress || '';
    const hasForwarded = Boolean(req.headers['x-forwarded-for']);
    const isLoopback =
      !hasForwarded &&
      (remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1');
    if (!isLoopback) {
      const decoded = await verifyBearerToken(req);
      if (!decoded || !isDecodedTokenAdmin(decoded)) {
        res.status(403).json({ error: 'Admin or local access required.' });
        return;
      }
    }
    const perChannel = req.query.perChannel
      ? parseIntClamped(req.query.perChannel, 500, 50, 1500)
      : undefined;
    const force = req.query.force === '1';

    try {
      const catalog = await crawlOfficialTamilCatalog(perChannel, force);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        totalScanned: catalog.totalScanned,
        totalPlayable: catalog.totalPlayable,
        channels: catalog.channels,
        fetchedAt: catalog.fetchedAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(502).json({
        error: msg.includes('403')
          ? 'YouTube quota limit reached.'
          : msg.includes('YOUTUBE_NOT_CONFIGURED')
            ? 'YOUTUBE_API_KEY is not configured on the server.'
            : 'Failed to crawl official Tamil channels.',
      });
    }
  });

  // Loopback-or-verified-admin enrichment using curated official label playlists (1950s–2026 hits)
  app.get('/api/youtube/tamil-enrich-playlists', async (req, res) => {
    const remote = req.socket.remoteAddress || '';
    const hasForwarded = Boolean(req.headers['x-forwarded-for']);
    const isLoopback =
      !hasForwarded &&
      (remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1');
    if (!isLoopback) {
      const decoded = await verifyBearerToken(req);
      if (!decoded || !isDecodedTokenAdmin(decoded)) {
        res.status(403).json({ error: 'Admin or local access required.' });
        return;
      }
    }
    const perChannel = parseIntClamped(req.query.playlistsPerChannel, 10, 1, 18);
    try {
      const stats = await enrichTamilCatalogWithOfficialPlaylists(perChannel);
      res.setHeader('Cache-Control', 'no-store');
      res.json(stats);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(502).json({
        error: msg.includes('YOUTUBE_NOT_CONFIGURED')
          ? 'YOUTUBE_API_KEY is not configured on the server.'
          : 'Failed to enrich Tamil catalog playlists.',
      });
    }
  });

  // Authenticated role probe (always server-verified via Firebase ID token)
  app.get('/api/auth/role', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.json({ authenticated: false, isAdmin: false, emailVerified: false, role: 'guest' });
      return;
    }
    const isAdmin = isDecodedTokenAdmin(decoded);
    res.json({
      authenticated: true,
      isAdmin,
      emailVerified: Boolean(decoded.email_verified),
      role: isAdmin ? 'admin' : 'user',
    });
  });

  // Strictly Admin-Only YouTube Data API v3 Credit & Quota Usage Endpoint
  app.get(
    '/api/admin/youtube-usage',
    requireVerifiedAdmin,
    (req: AuthenticatedAdminRequest, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const tamilDisk = readTamilOfficialCatalogFromDisk();
      res.json({
        adminEmail: req.adminUser?.email ?? '',
        youtubeApiConfigured: isYouTubeApiConfigured(),
        spotifyConfigured: isSpotifyConfigured(),
        quota: getYouTubeQuotaSummary(),
        catalogs: {
          tamilOfficial: {
            totalPlayable: tamilDisk?.totalPlayable ?? 0,
            totalScanned: tamilDisk?.totalScanned ?? 0,
            fetchedAt: tamilDisk?.fetchedAt ?? null,
          },
        },
      });
    }
  );

  // Free zero-key synced lyrics proxy (LRCLIB) for all Tamil, Old Tamil & English songs
  app.get('/api/lyrics', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limitCheck = checkRateLimit(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({ error: 'Too many lyrics requests. Please try again shortly.' });
      return;
    }

    const title = sanitizeQuery(req.query.title);
    if (!title) {
      res.status(400).json({ error: 'Track title is required.' });
      return;
    }
    const artist = sanitizeQuery(req.query.artist);
    const album = sanitizeQuery(req.query.album);
    const durationSec = parseIntClamped(req.query.duration, 0, 0, 1800);

    try {
      const result = await lookupLyrics({ title, artist, album, durationSec });
      res.setHeader('Cache-Control', result.found ? 'public, max-age=86400' : 'public, max-age=300');
      res.json(result);
    } catch {
      res.json({ found: false, synced: false, lines: [] });
    }
  });

  // Catch unknown /api routes cleanly so they never fall through to index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distIndex)) {
    app.use(express.static(distDir, { index: false }));
    app.use((req, res) => {
      if (req.method === 'GET') {
        res.sendFile(distIndex);
      } else {
        res.status(404).end();
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IKtunes server listening on http://localhost:${PORT}`);
  });
}

void startServer();
