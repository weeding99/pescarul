/**
 * ADMIN Event Simulator & Automated 100-Event Stress Test.
 * Routes all simulated events through the exact same EventNormalizer + EventRouter
 * pipeline as live TikFinity WebSocket traffic.
 */
export class SimulatorUI {
  constructor({ containerEl, normalizer, router, giftStore, fishingSystem, gameState, leaderboard, frogSystem, boatSystem, weatherSystem, effectManager, ttsManager, musicManager, game, logger }) {
    this.containerEl = containerEl;
    this.normalizer = normalizer;
    this.router = router;
    this.giftStore = giftStore;
    this.fishingSystem = fishingSystem;
    this.gameState = gameState;
    this.leaderboard = leaderboard;
    this.frogSystem = frogSystem;
    this.boatSystem = boatSystem;
    this.weatherSystem = weatherSystem;
    this.effectManager = effectManager;
    this.ttsManager = ttsManager;
    this.musicManager = musicManager;
    this.game = game;
    this.logger = logger;

    this.render();
  }

  _sendRaw(payload) {
    const normalized = this.normalizer.normalize(payload);
    if (normalized.type !== 'ignored' && normalized.type !== 'unknown') {
      this.router.ingest(normalized);
    }
  }

  render() {
    this.containerEl.innerHTML = `
      <div class="sim-section">
        <h4>Evenimente Rapide (Aceeași Rută ca TikFinity)</h4>
        <div class="sim-controls-row">
          <input type="text" id="sim-user" value="AndreiPescar" placeholder="Username" />
          <select id="sim-gift-select"></select>
          <button class="btn btn-primary" id="sim-send-gift">Trimite Cadou</button>
          <button class="btn btn-secondary" id="sim-send-tap">Trimite Tap (Like)</button>
        </div>
        <div class="sim-controls-row">
          <input type="text" id="sim-comment" value="!piesa Pescarul - Seara pe Lac" placeholder="Comentariu" />
          <button class="btn btn-secondary" id="sim-send-comment">Trimite Comentariu</button>
          <button class="btn btn-secondary" id="sim-test-tts">Test TTS</button>
        </div>
      </div>

      <div class="sim-section">
        <h4>Scenarii PESCARII vs HATERII & Contra-Acțiuni</h4>
        <div class="sim-btn-grid">
          <button class="btn btn-success" id="sim-fish-attempt">🎣 Încercare Pescuit (5s)</button>
          <button class="btn btn-success" id="sim-rose">🌹 Rose (Nadă)</button>
          <button class="btn btn-success" id="sim-galaxy">🌌 Galaxy (Legendar)</button>
          <button class="btn btn-success" id="sim-dedication">🎤 Dedicație + !piesa</button>

          <button class="btn btn-danger" id="sim-stones">🪨 Aruncă Pietre</button>
          <button class="btn btn-danger" id="sim-frogs">🐸 Invazie Broaște</button>
          <button class="btn btn-danger" id="sim-boat">🚤 Invazie Barcă</button>
          <button class="btn btn-danger" id="sim-storm">⛈️ Furtună Completă</button>

          <button class="btn btn-info" id="sim-clear-frogs">💗 Love You (Doar Broaște)</button>
          <button class="btn btn-info" id="sim-clear-boat">🩵 Heart Me (Doar Barcă)</button>
          <button class="btn btn-info" id="sim-clear-storm">☀️ Sun (Doar Furtună)</button>
          <button class="btn btn-warning" id="sim-multi-users">👥 Multi-User Simultan</button>
        </div>
      </div>

      <div class="sim-section">
        <h4>Stress Test & Control Joc</h4>
        <div class="sim-btn-grid">
          <button class="btn btn-warning" id="sim-burst-10">⚡ 10 Cadouri Consecutive</button>
          <button class="btn btn-danger" id="sim-stress-100">🔥 Stress Test 100 Evenimente</button>
          <button class="btn btn-secondary" id="sim-clear-effects">🧹 Curăță Efecte</button>
          <button class="btn btn-secondary" id="sim-reset-lb">🏆 Resetează Clasamente</button>
          <button class="btn btn-danger" id="sim-reset-all">♻️ Reset Complet Joc</button>
        </div>
        <div class="sim-status-box" id="sim-stress-result">Status simulator: Gata de testare.</div>
      </div>
    `;

    this.refreshGiftSelect();
    this._bindActions();
  }

  refreshGiftSelect() {
    const sel = this.containerEl.querySelector('#sim-gift-select');
    if (!sel) return;
    const gifts = this.giftStore.getAll();
    sel.innerHTML = gifts
      .map((g) => `<option value="${g.giftName}">[${g.team}] ${g.giftName} (${g.coinValue}c)</option>`)
      .join('');
  }

