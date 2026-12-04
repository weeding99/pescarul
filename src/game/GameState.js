/**
 * Centralized non-blocking game state managing independent buffs, disturbances,
 * TAP TAP per-user cooldowns, music dedication windows, capture stats, and dynamic
 * Romanian LIVE instructions.
 */
export class GameState {
  constructor(settings, bus) {
    this.settings = settings;
    this.bus = bus;

    // Independent active PESCARII buffs: id -> { id, label, bonus, rareShift, remainingSec }
    this.buffs = new Map();

    // Independent HATERII stone splash disturbance timer
    this.stonesRemainingSec = 0;

    // Pending music dedication windows: usernameLower -> { username, expiresAt }
    this.pendingDedications = new Map();

    // Per-user TAP TAP cooldown tracking (never lets one user block others)
    this.userTapCooldowns = new Map(); // usernameLower -> lastAcceptedAtMs

    // Recent status banner (e.g., "PEȘTELE A SCĂPAT!", "BROAȘTELE AU FOST ALUNGATE!")
    this.transientBanner = null; // { text, tone, expiresAt }

    // Capture & session statistics
    this.stats = {
      totalAttempts: 0,
      totalCatches: 0,
      totalEscapes: 0,
      totalGiftsProcessed: 0,
      totalTapsValid: 0,
      totalEventsProcessed: 0,
      speciesCounts: {},
      recentCatches: []
    };
  }

  addBuff(id, label, bonus, durationSec, rareShift = 0) {
    const existing = this.buffs.get(id);
    const nextDuration = existing ? Math.max(existing.remainingSec, durationSec) : durationSec;
    this.buffs.set(id, {
      id,
      label,
      bonus,
      rareShift,
      remainingSec: nextDuration
    });
    this._emitState();
  }

  triggerStones(durationSec = 10) {
    this.stonesRemainingSec = Math.max(this.stonesRemainingSec, durationSec);
    this._emitState();
  }

  setTransientBanner(text, tone = 'info', durationSec = 4.0) {
    this.transientBanner = {
      text,
      tone,
      expiresAt: Date.now() + durationSec * 1000
    };
    this._emitState();
  }

  openDedicationWindow(username, windowSec = 45) {
    if (!username) return;
    this.pendingDedications.set(username.trim().toLowerCase(), {
      username: username.trim(),
      expiresAt: Date.now() + windowSec * 1000
    });
    this._emitState();
  }

