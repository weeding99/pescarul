import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { DEFAULT_SETTINGS } from '../src/config/settings.js';
import { GiftConfigStore } from '../src/config/gifts.js';
import { EventBus } from '../src/utils/EventBus.js';
import { Logger } from '../src/utils/Logger.js';
import { GameState } from '../src/game/GameState.js';
import { FishingSystem } from '../src/game/FishingSystem.js';
import { Leaderboard } from '../src/game/Leaderboard.js';
import { EventRouter } from '../src/game/EventRouter.js';
import { EventNormalizer } from '../src/integrations/EventNormalizer.js';
import { TikFinityClient } from '../src/integrations/tikfinity.js';
import { MusicManager } from '../src/audio/MusicManager.js';
import { TTSManager } from '../src/audio/TTSManager.js';
import { FishSystem } from '../src/game/FishSystem.js';
import * as THREE from 'three';

const giftsJson = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'config/gifts.json'), 'utf-8')
);

function createMockSubsystems() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const logger = new Logger(100);
  const bus = new EventBus(logger);
  const giftStore = new GiftConfigStore(bus, logger);
  giftStore.loadSync(giftsJson.gifts);

  const gameState = new GameState(settings, bus);
  const leaderboard = new Leaderboard(bus);

  // Mock 3D obstacle subsystems with exact independent state semantics
  const frogState = { active: false, remainingSec: 0, severity: 0 };
  const frogSystem = {
    triggerInvasion(dur = 20, strong = false) {
      frogState.active = true;
      frogState.remainingSec = Math.max(frogState.remainingSec, dur);
      frogState.severity = Math.max(frogState.severity, strong ? 2 : 1);
    },
    clearFrogs() {
      const was = frogState.active;
      frogState.active = false;
      frogState.remainingSec = 0;
      frogState.severity = 0;
      return was;
    },
    getProbabilityPenalty: () => (frogState.active ? 0.14 : 0),
    getState: () => ({ ...frogState, count: frogState.active ? 4 : 0 })
  };

  const boatState = { active: false, remainingSec: 0 };
  const boatSystem = {
    triggerBoat(dur = 25) {
      boatState.active = true;
      boatState.remainingSec = Math.max(boatState.remainingSec, dur);
    },
    clearBoat() {
      const was = boatState.active;
      boatState.active = false;
      boatState.remainingSec = 0;
      return was;
    },
    getProbabilityPenalty: () => (boatState.active ? 0.18 : 0),
    getState: () => ({ ...boatState })
  };

  const weatherTimers = { clouds: 0, rain: 0, storm: 0 };
  const weatherSystem = {
    activateClouds(d = 25) { weatherTimers.clouds = Math.max(weatherTimers.clouds, d); },
    activateRain(d = 25) { weatherTimers.rain = Math.max(weatherTimers.rain, d); weatherTimers.clouds = Math.max(weatherTimers.clouds, d); },
    activateStorm(d = 30) { weatherTimers.storm = Math.max(weatherTimers.storm, d); weatherTimers.rain = Math.max(weatherTimers.rain, d); weatherTimers.clouds = Math.max(weatherTimers.clouds, d); },
    clearStorm() {
      const had = weatherTimers.clouds > 0 || weatherTimers.rain > 0 || weatherTimers.storm > 0;
      weatherTimers.clouds = 0;
      weatherTimers.rain = 0;
      weatherTimers.storm = 0;
      return had;
    },
    getState: () => ({
      cloudsActive: weatherTimers.clouds > 0,
      rainActive: weatherTimers.rain > 0,
      stormActive: weatherTimers.storm > 0
    })
  };

  const effectManager = {
    stonesSpawned: 0,
    spawnSplash() {},
    spawnRipple() {},
    spawnThrownStone() { this.stonesSpawned++; },
    spawnBurst() {},
    spawnBeam() {}
  };

  const fishingSystem = new FishingSystem({
    settings,
    gameState,
    fishSystem: { startAttemptApproach() {}, endAttemptApproach() {}, spawnCaptureLeap() {} },
    frogSystem,
    boatSystem,
    weatherSystem,
    effectManager,
    bus,
    logger
  });

  const musicManager = new MusicManager({ settings, bus, logger });
  musicManager.setLibraryTracks([
    { filename: 'Pescarul - Seara pe Lac.wav', title: 'Pescarul - Seara pe Lac' },
    { filename: 'Valuri - Dimineata Linistita.wav', title: 'Valuri - Dimineata Linistita' }
  ]);

  const ttsManager = new TTSManager({ settings, bus, logger });
  const sfxManager = { play() {} };
  const normalizer = new EventNormalizer({ dedupeWindowMs: 4000 });

  const router = new EventRouter({
    settings,
    giftStore,
    gameState,
    fishingSystem,
    weatherSystem,
    frogSystem,
    boatSystem,
    effectManager,
    leaderboard,
    musicManager,
    ttsManager,
    sfxManager,
    bus,
    logger
  });

  return {
    settings,
    bus,
    logger,
    giftStore,
    gameState,
    leaderboard,
    frogSystem,
    boatSystem,
    weatherSystem,
    effectManager,
    fishingSystem,
    musicManager,
    ttsManager,
    normalizer,
    router
  };
}

