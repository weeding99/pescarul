import { EventQueue } from '../utils/EventQueue.js';

/**
 * Central non-blocking event router shared identically by TikFinity WebSocket events
 * and the ADMIN Event Simulator.
 *
 * Separates ingestion -> bounded FIFO queue -> independent subsystem dispatch:
 * GameState, FishingSystem, WeatherSystem, FrogSystem, BoatSystem, EffectManager,
 * Leaderboard, MusicManager, and TTSManager.
 */
export class EventRouter {
  constructor({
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
    logger,
    rng = Math.random
  }) {
    this.settings = settings;
    this.giftStore = giftStore;
    this.gameState = gameState;
    this.fishingSystem = fishingSystem;
    this.weatherSystem = weatherSystem;
    this.frogSystem = frogSystem;
    this.boatSystem = boatSystem;
    this.effectManager = effectManager;
    this.leaderboard = leaderboard;
    this.musicManager = musicManager;
    this.ttsManager = ttsManager;
    this.sfxManager = sfxManager;
    this.bus = bus;
    this.logger = logger;
    this.rng = rng;
    this.userTapProgress = new Map(); // like-uri acumulate separat pentru fiecare spectator

    this.queue = new EventQueue({
      maxSize: 600,
      onError: (err, item) => {
        this.logger?.error('EventRouter', `Eroare procesare eveniment (${item?.type}): ${err.message}`);
      }
    });
  }

  /**
   * Enqueues any normalized internal event without blocking.
   */
  ingest(event) {
    if (!event || typeof event !== 'object') return false;
    return this.queue.enqueue(event);
  }

  /**
   * Flushes up to maxPerFrame events cleanly inside the frame loop.
   */
  flush(maxPerFrame = 40) {
    return this.queue.drain((ev) => this.processEvent(ev), maxPerFrame);
  }

  processEvent(event) {
    this.gameState.stats.totalEventsProcessed++;

    if (event.type === 'gift') {
      this._handleGift(event);
    } else if (event.type === 'like') {
      this._handleLike(event);
    } else if (event.type === 'comment') {
      this._handleComment(event);
    }
  }

  _handleLike(event) {
    const username = event.username || 'Spectator';
    const likeCount = Math.max(1, Number(event.likeCount || 1));
    const key = String(username).trim().toLowerCase() || 'spectator';

    // Clasamentul contabilizează toate like-urile, independent de pragul de pescuit.
    this.leaderboard?.addTaps(username, likeCount, event.avatarUrl || null);
    this.gameState.stats.totalTapsValid += likeCount;

    // Prag individual: like-urile unui spectator nu se combină cu ale altuia.
    const threshold = Math.max(1, Math.min(10000, Math.floor(Number(this.settings.fishing?.tapsPerFishing ?? 10))));
    const previous = this.userTapProgress.get(key) || 0;
    const accumulated = previous + likeCount;
    const attemptsToTrigger = Math.floor(accumulated / threshold);
    this.userTapProgress.set(key, accumulated % threshold);

    // Evită rafalele mari la batch-uri agregate, păstrând progresul rămas pentru următoarele like-uri.
    const attemptsThisEvent = Math.min(attemptsToTrigger, 3);
    for (let i = 0; i < attemptsThisEvent; i++) {
      this.fishingSystem?.requestAttempt({ username, source: 'tap' });
      this.sfxManager?.play('cast');
      if (this.settings.tts?.readAttempts !== false) {
        this.ttsManager?.enqueue(`${username} a atins pragul de ${threshold} TapTap și a aruncat undița!`, 'low');
      }
    }

    if (this.userTapProgress.size > 3000) {
      const oldestKey = this.userTapProgress.keys().next().value;
      this.userTapProgress.delete(oldestKey);
    }
  }

