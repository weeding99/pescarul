import { FISH_SPECIES } from '../config/settings.js';

/**
 * Simulates real 5-second fishing attempts with bounded concurrency,
 * 42% base probability (clamped 5%-95%), bait/sabotage modifiers,
 * and species rarity + realistic weight calculation.
 */
export class FishingSystem {
  constructor({ settings, gameState, fishSystem, frogSystem, boatSystem, weatherSystem, effectManager, bus, logger, rng = Math.random }) {
    this.settings = settings;
    this.gameState = gameState;
    this.fishSystem = fishSystem;
    this.frogSystem = frogSystem;
    this.boatSystem = boatSystem;
    this.weatherSystem = weatherSystem;
    this.effectManager = effectManager;
    this.bus = bus;
    this.logger = logger;
    this.rng = rng;

    this.activeAttempts = [];
    this.pendingRequests = [];
    this.nextAttemptSeq = 1;
    this.bobberOrigin = { x: 0.25, y: 0.0, z: -3.1 };
  }

  /**
   * Computes current capture probability strictly bounded in [0.05, 0.95].
   * Never guarantees a catch (max 95%).
   */
  computeProbability(species = null) {
    const cfg = this.settings.fishing;
    let prob = Number(cfg.baseCatchProbability ?? 0.42);

    const { bonus } = this.gameState.getTotalBuffBonus();
    prob += bonus;

    // Sabotage penalties from independent obstacles
    prob -= this.frogSystem?.getProbabilityPenalty() || 0;
    prob -= this.boatSystem?.getProbabilityPenalty() || 0;
    prob -= this.gameState.getStonePenalty();

    const wState = this.weatherSystem?.getState();
    if (wState?.stormActive) prob -= 0.16;
    else if (wState?.rainActive) prob -= 0.08;
    else if (wState?.cloudsActive) prob -= 0.03;

    if (species?.catchWeightMultiplier) {
      prob *= species.catchWeightMultiplier;
    }

    const minP = Number(cfg.minProbability ?? 0.05);
    const maxP = Number(cfg.maxProbability ?? 0.95);
    return Math.max(minP, Math.min(maxP, prob));
  }

  pickSpecies(preferredTier = null) {
    const { rareShift } = this.gameState.getTotalBuffBonus();
    const weights = FISH_SPECIES.map((sp) => {
      let baseW = 100 / Math.pow(sp.rarityTier, 1.85);
      if (rareShift > 0 && sp.rarityTier >= 2) {
        baseW *= 1 + rareShift * (sp.rarityTier * 0.55);
      }
      if (preferredTier != null) {
        if (sp.rarityTier === preferredTier) baseW *= 6.5;
        else if (Math.abs(sp.rarityTier - preferredTier) === 1) baseW *= 2.0;
        else baseW *= 0.45;
      }
      return { sp, w: baseW };
    });

    const total = weights.reduce((acc, item) => acc + item.w, 0);
    let r = this.rng() * total;
    for (const item of weights) {
      r -= item.w;
      if (r <= 0) return item.sp;
    }
    return FISH_SPECIES[0];
  }

  rollWeightKg(species) {
    const min = species.minKg;
    const max = species.maxKg;
    // Skew slightly toward realistic mid-range while allowing trophies
    const u = (this.rng() + this.rng()) * 0.5;
    const val = min + u * (max - min);
    return Math.round(val * 100) / 100;
  }

  requestAttempt({ username, source = 'tap', preferredTier = null, giftName = null }) {
    const maxConcurrent = Number(this.settings.fishing.maxConcurrentAttempts ?? 3);
    if (this.activeAttempts.length >= maxConcurrent) {
      if (this.pendingRequests.length < 15) {
        this.pendingRequests.push({ username, source, preferredTier, giftName });
      }
      return { started: false, queued: true };
    }
    return this._startAttempt({ username, source, preferredTier, giftName });
  }

  _startAttempt({ username, source, preferredTier, giftName }) {
    const id = this.nextAttemptSeq++;
    const duration = Number(this.settings.fishing.attemptDurationSec ?? 5.0);
    const targetSpecies = this.pickSpecies(preferredTier);
    const offsetX = (this.activeAttempts.length % 3 - 1) * 0.45;
    const bobberPos = {
      x: this.bobberOrigin.x + offsetX,
      y: 0,
      z: this.bobberOrigin.z + (this.rng() - 0.5) * 0.4
    };

    const attempt = {
      id,
      username: username || 'Spectator',
      source,
      giftName,
      targetSpecies,
      duration,
      elapsed: 0,
      phase: 'cast', // cast -> wait -> approach -> float_move -> bite -> resolved
      biteTriggered: false,
      bobberPos
    };

    this.activeAttempts.push(attempt);
    this.gameState.stats.totalAttempts++;

    this.effectManager?.spawnSplash(bobberPos.x, bobberPos.z, 0.75, '#d6f2ff');
    this.fishSystem?.startAttemptApproach(id, targetSpecies, {
      ...bobberPos,
      clone() { return { ...this }; }
    });

    this.bus?.emit('fishing:started', {
      id,
      username: attempt.username,
      source,
      duration
    });

    return { started: true, id };
  }

