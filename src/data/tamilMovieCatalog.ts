import type { Track } from '../types/music';

export type TamilEra =
  | 'All'
  | '2026 Latest'
  | '2025 Hits'
  | '2024 Hits'
  | '2020-2023'
  | '2010s'
  | '2000s'
  | '1990s'
  | '1980s'
  | '1970s'
  | '1960s'
  | '1950s';

export const TAMIL_ERAS: TamilEra[] = [
  'All',
  '2026 Latest',
  '2025 Hits',
  '2024 Hits',
  '2020-2023',
  '2010s',
  '2000s',
  '1990s',
  '1980s',
  '1970s',
  '1960s',
  '1950s',
];

const EXTERNAL_SYNTH_STUB: Track['synth'] = {
  style: 'ambient',
  bpm: 90,
  chords: [[60, 64, 67, 71]],
  melodyScale: [60, 62, 64, 67, 69],
  seed: 1,
  brightness: 1400,
  swing: 0,
  drumLevel: 0,
  arpLevel: 0,
};

interface SeedEntry {
  id: string;
  title: string;
  movie: string;
  singer: string;
  composer: string;
  lyricist?: string;
  year: number;
  genre: string;
  accentHex: string;
  durationSec?: number;
  coverUrl?: string;
  description?: string;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  youtubeChannel?: string;
  youtubeVerifiedOfficial?: boolean;
}

function slugId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Curated metadata index of authentic Tamil movie songs spanning classic to latest eras.
 * Contains NO fake streaming URLs and NO unauthorized audio files.
 * Clicking Play looks up the official authorized 30-second preview via Apple's iTunes Search API
 * or directs the listener to official Apple Music, Spotify, and YouTube Music pages.
 */
