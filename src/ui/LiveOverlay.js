import { LeaderboardsUI } from './Leaderboards.js';

/**
 * Public LIVE MODE overlay rendered inside the 9:16 vertical stage.
 * Strictly displays spectator-safe info: alerts, dynamic instructions, active obstacles,
 * fish capture popup (PNG + species + username + weight), music dedication banner,
 * and TOP 5 TAP TAP / TOP 5 DONATORS.
 * Never displays probabilities, debug logs, WebSocket payloads, or admin controls.
 */
export class LiveOverlay {
  constructor({ rootEl, bus, giftStore = null, settings = null }) {
    this.rootEl = rootEl;
    this.bus = bus;
    this.giftStore = giftStore;
    this.settings = settings;

    this.catchTimer = null;
    this.musicBannerTimer = null;
    this.giftToastTimer = null;
    this._lastUpdateMs = 0;
    this._carouselIndex = 0;
    this._lastCarouselTick = Date.now();
    this._lastCarouselKey = '';

    this._buildDOM();
    this.leaderboardsUI = new LeaderboardsUI({
      fishermenListEl: this.els.fishermenList
    });

    this._bindEvents();
    this.setBrandTitle(this.settings?.branding?.liveTitle || 'PESCARUL LIVE');
  }

  _buildDOM() {
    this.rootEl.innerHTML = `
      <div class="live-top-bar">
        <div class="live-brand">
          <span class="live-dot"></span>
          <span id="live-brand-title">PESCARUL LIVE</span>
        </div>
        <div class="live-catch-counter" id="live-catch-counter">Pești prinși: 0</div>
      </div>

      <div class="live-alerts" id="live-alerts"></div>

      <div class="live-obstacles" id="live-obstacles"></div>
      <div class="live-buffs" id="live-buffs"></div>

      <div class="live-gift-toast hidden" id="live-gift-toast"></div>

      <div class="live-music-banner hidden" id="live-music-banner">
        <span class="music-icon">🎵</span>
        <span class="music-text" id="live-music-text"></span>
      </div>

      <div class="live-catch-modal hidden" id="live-catch-modal">
        <div class="catch-card">
          <div class="catch-rarity" id="catch-rarity"></div>
          <img class="catch-img" id="catch-img" src="" alt="" />
          <div class="catch-species" id="catch-species"></div>
          <div class="catch-weight" id="catch-weight"></div>
          <div class="catch-user" id="catch-user"></div>
        </div>
      </div>

      <div class="live-bottom-stack">
        <div class="live-fishing-bar hidden" id="live-fishing-bar">
          <div class="fishing-status-text" id="fishing-status-text">PESCUIM...</div>
          <div class="fishing-track"><div class="fishing-fill" id="fishing-fill"></div></div>
        </div>

        <div class="live-now-playing hidden" id="live-now-playing"></div>

        <div class="live-instructions carousel-box" id="live-instructions">
          <div class="carousel-head">
            <span class="carousel-badge" id="carousel-badge">🎣 PESCARII</span>
            <div class="carousel-dots" id="carousel-dots"></div>
          </div>
          <div class="carousel-body" id="carousel-body">
            Tap Tap pe ecran pentru a pescui!
          </div>
        </div>

        <div class="live-leaderboards single-board">
          <div class="lb-panel">
            <div class="lb-title">🏆 TOP 5 PESCARI — CEA MAI MARE CAPTURĂ</div>
            <ul class="lb-list" id="live-top-fishermen"></ul>
          </div>
        </div>
      </div>
    `;

    this.els = {
      brandTitle: this.rootEl.querySelector('#live-brand-title'),
      catchCounter: this.rootEl.querySelector('#live-catch-counter'),
      alerts: this.rootEl.querySelector('#live-alerts'),
      obstacles: this.rootEl.querySelector('#live-obstacles'),
      buffs: this.rootEl.querySelector('#live-buffs'),
      giftToast: this.rootEl.querySelector('#live-gift-toast'),
      musicBanner: this.rootEl.querySelector('#live-music-banner'),
      musicText: this.rootEl.querySelector('#live-music-text'),
      catchModal: this.rootEl.querySelector('#live-catch-modal'),
      catchRarity: this.rootEl.querySelector('#catch-rarity'),
      catchImg: this.rootEl.querySelector('#catch-img'),
      catchSpecies: this.rootEl.querySelector('#catch-species'),
      catchWeight: this.rootEl.querySelector('#catch-weight'),
      catchUser: this.rootEl.querySelector('#catch-user'),
      fishingBar: this.rootEl.querySelector('#live-fishing-bar'),
      fishingStatusText: this.rootEl.querySelector('#fishing-status-text'),
      fishingFill: this.rootEl.querySelector('#fishing-fill'),
      nowPlaying: this.rootEl.querySelector('#live-now-playing'),
      instructions: this.rootEl.querySelector('#live-instructions'),
      carouselBadge: this.rootEl.querySelector('#carousel-badge'),
      carouselDots: this.rootEl.querySelector('#carousel-dots'),
      carouselBody: this.rootEl.querySelector('#carousel-body'),
      fishermenList: this.rootEl.querySelector('#live-top-fishermen')
    };
  }