  _handleComment(event) {
    const username = event.username || 'Spectator';
    const text = (event.comment || '').trim();
    if (!text) return;

    this.bus?.emit('comment:received', { username, text, timestamp: event.timestamp });

    // Music dedication syntax: !piesa Artist - Titlu
    const match = text.match(/^!piesa\s+(.+)$/i);
    if (match) {
      const hasWindow = this.gameState.consumeDedicationWindow(username);
      if (!hasWindow) {
        this.logger?.info('Music', `${username} a scris !piesa fără cadou activ de dedicație.`);
        return;
      }

      const query = match[1].trim();
      const result = this.musicManager?.requestDedication(username, query);
      if (result) {
        const displayTitle = result.displayTitle || query;
        const bannerText = `${username.toUpperCase()} A DEDICAT: ${displayTitle.toUpperCase()}`;
        this.bus?.emit('music:dedication_live', {
          username,
          query,
          displayTitle,
          found: result.found
        });
        if (result.found) {
          this.gameState.setTransientBanner(bannerText, 'music', 5.0);
          if (this.settings.tts?.readDedications !== false) {
            this.ttsManager?.enqueue(`${username} a dedicat melodia ${displayTitle}`, 'normal');
          }
        } else {
          this.gameState.setTransientBanner(`${bannerText} (INDISPONIBILĂ)`, 'warn', 4.0);
          if (this.settings.tts?.readDedications !== false) {
            this.ttsManager?.enqueue(`${username} a cerut melodia ${displayTitle}, dar nu este în bibliotecă.`, 'normal');
          }
        }
      }
      return;
    }

    if (this.settings.tts?.readComments !== false && text.length <= 160) {
      this.ttsManager?.enqueue(`${username} spune: ${text}`, 'low');
    }
  }

  _handleGift(event) {
    const username = event.username || 'Spectator';
    const repeatCount = Math.max(1, Number(event.repeatCount || 1));
    const giftConfig = this.giftStore?.findMatch(event);

    const coins = Number(
      event.coins > 0
        ? event.coins
        : (giftConfig?.coinValue || 1) * repeatCount
    );

    // Update TOP 5 DONATORS in real time
    this.leaderboard?.addDonation(username, coins, event.avatarUrl || null);
    this.gameState.stats.totalGiftsProcessed++;

    if (!giftConfig) {
      this.logger?.warn('GiftRouter', `Cadou neconfigurat: "${event.giftName}" (${coins} coins) de la ${username}`);
      this.effectManager?.spawnBurst(0, 1.4, -1.5, '#ffffff', 10);
      if (this.settings.tts?.readGifts !== false) {
        this.ttsManager?.enqueue(`${username} a trimis ${event.giftName}`, 'normal');
      }
      return;
    }

    if (this.giftStore.isOnCooldown(giftConfig)) {
      this.logger?.info('GiftRouter', `Cadou "${giftConfig.giftName}" în cooldown.`);
      return;
    }
    this.giftStore.markTriggered(giftConfig);

    this.logger?.event(
      'Gift',
      `[${giftConfig.team}] ${username} -> ${giftConfig.giftName} x${repeatCount} (${giftConfig.action})`
    );

    this.bus?.emit('gift:activated', {
      username,
      gift: giftConfig,
      repeatCount,
      coins
    });

    this._executeGiftAction(giftConfig, username, repeatCount);
  }