const SEED_SONGS: SeedEntry[] = [
  // ==========================================================
  // Think Indie — Sai Abhyankkar (Curated 0-API Official Collection)
  // Verified embeddable uploads from Think Music India
  // ==========================================================
  {
    id: 'tm-think-indie-radhimaa',
    title: 'Radhimaa',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar, Sai Smriti, Nargis Teji, Asma Teji',
    composer: 'Sai Abhyankkar',
    lyricist: 'Vivek',
    year: 2026,
    genre: 'Tamil Indie',
    accentHex: '#ec4899',
    durationSec: 348,
    coverUrl: 'https://i.ytimg.com/vi/jR3rWCBeO6M/hqdefault.jpg',
    description:
      'Official Think Indie single by Sai Abhyankkar from Think Music India (2026).',
    youtubeVideoId: 'jR3rWCBeO6M',
    youtubeUrl: 'https://music.youtube.com/watch?v=jR3rWCBeO6M',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },
  {
    id: 'tm-think-indie-pavazha-malli',
    title: 'Pavazha Malli',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar, Shruti Haasan',
    composer: 'Sai Abhyankkar',
    lyricist: 'Vivek',
    year: 2026,
    genre: 'Tamil Indie',
    accentHex: '#a855f7',
    durationSec: 309,
    coverUrl: 'https://i.ytimg.com/vi/b68HETiNO98/hqdefault.jpg',
    description:
      'Official Think Indie single by Sai Abhyankkar featuring Shruti Haasan from Think Music India (2026).',
    youtubeVideoId: 'b68HETiNO98',
    youtubeUrl: 'https://music.youtube.com/watch?v=b68HETiNO98',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },
  {
    id: 'tm-think-indie-vizhi-veekura',
    title: 'Vizhi Veekura',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar, Sai Smriti',
    composer: 'Sai Abhyankkar',
    lyricist: 'Adesh Krishna',
    year: 2025,
    genre: 'Tamil Indie',
    accentHex: '#8b5cf6',
    durationSec: 294,
    coverUrl: 'https://i.ytimg.com/vi/_e45NEdNMXE/hqdefault.jpg',
    description:
      'Official Think Indie single by Sai Abhyankkar and Sai Smriti from Think Music India (2025).',
    youtubeVideoId: '_e45NEdNMXE',
    youtubeUrl: 'https://music.youtube.com/watch?v=_e45NEdNMXE',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },
  {
    id: 'tm-think-indie-sithira-puthiri',
    title: 'Sithira Puthiri',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar',
    composer: 'Sai Abhyankkar',
    lyricist: 'Vivek',
    year: 2025,
    genre: 'Tamil Indie',
    accentHex: '#7c3aed',
    durationSec: 288,
    coverUrl: 'https://i.ytimg.com/vi/PqVvrF7pwDQ/hqdefault.jpg',
    description:
      'Official Think Indie single by Sai Abhyankkar from Think Music India (2025).',
    youtubeVideoId: 'PqVvrF7pwDQ',
    youtubeUrl: 'https://music.youtube.com/watch?v=PqVvrF7pwDQ',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },
  {
    id: 'tm-think-indie-aasa-kooda',
    title: 'Aasa Kooda',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar, Sai Smriti',
    composer: 'Sai Abhyankkar',
    lyricist: 'Sathyan Ilanko',
    year: 2024,
    genre: 'Tamil Indie',
    accentHex: '#f59e0b',
    durationSec: 229,
    coverUrl: 'https://i.ytimg.com/vi/a3Ue-LN5B9U/hqdefault.jpg',
    description:
      'Official Think Indie chartbuster by Sai Abhyankkar and Sai Smriti from Think Music India (2024).',
    youtubeVideoId: 'a3Ue-LN5B9U',
    youtubeUrl: 'https://music.youtube.com/watch?v=a3Ue-LN5B9U',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },
  {
    id: 'tm-think-indie-katchi-sera',
    title: 'Katchi Sera',
    movie: 'Think Indie',
    singer: 'Sai Abhyankkar',
    composer: 'Sai Abhyankkar',
    lyricist: 'Adesh Krishna',
    year: 2024,
    genre: 'Tamil Indie',
    accentHex: '#f97316',
    durationSec: 185,
    coverUrl: 'https://i.ytimg.com/vi/VU23OPQ1Pmc/hqdefault.jpg',
    description:
      'Official Think Indie debut single by Sai Abhyankkar from Think Music India (2024).',
    youtubeVideoId: 'VU23OPQ1Pmc',
    youtubeUrl: 'https://music.youtube.com/watch?v=VU23OPQ1Pmc',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },

  // ==========================================================
  // 2026 Latest Releases
  // ==========================================================
  // Jana Nayagan (2026) — Anirudh Ravichander
  {
    id: 'tm-jana-nayagan-thalapathy-kacheri',
    title: 'Thalapathy Kacheri',
    movie: 'Jana Nayagan',
    singer: 'Anirudh Ravichander, Vijay, Arivu',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Mass / Dance',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-jana-nayagan-oru-pere-varalaaru',
    title: 'Oru Pere Varalaaru',
    movie: 'Jana Nayagan',
    singer: 'Vishal Mishra, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Anthem',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-jana-nayagan-chella-magale',
    title: 'Chella Magale',
    movie: 'Jana Nayagan',
    singer: 'Vijay',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Melody',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-jana-nayagan-raavana-mavandaa',
    title: 'Raavana Mavandaa',
    movie: 'Jana Nayagan',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Mass',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-jana-nayagan-adiye-en-poonthene',
    title: 'Adiye En Poonthene',
    movie: 'Jana Nayagan',
    singer: 'Ravi G',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Romantic',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-jana-nayagan-ulla-olicha-uyire',
    title: 'Ulla Olicha Uyire',
    movie: 'Jana Nayagan',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Emotional',
    accentHex: '#9d5cff',
  },

  // Parasakthi (2026) — G.V. Prakash Kumar
  {
    id: 'tm-parasakthi-adi-alaye',
    title: 'Adi Alaye',
    movie: 'Parasakthi',
    singer: 'Sean Roldan, Dhee',
    composer: 'G.V. Prakash Kumar',
    year: 2026,
    genre: 'Folk Melody',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-parasakthi-ratnamala',
    title: 'Ratnamala',
    movie: 'Parasakthi',
    singer: 'G.V. Prakash Kumar',
    composer: 'G.V. Prakash Kumar',
    year: 2026,
    genre: 'Melody',
    accentHex: '#8b5cf6',
  },

  // Jailer 2 (2026) — Anirudh Ravichander
  {
    id: 'tm-jailer2-one-moon-one-sun',
    title: 'One Moon, One Sun',
    movie: 'Jailer 2',
    singer: 'Anirudh Ravichander, MS Krsna',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Mass',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-jailer2-bindaas',
    title: 'Bindaas',
    movie: 'Jailer 2',
    singer: 'Madhubanti Bagchi, Anirudh Ravichander, Ritesh G Rao',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Dance',
    accentHex: '#7e6af2',
  },

  // Love Insurance Kompany (LIK) (2026) — Anirudh Ravichander
  {
    id: 'tm-lik-dheema',
    title: 'Dheema',
    movie: 'Love Insurance Kompany',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Romantic',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-lik-vibe-vaasey',
    title: 'Vibe Vaasey',
    movie: 'Love Insurance Kompany',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Pop / Dance',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-lik-pattuma',
    title: 'Pattuma',
    movie: 'Love Insurance Kompany',
    singer: 'Anirudh Ravichander, Ananthakrrishnan',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Melody',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-lik-pookattum',
    title: 'Pookattum',
    movie: 'Love Insurance Kompany',
    singer: 'Bhumi, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Melody',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-lik-enakena-yaarum-illaye',
    title: 'Enakena Yaarum Illaye',
    movie: 'Love Insurance Kompany',
    singer: 'Anirudh Ravichander, Ananthakrrishnan',
    composer: 'Anirudh Ravichander',
    year: 2026,
    genre: 'Romantic',
    accentHex: '#a78bfa',
  },

  // Karuppu (2026) — Sai Abhyankkar
  {
    id: 'tm-karuppu-god-mode',
    title: 'God Mode',
    movie: 'Karuppu',
    singer: 'Sai Abhyankkar, Gana Muthu',
    composer: 'Sai Abhyankkar',
    year: 2026,
    genre: 'Mass / Folk',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-karuppu-verappa',
    title: 'Verappa',
    movie: 'Karuppu',
    singer: 'Sai Abhyankkar, Arivu',
    composer: 'Sai Abhyankkar',
    year: 2026,
    genre: 'Mass',
    accentHex: '#7c3aed',
  },

  // Vaa Vaathiyaar (2026) — Santhosh Narayanan
  {
    id: 'tm-vaa-vaathiyaar-uyir-pathikaama',
    title: 'Uyir Pathikaama',
    movie: 'Vaa Vaathiyaar',
    singer: 'Vijaynarain, Aditya Ravindran, Santhosh Narayanan',
    composer: 'Santhosh Narayanan',
    year: 2026,
    genre: 'Melody',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-vaa-vaathiyaar-aalapikkey-ummak',
    title: 'Aalapikkey Ummak',
    movie: 'Vaa Vaathiyaar',
    singer: 'keli.thee, Santhosh Narayanan',
    composer: 'Santhosh Narayanan',
    year: 2026,
    genre: 'Indie / Pop',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-vaa-vaathiyaar-mu-dha-la-li',
    title: 'Mu Dha La Li',
    movie: 'Vaa Vaathiyaar',
    singer: 'Sublahshini, Durai, Santhosh Narayanan',
    composer: 'Santhosh Narayanan',
    year: 2026,
    genre: 'Folk / Dance',
    accentHex: '#6366f1',
  },

  // Sardar 2 (2026) — Sam C.S.
  {
    id: 'tm-sardar2-kon-varuvaan',
    title: 'Kon Varuvaan',
    movie: 'Sardar 2',
    singer: 'Alexandra Joy, Sublahshini',
    composer: 'Sam C.S.',
    year: 2026,
    genre: 'Action / Theme',
    accentHex: '#7b8cde',
  },
  {
    id: 'tm-sardar2-pralayam-aagudhe',
    title: 'Pralayam Aagudhe',
    movie: 'Sardar 2',
    singer: 'Benny Dayal',
    composer: 'Sam C.S.',
    year: 2026,
    genre: 'Mass',
    accentHex: '#7b8cde',
  },

  // Moonwalk (2026) — A.R. Rahman
  {
    id: 'tm-moonwalk-macarena',
    title: 'Macarena',
    movie: 'Moonwalk',
    singer: 'A.R. Rahman',
    composer: 'A.R. Rahman',
    year: 2026,
    genre: 'Electronic / Dance',
    accentHex: '#b07cff',
  },
  {
    id: 'tm-moonwalk-tinga',
    title: 'Tinga',
    movie: 'Moonwalk',
    singer: 'A.R. Rahman',
    composer: 'A.R. Rahman',
    year: 2026,
    genre: 'Pop',
    accentHex: '#b07cff',
  },

  // Idhayam Murali (2026) — Thaman S
  {
    id: 'tm-idhayam-murali-thangamey',
    title: 'Thangamey Thangamey',
    movie: 'Idhayam Murali',
    singer: 'Thaman S',
    composer: 'Thaman S',
    year: 2026,
    genre: 'Romantic',
    accentHex: '#c084fc',
  },

  // Sirai (2026) — Justin Prabhakaran
  {
    id: 'tm-sirai-minnu-vattam-poochi',
    title: 'Minnu Vattam Poochi',
    movie: 'Sirai',
    singer: 'Yuvan Shankar Raja, Padmaja Sreenivasan',
    composer: 'Justin Prabhakaran',
    year: 2026,
    genre: 'Acoustic Melody',
    accentHex: '#9d7bff',
  },

  // ==========================================================
  // 2025 Blockbuster Releases
  // ==========================================================
  // Coolie (2025) — Anirudh Ravichander
  {
    id: 'tm-coolie-monica',
    title: 'Monica',
    movie: 'Coolie',
    singer: 'Sublahshini, Anirudh Ravichander, Asal Kolaar',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Dance',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-coolie-chikitu',
    title: 'Chikitu',
    movie: 'Coolie',
    singer: 'T. Rajendar, Arivu, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Mass / Folk',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-coolie-kokki',
    title: 'Kokki',
    movie: 'Coolie',
    singer: 'Sooraj Santhosh, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Mass',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-coolie-i-am-the-danger',
    title: 'I Am The Danger',
    movie: 'Coolie',
    singer: 'Siddharth Basrur, Heisenberg',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Rock / Action',
    accentHex: '#9d5cff',
  },

  // Thug Life (2025) — A.R. Rahman
  {
    id: 'tm-thug-life-jinguchaa',
    title: 'Jinguchaa',
    movie: 'Thug Life',
    singer: 'Vaishali Samant, Shakthisree Gopalan, Adithya RK',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Dance / Wedding',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-thug-life-muththa-mazhai',
    title: 'Muththa Mazhai',
    movie: 'Thug Life',
    singer: 'Dhee, Chinmayi Sripada',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Melody',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-thug-life-vinveli-nayaga',
    title: 'Vinveli Nayaga',
    movie: 'Thug Life',
    singer: 'Shruti Haasan, A.R. Ameen',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Epic',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-thug-life-anju-vanna-poove',
    title: 'Anju Vanna Poove',
    movie: 'Thug Life',
    singer: 'Charulatha Mani',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Classical Melody',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-thug-life-o-maara',
    title: 'O Maara',
    movie: 'Thug Life',
    singer: 'Paal Dabba',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Hip-Hop / Pop',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-thug-life-sugar-baby',
    title: 'Sugar Baby',
    movie: 'Thug Life',
    singer: 'Alexandra Joy, Shuba, Sarath Santosh',
    composer: 'A.R. Rahman',
    year: 2025,
    genre: 'Pop / Dance',
    accentHex: '#7c3aed',
  },

  // Retro (2025) — Santhosh Narayanan
  {
    id: 'tm-retro-kanimaa',
    title: 'Kanimaa',
    movie: 'Retro',
    singer: 'Santhosh Narayanan, The Indian Choral Ensemble',
    composer: 'Santhosh Narayanan',
    year: 2025,
    genre: 'Folk / Dance',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-retro-the-one',
    title: 'The One',
    movie: 'Retro',
    singer: 'Sid Sriram, Santhosh Narayanan, SVDP',
    composer: 'Santhosh Narayanan',
    year: 2025,
    genre: 'Soul / Mass',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-retro-kannadi-poove',
    title: 'Kannadi Poove',
    movie: 'Retro',
    singer: 'Santhosh Narayanan',
    composer: 'Santhosh Narayanan',
    year: 2025,
    genre: 'Melody',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-retro-love-detox',
    title: 'Love Detox',
    movie: 'Retro',
    singer: 'Punya Selva, Suriya',
    composer: 'Santhosh Narayanan',
    year: 2025,
    genre: 'Retro Pop',
    accentHex: '#6366f1',
  },

  // Vidaamuyarchi (2025) — Anirudh Ravichander
  {
    id: 'tm-vidaamuyarchi-sawadeeka',
    title: 'Sawadeeka',
    movie: 'Vidaamuyarchi',
    singer: 'Anthony Daasan, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Dance / Folk',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-vidaamuyarchi-pathikichu',
    title: 'Pathikichu',
    movie: 'Vidaamuyarchi',
    singer: 'Anirudh Ravichander, Yogi Sekar, Amogh Balaji',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Mass / Rock',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-vidaamuyarchi-thaniye',
    title: 'Thaniye',
    movie: 'Vidaamuyarchi',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Melody',
    accentHex: '#a78bfa',
  },

  // Good Bad Ugly (2025) — G.V. Prakash Kumar
  {
    id: 'tm-gbu-og-sambavam',
    title: 'OG Sambavam',
    movie: 'Good Bad Ugly',
    singer: 'G.V. Prakash Kumar, Adhik Ravichandran',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Mass',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-gbu-god-bless-u',
    title: 'God Bless U',
    movie: 'Good Bad Ugly',
    singer: 'Anirudh Ravichander, Paal Dabba',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Gaana / Dance',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-gbu-ak-the-tiger',
    title: 'AK The Tiger',
    movie: 'Good Bad Ugly',
    singer: 'Darkkey',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Mass',
    accentHex: '#8b5cf6',
  },

  // Dragon (2025) — Leon James
  {
    id: 'tm-dragon-vazhithunaiye',
    title: 'Vazhithunaiye',
    movie: 'Dragon',
    singer: 'Sid Sriram, Sanjana Kalmanje',
    composer: 'Leon James',
    year: 2025,
    genre: 'Romantic',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-dragon-yendi-vittu-pona',
    title: 'Yendi Vittu Pona',
    movie: 'Dragon',
    singer: 'Silambarasan TR',
    composer: 'Leon James',
    year: 2025,
    genre: 'Soup Song',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-dragon-rise-of-dragon',
    title: 'Rise of Dragon',
    movie: 'Dragon',
    singer: 'Anirudh Ravichander',
    composer: 'Leon James',
    year: 2025,
    genre: 'Mass / Youth',
    accentHex: '#7e6af2',
    youtubeVideoId: 'BAOdoV7jQVo',
    youtubeUrl: 'https://music.youtube.com/watch?v=BAOdoV7jQVo',
    youtubeChannel: 'Think Music India',
    youtubeVerifiedOfficial: true,
  },

  // Madharaasi (2025) — Anirudh Ravichander
  {
    id: 'tm-madharaasi-salambala',
    title: 'Salambala',
    movie: 'Madharaasi',
    singer: 'Sai Abhyankkar',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Dance / Indie',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-madharaasi-vazhiyiraen',
    title: 'Vazhiyiraen',
    movie: 'Madharaasi',
    singer: 'Anirudh Ravichander, Kwame Fyah',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Romantic',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-madharaasi-thangapoovey',
    title: 'Thangapoovey',
    movie: 'Madharaasi',
    singer: 'Ravi G',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Melody',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-madharaasi-unadhu-enadhu',
    title: 'Unadhu Enadhu',
    movie: 'Madharaasi',
    singer: 'Shilpa Rao, Ravi G',
    composer: 'Anirudh Ravichander',
    year: 2025,
    genre: 'Romantic',
    accentHex: '#9d5cff',
  },

  // Dude (2025) — Sai Abhyankkar
  {
    id: 'tm-dude-oorum-blood',
    title: 'Oorum Blood',
    movie: 'Dude',
    singer: 'Sai Abhyankkar, Paal Dabba, Deepthi Suresh, Bhumi',
    composer: 'Sai Abhyankkar',
    year: 2025,
    genre: 'Dance / Pop',
    accentHex: '#c084fc',
  },
  {
    id: 'tm-dude-singari',
    title: 'Singari',
    movie: 'Dude',
    singer: 'Pradeep Ranganathan, Sai Abhyankkar, Sai Smriti',
    composer: 'Sai Abhyankkar',
    year: 2025,
    genre: 'Youth / Pop',
    accentHex: '#c084fc',
  },

  // Nilavuku En Mel Ennadi Kobam (2025) — G.V. Prakash Kumar
  {
    id: 'tm-neek-golden-sparrow',
    title: 'Golden Sparrow',
    movie: 'Nilavuku En Mel Ennadi Kobam',
    singer: 'Sublahshini, G.V. Prakash Kumar, Dhanush, Arivu',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Dance / Pop',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-neek-yedi',
    title: 'Yedi',
    movie: 'Nilavuku En Mel Ennadi Kobam',
    singer: 'Dhanush, Jonita Gandhi',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Romantic',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-neek-kadhal-fail',
    title: 'Kadhal Fail',
    movie: 'Nilavuku En Mel Ennadi Kobam',
    singer: 'Dhanush',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Youth / Pop',
    accentHex: '#8b5cf6',
  },

  // Idli Kadai (2025) — G.V. Prakash Kumar
  {
    id: 'tm-idli-kadai-enna-sugam',
    title: 'Enna Sugam',
    movie: 'Idli Kadai',
    singer: 'Dhanush, Shweta Mohan',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Melody',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-idli-kadai-enjaami-thandhaane',
    title: 'Enjaami Thandhaane',
    movie: 'Idli Kadai',
    singer: 'Dhanush, Arivu, Sublahshini',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Folk',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-idli-kadai-yen-paattan-saami',
    title: 'Yen Paattan Saami Varum',
    movie: 'Idli Kadai',
    singer: 'Anthony Daasan, Dhanush',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Folk',
    accentHex: '#9d7bff',
  },

  // Kuberaa (2025) — Devi Sri Prasad
  {
    id: 'tm-kuberaa-poyiraa-mama',
    title: 'Poyiraa Mama',
    movie: 'Kuberaa',
    singer: 'Dhanush',
    composer: 'Devi Sri Prasad',
    year: 2025,
    genre: 'Folk / Dance',
    accentHex: '#7b8cde',
  },

  // Veera Dheera Sooran (2025) — G.V. Prakash Kumar
  {
    id: 'tm-vds-kalloorum',
    title: 'Kalloorum',
    movie: 'Veera Dheera Sooran',
    singer: 'Haricharan, Shweta Mohan',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Romantic',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-vds-aaathi-adi-aaathi',
    title: 'Aaathi Adi Aaathi',
    movie: 'Veera Dheera Sooran',
    singer: 'G.V. Prakash Kumar, Sadhika K.R.',
    composer: 'G.V. Prakash Kumar',
    year: 2025,
    genre: 'Folk',
    accentHex: '#7e6af2',
  },

  // Tourist Family (2025) — Sean Roldan
  {
    id: 'tm-tourist-family-aachaley',
    title: 'Aachaley',
    movie: 'Tourist Family',
    singer: 'Sean Roldan',
    composer: 'Sean Roldan',
    year: 2025,
    genre: 'Folk / Feel-Good',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-tourist-family-vaazhndhu-paaru',
    title: 'Vaazhndhu Paaru',
    movie: 'Tourist Family',
    singer: 'S.P. Charan',
    composer: 'Sean Roldan',
    year: 2025,
    genre: 'Melody',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-tourist-family-iragey',
    title: 'Iragey',
    movie: 'Tourist Family',
    singer: 'Vijay Yesudas',
    composer: 'Sean Roldan',
    year: 2025,
    genre: 'Soul',
    accentHex: '#a78bfa',
  },

  // Kudumbasthan (2025) — Vaisagh
  {
    id: 'tm-kudumbasthan-kanna-kattikittu',
    title: 'Kanna Kattikittu',
    movie: 'Kudumbasthan',
    singer: 'G.V. Prakash Kumar',
    composer: 'Vaisagh',
    year: 2025,
    genre: 'Youth / Pop',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-kudumbasthan-zero-balance-hero',
    title: 'Zero Balance Hero',
    movie: 'Kudumbasthan',
    singer: 'Sean Roldan',
    composer: 'Vaisagh',
    year: 2025,
    genre: 'Comedy / Pop',
    accentHex: '#8b5cf6',
  },

  // Bison Kaalamaadan (2025) — Nivas K. Prasanna
  {
    id: 'tm-bison-theekkoluthi',
    title: 'Theekkoluthi',
    movie: 'Bison Kaalamaadan',
    singer: 'Nivas K. Prasanna',
    composer: 'Nivas K. Prasanna',
    year: 2025,
    genre: 'Folk / Anthem',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-bison-rekka-rekka',
    title: 'Rekka Rekka',
    movie: 'Bison Kaalamaadan',
    singer: 'Arivu, Vedan',
    composer: 'Nivas K. Prasanna',
    year: 2025,
    genre: 'Hip-Hop / Folk',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-bison-cheenikkallu',
    title: 'Cheenikkallu',
    movie: 'Bison Kaalamaadan',
    singer: 'Chinmayi Sripada, Vijay Yesudas',
    composer: 'Nivas K. Prasanna',
    year: 2025,
    genre: 'Melody',
    accentHex: '#7c3aed',
  },

  // ==========================================================
  // 2024 Major Releases
  // ==========================================================
  {
    id: 'tm-amaran-hey-minnale',
    title: 'Hey Minnale',
    movie: 'Amaran',
    singer: 'Haricharan, Shweta Mohan',
    composer: 'G.V. Prakash Kumar',
    year: 2024,
    genre: 'Melody',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-amaran-vennilavu-saaral',
    title: 'Vennilavu Saaral',
    movie: 'Amaran',
    singer: 'Kapil Kapilan, Rakshita Suresh',
    composer: 'G.V. Prakash Kumar',
    year: 2024,
    genre: 'Romantic',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-amaran-uyirey',
    title: 'Uyirey',
    movie: 'Amaran',
    singer: 'Nakul Abhyankar, Ramya Bhat Abhyankar',
    composer: 'G.V. Prakash Kumar',
    year: 2024,
    genre: 'Emotional',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-amaran-por-veeran',
    title: 'Por Veeran (Azadi)',
    movie: 'Amaran',
    singer: 'Arivu',
    composer: 'G.V. Prakash Kumar',
    year: 2024,
    genre: 'Anthem',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-vettaiyan-hunter-vantaar',
    title: 'Hunter Vantaar',
    movie: 'Vettaiyan',
    singer: 'Anirudh Ravichander, Siddharth Basrur',
    composer: 'Anirudh Ravichander',
    year: 2024,
    genre: 'Mass',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-raayan-adangatha-asuran',
    title: 'Adangaatha Asuran',
    movie: 'Raayan',
    singer: 'A.R. Rahman, Dhanush',
    composer: 'A.R. Rahman',
    year: 2024,
    genre: 'Mass / Folk',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-raayan-water-packet',
    title: 'Water Packet',
    movie: 'Raayan',
    singer: 'Santhosh Narayanan, Shweta Mohan',
    composer: 'A.R. Rahman',
    year: 2024,
    genre: 'Gaana / Dance',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-raayan-oh-raaya',
    title: 'Oh Raaya',
    movie: 'Raayan',
    singer: 'Ganavya Doraiswamy, A.R. Rahman, Dhanush',
    composer: 'A.R. Rahman',
    year: 2024,
    genre: 'Soul',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-goat-whistle-podu',
    title: 'Whistle Podu',
    movie: 'The Greatest of All Time',
    singer: 'Vijay, Yuvan Shankar Raja',
    composer: 'Yuvan Shankar Raja',
    year: 2024,
    genre: 'Dance / Mass',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-goat-matta',
    title: 'Matta',
    movie: 'The Greatest of All Time',
    singer: 'Yuvan Shankar Raja, Shenbagaraj',
    composer: 'Yuvan Shankar Raja',
    year: 2024,
    genre: 'Dance',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-kanguva-fire-song',
    title: 'Fire Song',
    movie: 'Kanguva',
    singer: 'Senthil Ganesh, V.M. Mahalingam, Deepthi Suresh',
    composer: 'Devi Sri Prasad',
    year: 2024,
    genre: 'Epic / Folk',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-meiyazhagan-poraen-naa-poraen',
    title: 'Poraen Naa Poraen',
    movie: 'Meiyazhagan',
    singer: 'Kamal Haasan, Vijay Narain',
    composer: 'Govind Vasantha',
    year: 2024,
    genre: 'Acoustic Melody',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-meiyazhagan-yaaro-ivan-yaaro',
    title: 'Yaaro Ivan Yaaro',
    movie: 'Meiyazhagan',
    singer: 'Kamal Haasan, Vijay Narain',
    composer: 'Govind Vasantha',
    year: 2024,
    genre: 'Soul',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-lubber-pandhu-chillanjirukkiye',
    title: 'Chillanjirukkiye',
    movie: 'Lubber Pandhu',
    singer: 'Pradeep Kumar, Shivangi Krishnakumar',
    composer: 'Sean Roldan',
    year: 2024,
    genre: 'Romantic',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-lubber-pandhu-aasa-orave',
    title: 'Aasa Orave',
    movie: 'Lubber Pandhu',
    singer: 'Sean Roldan',
    composer: 'Sean Roldan',
    year: 2024,
    genre: 'Folk / Melody',
    accentHex: '#7e6af2',
  },

  // 2020–2023 Releases
  {
    id: 'tm-leo-naa-ready',
    title: 'Naa Ready',
    movie: 'Leo',
    singer: 'Vijay, Anirudh Ravichander, Asal Kolaar',
    composer: 'Anirudh Ravichander',
    year: 2023,
    genre: 'Dance',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-leo-badass',
    title: 'Badass',
    movie: 'Leo',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2023,
    genre: 'Mass',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-jailer-kaavaalaa',
    title: 'Kaavaalaa',
    movie: 'Jailer',
    singer: 'Shilpa Rao, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2023,
    genre: 'Dance',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-jailer-hukum',
    title: 'Hukum - Thalaivar Alappara',
    movie: 'Jailer',
    singer: 'Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2023,
    genre: 'Mass',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-ps1-ponni-nadhi',
    title: 'Ponni Nadhi',
    movie: 'Ponniyin Selvan: I',
    singer: 'A.R. Rahman, A.R. Reihana, Bamba Bakya',
    composer: 'A.R. Rahman',
    year: 2022,
    genre: 'Classical / Folk',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-ps1-chola-chola',
    title: 'Chola Chola',
    movie: 'Ponniyin Selvan: I',
    singer: 'Sathyaprakash, V.M. Mahalingam, Nakul Abhyankar',
    composer: 'A.R. Rahman',
    year: 2022,
    genre: 'Epic',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-vikram-pathala-pathala',
    title: 'Pathala Pathala',
    movie: 'Vikram',
    singer: 'Kamal Haasan, Anirudh Ravichander',
    composer: 'Anirudh Ravichander',
    year: 2022,
    genre: 'Gaana',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-soorarai-kaattu-payale',
    title: 'Kaattu Payale',
    movie: 'Soorarai Pottru',
    singer: 'Dhee',
    composer: 'G.V. Prakash Kumar',
    year: 2020,
    genre: 'Melody',
    accentHex: '#c084fc',
  },
  {
    id: 'tm-karnan-kanda-vara-sollunga',
    title: 'Kanda Vara Sollunga',
    movie: 'Karnan',
    singer: 'Santhosh Narayanan, Kidakuzhi Mariyammal',
    composer: 'Santhosh Narayanan',
    year: 2021,
    genre: 'Folk',
    accentHex: '#7b8cde',
  },

  // 2010s Favorites
  {
    id: 'tm-96-kaathalae-kaathalae',
    title: 'Kaathalae Kaathalae',
    movie: '96',
    singer: 'Chinmayi Sripada, Govind Vasantha',
    composer: 'Govind Vasantha',
    year: 2018,
    genre: 'Romantic',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-ok-kanmani-mental-manadhil',
    title: 'Mental Manadhil',
    movie: 'O Kadhal Kanmani',
    singer: 'A.R. Rahman, Jonita Gandhi',
    composer: 'A.R. Rahman',
    year: 2015,
    genre: 'Modern Melody',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-vtv-hosanna',
    title: 'Hosanna',
    movie: 'Vinnaithaandi Varuvaayaa',
    singer: 'Vijay Prakash, Suzanne D Mello, Blaaze',
    composer: 'A.R. Rahman',
    year: 2010,
    genre: 'Romantic',
    accentHex: '#7c3aed',
  },
  {
    id: 'tm-3-why-this-kolaveri-di',
    title: 'Why This Kolaveri Di',
    movie: '3',
    singer: 'Dhanush',
    composer: 'Anirudh Ravichander',
    year: 2011,
    genre: 'Pop',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-kaththi-selfie-pulla',
    title: 'Selfie Pulla',
    movie: 'Kaththi',
    singer: 'Vijay, Sunidhi Chauhan',
    composer: 'Anirudh Ravichander',
    year: 2014,
    genre: 'Dance',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-asuran-ellu-vaya-pookalaye',
    title: 'Ellu Vaya Pookalaye',
    movie: 'Asuran',
    singer: 'Saindhavi Prakash',
    composer: 'G.V. Prakash Kumar',
    year: 2019,
    genre: 'Folk Melody',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-kaatru-veliyidai-azhagiye',
    title: 'Azhagiye',
    movie: 'Kaatru Veliyidai',
    singer: 'Arjun Chandy, Haricharan, Jonita Gandhi',
    composer: 'A.R. Rahman',
    year: 2017,
    genre: 'Pop / Melody',
    accentHex: '#b07cff',
  },
  {
    id: 'tm-kabali-neruppu-da',
    title: 'Neruppu Da',
    movie: 'Kabali',
    singer: 'Arunraja Kamaraj',
    composer: 'Santhosh Narayanan',
    year: 2016,
    genre: 'Rock / Mass',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-kaaka-muttai-kruppu',
    title: 'Karuppu Nerathazhagi',
    movie: 'Komban',
    singer: 'Velmurugan',
    composer: 'G.V. Prakash Kumar',
    year: 2015,
    genre: 'Folk',
    accentHex: '#8b5cf6',
  },

  // 2000s Modern Classics
  {
    id: 'tm-vaaranam-aayiram-munthinam',
    title: 'Mundhinam Parthene',
    movie: 'Vaaranam Aayiram',
    singer: 'Naresh Iyer, Prashanthini',
    composer: 'Harris Jayaraj',
    year: 2008,
    genre: 'Romantic',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-vaaranam-nenjukkul-peidhidum',
    title: 'Nenjukkul Peidhidum',
    movie: 'Vaaranam Aayiram',
    singer: 'Hariharan, Devan Ekambaram, Prasanna',
    composer: 'Harris Jayaraj',
    year: 2008,
    genre: 'Melody',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-minnale-vaseegara',
    title: 'Vaseegara',
    movie: 'Minnale',
    singer: 'Bombay Jayashri',
    composer: 'Harris Jayaraj',
    year: 2001,
    genre: 'Romantic',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-alaipayuthey-pachai-nirame',
    title: 'Pachai Nirame',
    movie: 'Alaipayuthey',
    singer: 'Hariharan, Clinton Cerejo',
    composer: 'A.R. Rahman',
    year: 2000,
    genre: 'Classical Fusion',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-alaipayuthey-snehithane',
    title: 'Snehithane',
    movie: 'Alaipayuthey',
    singer: 'Sadhana Sargam, Srinivas',
    composer: 'A.R. Rahman',
    year: 2000,
    genre: 'Melody',
    accentHex: '#6366f1',
  },
  {
    id: 'tm-paiyaa-thuli-thuli',
    title: 'Thuli Thuli',
    movie: 'Paiyaa',
    singer: 'Haricharan, Tanvi Shah',
    composer: 'Yuvan Shankar Raja',
    year: 2010,
    genre: 'Melody',
    accentHex: '#9d5cff',
  },
  {
    id: 'tm-7g-kan-pesum-varthaigal',
    title: 'Kan Pesum Varthaigal',
    movie: '7G Rainbow Colony',
    singer: 'Karthik',
    composer: 'Yuvan Shankar Raja',
    year: 2004,
    genre: 'Romantic',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-kaakha-uyirin-uyire',
    title: 'Uyirin Uyire',
    movie: 'Kaakha Kaakha',
    singer: 'KK, Suchitra',
    composer: 'Harris Jayaraj',
    year: 2003,
    genre: 'Romantic',
    accentHex: '#7c3aed',
  },

  // 1980s–1990s Golden Classics
  {
    id: 'tm-roja-pudhu-vellai-mazhai',
    title: 'Pudhu Vellai Mazhai',
    movie: 'Roja',
    singer: 'Sujatha Mohan, Unni Menon',
    composer: 'A.R. Rahman',
    year: 1992,
    genre: 'Classic Melody',
    accentHex: '#7b8cde',
  },
  {
    id: 'tm-roja-kadhal-rojavae',
    title: 'Kadhal Rojave',
    movie: 'Roja',
    singer: 'S.P. Balasubrahmanyam, Sujatha Mohan',
    composer: 'A.R. Rahman',
    year: 1992,
    genre: 'Classic Melody',
    accentHex: '#7b8cde',
  },
  {
    id: 'tm-bombay-uyire-uyire',
    title: 'Uyire Uyire',
    movie: 'Bombay',
    singer: 'Hariharan, K.S. Chithra',
    composer: 'A.R. Rahman',
    year: 1995,
    genre: 'Classic Romantic',
    accentHex: '#a78bfa',
  },
  {
    id: 'tm-minsara-vennilavae',
    title: 'Vennilavae Vennilavae',
    movie: 'Minsara Kanavu',
    singer: 'Hariharan, Sadhana Sargam',
    composer: 'A.R. Rahman',
    year: 1997,
    genre: 'Classic Melody',
    accentHex: '#8b5cf6',
  },
  {
    id: 'tm-thalapathi-kaattu-kuyilu',
    title: 'Kaattu Kuyilu Manasukkulle',
    movie: 'Thalapathi',
    singer: 'S.P. Balasubrahmanyam, K.J. Yesudas',
    composer: 'Ilaiyaraaja',
    year: 1991,
    genre: 'Classic Folk',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-thalapathi-sundari-kannal',
    title: 'Sundari Kannal Oru Sethi',
    movie: 'Thalapathi',
    singer: 'S.P. Balasubrahmanyam, S. Janaki',
    composer: 'Ilaiyaraaja',
    year: 1991,
    genre: 'Classic Romantic',
    accentHex: '#9d7bff',
  },
  {
    id: 'tm-mouna-ragam-mandram-vandha',
    title: 'Mandram Vandha Thendralukku',
    movie: 'Mouna Ragam',
    singer: 'S.P. Balasubrahmanyam',
    composer: 'Ilaiyaraaja',
    year: 1986,
    genre: 'Classic Melody',
    accentHex: '#7e6af2',
  },
  {
    id: 'tm-nayakan-thenpandi-cheemayile',
    title: 'Thenpandi Cheemayile',
    movie: 'Nayakan',
    singer: 'Ilaiyaraaja, Kamal Haasan',
    composer: 'Ilaiyaraaja',
    year: 1987,
    genre: 'Classic Folk',
    accentHex: '#6366f1',
  },
];