  setBrandTitle(title) {
    if (this.els.brandTitle) {
      this.els.brandTitle.textContent = (title || 'PESCARUL LIVE').trim() || 'PESCARUL LIVE';
    }
  }

  _buildCarouselSlides(publicContext) {
    const gifts = (this.giftStore?.getAll() || []).filter((g) => g.enabled !== false);
    const byAction = (actions) => gifts.filter((g) => actions.includes(g.action));

    const pescariBait = byAction(['SMALL_BAIT_BONUS', 'BAIT_BONUS', 'FISHING_BOOST', 'SPECIAL_BAIT'])
      .slice(0, 3)
      .map((g) => g.giftName)
      .join(' / ') || 'Rose / Perfume';
    const pescariBig = byAction(['MEDIUM_FISH_ATTEMPT', 'LARGE_FISH_ATTEMPT', 'RARE_FISH_ATTEMPT', 'TROPHY_FISH_ATTEMPT', 'LEGENDARY_FISH_ATTEMPT'])
      .slice(0, 3)
      .map((g) => g.giftName)
      .join(' / ') || 'Doughnut / Galaxy';

    const stoneGift = byAction(['THROW_STONES'])[0]?.giftName || 'GG';
    const frogGift = byAction(['FROG_INVASION', 'STRONG_FROG_INVASION'])[0]?.giftName || 'Bubble Gum';
    const stormGift = byAction(['STORM', 'RAIN'])[0]?.giftName || 'Boxing Gloves';
    const boatGift = byAction(['BOAT_INVASION'])[0]?.giftName || 'Swan';

    const clearFrogs = byAction(['CLEAR_FROGS'])[0]?.giftName || 'Love You';
    const clearStorm = byAction(['CLEAR_STORM'])[0]?.giftName || 'Sun';
    const clearBoat = byAction(['CLEAR_BOAT'])[0]?.giftName || 'Heart Me';
    const musicGift = byAction(['MUSIC_DEDICATION'])[0]?.giftName || 'Microphone';

    const slides = [];

    // Urgent active obstacle / dedication slide first if something is active
    const urgentMsgs = (publicContext.instructions || []).filter(
      (txt) => !txt.startsWith('TAP TAP PE ECRAN')
    );
    if (urgentMsgs.length > 0) {
      slides.push({
        tone: 'urgent',
        badge: '⚠️ ACUM ÎN JOC',
        text: urgentMsgs.join('  •  ')
      });
    }

    slides.push(
      {
        tone: 'pescarii',
        badge: '🎣 ECHIPA PESCARII',
        text: `${pescariBait} = Nadă & Șansă  •  ${pescariBig} = Pești Mari & Legendari!`
      },
      {
        tone: 'haterii',
        badge: '😈 ECHIPA HATERII',
        text: `${stoneGift} = Pietre  •  ${frogGift} = Broaște  •  ${stormGift} = Furtună  •  ${boatGift} = Barcă!`
      },
      {
        tone: 'counter',
        badge: '🛡️ SALVEAZĂ PESCARUL',
        text: `${clearFrogs} = Alungă Broaștele  •  ${clearStorm} = Curăță Cerul  •  ${clearBoat} = Alungă Barca!`
      },
      {
        tone: 'music',
        badge: '🎵 DEDICAȚII & TAP TAP',
        text: `${musicGift} → !piesa Artist - Titlu  •  ${Math.max(1, Number(this.settings?.fishing?.tapsPerFishing ?? 10))} TapTap-uri = 1 încercare de pescuit`
      }
    );

    return slides;
  }