test('Acceptance 1 & 2 & 3: Simultaneous, 10 consecutive, and 100 rapid events process non-blocking', () => {
  const ctx = createMockSubsystems();
  const gifts = ['Rose', 'GG', 'Bubble Gum', 'Swan', 'Boxing Gloves', 'Perfume', 'Love You', 'Sun', 'Heart Me', 'Doughnut'];

  // 2 simultaneous gifts
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'U1', giftName: 'Bubble Gum' } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'U2', giftName: 'Swan' } }));
  ctx.router.flush(40);
  assert.equal(ctx.frogSystem.getState().active, true);
  assert.equal(ctx.boatSystem.getState().active, true);

  // 10 consecutive gifts
  for (let i = 0; i < 10; i++) {
    ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: `C${i}`, giftName: gifts[i] } }));
  }
  ctx.router.flush(40);
  assert.equal(ctx.gameState.stats.totalGiftsProcessed, 12);

  // 100 rapid events
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) {
    ctx.router.ingest(
      ctx.normalizer.normalize(
        i % 2 === 0
          ? { event: 'like', data: { uniqueId: `Tap${i % 8}`, likeCount: 3 } }
          : { event: 'gift', data: { uniqueId: `Gift${i % 8}`, giftName: gifts[i % gifts.length] } }
      )
    );
  }
  while (ctx.router.queue.size() > 0) {
    ctx.router.flush(40);
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 500, `100 events took too long: ${elapsedMs}ms`);
  assert.equal(ctx.gameState.stats.totalEventsProcessed, 112);
});

test('Acceptance 4 & 5: Independent obstacle counteractions (Frogs vs Boat vs Storm)', () => {
  const ctx = createMockSubsystems();
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'H1', giftName: 'Bubble Gum' } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'H2', giftName: 'Swan' } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'H3', giftName: 'Boxing Gloves' } }));
  ctx.router.flush(40);

  assert.equal(ctx.frogSystem.getState().active, true);
  assert.equal(ctx.boatSystem.getState().active, true);
  assert.equal(ctx.weatherSystem.getState().stormActive, true);

  // Clear frogs ONLY -> boat and storm remain active
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'P1', giftName: 'Love You' } }));
  ctx.router.flush(40);
  assert.equal(ctx.frogSystem.getState().active, false);
  assert.equal(ctx.boatSystem.getState().active, true);
  assert.equal(ctx.weatherSystem.getState().stormActive, true);

  // Re-add frogs, then clear storm ONLY -> frogs and boat remain active
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'H1', giftName: 'Bubble Gum' } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'P2', giftName: 'Sun' } }));
  ctx.router.flush(40);
  assert.equal(ctx.weatherSystem.getState().stormActive, false);
  assert.equal(ctx.weatherSystem.getState().rainActive, false);
  assert.equal(ctx.weatherSystem.getState().cloudsActive, false);
  assert.equal(ctx.frogSystem.getState().active, true);
  assert.equal(ctx.boatSystem.getState().active, true);
});

