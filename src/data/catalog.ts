import type { Album, Playlist, Track } from '../types/music';

// Built-in synthesized/AI tracks have been removed per user request.
// Music comes from real Tamil Movie Catalogue metadata/previews,
// Live Tamil FM Radio (Radio Browser), Official YouTube Music Embed,
// and user-owned local audio files.
export const HERO_BACKDROP_URL = '';

export const ALBUMS: Album[] = [];

export const TRACKS: Track[] = [];

export const LANGUAGES = ['All', 'Tamil', 'English', 'My Files'] as const;

export const GENRES = [
  'All',
  'Melody',
  'Romantic',
  'Dance',
  'Mass',
  'Folk',
  'Pop',
  'Indie Pop',
  'Classical Melody',
  'Personal Audio',
];

export const PLAYLIST_ACCENTS = [
  '#3b82f6',
  '#2563eb',
  '#0ea5e9',
  '#60a5fa',
  '#1d4ed8',
  '#38bdf8',
];

export const DEFAULT_PLAYLISTS: Playlist[] = [
  {
    id: 'pl-tamil-2026-latest',
    name: '2026 Latest Tamil Hits',
    description: 'Jana Nayagan, Parasakthi, Jailer 2, LIK, Karuppu, Vaa Vaathiyaar & more.',
    trackIds: [
      'tm-jana-nayagan-thalapathy-kacheri',
      'tm-jana-nayagan-oru-pere-varalaaru',
      'tm-parasakthi-adi-alaye',
      'tm-jailer2-one-moon-one-sun',
      'tm-lik-dheema',
      'tm-karuppu-god-mode',
      'tm-vaa-vaathiyaar-uyir-pathikaama',
      'tm-sardar2-kon-varuvaan',
    ],
    accentHex: '#0ea5e9',
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 3,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24,
  },
  {
    id: 'pl-tamil-2025-blockbusters',
    name: '2025 Tamil Blockbusters',
    description: 'Coolie, Thug Life, Retro, Vidaamuyarchi, Dragon, Madharaasi & Dude.',
    trackIds: [
      'tm-coolie-monica',
      'tm-coolie-chikitu',
      'tm-thug-life-muththa-mazhai',
      'tm-thug-life-jinguchaa',
      'tm-retro-kanimaa',
      'tm-vidaamuyarchi-sawadeeka',
      'tm-dragon-vazhithunaiye',
      'tm-dude-oorum-blood',
    ],
    accentHex: '#2563eb',
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 5,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 2,
  },
  {
    id: 'pl-ar-rahman-tamil',
    name: 'A.R. Rahman Tamil Essentials',
    description: 'Timeless Tamil soundtracks from Roja & Alaipayuthey to Thug Life & Raayan.',
    trackIds: [
      'tm-thug-life-muththa-mazhai',
      'tm-raayan-adangatha-asuran',
      'tm-ps1-ponni-nadhi',
      'tm-ok-kanmani-mental-manadhil',
      'tm-vtv-hosanna',
      'tm-alaipayuthey-pachai-nirame',
      'tm-roja-pudhu-vellai-mazhai',
      'tm-bombay-uyire-uyire',
    ],
    accentHex: '#1d4ed8',
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 6,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 2,
  },
  {
    id: 'pl-anirudh-party',
    name: 'Anirudh High Energy',
    description: 'High-octane anthems, dance hits, and modern Tamil crowd favourites.',
    trackIds: [
      'tm-jana-nayagan-thalapathy-kacheri',
      'tm-coolie-monica',
      'tm-vidaamuyarchi-sawadeeka',
      'tm-leo-naa-ready',
      'tm-jailer-hukum',
      'tm-vikram-pathala-pathala',
      'tm-3-why-this-kolaveri-di',
    ],
    accentHex: '#3b82f6',
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 4,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 1.5,
  },
  {
    id: 'pl-tamil-evergreen',
    name: 'Evergreen Tamil Melodies',
    description: 'Warm melodies spanning Ilaiyaraaja, Harris Jayaraj, Yuvan & G.V. Prakash.',
    trackIds: [
      'tm-amaran-hey-minnale',
      'tm-amaran-vennilavu-saaral',
      'tm-96-kaathalae-kaathalae',
      'tm-vaaranam-nenjukkul-peidhidum',
      'tm-minnale-vaseegara',
      'tm-paiyaa-thuli-thuli',
      'tm-thalapathi-sundari-kannal',
      'tm-mouna-ragam-mandram-vandha',
    ],
    accentHex: '#60a5fa',
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 7,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 3,
  },
];

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function getAlbumById(id: string): Album | undefined {
  return ALBUMS.find((a) => a.id === id);
}

export function getTrackById(id: string, extraTracks: Track[] = []): Track | undefined {
  return extraTracks.find((t) => t.id === id) ?? TRACKS.find((t) => t.id === id);
}

export function getTracksForAlbum(albumId: string): Track[] {
  return TRACKS.filter((t) => t.albumId === albumId).sort(
    (a, b) => a.trackNumber - b.trackNumber
  );
}
