const STORAGE_KEY = 'pescarul_leaderboards_v2';

/**
 * Maintains TOP 5 PESCARI (biggest fish catch per user) plus internal tap/donor tracking
 * with localStorage persistence.
 */
export class Leaderboard {
  constructor(bus) {
    this.bus = bus;
    this.bestCatches = new Map(); // username -> { username, speciesName, rarity, weightKg, updatedAt }
    this.taps = new Map(); // username -> { username, totalTaps, avatarUrl, updatedAt }
    this.donors = new Map(); // username -> { username, totalCoins, avatarUrl, updatedAt }
    this._load();
  }

  _load() {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (Array.isArray(data.bestCatches)) {
        for (const item of data.bestCatches) {
          if (item?.username) this.bestCatches.set(item.username, item);
        }
      }
      if (Array.isArray(data.taps)) {
        for (const item of data.taps) {
          if (item?.username) this.taps.set(item.username, item);
        }
      }
      if (Array.isArray(data.donors)) {
        for (const item of data.donors) {
          if (item?.username) this.donors.set(item.username, item);
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  _save(immediate = false) {
    if (typeof localStorage === 'undefined') return;
    if (immediate) {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      this._flushSave();
      return;
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._flushSave();
    }, 150);
  }

  _flushSave() {
    try {
      const payload = {
        bestCatches: Array.from(this.bestCatches.values()),
        taps: Array.from(this.taps.values()),
        donors: Array.from(this.donors.values())
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  /**
   * Records a fish catch for a viewer and keeps only their personal heaviest catch.
   */
  recordCatch(username, species, weightKg) {
    if (!username || !species || !(weightKg > 0)) return;
    const key = username.trim();
    const existing = this.bestCatches.get(key);
    if (!existing || weightKg > existing.weightKg) {
      this.bestCatches.set(key, {
        username: key,
        speciesName: species.name,
        rarity: species.rarity,
        weightKg: Number(weightKg),
        updatedAt: Date.now()
      });
      this._save();
      this.bus?.emit('leaderboard:updated', this.getTopLists());
    }
  }

  addTaps(username, count = 1, avatarUrl = null) {
    if (!username || count <= 0) return;
    const key = username.trim();
    const existing = this.taps.get(key) || {
      username: key,
      totalTaps: 0,
      avatarUrl: null,
      updatedAt: 0
    };
    existing.totalTaps += count;
    if (avatarUrl) existing.avatarUrl = avatarUrl;
    existing.updatedAt = Date.now();
    this.taps.set(key, existing);
    this._save();
    this.bus?.emit('leaderboard:updated', this.getTopLists());
  }

  addDonation(username, coins = 0, avatarUrl = null) {
    if (!username || coins <= 0) return;
    const key = username.trim();
    const existing = this.donors.get(key) || {
      username: key,
      totalCoins: 0,
      avatarUrl: null,
      updatedAt: 0
    };
    existing.totalCoins += coins;
    if (avatarUrl) existing.avatarUrl = avatarUrl;
    existing.updatedAt = Date.now();
    this.donors.set(key, existing);
    this._save();
    this.bus?.emit('leaderboard:updated', this.getTopLists());
  }

  getTopFishermen(limit = 5) {
    return Array.from(this.bestCatches.values())
      .sort((a, b) => b.weightKg - a.weightKg || a.updatedAt - b.updatedAt)
      .slice(0, limit)
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }

  getTopTaps(limit = 5) {
    return Array.from(this.taps.values())
      .sort((a, b) => b.totalTaps - a.totalTaps || a.updatedAt - b.updatedAt)
      .slice(0, limit)
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }

  getTopDonors(limit = 5) {
    return Array.from(this.donors.values())
      .sort((a, b) => b.totalCoins - a.totalCoins || a.updatedAt - b.updatedAt)
      .slice(0, limit)
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }

  getTopLists() {
    return {
      topFishermen: this.getTopFishermen(5),
      topTaps: this.getTopTaps(5),
      topDonors: this.getTopDonors(5)
    };
  }

  reset(which = 'all') {
    if (which === 'fishermen' || which === 'all') {
      this.bestCatches.clear();
    }
    if (which === 'taps' || which === 'all') {
      this.taps.clear();
    }
    if (which === 'donors' || which === 'all') {
      this.donors.clear();
    }
    this._save(true);
    this.bus?.emit('leaderboard:updated', this.getTopLists());
  }
}