test('Acceptance 6 & 9 & 10: Fishing attempts last 5s, never guaranteed, emit fish image + username + weight', () => {
  const ctx = createMockSubsystems();
  // Even with massive buffs, probability is capped <= 95% (never 100%)
  ctx.gameState.addBuff('b1', 'A', 0.40, 30);
  ctx.gameState.addBuff('b2', 'B', 0.40, 30);
  assert.ok(ctx.fishingSystem.computeProbability() <= 0.95);

  // Force deterministic win on roll 0.01
  ctx.fishingSystem.rng = () => 0.01;
  let caughtEvent = null;
  ctx.bus.on('fishing:caught', (ev) => { caughtEvent = ev; });

  ctx.fishingSystem.requestAttempt({ username: 'PescarulPro', source: 'gift' });
  // Step 4.5 seconds -> still active (attempt lasts 5.0 seconds)
  ctx.fishingSystem.update(4.5);
  assert.equal(ctx.fishingSystem.activeAttempts.length, 1);
  assert.equal(caughtEvent, null);

  // Step remaining 0.6s -> resolves at 5s
  ctx.fishingSystem.update(0.6);
  assert.equal(ctx.fishingSystem.activeAttempts.length, 0);
  assert.ok(caughtEvent !== null);
  assert.equal(caughtEvent.username, 'PescarulPro');
  assert.ok(caughtEvent.species.image.startsWith('/fish/'));
  assert.ok(caughtEvent.weightKg >= caughtEvent.species.minKg);
  assert.ok(caughtEvent.weightKg <= caughtEvent.species.maxKg);

  // Force deterministic loss when roll = 0.99 (even with max buffs, 0.99 > 0.95)
  ctx.fishingSystem.rng = () => 0.99;
  let escaped = false;
  ctx.bus.on('fishing:escaped', () => { escaped = true; });
  ctx.fishingSystem.requestAttempt({ username: 'PescarulPro', source: 'gift' });
  ctx.fishingSystem.update(5.1);
  assert.equal(escaped, true);
});

test('TapTap threshold is accumulated per user and updates TOP 5 leaderboards', () => {
  const ctx = createMockSubsystems();
  ctx.settings.fishing.tapsPerFishing = 10;

  // User A spam does not block User B
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserA', likeCount: 2 } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserA', likeCount: 3 } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserB', likeCount: 10 } }));
  ctx.router.flush(40);

  // All valid likes are accumulated without loss!
  const topTaps = ctx.leaderboard.getTopTaps(5);
  assert.equal(topTaps[0].username, 'UserB');
  assert.equal(topTaps[0].totalTaps, 10);
  assert.equal(topTaps[1].username, 'UserA');
  assert.equal(topTaps[1].totalTaps, 5);

  // The threshold is individual: UserD's likes cannot complete UserC's progress.
  const beforeCount = ctx.fishingSystem.activeAttempts.length;
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserC', likeCount: 1 } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserD', likeCount: 9 } }));
  ctx.router.flush(10);
  assert.equal(ctx.fishingSystem.activeAttempts.length, beforeCount);

  // UserC reaches exactly 10 likes across two separate batches and gets one attempt.
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'like', data: { uniqueId: 'UserC', likeCount: 9 } }));
  ctx.router.flush(10);
  assert.equal(ctx.fishingSystem.activeAttempts.length, beforeCount + 1);

  // TOP 5 DONATORS & TOP 5 PESCARI (biggest catch per fisherman)
  for (let i = 1; i <= 6; i++) {
    ctx.leaderboard.addDonation(`Donor${i}`, i * 10);
  }
  const topDonors = ctx.leaderboard.getTopDonors(5);
  assert.equal(topDonors.length, 5);
  assert.equal(topDonors[0].username, 'Donor6');
  assert.equal(topDonors[0].totalCoins, 60);

  ctx.leaderboard.recordCatch('Andrei', { name: 'Babușcă', rarity: 'Comun' }, 0.6);
  ctx.leaderboard.recordCatch('Andrei', { name: 'Crap Trofeu', rarity: 'Trofeu' }, 18.4);
  ctx.leaderboard.recordCatch('Andrei', { name: 'Caras', rarity: 'Comun' }, 1.1); // smaller than 18.4, keeps 18.4
  ctx.leaderboard.recordCatch('Maria', { name: 'Morun Legendar', rarity: 'Legendar' }, 42.5);
  const topFishermen = ctx.leaderboard.getTopFishermen(5);
  assert.equal(topFishermen[0].username, 'Maria');
  assert.equal(topFishermen[0].weightKg, 42.5);
  assert.equal(topFishermen[1].username, 'Andrei');
  assert.equal(topFishermen[1].weightKg, 18.4);
});