export const TAMIL_MOVIE_SONGS: Track[] = SEED_SONGS.map((s, idx) => ({
  id: s.id,
  title: s.title,
  artist: `${s.singer} · ${s.composer}`,
  singer: s.singer,
  composer: s.composer,
  lyricist: s.lyricist,
  movie: s.movie,
  albumId: `tm-movie-${slugId(s.movie)}`,
  albumTitle: s.movie,
  coverUrl: s.coverUrl ?? '',
  durationSec: s.durationSec ?? 30,
  fullDurationSec: s.durationSec,
  year: s.year,
  genre: s.genre,
  language: 'Tamil',
  accentHex: s.accentHex,
  trackNumber: idx + 1,
  description:
    s.description ??
    `From the Tamil film “${s.movie}” (${s.year}). Composed by ${s.composer}. Playback uses official authorized services only.`,
  isExternal: true,
  externalService: 'apple-music',
  youtubeVideoId: s.youtubeVideoId,
  youtubeUrl: s.youtubeUrl,
  youtubeChannel: s.youtubeChannel,
  youtubeVerifiedOfficial: s.youtubeVerifiedOfficial,
  synth: EXTERNAL_SYNTH_STUB,
}));

export function matchesTamilEra(year: number, era: TamilEra): boolean {
  if (era === 'All') return true;
  if (era === '2026 Latest') return year >= 2026;
  if (era === '2025 Hits') return year === 2025;
  if (era === '2024 Hits') return year === 2024;
  if (era === '2020-2023') return year >= 2020 && year <= 2023;
  if (era === '2010s') return year >= 2010 && year <= 2019;
  if (era === '2000s') return year >= 2000 && year <= 2009;
  if (era === '1990s') return year >= 1990 && year <= 1999;
  if (era === '1980s') return year >= 1980 && year <= 1989;
  if (era === '1970s') return year >= 1970 && year <= 1979;
  if (era === '1960s') return year >= 1960 && year <= 1969;
  if (era === '1950s') return year >= 1950 && year <= 1959;
  return true;
}