  consumeDedicationWindow(username) {
    if (!username) return false;
    const key = username.trim().toLowerCase();
    const entry = this.pendingDedications.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.pendingDedications.delete(key);
      return false;
    }
    this.pendingDedications.delete(key);
    this._emitState();
    return true;
  }

  hasPendingDedication(username) {
    if (!username) return false;
    const key = username.trim().toLowerCase();
    const entry = this.pendingDedications.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.pendingDedications.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Checks per-user tap cooldown independently. One user spamming never blocks another user.
   */
  canAcceptUserTap(username, now = Date.now()) {
    const cd = Number(this.settings?.fishing?.tapCooldownMs ?? 600);
    if (cd <= 0) return true;
    const key = (username || 'anon').trim().toLowerCase();
    const last = this.userTapCooldowns.get(key) || 0;
    if (now - last < cd) return false;
    this.userTapCooldowns.set(key, now);
    // Keep map bounded
    if (this.userTapCooldowns.size > 2000) {
      const oldestKey = this.userTapCooldowns.keys().next().value;
      this.userTapCooldowns.delete(oldestKey);
    }
    return true;
  }

  recordCatch(catchInfo) {
    this.stats.totalCatches++;
    const sid = catchInfo.species.id;
    this.stats.speciesCounts[sid] = (this.stats.speciesCounts[sid] || 0) + 1;
    this.stats.recentCatches.unshift(catchInfo);
    if (this.stats.recentCatches.length > 25) {
      this.stats.recentCatches.length = 25;
    }
    this._emitState();
  }

  recordEscape() {
    this.stats.totalEscapes++;
    this.setTransientBanner('PEȘTELE A SCĂPAT!', 'warn', 3.5);
  }

  getTotalBuffBonus() {
    let total = 0;
    let rareShift = 0;
    for (const b of this.buffs.values()) {
      total += b.bonus;
      rareShift += b.rareShift;
    }
    return {
      bonus: Math.min(0.45, total),
      rareShift: Math.min(2.0, rareShift)
    };
  }

  getStonePenalty() {
    return this.stonesRemainingSec > 0 ? 0.12 : 0;
  }

  update(dt) {
    let changed = false;
    for (const [id, buff] of this.buffs) {
      buff.remainingSec = Math.max(0, buff.remainingSec - dt);
      if (buff.remainingSec === 0) {
        this.buffs.delete(id);
        changed = true;
      }
    }

    if (this.stonesRemainingSec > 0) {
      this.stonesRemainingSec = Math.max(0, this.stonesRemainingSec - dt);
      if (this.stonesRemainingSec === 0) changed = true;
    }

    const now = Date.now();
    for (const [k, v] of this.pendingDedications) {
      if (now > v.expiresAt) {
        this.pendingDedications.delete(k);
        changed = true;
      }
    }

    if (this.transientBanner && now > this.transientBanner.expiresAt) {
      this.transientBanner = null;
      changed = true;
    }

    if (changed) {
      this._emitState();
    }
  }

  /**
   * Builds dynamic spectator-facing Romanian instructions without exposing probabilities or debug data.
   */
  buildPublicContext({ fishingSnapshot, frogState, boatState, weatherState }) {
    const alerts = [];
    const instructions = [];

    if (fishingSnapshot.hasBite) {
      alerts.push({ text: 'PEȘTELE MUȘCĂ! AJUTĂ PESCARUL!', tone: 'bite' });
    } else if (this.transientBanner) {
      alerts.push({ text: this.transientBanner.text, tone: this.transientBanner.tone });
    }

    if (frogState.active) {
      alerts.push({ text: 'BROAȘTELE AU INVADAT PONTONUL!', tone: 'danger' });
      instructions.push('TRIMITE LOVE YOU PENTRU A ALUNGA BROAȘTELE!');
    }

    if (weatherState.stormActive) {
      alerts.push({ text: 'FURTUNĂ PE LAC!', tone: 'danger' });
      instructions.push('FURTUNĂ! TRIMITE SUN PENTRU A CURĂȚA CERUL!');
    } else if (weatherState.rainActive) {
      alerts.push({ text: 'PLOUĂ PESTE LAC!', tone: 'warn' });
      instructions.push('TRIMITE SUN PENTRU A OPRI PLOAIA!');
    } else if (weatherState.cloudsActive) {
      instructions.push('TRIMITE SUN PENTRU CER SENIN!');
    }

    if (boatState.active) {
      alerts.push({ text: 'BARCA TULBURĂ APA!', tone: 'danger' });
      instructions.push('TRIMITE HEART ME PENTRU A ÎNDEPĂRTA BARCA!');
    }

    if (this.stonesRemainingSec > 0) {
      alerts.push({ text: 'PIETRE ÎN APĂ! PEȘTII SUNT SPERIAȚI!', tone: 'warn' });
    }

    if (this.pendingDedications.size > 0) {
      const names = Array.from(this.pendingDedications.values()).map((d) => d.username).slice(0, 2).join(', ');
      instructions.push(`${names}: SCRIE !piesa Artist - Titlu`);
    }

    if (instructions.length === 0) {
      instructions.push('TAP TAP PE ECRAN PENTRU A PESCUI! • TRIMITE CADOURI PENTRU PEȘTI MARI!');
    }

    return {
      alerts,
      instructions,
      activeBuffs: Array.from(this.buffs.values()).map((b) => ({
        id: b.id,
        label: b.label,
        remainingSec: Math.ceil(b.remainingSec)
      })),
      obstacles: {
        frogs: frogState,
        boat: boatState,
        weather: weatherState,
        stonesRemainingSec: Math.ceil(this.stonesRemainingSec)
      },
      stats: {
        totalCatches: this.stats.totalCatches,
        totalAttempts: this.stats.totalAttempts
      }
    };
  }

  clearEffects() {
    this.buffs.clear();
    this.stonesRemainingSec = 0;
    this.transientBanner = null;
    this._emitState();
  }

  resetAll() {
    this.clearEffects();
    this.pendingDedications.clear();
    this.userTapCooldowns.clear();
    this.stats = {
      totalAttempts: 0,
      totalCatches: 0,
      totalEscapes: 0,
      totalGiftsProcessed: 0,
      totalTapsValid: 0,
      totalEventsProcessed: 0,
      speciesCounts: {},
      recentCatches: []
    };
    this._emitState();
  }

  _emitState() {
    this.bus?.emit('gamestate:updated', this);
  }
}