  _bindEvents() {
    this.bus.on('leaderboard:updated', (lists) => {
      this.leaderboardsUI.render(lists);
    });

    this.bus.on('fishing:caught', (catchInfo) => {
      this._showCatchModal(catchInfo);
    });

    this.bus.on('gift:activated', ({ username, gift, repeatCount }) => {
      this._showGiftToast(username, gift, repeatCount);
    });

    this.bus.on('music:dedication_live', ({ username, displayTitle, found }) => {
      const txt = found
        ? `${username.toUpperCase()} A DEDICAT: ${displayTitle.toUpperCase()}`
        : `${username.toUpperCase()} A CERUT: ${displayTitle.toUpperCase()} (INDISPONIBILĂ)`;
      this._showMusicBanner(txt);
    });

    this.bus.on('music:updated', (mState) => {
      if (mState.current) {
        this.els.nowPlaying.classList.remove('hidden');
        this.els.nowPlaying.textContent = `🎵 Acum cântă: ${mState.current.displayTitle} (dedicată de ${mState.current.username})`;
      } else {
        this.els.nowPlaying.classList.add('hidden');
      }
    });
  }

  _showCatchModal(catchInfo) {
    if (this.catchTimer) clearTimeout(this.catchTimer);
    this.els.catchRarity.textContent = catchInfo.species.rarity.toUpperCase();
    this.els.catchRarity.dataset.tier = String(catchInfo.species.rarityTier);
    this.els.catchImg.src = catchInfo.species.image;
    this.els.catchImg.alt = catchInfo.species.name;
    this.els.catchSpecies.textContent = catchInfo.species.name;
    this.els.catchWeight.textContent = `${catchInfo.weightKg.toFixed(2)} kg`;
    this.els.catchUser.textContent = `Prins de ${catchInfo.username}`;

    this.els.catchModal.classList.remove('hidden');
    this.catchTimer = setTimeout(() => {
      this.els.catchModal.classList.add('hidden');
    }, 3600);
  }

  _showGiftToast(username, gift, repeatCount) {
    if (this.giftToastTimer) clearTimeout(this.giftToastTimer);
    const teamTag = gift.team === 'HATERII' ? 'HATERII' : 'PESCARII';
    this.els.giftToast.dataset.team = teamTag;
    this.els.giftToast.textContent = `${username} a trimis ${gift.giftName}${repeatCount > 1 ? ` x${repeatCount}` : ''}`;
    this.els.giftToast.classList.remove('hidden');
    this.giftToastTimer = setTimeout(() => {
      this.els.giftToast.classList.add('hidden');
    }, 2800);
  }

  _showMusicBanner(text) {
    if (this.musicBannerTimer) clearTimeout(this.musicBannerTimer);
    this.els.musicText.textContent = text;
    this.els.musicBanner.classList.remove('hidden');
    this.musicBannerTimer = setTimeout(() => {
      this.els.musicBanner.classList.add('hidden');
    }, 5500);
  }