  _executeGiftAction(gift, username, repeatCount) {
    const dur = Number(gift.duration || 15);
    const sfx = this.sfxManager;
    const fx = this.effectManager;

    switch (gift.action) {
      // --- PESCARII BUFFS ---
      case 'SMALL_BAIT_BONUS':
        this.gameState.addBuff('small_bait', 'Nadă Simplă', 0.06, dur, 0.1);
        fx?.spawnBurst(0.25, 0.4, -3.1, '#a8ff78', 12);
        sfx?.play(gift.audioEffect || 'bait_chime');
        break;
      case 'BAIT_BONUS':
        this.gameState.addBuff('bait', 'Nadă Bună', 0.10, dur, 0.25);
        fx?.spawnBurst(0.25, 0.5, -3.1, '#ff85a1', 14);
        sfx?.play(gift.audioEffect || 'bait_chime');
        break;
      case 'FISHING_BOOST':
        this.gameState.addBuff('boost', 'Atractant Puternic', 0.16, dur, 0.45);
        fx?.spawnBeam(0.25, -3.1, '#ffe066');
        sfx?.play(gift.audioEffect || 'powerup');
        break;
      case 'SPECIAL_BAIT':
        this.gameState.addBuff('special_bait', 'Nadă Specială', 0.22, dur, 0.75);
        fx?.spawnBeam(0.25, -3.1, '#64dfdf');
        sfx?.play(gift.audioEffect || 'powerup');
        break;

      // --- PESCARII TARGETED FISH ATTEMPTS ---
      case 'MEDIUM_FISH_ATTEMPT':
        this.fishingSystem?.requestAttempt({ username, source: 'gift', preferredTier: 2, giftName: gift.giftName });
        sfx?.play('cast');
        break;
      case 'LARGE_FISH_ATTEMPT':
        this.fishingSystem?.requestAttempt({ username, source: 'gift', preferredTier: 3, giftName: gift.giftName });
        sfx?.play('cast');
        break;
      case 'RARE_FISH_ATTEMPT':
        this.fishingSystem?.requestAttempt({ username, source: 'gift', preferredTier: 3, giftName: gift.giftName });
        fx?.spawnBeam(0.25, -3.1, '#80ffdb');
        sfx?.play('powerup');
        break;
      case 'TROPHY_FISH_ATTEMPT':
        this.fishingSystem?.requestAttempt({ username, source: 'gift', preferredTier: 4, giftName: gift.giftName });
        fx?.spawnBeam(0.25, -3.1, '#ffd166');
        sfx?.play('fanfare');
        break;
      case 'LEGENDARY_FISH_ATTEMPT':
        this.fishingSystem?.requestAttempt({ username, source: 'gift', preferredTier: 5, giftName: gift.giftName });
        fx?.spawnBeam(0.25, -3.1, '#56cfe1');
        fx?.spawnBurst(0.25, 1.2, -3.1, '#72efdd', 20);
        sfx?.play('fanfare');
        break;

      // --- INDEPENDENT COUNTERACTIONS ---
      case 'CLEAR_FROGS': {
        const cleared = this.frogSystem?.clearFrogs();
        fx?.spawnBurst(0, 1.0, 1.6, '#ff99c8', 16);
        sfx?.play(gift.audioEffect || 'counteraction');
        if (cleared) {
          this.gameState.setTransientBanner(`${username.toUpperCase()} A ALUNGAT BROAȘTELE!`, 'success', 3.5);
        }
        break;
      }
      case 'CLEAR_BOAT': {
        const cleared = this.boatSystem?.clearBoat();
        fx?.spawnBurst(0, 1.0, -4.5, '#90e0ef', 16);
        sfx?.play(gift.audioEffect || 'counteraction');
        if (cleared) {
          this.gameState.setTransientBanner(`${username.toUpperCase()} A ÎNDEPĂRTAT BARCA!`, 'success', 3.5);
        }
        break;
      }
      case 'CLEAR_STORM': {
        const cleared = this.weatherSystem?.clearStorm();
        fx?.spawnBeam(0, -2.5, '#fff3b0');
        sfx?.play(gift.audioEffect || 'counteraction');
        if (cleared) {
          this.gameState.setTransientBanner(`${username.toUpperCase()} A CURĂȚAT CERUL!`, 'success', 3.5);
        }
        break;
      }

      // --- MUSIC DEDICATION ---
      case 'MUSIC_DEDICATION': {
        const winSec = Number(this.settings.music?.dedicationWindowSec ?? 45);
        this.gameState.openDedicationWindow(username, winSec);
        fx?.spawnBurst(0, 1.8, 1.2, '#c77dff', 16);
        sfx?.play(gift.audioEffect || 'dedication_chime');
        this.gameState.setTransientBanner(`${username.toUpperCase()}: SCRIE !piesa Artist - Titlu (${winSec}s)`, 'music', 5.0);
        break;
      }

      // --- HATERII OBSTACLES ---
      case 'THROW_STONES': {
        const stoneCount = Math.min(6, Math.max(2, repeatCount + 1));
        for (let i = 0; i < stoneCount; i++) {
          fx?.spawnThrownStone(0.25, -3.1);
        }
        this.gameState.triggerStones(dur || 10);
        sfx?.play('stone_splash');
        break;
      }
      case 'FROG_INVASION':
        this.frogSystem?.triggerInvasion(dur || 20, false);
        sfx?.play('frog_croak');
        break;
      case 'STRONG_FROG_INVASION':
        this.frogSystem?.triggerInvasion(dur || 25, true);
        sfx?.play('frog_croak');
        break;
      case 'CLOUDS':
        this.weatherSystem?.activateClouds(dur || 25);
        sfx?.play('wind');
        break;
      case 'RAIN':
        this.weatherSystem?.activateRain(dur || 25);
        sfx?.play('rain');
        break;
      case 'STORM':
        this.weatherSystem?.activateStorm(dur || 30);
        sfx?.play('thunder');
        break;
      case 'BOAT_INVASION':
        this.boatSystem?.triggerBoat(dur || 25);
        sfx?.play('boat_horn');
        break;
      default:
        this.logger?.warn('GiftRouter', `Acțiune necunoscută: ${gift.action}`);
    }

    // TTS announcement for EVERY gift regardless of coin value
    if (this.settings.tts?.readGifts !== false) {
      const repTxt = repeatCount > 1 ? ` de ${repeatCount} ori` : '';
      this.ttsManager?.enqueue(`${username} a trimis ${gift.giftName}${repTxt}`, 'normal');
    }
  }
}
