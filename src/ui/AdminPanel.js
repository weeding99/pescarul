import { GiftEditorUI } from './GiftEditor.js';
import { SimulatorUI } from './Simulator.js';
import { saveSettings } from '../config/settings.js';

/**
 * Full ADMIN MODE control center:
 * - TikFinity WebSocket connection & status
 * - Raw WebSocket JSON Event Inspector
 * - Gift configuration & visual editor
 * - Music library, queue & volume/skip controls
 * - TTS settings & queue controls
 * - Event simulator & 100-event stress test
 * - Leaderboard management
 * - Game / Weather / OBS Browser Source settings & instructions
 * - Technical debug logs & probability diagnostics (strictly isolated from LIVE MODE)
 */
export class AdminPanel {
  constructor({
    rootEl,
    settings,
    tikfinity,
    normalizer,
    router,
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
    game,
    bus,
    logger,
    onSwitchToLive
  }) {
    this.rootEl = rootEl;
    this.settings = settings;
    this.tikfinity = tikfinity;
    this.normalizer = normalizer;
    this.router = router;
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
    this.game = game;
    this.bus = bus;
    this.logger = logger;
    this.onSwitchToLive = onSwitchToLive;
    this.onRefreshScene = null;
    this.onTitleChange = null;

    this.activeTab = 'simulator';
    this._rawDirty = false;
    this._logsDirty = false;
    this._rawTimer = null;
    this._logsTimer = null;
    this._buildDOM();
    this._bindEvents();
  }