  /**
   * Throttled UI sync (max ~5 Hz) — never rebuilds on every 60fps animation frame.
   */
  syncThrottled(publicContext, fishingSnapshot, force = false) {
    const now = performance.now();
    if (!force && now - this._lastUpdateMs < 200) return;
    this._lastUpdateMs = now;

    this.els.catchCounter.textContent = `Pești prinși: ${publicContext.stats.totalCatches}`;

    // Fishing bar (no probabilities!)
    if (fishingSnapshot.activeCount > 0) {
      this.els.fishingBar.classList.remove('hidden');
      const phaseLabels = {
        cast: 'ARUNCĂM UNDITA...',
        approach: 'PEȘTELE SE APROPIE DE NADĂ...',
        float_move: 'PLUTA SE MIȘCĂ!',
        bite: 'PEȘTELE MUȘCĂ! TRAGE!'
      };
      this.els.fishingStatusText.textContent = phaseLabels[fishingSnapshot.primaryPhase] || 'PESCUIM...';
      this.els.fishingFill.style.width = `${Math.round(fishingSnapshot.primaryProgress * 100)}%`;
      this.els.fishingBar.classList.toggle('is-bite', fishingSnapshot.hasBite);
    } else {
      this.els.fishingBar.classList.add('hidden');
    }

    // Alerts (cap to 3 simultaneous banners so screen stays clean)
    const alertsToShow = publicContext.alerts.slice(0, 3);
    const alertHash = JSON.stringify(alertsToShow);
    if (alertHash !== this._lastAlertHash) {
      this._lastAlertHash = alertHash;
      this.els.alerts.innerHTML = '';
      for (const a of alertsToShow) {
        const div = document.createElement('div');
        div.className = `live-alert tone-${a.tone}`;
        div.textContent = a.text;
        this.els.alerts.appendChild(div);
      }
    }

    // Obstacles pills
    const obsList = [];
    const { frogs, boat, weather, stonesRemainingSec } = publicContext.obstacles;
    if (frogs.active) obsList.push(`🐸 Broaște (${frogs.remainingSec}s) • LOVE YOU`);
    if (boat.active) obsList.push(`🚤 Barcă (${boat.remainingSec}s) • HEART ME`);
    if (weather.stormActive) obsList.push(`⛈️ Furtună (${weather.stormRemaining}s) • SUN`);
    else if (weather.rainActive) obsList.push(`🌧️ Ploaie (${weather.rainRemaining}s) • SUN`);
    else if (weather.cloudsActive) obsList.push(`☁️ Nori (${weather.cloudsRemaining}s) • SUN`);
    if (stonesRemainingSec > 0) obsList.push(`🪨 Pietre (${stonesRemainingSec}s)`);

    const obsHash = obsList.join('|');
    if (obsHash !== this._lastObsHash) {
      this._lastObsHash = obsHash;
      this.els.obstacles.innerHTML = '';
      for (const txt of obsList) {
        const pill = document.createElement('span');
        pill.className = 'obs-pill';
        pill.textContent = txt;
        this.els.obstacles.appendChild(pill);
      }
    }

    // Buff pills
    const buffHash = publicContext.activeBuffs.map((b) => `${b.label}:${b.remainingSec}`).join('|');
    if (buffHash !== this._lastBuffHash) {
      this._lastBuffHash = buffHash;
      this.els.buffs.innerHTML = '';
      for (const b of publicContext.activeBuffs) {
        const pill = document.createElement('span');
        pill.className = 'buff-pill';
        pill.textContent = `✨ ${b.label} (${b.remainingSec}s)`;
        this.els.buffs.appendChild(pill);
      }
    }

    // Rotating Spectator Carousel (Pescarii + Haterii + Counteractions + Music)
    const slides = this._buildCarouselSlides(publicContext);
    const nowMs = Date.now();
    if (nowMs - this._lastCarouselTick >= 4500) {
      this._lastCarouselTick = nowMs;
      this._carouselIndex = (this._carouselIndex + 1) % slides.length;
    }
    const idx = this._carouselIndex % slides.length;
    const activeSlide = slides[idx];
    const carouselKey = `${idx}|${activeSlide.tone}|${activeSlide.text}|${slides.length}`;
    if (carouselKey !== this._lastCarouselKey) {
      this._lastCarouselKey = carouselKey;
      this.els.instructions.dataset.tone = activeSlide.tone;
      this.els.carouselBadge.textContent = activeSlide.badge;
      this.els.carouselBody.textContent = activeSlide.text;
      this.els.carouselDots.innerHTML = slides
        .map((_, sIdx) => `<span class="c-dot${sIdx === idx ? ' active' : ''}"></span>`)
        .join('');
    }
  }
}
