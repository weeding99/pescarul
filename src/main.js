import { loadSettings } from './config/settings.js';
import { GiftConfigStore } from './config/gifts.js';
import { Logger } from './utils/Logger.js';
import { EventBus } from './utils/EventBus.js';
import { Game } from './game/Game.js';
import { GameState } from './game/GameState.js';
import { FishingSystem } from './game/FishingSystem.js';
import { Leaderboard } from './game/Leaderboard.js';
import { EventRouter } from './game/EventRouter.js';
import { EventNormalizer } from './integrations/EventNormalizer.js';
import { TikFinityClient } from './integrations/tikfinity.js';
import { TTSManager } from './audio/TTSManager.js';
import { MusicManager } from './audio/MusicManager.js';
import { SFXManager } from './audio/SFXManager.js';
import { LiveOverlay } from './ui/LiveOverlay.js';
import { AdminPanel } from './ui/AdminPanel.js';

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const initialMode = modeParam === 'live' ? 'live' : 'admin';
  const isObs = params.get('obs') === '1' || params.get('obs') === 'true';

  const settings = loadSettings();
  if (params.get('transparent') === '1') {
    settings.obs.transparentBackground = true;
  }

  const logger = new Logger(220);
  const bus = new EventBus(logger);

  const giftStore = new GiftConfigStore(bus, logger);
  await giftStore.load();

  // Standalone Donation Widget mode (?mode=widget) for TikTok LIVE Studio / OBS
  if (modeParam === 'widget') {
    document.body.style.background = settings.obs.transparentBackground ? 'transparent' : '#0b1219';
    const gifts = giftStore.getAll().filter((g) => g.enabled !== false);
    const pescari = gifts.filter((g) => g.team === 'PESCARII');
    const hateri = gifts.filter((g) => g.team === 'HATERII');
    const appEl = document.getElementById('app');
    document.body.classList.add('gift-widget-mode');
    document.body.style.background = 'transparent';
    const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const renderGiftList = (items) => items.map((g) => `
      <li class="wg-gift-row">
        <img class="wg-gift-icon" src="${escapeHtml(g.iconUrl || `/gifts/${g.id}.png`)}" alt="${escapeHtml(g.giftName)}" loading="eager" />
        <span class="wg-gift-copy"><strong>${escapeHtml(g.giftName)}</strong><small>${Number(g.coinValue || 0)} monede</small><em>${escapeHtml(g.description || g.action)}</em></span>
      </li>`).join('');
    appEl.innerHTML = `
      <div class="standalone-widget" aria-label="Ghid cadouri TikTok LIVE">
        <section class="wg-card wg-pescarii">
          <div class="wg-card-title">🎣 PESCARII</div>
          <ul>${renderGiftList(pescari)}</ul>
        </section>
        <section class="wg-card wg-haterii">
          <div class="wg-card-title">😈 HATERII</div>
          <ul>${renderGiftList(hateri)}</ul>
        </section>
      </div>
    `;
    return;
  }

  const appEl = document.getElementById('app');
  const liveStageEl = document.getElementById('live-stage');
  const liveFullscreenHost = document.getElementById('live-fullscreen-host');
  const adminRootEl = document.getElementById('admin-root');
  const canvasEl = document.getElementById('game-canvas');
  const liveOverlayEl = document.getElementById('live-overlay');
  const liveFloatingControls = document.getElementById('live-floating-controls');
  const liveRefreshBtn = document.getElementById('live-refresh-btn');
  const liveToAdminBtn = document.getElementById('live-to-admin-btn');

  if (settings.obs.transparentBackground) {
    appEl.classList.add('obs-transparent');
  }
  if (isObs) {
    appEl.classList.add('obs-mode');
  }

  // Core Game & 3D Scene
  const game = new Game({ canvas: canvasEl, settings, bus, logger });
  const gameState = new GameState(settings, bus);
  const leaderboard = new Leaderboard(bus);

  const fishingSystem = new FishingSystem({
    settings,
    gameState,
    fishSystem: game.fishSystem,
    frogSystem: game.frogSystem,
    boatSystem: game.boatSystem,
    weatherSystem: game.weatherSystem,
    effectManager: game.effectManager,
    bus,
    logger
  });

  // Audio Subsystems
  const sfxManager = new SFXManager();
  const ttsManager = new TTSManager({ settings, bus, logger });
  const musicManager = new MusicManager({ settings, bus, logger });
  musicManager.refreshLibrary();

  // Normalizer & Central EventRouter (shared by TikFinity + Simulator)
  const normalizer = new EventNormalizer({
    dedupeWindowMs: settings.tikfinity.dedupeWindowMs
  });

  const router = new EventRouter({
    settings,
    giftStore,
    gameState,
    fishingSystem,
    weatherSystem: game.weatherSystem,
    frogSystem: game.frogSystem,
    boatSystem: game.boatSystem,
    effectManager: game.effectManager,
    leaderboard,
    musicManager,
    ttsManager,
    sfxManager,
    bus,
    logger
  });

  // TikFinity WebSocket Adapter
  const tikfinity = new TikFinityClient({
    url: settings.tikfinity.wsUrl,
    autoReconnect: settings.tikfinity.autoReconnect,
    reconnectDelayMs: settings.tikfinity.reconnectDelayMs,
    normalizer,
    onEvent: (norm) => router.ingest(norm),
    bus,
    logger
  });
  // Connect on startup; reconnect policy is handled by TikFinityClient.
  if (settings.tikfinity.autoConnect !== false) {
    tikfinity.connect();
  }

  // Live Overlay
  const liveOverlay = new LiveOverlay({ rootEl: liveOverlayEl, bus, giftStore, settings });
  liveOverlay.leaderboardsUI.render(leaderboard.getTopLists());

  // Catch & Escape SFX, Leaderboard & TTS hooks
  bus.on('fishing:caught', (catchInfo) => {
    leaderboard.recordCatch(catchInfo.username, catchInfo.species, catchInfo.weightKg);
    sfxManager.play('catch');
    if (settings.tts?.readCaptures !== false) {
      ttsManager.enqueue(
        `${catchInfo.username} a prins ${catchInfo.species.name} de ${catchInfo.weightKg.toFixed(2)} kilograme!`,
        'high'
      );
    }
  });

  bus.on('fishing:escaped', (ev) => {
    if (settings.tts?.readEscapes !== false) {
      ttsManager.enqueue(`${ev.username}, peștele a scăpat!`, 'normal');
    }
  });

  bus.on('weather:lightning', () => {
    sfxManager.play('thunder');
  });

  // Unlock Web Audio & Web Speech TTS on first user interaction
  const unlockAudio = () => {
    sfxManager.unlock();
    ttsManager.unlock();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);

  // Admin Panel (omitted completely if pure OBS mode)
  let adminPanel = null;
  let currentMode = initialMode;

  const resizeStage = () => {
    const rect = liveStageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      game.resize(Math.round(rect.width), Math.round(rect.height));
    }
  };

  const refreshScenePreservingState = () => {
    sfxManager.unlock();
    ttsManager.unlock();
    game.softRefresh();
    resizeStage();
    gameState.setTransientBanner('SCENĂ 3D REÎMPROSPĂTATĂ!', 'info', 2.2);
  };

  const setMode = (mode) => {
    if (isObs && mode === 'admin') return;
    currentMode = mode;

    if (mode === 'live') {
      appEl.classList.remove('mode-admin');
      appEl.classList.add('mode-live');
      adminRootEl.classList.add('hidden');
      liveFullscreenHost.classList.remove('hidden');
      liveFullscreenHost.appendChild(liveStageEl);
      if (isObs && liveFloatingControls) {
        liveFloatingControls.remove();
      }
    } else {
      appEl.classList.remove('mode-live');
      appEl.classList.add('mode-admin');
      liveFullscreenHost.classList.add('hidden');
      adminRootEl.classList.remove('hidden');
      adminPanel?.getPreviewSlot().appendChild(liveStageEl);
    }
    requestAnimationFrame(resizeStage);
  };

  if (!isObs) {
    adminPanel = new AdminPanel({
      rootEl: adminRootEl,
      settings,
      tikfinity,
      normalizer,
      router,
      giftStore,
      gameState,
      fishingSystem,
      weatherSystem: game.weatherSystem,
      frogSystem: game.frogSystem,
      boatSystem: game.boatSystem,
      effectManager: game.effectManager,
      leaderboard,
      musicManager,
      ttsManager,
      sfxManager,
      game,
      bus,
      logger,
      onSwitchToLive: () => setMode('live')
    });
    adminPanel.onRefreshScene = refreshScenePreservingState;
    adminPanel.onTitleChange = (title) => liveOverlay.setBrandTitle(title);

    if (liveToAdminBtn) {
      liveToAdminBtn.onclick = () => setMode('admin');
    }
    if (liveRefreshBtn) {
      liveRefreshBtn.onclick = () => refreshScenePreservingState();
    }
  } else {
    adminRootEl.remove();
    liveFloatingControls?.remove();
  }

  // ResizeObserver keeps 3D canvas razor-sharp across mode switches and OBS sizing
  const ro = new ResizeObserver(() => resizeStage());
  ro.observe(liveStageEl);

  setMode(initialMode);

  // Register non-blocking per-frame updates
  let adminMetricTimer = 0;
  game.registerFrameHandler((dt) => {
    // 1. Drain bounded event queue smoothly across frames without blocking WebGL
    router.flush(16);

    // 2. Update independent game state timers & fishing simulation
    gameState.update(dt);
    fishingSystem.update(dt);

    // 3. Update 3D rod/bobber/line visuals
    const fishingSnap = fishingSystem.getVisualSnapshot();
    game.updateFishingVisuals(fishingSnap, dt);

    // 4. Throttled LIVE overlay sync (never rebuilds every frame)
    const publicCtx = gameState.buildPublicContext({
      fishingSnapshot: fishingSnap,
      frogState: game.frogSystem.getState(),
      boatState: game.boatSystem.getState(),
      weatherState: game.weatherSystem.getState()
    });
    liveOverlay.syncThrottled(publicCtx, fishingSnap);

    // 5. Throttled Admin metrics sync (only when in admin mode)
    if (adminPanel && currentMode === 'admin') {
      adminMetricTimer += dt;
      if (adminMetricTimer >= 0.4) {
        adminMetricTimer = 0;
        adminPanel.updateMetricsThrottled();
      }
    }
  });

  game.start();
  tikfinity.connect();
  logger.info('System', `PESCARUL pornit în modul ${initialMode.toUpperCase()}${isObs ? ' (OBS)' : ''}.`);
}

bootstrap();