test('Acceptance 13 & 14: Music dedication queue & non-blocking TTS', () => {
  const ctx = createMockSubsystems();
  // Send dedication gift
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'Remus', giftName: 'Microphone', diamondCount: 25 } }));
  ctx.router.flush(10);
  assert.equal(ctx.gameState.hasPendingDedication('Remus'), true);

  // Send !piesa command within 45s
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'chat', data: { uniqueId: 'Remus', comment: '!piesa Pescarul - Seara pe Lac' } }));
  ctx.router.flush(10);
  const mState = ctx.musicManager.getState();
  assert.equal(mState.current?.username, 'Remus');
  assert.equal(mState.current?.displayTitle, 'Pescarul - Seara pe Lac');

  // Unavailable song does not crash and logs unavailable
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'gift', data: { uniqueId: 'Remus', giftName: 'Microphone', diamondCount: 25 } }));
  ctx.router.ingest(ctx.normalizer.normalize({ event: 'chat', data: { uniqueId: 'Remus', comment: '!piesa Unknown - Song' } }));
  ctx.router.flush(10);
  assert.equal(ctx.musicManager.getState().unavailableHistory.length, 1);

  // TTS non-blocking bounded queue
  for (let i = 0; i < 20; i++) {
    ctx.ttsManager.enqueue(`Mesaj ${i}`, 'normal');
  }
  assert.ok(ctx.ttsManager.getState().queueSize <= ctx.settings.tts.maxQueueSize);
});

test('Acceptance 16 & Combo deduplication: Malformed JSON & repeat-end handling', () => {
  const ctx = createMockSubsystems();
  const client = new TikFinityClient({
    url: 'ws://127.0.0.1:21213/',
    normalizer: ctx.normalizer,
    onEvent: (ev) => ctx.router.ingest(ev),
    bus: ctx.bus,
    logger: ctx.logger
  });

  // Malformed JSON never crashes
  assert.doesNotThrow(() => client.ingestRawTestPayload('{bad json'));

  // Combo gift progression: repeatCount 1 (repeatEnd false) -> repeatCount 2 (repeatEnd false) -> repeatEnd true (repeatCount 2)
  client.ingestRawTestPayload(JSON.stringify({
    event: 'gift',
    data: { uniqueId: 'ComboUser', giftName: 'Rose', giftType: 1, repeatCount: 1, repeatEnd: false, diamondCount: 1 }
  }));
  client.ingestRawTestPayload(JSON.stringify({
    event: 'gift',
    data: { uniqueId: 'ComboUser', giftName: 'Rose', giftType: 1, repeatCount: 2, repeatEnd: false, diamondCount: 1 }
  }));
  // Final repeatEnd=true with same count 2 should NOT double-trigger!
  client.ingestRawTestPayload(JSON.stringify({
    event: 'gift',
    data: { uniqueId: 'ComboUser', giftName: 'Rose', giftType: 1, repeatCount: 2, repeatEnd: true, diamondCount: 1 }
  }));

  ctx.router.flush(20);
  assert.equal(ctx.gameState.stats.totalGiftsProcessed, 2);
  const topDonors = ctx.leaderboard.getTopDonors(5);
  assert.equal(topDonors[0].totalCoins, 2);
});

test('FishSystem 3D capture leap & approach update cleanly without throwing', () => {
  const scene = new THREE.Scene();
  const fishSystem = new FishSystem(scene);
  const species = { id: 'common_carp', name: 'Crap comun', colorHex: '#b8833e', accentHex: '#e3b46b', sizeScale: 1.1 };

  fishSystem.startAttemptApproach(1, species, { x: 0.25, y: 0, z: -3.1 });
  fishSystem.update(0.016, 0.5);
  fishSystem.endAttemptApproach(1);

  fishSystem.spawnCaptureLeap(
    species,
    { x: 0.25, y: -0.1, z: -3.1 },
    { x: 0.4, y: 1.4, z: 1.6 }
  );
  // Step full 1.25s leap duration to verify zero errors and proper cleanup
  for (let i = 0; i < 80; i++) {
    fishSystem.update(0.016, i * 0.016);
  }
  assert.equal(fishSystem.leapingFish.length, 0);
  fishSystem.dispose();
});