  _buildDOM() {
    const liveUrl = `${window.location.origin}/?mode=live&obs=1`;
    this.rootEl.innerHTML = `
      <div class="admin-shell">
        <header class="admin-header">
          <div class="admin-title-group">
            <h1>PESCARUL — ADMIN CONTROL</h1>
            <span class="ws-badge" id="adm-ws-badge">TikFinity: Deconectat</span>
            <span class="fps-badge" id="adm-fps-badge">60 FPS</span>
          </div>
          <div class="admin-header-actions">
            <button class="btn btn-warning" id="adm-refresh-scene" title="Reîmprospătează fundalul 3D fără a reseta scorurile sau starea jocului">🔄 Reîmprospătează Scena</button>
            <button class="btn btn-primary" id="adm-switch-live">📺 Comută în LIVE MODE</button>
          </div>
        </header>

        <div class="admin-main-grid">
          <aside class="admin-preview-col">
            <div class="preview-header">
              <span>PREVISUALIZARE LIVE (9:16)</span>
              <span class="prob-pill" id="adm-prob-pill">Șansă captură: 42%</span>
            </div>
            <div class="preview-slot" id="adm-preview-slot"></div>
            <div class="preview-metrics" id="adm-metrics"></div>
          </aside>

          <section class="admin-workspace">
            <nav class="admin-tabs" id="adm-tabs">
              <button class="tab-btn active" data-tab="simulator">Simulator & Test</button>
              <button class="tab-btn" data-tab="tikfinity">TikFinity & Inspector</button>
              <button class="tab-btn" data-tab="gifts">Cadouri</button>
              <button class="tab-btn" data-tab="widget">Widget Donații</button>
              <button class="tab-btn" data-tab="music">Muzică & TTS</button>
              <button class="tab-btn" data-tab="settings">Setări & OBS</button>
              <button class="tab-btn" data-tab="logs">Loguri Debug</button>
            </nav>

            <div class="admin-tab-body">
              <div class="tab-pane active" id="pane-simulator"></div>

              <div class="tab-pane" id="pane-tikfinity">
                <div class="card-block">
                  <h3>Conexiune WebSocket TikFinity</h3>
                  <div class="form-row">
                    <label>URL WebSocket:</label>
                    <input type="text" id="tf-url" value="${this.settings.tikfinity.wsUrl}" />
                    <button class="btn btn-success" id="tf-connect">Conectează</button>
                    <button class="btn btn-danger" id="tf-disconnect">Deconectează</button>
                  </div>
                  <div class="form-row">
                    <label><input type="checkbox" id="tf-autoreconnect" ${this.settings.tikfinity.autoReconnect ? 'checked' : ''} /> Reconectare automată</label>
                  </div>
                </div>

                <div class="card-block">
                  <h3>Testare Payload JSON Brut (Event Inspector)</h3>
                  <textarea id="tf-raw-input" rows="3" placeholder='{"event":"gift","data":{"uniqueId":"DemoUser","giftName":"Rose","diamondCount":1,"repeatCount":1,"repeatEnd":true}}'></textarea>
                  <div class="form-row">
                    <button class="btn btn-primary" id="tf-ingest-raw">Parsează & Rulează JSON</button>
                    <button class="btn btn-secondary" id="tf-clear-raw">Curăță Inspector</button>
                  </div>
                  <div class="raw-inspector-log" id="tf-raw-log"></div>
                </div>
              </div>

              <div class="tab-pane" id="pane-gifts"></div>

              <div class="tab-pane" id="pane-widget"></div>

              <div class="tab-pane" id="pane-music">
                <div class="card-block">
                  <h3>Player Muzică & Dedicații (!piesa Artist - Titlu)</h3>
                  <div class="form-row">
                    <label><input type="checkbox" id="mus-enabled" ${this.settings.music.enabled ? 'checked' : ''} /> Muzică activă</label>
                    <label>Volum: <input type="range" id="mus-vol" min="0" max="1" step="0.05" value="${this.settings.music.volume}" /></label>
                    <button class="btn btn-secondary" id="mus-pause">Pauză / Continuă</button>
                    <button class="btn btn-warning" id="mus-skip">Skip Piesă</button>
                    <button class="btn btn-primary" id="mus-refresh">Reîncarcă public/music/</button>
                  </div>
                  <div class="music-admin-state" id="mus-admin-state"></div>
                </div>

                <div class="card-block">
                  <h3>Text-to-Speech (Web Speech API)</h3>
                  <div class="form-row">
                    <label><input type="checkbox" id="tts-enabled" ${this.settings.tts.enabled ? 'checked' : ''} /> TTS activ</label>
                    <label><input type="checkbox" id="tts-ro" ${this.settings.tts.preferRomanian ? 'checked' : ''} /> Preferă voce Română</label>
                    <label>Volum: <input type="range" id="tts-vol" min="0" max="1" step="0.05" value="${this.settings.tts.volume}" /></label>
                    <button class="btn btn-warning" id="tts-skip">Skip Mesaj</button>
                    <button class="btn btn-danger" id="tts-clear">Golește Coadă</button>
                  </div>
                  <div class="form-row">
                    <label><input type="checkbox" id="tts-gifts" ${this.settings.tts.readGifts ? 'checked' : ''} /> Citește toate cadourile</label>
                    <label><input type="checkbox" id="tts-catches" ${this.settings.tts.readCaptures ? 'checked' : ''} /> Citește capturi</label>
                    <label><input type="checkbox" id="tts-escapes" ${this.settings.tts.readEscapes ? 'checked' : ''} /> Citește ratări</label>
                    <label><input type="checkbox" id="tts-comments" ${this.settings.tts.readComments ? 'checked' : ''} /> Citește comentarii</label>
                    <label><input type="checkbox" id="tts-attempts" ${this.settings.tts.readAttempts ? 'checked' : ''} /> Citește aruncări undiță</label>
                  </div>
                  <div id="tts-admin-state"></div>
                </div>
              </div>

              <div class="tab-pane" id="pane-settings">
                <div class="card-block">
                  <h3>Titlu LIVE (Redenumire Ecran Public)</h3>
                  <div class="form-row">
                    <label>Nume afișat sus pe LIVE:
                      <input type="text" id="set-live-title" value="${this._escapeHtml(this.settings.branding?.liveTitle || 'PESCARUL LIVE')}" placeholder="ex: PESCARUL LIVE" />
                    </label>
                  </div>
                </div>

                <div class="card-block">
                  <h3>Setări Joc & Atmosferă</h3>
                  <div class="form-row">
                    <label>Momentul zilei:
                      <select id="set-tod">
                        <option value="day">Zi</option>
                        <option value="sunset">Apus</option>
                        <option value="auto">Ciclu Automat</option>
                      </select>
                    </label>
                    <label>Șansă bază pescuit (%):
                      <input type="number" id="set-base-prob" min="5" max="95" value="${Math.round(this.settings.fishing.baseCatchProbability * 100)}" />
                    </label>
                    <label>TapTap-uri necesare pentru pescuit:
                      <input type="number" id="set-taps-per-fishing" min="1" max="1000" step="1" value="${Math.max(1, Number(this.settings.fishing.tapsPerFishing ?? 10))}" />
                    </label>
                  </div>
                  <div class="form-row">
                    <label>Max încercări simultane:
                      <input type="number" id="set-max-conc" min="1" max="6" value="${this.settings.fishing.maxConcurrentAttempts}" />
                    </label>
                    <label>Volum SFX:
                      <input type="range" id="set-sfx-vol" min="0" max="1" step="0.05" value="${this.sfxManager.volume}" />
                    </label>
                    <label><input type="checkbox" id="set-obs-trans" ${this.settings.obs.transparentBackground ? 'checked' : ''} /> Fundal transparent (OBS)</label>
                  </div>
                </div>

                <div class="card-block">
                  <h3>Integrare OBS Studio (Browser Source 1080 × 1920)</h3>
                  <p>1. Adaugă o sursă nouă de tip <strong>Browser</strong> în OBS Studio.</p>
                  <p>2. Setează URL-ul: <code class="obs-url-code">${liveUrl}</code></p>
                  <p>3. Setează lățimea <strong>1080</strong> și înălțimea <strong>1920</strong>.</p>
                  <p>4. Parametrul <code>?mode=live&amp;obs=1</code> ascunde automat panoul ADMIN, butoanele de navigare și barele de scroll.</p>
                </div>

                <div class="card-block">
                  <h3>Gestionare Clasament</h3>
                  <div class="form-row">
                    <button class="btn btn-danger" id="set-reset-fishermen">Resetează TOP 5 PESCARI</button>
                  </div>
                </div>
              </div>

              <div class="tab-pane" id="pane-logs">
                <div class="form-row">
                  <button class="btn btn-secondary" id="logs-clear">Curăță Loguri</button>
                </div>
                <div class="debug-log-box" id="adm-debug-logs"></div>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    this.els = {
      wsBadge: this.rootEl.querySelector('#adm-ws-badge'),
      fpsBadge: this.rootEl.querySelector('#adm-fps-badge'),
      probPill: this.rootEl.querySelector('#adm-prob-pill'),
      previewSlot: this.rootEl.querySelector('#adm-preview-slot'),
      metrics: this.rootEl.querySelector('#adm-metrics'),
      rawLog: this.rootEl.querySelector('#tf-raw-log'),
      musicState: this.rootEl.querySelector('#mus-admin-state'),
      ttsState: this.rootEl.querySelector('#tts-admin-state'),
      debugLogs: this.rootEl.querySelector('#adm-debug-logs'),
      widgetPane: this.rootEl.querySelector('#pane-widget')
    };

    this.simulatorUI = new SimulatorUI({
      containerEl: this.rootEl.querySelector('#pane-simulator'),
      normalizer: this.normalizer,
      router: this.router,
      giftStore: this.giftStore,
      fishingSystem: this.fishingSystem,
      gameState: this.gameState,
      leaderboard: this.leaderboard,
      frogSystem: this.frogSystem,
      boatSystem: this.boatSystem,
      weatherSystem: this.weatherSystem,
      effectManager: this.effectManager,
      ttsManager: this.ttsManager,
      musicManager: this.musicManager,
      game: this.game,
      logger: this.logger
    });

    this.giftEditorUI = new GiftEditorUI({
      containerEl: this.rootEl.querySelector('#pane-gifts'),
      giftStore: this.giftStore,
      onTestGift: (gift) => {
        const norm = this.normalizer.normalize({
          event: 'gift',
          data: {
            uniqueId: 'AdminTest',
            giftName: gift.giftName,
            giftId: gift.tiktokGiftId,
            diamondCount: gift.coinValue,
            repeatCount: 1,
            repeatEnd: true
          }
        });
        this.router.ingest(norm);
      }
    });
    this.giftEditorUI.render();
  }

  getPreviewSlot() {
    return this.els.previewSlot;
  }

  _bindEvents() {
    this.rootEl.querySelector('#adm-switch-live').onclick = () => {
      this.onSwitchToLive?.();
    };

    this.rootEl.querySelector('#adm-refresh-scene').onclick = () => {
      this.onRefreshScene?.();
    };

    // Tabs
    this.rootEl.querySelectorAll('#adm-tabs .tab-btn').forEach((btn) => {
      btn.onclick = () => {
        const tab = btn.dataset.tab;
        this.activeTab = tab;
        this.rootEl.querySelectorAll('#adm-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.rootEl.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
      };
    });

    // TikFinity controls
    this.rootEl.querySelector('#tf-connect').onclick = () => {
      const url = this.rootEl.querySelector('#tf-url').value.trim();
      this.settings.tikfinity.wsUrl = url;
      saveSettings(this.settings);
      this.tikfinity.setUrl(url);
      this.tikfinity.connect();
    };

    this.rootEl.querySelector('#tf-disconnect').onclick = () => {
      this.tikfinity.disconnect();
    };

    this.rootEl.querySelector('#tf-autoreconnect').onchange = (e) => {
      this.settings.tikfinity.autoReconnect = e.target.checked;
      saveSettings(this.settings);
      this.tikfinity.setAutoReconnect(e.target.checked);
    };

    this.rootEl.querySelector('#tf-ingest-raw').onclick = () => {
      const txt = this.rootEl.querySelector('#tf-raw-input').value.trim();
      if (txt) this.tikfinity.ingestRawTestPayload(txt);
    };

    this.rootEl.querySelector('#tf-clear-raw').onclick = () => {
      this.tikfinity.rawHistory = [];
      this.els.rawLog.innerHTML = '';
    };

    // Music & TTS
    this.rootEl.querySelector('#mus-enabled').onchange = (e) => {
      this.settings.music.enabled = e.target.checked;
      saveSettings(this.settings);
      if (!e.target.checked) this.musicManager.skip();
    };
    this.rootEl.querySelector('#mus-vol').oninput = (e) => {
      this.musicManager.setVolume(e.target.value);
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#mus-pause').onclick = () => this.musicManager.togglePause();
    this.rootEl.querySelector('#mus-skip').onclick = () => this.musicManager.skip();
    this.rootEl.querySelector('#mus-refresh').onclick = () => this.musicManager.refreshLibrary();

    this.rootEl.querySelector('#tts-enabled').onchange = (e) => {
      this.settings.tts.enabled = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-ro').onchange = (e) => {
      this.settings.tts.preferRomanian = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-vol').oninput = (e) => {
      this.settings.tts.volume = Number(e.target.value);
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-gifts').onchange = (e) => {
      this.settings.tts.readGifts = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-catches').onchange = (e) => {
      this.settings.tts.readCaptures = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-escapes').onchange = (e) => {
      this.settings.tts.readEscapes = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-comments').onchange = (e) => {
      this.settings.tts.readComments = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-attempts').onchange = (e) => {
      this.settings.tts.readAttempts = e.target.checked;
      saveSettings(this.settings);
    };
    this.rootEl.querySelector('#tts-skip').onclick = () => this.ttsManager.skipCurrent();
    this.rootEl.querySelector('#tts-clear').onclick = () => this.ttsManager.clearQueue();

    // Settings
    const liveTitleInp = this.rootEl.querySelector('#set-live-title');
    if (liveTitleInp) {
      liveTitleInp.oninput = (e) => {
        const val = e.target.value;
        if (!this.settings.branding) this.settings.branding = {};
        this.settings.branding.liveTitle = val;
        saveSettings(this.settings);
        this.onTitleChange?.(val);
      };
    }

    const todSel = this.rootEl.querySelector('#set-tod');
    todSel.value = this.settings.weather.timeOfDay;
    todSel.onchange = (e) => {
      this.settings.weather.timeOfDay = e.target.value;
      saveSettings(this.settings);
      this.weatherSystem.setTimeOfDay(e.target.value);
    };

    this.rootEl.querySelector('#set-base-prob').onchange = (e) => {
      const pct = Math.max(5, Math.min(95, Number(e.target.value || 42)));
      this.settings.fishing.baseCatchProbability = pct / 100;
      saveSettings(this.settings);
    };

    this.rootEl.querySelector('#set-taps-per-fishing').onchange = (e) => {
      this.settings.fishing.tapsPerFishing = Math.max(1, Math.min(1000, Math.floor(Number(e.target.value || 10))));
      e.target.value = String(this.settings.fishing.tapsPerFishing);
      saveSettings(this.settings);
    };

    this.rootEl.querySelector('#set-max-conc').onchange = (e) => {
      this.settings.fishing.maxConcurrentAttempts = Math.max(1, Math.min(6, Number(e.target.value || 3)));
      saveSettings(this.settings);
    };

    this.rootEl.querySelector('#set-sfx-vol').oninput = (e) => {
      this.sfxManager.setVolume(e.target.value);
    };

    this.rootEl.querySelector('#set-obs-trans').onchange = (e) => {
      this.settings.obs.transparentBackground = e.target.checked;
      saveSettings(this.settings);
      this.game.setTransparentBackground(e.target.checked);
    };

    this.rootEl.querySelector('#set-reset-fishermen').onclick = () => this.leaderboard.reset('all');
    this.rootEl.querySelector('#logs-clear').onclick = () => this.logger.clear();

    // Bus subscriptions
    this.bus.on('tikfinity:status', ({ status, url }) => {
      const labels = {
        connected: 'Conectat',
        connecting: 'Se conectează...',
        disconnected: 'Deconectat',
        error: 'Eroare'
      };
      this.els.wsBadge.textContent = `TikFinity: ${labels[status] || status}`;
      this.els.wsBadge.dataset.status = status;
      this.els.wsBadge.title = url;
    });

    this.bus.on('tikfinity:raw', () => this._scheduleRawInspector());
    this.bus.on('music:updated', () => this._renderMusicState());
    this.bus.on('tts:updated', () => this._renderTTSState());
    this.bus.on('gifts:updated', () => {
      this.giftEditorUI.render();
      this.simulatorUI.refreshGiftSelect();
      this._renderDonationWidgetGuide();
    });

    this.logger.subscribe(() => this._scheduleDebugLogs());

    // Initial renders
    this._renderMusicState();
    this._renderTTSState();
    this._renderDebugLogs();
    this._renderDonationWidgetGuide();
  }

  _renderDonationWidgetGuide() {
    if (!this.els.widgetPane) return;
    const gifts = this.giftStore.getAll().filter((g) => g.enabled !== false);
    const pescari = gifts.filter((g) => g.team === 'PESCARII');
    const hateri = gifts.filter((g) => g.team === 'HATERII');

    const formatLine = (g) => `• ${g.giftName} (${g.coinValue} 🪙) → ${g.description || g.action}`;
    const pescariText = ['🎣 ECHIPA PESCARII:', ...pescari.map(formatLine)].join('\n');
    const hateriText = ['😈 ECHIPA HATERII:', ...hateri.map(formatLine)].join('\n');
    const fullText = `${pescariText}\n\n${hateriText}`;
    const widgetUrl = `${window.location.origin}/?mode=widget&transparent=1`;

    this.els.widgetPane.innerHTML = `
      <div class="card-block">
        <h3>Ghid Widget Donații pentru TikTok LIVE Studio</h3>
        <p>Folosește lista de mai jos ca să creezi rapid un widget de Text / Imagine în <strong>TikTok LIVE Studio</strong> (sau adaugă direct URL-ul ca Browser Source transparent):</p>
        <div class="form-row">
          <button class="btn btn-success" id="wg-copy-pescari">📋 Copiază Text PESCARII</button>
          <button class="btn btn-danger" id="wg-copy-hateri">📋 Copiază Text HATERII</button>
          <button class="btn btn-primary" id="wg-copy-all">📋 Copiază Tot</button>
          <span id="wg-copy-status" class="wg-copy-status"></span>
        </div>
        <p><strong>Browser Source opțional (doar panoul de cadouri transparent):</strong> <code class="obs-url-code">${widgetUrl}</code></p>
      </div>

      <div class="widget-guide-grid">
        <div class="card-block wg-col-pescarii">
          <h3>🎣 PESCARII (${pescari.length} cadouri)</h3>
          <ul class="wg-list">
            ${pescari.map((g) => `<li><strong>${this._escapeHtml(g.giftName)}</strong> <span class="wg-coins">(${g.coinValue} 🪙)</span> — ${this._escapeHtml(g.description || g.action)}</li>`).join('')}
          </ul>
        </div>
        <div class="card-block wg-col-haterii">
          <h3>😈 HATERII (${hateri.length} cadouri)</h3>
          <ul class="wg-list">
            ${hateri.map((g) => `<li><strong>${this._escapeHtml(g.giftName)}</strong> <span class="wg-coins">(${g.coinValue} 🪙)</span> — ${this._escapeHtml(g.description || g.action)}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="card-block">
        <h3>Text gata de lipit în TikTok LIVE Studio</h3>
        <textarea id="wg-raw-text" rows="10" readonly>${this._escapeHtml(fullText)}</textarea>
      </div>
    `;

    const statusEl = this.els.widgetPane.querySelector('#wg-copy-status');
    const copy = async (txt, label) => {
      try {
        await navigator.clipboard.writeText(txt);
        statusEl.textContent = `✓ Copiat: ${label}!`;
      } catch {
        const ta = this.els.widgetPane.querySelector('#wg-raw-text');
        ta.select();
        document.execCommand('copy');
        statusEl.textContent = `✓ Selectat/Copiat: ${label}!`;
      }
      setTimeout(() => {
        if (statusEl) statusEl.textContent = '';
      }, 2500);
    };

    this.els.widgetPane.querySelector('#wg-copy-pescari').onclick = () => copy(pescariText, 'PESCARII');
    this.els.widgetPane.querySelector('#wg-copy-hateri').onclick = () => copy(hateriText, 'HATERII');
    this.els.widgetPane.querySelector('#wg-copy-all').onclick = () => copy(fullText, 'Lista completă');
  }

  _scheduleRawInspector() {
    if (this._rawTimer) return;
    this._rawTimer = setTimeout(() => {
      this._rawTimer = null;
      this._renderRawInspector();
    }, 200);
  }

  _scheduleDebugLogs() {
    if (this._logsTimer) return;
    this._logsTimer = setTimeout(() => {
      this._logsTimer = null;
      this._renderDebugLogs();
    }, 220);
  }

  _renderRawInspector() {
    const items = this.tikfinity.rawHistory.slice(0, 25);
    this.els.rawLog.innerHTML = items
      .map((item) => {
        const time = new Date(item.timestamp).toLocaleTimeString('ro-RO');
        const normTxt = item.normalized ? `→ [${item.normalized.type}] ${item.normalized.username || ''} ${item.normalized.giftName || item.normalized.comment || ''}` : '→ [PARSE ERROR]';
        return `<div class="raw-item">
          <div class="raw-head"><span>${time}</span><span>${normTxt}</span></div>
          <pre>${this._escapeHtml(JSON.stringify(item.raw))}</pre>
        </div>`;
      })
      .join('');
  }

  _renderMusicState() {
    const m = this.musicManager.getState();
    const cur = m.current ? `${m.current.displayTitle} (cerută de ${m.current.username})` : 'Nicio piesă în redare';
    const libNames = m.library.map((t) => `<li>${this._escapeHtml(t.title)}</li>`).join('') || '<li>Niciun fișier în public/music/</li>';
    const queueNames = m.queue.map((q) => `<li>${this._escapeHtml(q.displayTitle)} — ${this._escapeHtml(q.username)}</li>`).join('') || '<li>Coadă goală</li>';
    const unavail = m.unavailableHistory.slice(0, 5).map((u) => `<li class="warn-txt">${this._escapeHtml(u.query)} (${this._escapeHtml(u.username)})</li>`).join('');

    this.els.musicState.innerHTML = `
      <p><strong>Redare curentă:</strong> ${this._escapeHtml(cur)}</p>
      <div class="music-cols">
        <div><strong>Coadă (${m.queue.length}):</strong><ul>${queueNames}</ul></div>
        <div><strong>Bibliotecă locală (${m.library.length}):</strong><ul>${libNames}</ul></div>
        ${unavail ? `<div><strong>Cereri indisponibile:</strong><ul>${unavail}</ul></div>` : ''}
      </div>
    `;
  }

  _renderTTSState() {
    const t = this.ttsManager.getState();
    this.els.ttsState.innerHTML = `<p><strong>Status TTS:</strong> ${t.speaking ? `Vorbește: "${this._escapeHtml(t.current?.text)}"` : 'Inactiv'} | În coadă: ${t.queueSize}</p>`;
  }

  _renderDebugLogs() {
    const items = this.logger.entries.slice(0, 80);
    this.els.debugLogs.innerHTML = items
      .map((e) => {
        const time = new Date(e.timestamp).toLocaleTimeString('ro-RO');
        return `<div class="log-line level-${e.level}"><span>[${time}]</span> <strong>[${e.source}]</strong> ${this._escapeHtml(e.message)}</div>`;
      })
      .join('');
  }

  updateMetricsThrottled() {
    const probPct = Math.round(this.fishingSystem.computeProbability() * 100);
    this.els.fpsBadge.textContent = `${this.game.fps} FPS`;
    this.els.probPill.textContent = `Șansă captură: ${probPct}%`;

    const s = this.gameState.stats;
    this.els.metrics.innerHTML = `
      <div>Evenimente: <strong>${s.totalEventsProcessed}</strong></div>
      <div>Cadouri: <strong>${s.totalGiftsProcessed}</strong></div>
      <div>Tap-uri: <strong>${s.totalTapsValid}</strong></div>
      <div>Încercări / Capturi: <strong>${s.totalAttempts} / ${s.totalCatches}</strong></div>
      <div>Coadă router: <strong>${this.router.queue.size()}</strong></div>
    `;
  }

  _escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