  _bindActions() {
    const getUser = () => this.containerEl.querySelector('#sim-user').value.trim() || 'AndreiPescar';
    const resultEl = this.containerEl.querySelector('#sim-stress-result');

    this.containerEl.querySelector('#sim-send-gift').onclick = () => {
      const giftName = this.containerEl.querySelector('#sim-gift-select').value;
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName, repeatCount: 1, repeatEnd: true } });
    };

    this.containerEl.querySelector('#sim-send-tap').onclick = () => {
      this._sendRaw({ event: 'like', data: { uniqueId: getUser(), likeCount: 5 } });
    };

    this.containerEl.querySelector('#sim-send-comment').onclick = () => {
      const comment = this.containerEl.querySelector('#sim-comment').value;
      this._sendRaw({ event: 'chat', data: { uniqueId: getUser(), comment } });
    };

    this.containerEl.querySelector('#sim-test-tts').onclick = () => {
      this.ttsManager.enqueue(`Salutări pescarilor! ${getUser()} testează vocea română!`, 'high');
    };

    this.containerEl.querySelector('#sim-fish-attempt').onclick = () => {
      this.fishingSystem.requestAttempt({ username: getUser(), source: 'simulator' });
    };

    this.containerEl.querySelector('#sim-rose').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName: 'Rose', diamondCount: 1, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-galaxy').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName: 'Galaxy', diamondCount: 1000, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-dedication').onclick = () => {
      const u = getUser();
      this._sendRaw({ event: 'gift', data: { uniqueId: u, giftName: 'Microphone', diamondCount: 25, repeatCount: 1 } });
      setTimeout(() => {
        const trackCmd = this.containerEl.querySelector('#sim-comment').value || '!piesa Pescarul - Seara pe Lac';
        this._sendRaw({ event: 'chat', data: { uniqueId: u, comment: trackCmd } });
      }, 150);
    };

    this.containerEl.querySelector('#sim-stones').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: 'HaterMax', giftName: 'GG', diamondCount: 1, repeatCount: 2 } });
    };

    this.containerEl.querySelector('#sim-frogs').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: 'Broscarul', giftName: 'Bubble Gum', diamondCount: 10, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-boat').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: 'Capitanul', giftName: 'Swan', diamondCount: 60, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-storm').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: 'Furtunosul', giftName: 'Boxing Gloves', diamondCount: 50, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-clear-frogs').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName: 'Love You', diamondCount: 10, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-clear-boat').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName: 'Heart Me', diamondCount: 15, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-clear-storm').onclick = () => {
      this._sendRaw({ event: 'gift', data: { uniqueId: getUser(), giftName: 'Sun', diamondCount: 15, repeatCount: 1 } });
    };

    this.containerEl.querySelector('#sim-multi-users').onclick = () => {
      const users = ['Elena', 'Vlad', 'Maria', 'Cristi', 'Ionut'];
      const gifts = ['Rose', 'Bubble Gum', 'Swan', 'Boxing Gloves', 'Perfume'];
      users.forEach((u, idx) => {
        this._sendRaw({ event: 'gift', data: { uniqueId: u, giftName: gifts[idx], repeatCount: 1 } });
        this._sendRaw({ event: 'like', data: { uniqueId: u, likeCount: 10 + idx * 3 } });
      });
      resultEl.textContent = 'Trimis simultan 5 cadouri și 5 batch-uri de tap-uri de la utilizatori diferiți.';
    };

    this.containerEl.querySelector('#sim-burst-10').onclick = () => {
      const gifts = ['Rose', 'Finger Heart', 'GG', 'Perfume', 'Bubble Gum', 'Doughnut', 'Hand Heart', 'Sunglasses', 'Cheering Crab', 'Love You'];
      gifts.forEach((g, idx) => {
        this._sendRaw({ event: 'gift', data: { uniqueId: `User${idx + 1}`, giftName: g, repeatCount: 1 } });
      });
      resultEl.textContent = '10 cadouri consecutive trimise în coada non-blocking.';
    };

    this.containerEl.querySelector('#sim-stress-100').onclick = () => {
      this.runStressTest100(resultEl);
    };

    this.containerEl.querySelector('#sim-clear-effects').onclick = () => {
      this.frogSystem.clearFrogs();
      this.boatSystem.clearBoat();
      this.weatherSystem.clearStorm();
      this.gameState.clearEffects();
      this.effectManager.clearAll();
      resultEl.textContent = 'Toate efectele și obstacolele au fost curățate.';
    };

    this.containerEl.querySelector('#sim-reset-lb').onclick = () => {
      this.leaderboard.reset('all');
      resultEl.textContent = 'Clasamentele TOP 5 TAP TAP și TOP 5 DONATORI au fost resetate.';
    };

    this.containerEl.querySelector('#sim-reset-all').onclick = () => {
      this.frogSystem.clearFrogs();
      this.boatSystem.clearBoat();
      this.weatherSystem.clearStorm();
      this.fishingSystem.clearAll();
      this.gameState.resetAll();
      this.effectManager.clearAll();
      this.leaderboard.reset('all');
      resultEl.textContent = 'Jocul a fost resetat complet.';
    };
  }

  runStressTest100(resultEl) {
    const t0 = performance.now();
    const gifts = ['Rose', 'GG', 'Finger Heart', 'Bubble Gum', 'Perfume', 'Swan', 'Boxing Gloves', 'Love You', 'Sun', 'Heart Me'];
    const users = ['Ion', 'Maria', 'Alex', 'Diana', 'Matei', 'Roxana', 'Radu', 'Sofia', 'Bogdan', 'Ioana'];

    for (let i = 0; i < 100; i++) {
      const u = users[i % users.length];
      if (i % 3 === 0) {
        this._sendRaw({ event: 'like', data: { uniqueId: u, likeCount: 1 + (i % 12) } });
      } else if (i % 7 === 0) {
        this._sendRaw({ event: 'chat', data: { uniqueId: u, comment: `Salut din stress test #${i}` } });
      } else {
        this._sendRaw({
          event: 'gift',
          data: { uniqueId: u, giftName: gifts[i % gifts.length], repeatCount: 1, repeatEnd: true }
        });
      }
    }

    const enqueueMs = (performance.now() - t0).toFixed(2);
    setTimeout(() => {
      const msg = `Stress Test 100 evenimente finalizat: ingestie în ${enqueueMs}ms | FPS curent: ${this.game.fps} | Coadă rămasă: ${this.router.queue.size()}`;
      if (resultEl) resultEl.textContent = msg;
      this.logger?.info('StressTest', msg);
    }, 350);
  }
}
