const GIFTS_STORAGE_KEY = 'pescarul_gifts_config_v1';

export class GiftConfigStore {
  constructor(bus, logger) {
    this.bus = bus;
    this.logger = logger;
    this.gifts = [];
    this.cooldownMap = new Map();
  }

  async load() {
    let baseGifts = [];
    try {
      const res = await fetch('/config/gifts.json', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.gifts)) {
          baseGifts = json.gifts;
        }
      }
    } catch (err) {
      this.logger?.warn('GiftConfig', `Nu s-a putut încărca /config/gifts.json: ${err.message}`);
    }

    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(GIFTS_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const baseMap = new Map(baseGifts.map((b) => [b.id, b]));
            this.gifts = parsed.map((g) => ({
              ...g,
              iconUrl: g.iconUrl || baseMap.get(g.id)?.iconUrl || `/gifts/${g.id}.png`
            }));
            this.bus?.emit('gifts:updated', this.gifts);
            return this.gifts;
          }
        }
      }
    } catch {
      // Fallback to baseGifts
    }

    this.gifts = baseGifts;
    this.bus?.emit('gifts:updated', this.gifts);
    return this.gifts;
  }

  loadSync(giftList) {
    this.gifts = structuredClone(giftList || []);
    this.bus?.emit('gifts:updated', this.gifts);
  }

  save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(GIFTS_STORAGE_KEY, JSON.stringify(this.gifts));
      }
    } catch {
      // Ignore
    }
    this.bus?.emit('gifts:updated', this.gifts);
  }

  async resetToDefaults() {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GIFTS_STORAGE_KEY);
    }
    return this.load();
  }

  getAll() {
    return this.gifts;
  }

  findMatch(event) {
    if (!event) return null;
    const giftId = event.giftId != null ? String(event.giftId) : null;
    const giftName = (event.giftName || '').trim().toLowerCase();
    const coins = Number(event.coins || 0);

    // 1. Exact TikTok Gift ID match
    if (giftId) {
      const byId = this.gifts.find(
        (g) => g.enabled && g.tiktokGiftId != null && String(g.tiktokGiftId) === giftId
      );
      if (byId) return byId;
    }

    // 2. Exact gift name match (case-insensitive)
    if (giftName) {
      const byName = this.gifts.find(
        (g) => g.enabled && g.giftName.trim().toLowerCase() === giftName
      );
      if (byName) return byName;
    }

    // 3. Fallback: coin threshold match if gift name unknown and coins > 0
    if (coins > 0) {
      const candidates = this.gifts
        .filter((g) => g.enabled && Number(g.coinValue || 0) <= coins)
        .sort((a, b) => Number(b.coinValue || 0) - Number(a.coinValue || 0));
      if (candidates.length > 0) return candidates[0];
    }

    return null;
  }

  isOnCooldown(giftConfig, now = Date.now()) {
    const cdSec = Number(giftConfig?.cooldown || 0);
    if (cdSec <= 0) return false;
    const last = this.cooldownMap.get(giftConfig.id) || 0;
    return now - last < cdSec * 1000;
  }

  markTriggered(giftConfig, now = Date.now()) {
    if (giftConfig?.id) {
      this.cooldownMap.set(giftConfig.id, now);
    }
  }

  upsertGift(giftData) {
    const idx = this.gifts.findIndex((g) => g.id === giftData.id);
    if (idx >= 0) {
      this.gifts[idx] = { ...this.gifts[idx], ...giftData };
    } else {
      this.gifts.push({
        id: giftData.id || `gift_${Date.now()}`,
        tiktokGiftId: giftData.tiktokGiftId ?? null,
        giftName: giftData.giftName || 'New Gift',
        coinValue: Number(giftData.coinValue || 1),
        team: giftData.team || 'PESCARII',
        action: giftData.action || 'SMALL_BAIT_BONUS',
        duration: Number(giftData.duration ?? 15),
        visualEffect: giftData.visualEffect || 'bait_sparkle',
        audioEffect: giftData.audioEffect || 'bait_chime',
        cooldown: Number(giftData.cooldown || 0),
        enabled: giftData.enabled !== false,
        description: giftData.description || ''
      });
    }
    this.save();
  }

  deleteGift(id) {
    this.gifts = this.gifts.filter((g) => g.id !== id);
    this.save();
  }
}
