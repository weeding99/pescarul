/**
 * Non-blocking Web Speech API TTS manager with priority queue, Romanian voice preference,
 * Chrome/macOS speechSynthesis stall prevention, GC-safe utterance retention, and fallback retry.
 */
export class TTSManager {
  constructor({ settings, bus, logger }) {
    this.settings = settings;
    this.bus = bus;
    this.logger = logger;

    this.queue = []; // { id, text, priority, weight, timestamp }
    this.current = null;
    this.speaking = false;
    this.voices = [];
    this.watchdogTimer = null;
    this._activeUtterance = null;
    this.unlocked = false;

    this._initVoices();
  }

  _initVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      this.voices = window.speechSynthesis.getVoices() || [];
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  unlock() {
    if (this.unlocked || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.unlocked = true;
    try {
      this.voices = window.speechSynthesis.getVoices() || this.voices;
      window.speechSynthesis.resume();
    } catch {
      // Ignore
    }
  }

  _pickVoice(allowFallback = true) {
    if (!this.voices || this.voices.length === 0) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        this.voices = window.speechSynthesis.getVoices() || [];
      }
    }
    if (!this.voices || this.voices.length === 0) return null;
    if (this.settings.tts?.preferRomanian !== false) {
      const ro = this.voices.find((v) => v.lang?.toLowerCase().startsWith('ro'));
      if (ro) return ro;
    }
    if (!allowFallback) return null;
    return this.voices.find((v) => v.default) || this.voices[0];
  }

  enqueue(text, priority = 'normal') {
    if (!this.settings.tts?.enabled) return false;
    const clean = String(text || '').trim();
    if (!clean) return false;

    const maxQ = Math.max(1, Number(this.settings.tts?.maxQueueSize ?? 15));
    if (this.queue.length >= maxQ) {
      const lowIdx = this.queue.findIndex((q) => q.priority === 'low');
      if (lowIdx >= 0) this.queue.splice(lowIdx, 1);
      else this.queue.shift();
    }

    const weight = priority === 'high' ? 3 : priority === 'normal' ? 2 : 1;
    const item = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      priority,
      weight,
      timestamp: Date.now()
    };

    let inserted = false;
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].weight < weight) {
        this.queue.splice(i, 0, item);
        inserted = true;
        break;
      }
    }
    if (!inserted) this.queue.push(item);

    this._emitStatus();
    this._processNext();
    return true;
  }

  _processNext() {
    if (this.speaking || !this.settings.tts?.enabled) return;
    if (this.queue.length === 0) {
      this.current = null;
      this._emitStatus();
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      const item = this.queue.shift();
      this.current = item;
      this._emitStatus();
      this.current = null;
      return;
    }

    const item = this.queue.shift();
    this.current = item;
    this.speaking = true;
    this._emitStatus();

    this._speakUtterance(item, false);
  }

  _speakUtterance(item, forceDefaultVoice) {
    try {
      const synth = window.speechSynthesis;
      synth.resume();

      const utter = new SpeechSynthesisUtterance(item.text);
      this._activeUtterance = utter;

      const voice = forceDefaultVoice
        ? (this.voices.find((v) => v.default) || this.voices[0] || null)
        : this._pickVoice(true);

      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = forceDefaultVoice ? 'en-US' : 'ro-RO';
      }

      utter.volume = Math.max(0, Math.min(1, Number(this.settings.tts?.volume ?? 0.9)));
      utter.rate = Number(this.settings.tts?.rate ?? 1.05);
      utter.pitch = Number(this.settings.tts?.pitch ?? 1.0);

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (this.watchdogTimer) {
          clearTimeout(this.watchdogTimer);
          this.watchdogTimer = null;
        }
        this._activeUtterance = null;
        this.speaking = false;
        this.current = null;
        this._emitStatus();
        setTimeout(() => this._processNext(), 35);
      };

      utter.onend = finish;
      utter.onerror = (ev) => {
        if (!forceDefaultVoice && ev?.error !== 'canceled' && ev?.error !== 'interrupted') {
          this.logger?.warn('TTS', `Reîncercare TTS cu vocea implicită (${ev?.error || 'eroare'})`);
          if (this.watchdogTimer) {
            clearTimeout(this.watchdogTimer);
            this.watchdogTimer = null;
          }
          this._speakUtterance(item, true);
          return;
        }
        finish();
      };

      this.watchdogTimer = setTimeout(() => {
        try {
          synth.cancel();
        } catch {
          // Ignore
        }
        finish();
      }, 14000);

      synth.speak(utter);
    } catch (err) {
      this._activeUtterance = null;
      this.speaking = false;
      this.current = null;
      this.logger?.warn('TTS', `Eroare redare TTS: ${err.message}`);
      this._emitStatus();
    }
  }

  skipCurrent() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this._activeUtterance = null;
    this.speaking = false;
    this.current = null;
    this._emitStatus();
    setTimeout(() => this._processNext(), 30);
  }

  clearQueue() {
    this.queue = [];
    this.skipCurrent();
  }

  getState() {
    return {
      enabled: Boolean(this.settings.tts?.enabled),
      speaking: this.speaking,
      current: this.current,
      queueSize: this.queue.length,
      queue: [...this.queue]
    };
  }

  _emitStatus() {
    this.bus?.emit('tts:updated', this.getState());
  }
}