  update(dt) {
    for (let i = this.activeAttempts.length - 1; i >= 0; i--) {
      const a = this.activeAttempts[i];
      a.elapsed += dt;
      const progress = a.elapsed / a.duration;

      if (progress < 0.14) {
        a.phase = 'cast';
      } else if (progress < 0.52) {
        if (a.phase !== 'approach') {
          a.phase = 'approach';
          this.effectManager?.spawnRipple(a.bobberPos.x, a.bobberPos.z, 1.4);
        }
      } else if (progress < 0.78) {
        if (a.phase !== 'float_move') {
          a.phase = 'float_move';
          this.effectManager?.spawnRipple(a.bobberPos.x, a.bobberPos.z, 1.8);
        }
      } else if (progress < 1.0) {
        if (!a.biteTriggered) {
          a.biteTriggered = true;
          a.phase = 'bite';
          this.effectManager?.spawnSplash(a.bobberPos.x, a.bobberPos.z, 0.9);
          this.bus?.emit('fishing:bite', { id: a.id, username: a.username });
        }
      } else {
        this._resolveAttempt(a);
        this.activeAttempts.splice(i, 1);
      }
    }

    // Start queued attempt if slot opened
    const maxConcurrent = Number(this.settings.fishing.maxConcurrentAttempts ?? 3);
    while (this.activeAttempts.length < maxConcurrent && this.pendingRequests.length > 0) {
      const next = this.pendingRequests.shift();
      this._startAttempt(next);
    }
  }

  _resolveAttempt(attempt) {
    this.fishSystem?.endAttemptApproach(attempt.id);

    const probability = this.computeProbability(attempt.targetSpecies);
    const roll = this.rng();
    const caught = roll <= probability;

    if (caught) {
      const weightKg = this.rollWeightKg(attempt.targetSpecies);
      const catchInfo = {
        id: attempt.id,
        username: attempt.username,
        species: attempt.targetSpecies,
        weightKg,
        source: attempt.source,
        giftName: attempt.giftName,
        timestamp: Date.now()
      };

      this.gameState.recordCatch(catchInfo);
      this.effectManager?.spawnSplash(attempt.bobberPos.x, attempt.bobberPos.z, 1.65, '#eefaff');
      this.fishSystem?.spawnCaptureLeap(
        attempt.targetSpecies,
        { x: attempt.bobberPos.x, y: -0.1, z: attempt.bobberPos.z, clone() { return { ...this }; } },
        { x: 0.4, y: 1.4, z: 1.6, clone() { return { ...this }; } }
      );
      this.bus?.emit('fishing:caught', catchInfo);
      this.logger?.info(
        'Fishing',
        `${attempt.username} a prins ${attempt.targetSpecies.name} (${weightKg} kg) [prob ${(probability * 100).toFixed(0)}%]`
      );
    } else {
      this.gameState.recordEscape();
      this.effectManager?.spawnRipple(attempt.bobberPos.x, attempt.bobberPos.z, 1.5);
      this.bus?.emit('fishing:escaped', {
        id: attempt.id,
        username: attempt.username,
        species: attempt.targetSpecies
      });
      this.logger?.info(
        'Fishing',
        `${attempt.username} — peștele a scăpat [prob ${(probability * 100).toFixed(0)}%]`
      );
    }
  }

  getVisualSnapshot() {
    const primary = this.activeAttempts[0] || null;
    const hasBite = this.activeAttempts.some((a) => a.phase === 'bite');
    return {
      activeCount: this.activeAttempts.length,
      queuedCount: this.pendingRequests.length,
      primaryPhase: primary ? primary.phase : 'idle',
      primaryProgress: primary ? Math.min(1, primary.elapsed / primary.duration) : 0,
      hasBite
    };
  }

  clearAll() {
    for (const a of this.activeAttempts) {
      this.fishSystem?.endAttemptApproach(a.id);
    }
    this.activeAttempts = [];
    this.pendingRequests = [];
  }
}
