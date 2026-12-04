export const DEFAULT_SETTINGS = {
  branding: {
    liveTitle: 'Balta Elvetiana'
  },
  tikfinity: {
    wsUrl: 'ws://127.0.0.1:21213/',
    autoConnect: true,
    autoReconnect: true,
    reconnectDelayMs: 3000,
    dedupeWindowMs: 4000
  },
  fishing: {
    attemptDurationSec: 10.0,
    baseCatchProbability: 0.21,
    minProbability: 0.05,
    maxProbability: 0.95,
    maxConcurrentAttempts: 3,
    tapsPerFishing: 50, // Like-uri necesare per utilizator pentru o încercare de pescuit
    tapCooldownMs: 0
  },
  weather: {
    timeOfDay: 'day', // 'day' | 'sunset' | 'auto'
    autoCycleSeconds: 180
  },
  tts: {
    enabled: true,
    volume: 0.9,
    rate: 1.05,
    pitch: 1.0,
    preferRomanian: true,
    maxQueueSize: 15,
    readGifts: true,
    readCaptures: true,
    readEscapes: true,
    readDedications: true,
    readComments: true,
    readAttempts: true
  },
  music: {
    enabled: true,
    volume: 0.45,
    maxTrackDurationSec: 120,
    fadeDurationSec: 2.0,
    dedicationWindowSec: 45
  },
  obs: {
    transparentBackground: false,
    aspectRatio: '9:16',
    resolutionWidth: 1080,
    resolutionHeight: 1920
  },
  graphics: {
    pixelRatioCap: 1.5, // Balanced for MacBook Air M1 8GB stability
    shadowsEnabled: true,
    particleDensity: 1.0
  }
};

export const ACTION_CATALOG = [
  { id: 'SMALL_BAIT_BONUS', label: 'Bonus mic nadă (+6%)', team: 'PESCARII' },
  { id: 'BAIT_BONUS', label: 'Nadă (+10%)', team: 'PESCARII' },
  { id: 'FISHING_BOOST', label: 'Atractant puternic (+16%)', team: 'PESCARII' },
  { id: 'SPECIAL_BAIT', label: 'Nadă specială (+22%)', team: 'PESCARII' },
  { id: 'MEDIUM_FISH_ATTEMPT', label: 'Încercare pește mediu', team: 'PESCARII' },
  { id: 'LARGE_FISH_ATTEMPT', label: 'Încercare pește mare', team: 'PESCARII' },
  { id: 'RARE_FISH_ATTEMPT', label: 'Încercare pește rar', team: 'PESCARII' },
  { id: 'TROPHY_FISH_ATTEMPT', label: 'Încercare pește trofeu', team: 'PESCARII' },
  { id: 'LEGENDARY_FISH_ATTEMPT', label: 'Încercare pește legendar', team: 'PESCARII' },
  { id: 'CLEAR_FROGS', label: 'Alungă DOAR broaștele', team: 'PESCARII' },
  { id: 'CLEAR_BOAT', label: 'Alungă DOAR barca', team: 'PESCARII' },
  { id: 'CLEAR_STORM', label: 'Curăță cerul (nori/ploaie/furtună)', team: 'PESCARII' },
  { id: 'MUSIC_DEDICATION', label: 'Activează dedicație muzicală', team: 'PESCARII' },
  { id: 'THROW_STONES', label: 'Aruncă pietre în apă', team: 'HATERII' },
  { id: 'FROG_INVASION', label: 'Invazie broaște', team: 'HATERII' },
  { id: 'STRONG_FROG_INVASION', label: 'Invazie puternică broaște', team: 'HATERII' },
  { id: 'CLOUDS', label: 'Nori întunecați', team: 'HATERII' },
  { id: 'RAIN', label: 'Ploaie', team: 'HATERII' },
  { id: 'STORM', label: 'Furtună cu fulgere', team: 'HATERII' },
  { id: 'BOAT_INVASION', label: 'Invazie barcă', team: 'HATERII' }
];

export const FISH_SPECIES = [
  {
    id: 'roach',
    name: 'Babușcă',
    englishName: 'Roach',
    rarity: 'Comun',
    rarityTier: 1,
    catchWeightMultiplier: 1.0,
    minKg: 0.15,
    maxKg: 0.85,
    image: '/fish/roach.png',
    colorHex: '#a9bcc6',
    accentHex: '#d45d3a',
    sizeScale: 0.72
  },
  {
    id: 'crucian_carp',
    name: 'Caras',
    englishName: 'Crucian carp',
    rarity: 'Comun',
    rarityTier: 1,
    catchWeightMultiplier: 0.96,
    minKg: 0.35,
    maxKg: 1.80,
    image: '/fish/crucian_carp.png',
    colorHex: '#c99f53',
    accentHex: '#8d6428',
    sizeScale: 0.86
  },
  {
    id: 'common_carp',
    name: 'Crap comun',
    englishName: 'Common carp',
    rarity: 'Mediu',
    rarityTier: 2,
    catchWeightMultiplier: 0.88,
    minKg: 1.50,
    maxKg: 7.50,
    image: '/fish/common_carp.png',
    colorHex: '#b8833e',
    accentHex: '#e3b46b',
    sizeScale: 1.1
  },
  {
    id: 'pike',
    name: 'Știucă',
    englishName: 'Pike',
    rarity: 'Mediu',
    rarityTier: 2,
    catchWeightMultiplier: 0.82,
    minKg: 1.20,
    maxKg: 8.40,
    image: '/fish/pike.png',
    colorHex: '#4f7344',
    accentHex: '#b8c87a',
    sizeScale: 1.25
  },
  {
    id: 'zander',
    name: 'Șalău',
    englishName: 'Zander',
    rarity: 'Rar',
    rarityTier: 3,
    catchWeightMultiplier: 0.76,
    minKg: 1.40,
    maxKg: 6.80,
    image: '/fish/zander.png',
    colorHex: '#6c7c73',
    accentHex: '#c7d3c4',
    sizeScale: 1.18
  },
  {
    id: 'catfish',
    name: 'Somn',
    englishName: 'Catfish',
    rarity: 'Rar',
    rarityTier: 3,
    catchWeightMultiplier: 0.72,
    minKg: 3.00,
    maxKg: 24.00,
    image: '/fish/catfish.png',
    colorHex: '#3f423d',
    accentHex: '#85887b',
    sizeScale: 1.45
  },
  {
    id: 'trophy_carp',
    name: 'Crap Trofeu',
    englishName: 'Trophy carp',
    rarity: 'Trofeu',
    rarityTier: 4,
    catchWeightMultiplier: 0.65,
    minKg: 10.00,
    maxKg: 26.50,
    image: '/fish/trophy_carp.png',
    colorHex: '#d49a35',
    accentHex: '#ffd97d',
    sizeScale: 1.55
  },
  {
    id: 'legendary_fish',
    name: 'Morun Legendar',
    englishName: 'Legendary fish',
    rarity: 'Legendar',
    rarityTier: 5,
    catchWeightMultiplier: 0.52,
    minKg: 25.00,
    maxKg: 68.00,
    image: '/fish/legendary_fish.png',
    colorHex: '#1b6d7c',
    accentHex: '#67f2e4',
    sizeScale: 1.9
  }
];

const SETTINGS_STORAGE_KEY = 'pescarul_settings_v2';

export function loadSettings() {
  try {
    if (typeof localStorage === 'undefined') return structuredClone(DEFAULT_SETTINGS);
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw);
    return deepMerge(structuredClone(DEFAULT_SETTINGS), parsed);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}