export interface TamilMovieGroup {
  movie: string;
  composer: string;
  year: number;
  accentHex: string;
  songs: Track[];
}

export function getTamilMovieGroups(songs: Track[] = TAMIL_MOVIE_SONGS): TamilMovieGroup[] {
  const map = new Map<string, TamilMovieGroup>();
  songs.forEach((song) => {
    const key = song.movie || song.albumTitle;
    const existing = map.get(key);
    if (existing) {
      existing.songs.push(song);
    } else {
      map.set(key, {
        movie: key,
        composer: song.composer || song.artist,
        year: song.year,
        accentHex: song.accentHex,
        songs: [song],
      });
    }
  });
  return Array.from(map.values()).sort((a, b) => b.year - a.year);
}

export function getTamilComposers(songs: Track[] = TAMIL_MOVIE_SONGS): string[] {
  const set = new Set<string>();
  songs.forEach((s) => {
    if (s.composer) set.add(s.composer);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getTamilArtistsAndComposers(
  songs: Track[] = TAMIL_MOVIE_SONGS
): { name: string; role: 'Composer' | 'Singer'; songCount: number; accentHex: string }[] {
  const counts = new Map<string, { role: 'Composer' | 'Singer'; count: number; accentHex: string }>();

  songs.forEach((s) => {
    if (s.composer) {
      const prev = counts.get(s.composer);
      counts.set(s.composer, {
        role: 'Composer',
        count: (prev?.count ?? 0) + 1,
        accentHex: prev?.accentHex ?? s.accentHex,
      });
    }
    if (s.singer) {
      s.singer
        .split(',')
        .map((n) => n.replace(/\(AI\)/gi, '').trim())
        .filter(Boolean)
        .forEach((name) => {
          const prev = counts.get(name);
          if (prev?.role === 'Composer') return;
          counts.set(name, {
            role: 'Singer',
            count: (prev?.count ?? 0) + 1,
            accentHex: prev?.accentHex ?? s.accentHex,
          });
        });
    }
  });

  return Array.from(counts.entries())
    .map(([name, info]) => ({
      name,
      role: info.role,
      songCount: info.count,
      accentHex: info.accentHex,
    }))
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'Composer' ? -1 : 1;
      return b.songCount - a.songCount;
    });
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(320|128|192|256)?\s*kbps\b|\bmp3\b|\bflac\b|\bm4a\b|\bwav\b|\bogg\b|\bmasstamilan\b|\bisaimini\b|\bstarmusiq\b|\bpagalworld\b|\bofficial\b|\baudio\b|\blyric(al)?\b|\bvideo\b|\bhd\b|\bfull\b|\bsong\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Smart filename matcher for bulk local audio imports.
 * Automatically links user-owned MP3/M4A/WAV files whose filenames match a Tamil catalogue track.
 */
export function matchFilenameToTamilSong(
  fileName: string,
  catalog: Track[] = TAMIL_MOVIE_SONGS
): Track | null {
  const base = fileName.replace(/\.[^/.]+$/, '');
  const norm = normalizeMatchText(base);
  if (!norm || norm.length < 3) return null;

  const fileTokens = new Set(norm.split(' ').filter((w) => w.length >= 2));
  let bestSong: Track | null = null;
  let bestScore = 0;

  for (const song of catalog) {
    const titleNorm = normalizeMatchText(song.title);
    if (!titleNorm || titleNorm.length < 3) continue;

    // Exact substring match on the song title is a strong signal
    if (norm === titleNorm) {
      return song;
    }

    const titleTokens = titleNorm.split(' ').filter((w) => w.length >= 2);
    if (titleTokens.length === 0) continue;

    const hits = titleTokens.filter((t) => fileTokens.has(t)).length;
    let score = hits / titleTokens.length;

    // Slight boost if movie name also appears in filename
    const movieNorm = normalizeMatchText(song.movie || '');
    if (movieNorm && movieNorm.length >= 3 && norm.includes(movieNorm)) {
      score += 0.25;
    }

    // Require strong title coverage (never falsely link short partial words)
    if (norm.includes(titleNorm) && titleNorm.length >= 5) {
      score = Math.max(score, 0.9);
    }

    if (score >= 0.8 && score > bestScore) {
      bestScore = score;
      bestSong = song;
    }
  }

  return bestSong;
}
