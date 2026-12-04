/**
 * Local music library & dedication queue manager.
 * Loads tracks from /api/music-library (public/music/*.mp3|wav|ogg),
 * validates !piesa Artist - Titlu requests, manages queue playback with
 * fade-in/fade-out, max duration limit, pause/skip, and unavailable-track reporting.
 */
export class MusicManager {
  constructor({ settings, bus, logger }) {
    this.settings = settings;
    this.bus = bus;
    this.logger = logger;

    this.library = []; // { filename, url, title, normalized }
    this.queue = []; // { id, username, query, displayTitle, track, found, status }
    this.unavailableHistory = [];
    this.current = null;
    this.isPaused = false;

    this.audio = null;
    this.fadeInterval = null;
    this.maxDurationTimer = null;
    this.fadeOutTimer = null;
    this.currentGain = 0;

    if (typeof Audio !== 'undefined') {
      this.audio = new Audio();
      this.audio.preload = 'auto';
      this.audio.onended = () => this._onTrackEnded();
      this.audio.onerror = () => {
        this.logger?.warn('Music', `Eroare redare fișier audio: ${this.current?.displayTitle || ''}`);
        this._onTrackEnded();
      };
    }
  }

  async refreshLibrary() {
    // Vite dev uses the dynamic API; static hosting (e.g. Vercel) uses the committed manifest.
    for (const endpoint of ['/api/music-library', '/music/library.json']) {
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        const tracks = Array.isArray(data.tracks) ? data.tracks : [];
        this.setLibraryTracks(tracks);
        return this.library;
      } catch (err) {
        if (endpoint === '/music/library.json') {
          this.logger?.warn('Music', `Nu s-a putut citi biblioteca muzicală: ${err.message}`);
        }
      }
    }
    return this.library;
  }

  setLibraryTracks(tracks) {
    this.library = (tracks || []).map((t) => ({
      filename: t.filename,
      url: t.url || `/music/${encodeURIComponent(t.filename)}`,
      title: t.title || t.filename.replace(/\.(mp3|wav|ogg)$/i, ''),
      normalized: this._normalizeStr(t.title || t.filename)
    }));
    this._emitState();
  }

  _normalizeStr(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  findTrack(query) {
    const qNorm = this._normalizeStr(query);
    if (!qNorm) return null;

    // 1. Exact normalized title match
    const exact = this.library.find((t) => t.normalized === qNorm);
    if (exact) return exact;

    // 2. Substring match
    const sub = this.library.find((t) => t.normalized.includes(qNorm) || qNorm.includes(t.normalized));
    if (sub) return sub;

    // 3. Token overlap match (all query words present)
    const tokens = qNorm.split(' ').filter((w) => w.length > 1);
    if (tokens.length > 0) {
      const allMatch = this.library.find((t) => tokens.every((tok) => t.normalized.includes(tok)));
      if (allMatch) return allMatch;
    }

    return null;
  }

  requestDedication(username, query) {
    const cleanQuery = String(query || '').trim();
    const track = this.findTrack(cleanQuery);

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      username: username || 'Spectator',
      query: cleanQuery,
      displayTitle: track ? track.title : cleanQuery,
      track,
      found: Boolean(track),
      status: track ? 'queued' : 'unavailable',
      timestamp: Date.now()
    };

    if (!track) {
      this.unavailableHistory.unshift(entry);
      if (this.unavailableHistory.length > 20) this.unavailableHistory.length = 20;
      this.logger?.warn(
        'Music',
        `Melodie indisponibilă cerută de ${username}: "${cleanQuery}". Adaugă fișierul în public/music/.`
      );
      this._emitState();
      return entry;
    }

    this.queue.push(entry);
    this.logger?.info('Music', `Dedicație adăugată în coadă: ${username} -> ${track.title}`);
    this._emitState();

    if (!this.current) {
      this._playNext();
    }

    return entry;
  }

  _playNext() {
    this._clearTimers();
    if (!this.settings.music?.enabled) {
      this.current = null;
      this._emitState();
      return;
    }

    const next = this.queue.shift();
    if (!next) {
      this.current = null;
      this.isPaused = false;
      this._emitState();
      return;
    }

    this.current = { ...next, status: 'playing', startedAt: Date.now() };
    this.isPaused = false;
    this._emitState();

    if (!this.audio || !next.track?.url) return;

    try {
      this.audio.src = next.track.url;
      this.audio.volume = 0;
      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          this.logger?.warn('Music', `Autoplay blocat de browser (interacțiune necesară): ${err.message}`);
        });
      }

      const targetVol = Math.max(0, Math.min(1, Number(this.settings.music?.volume ?? 0.45)));
      const fadeSec = Math.max(0.2, Number(this.settings.music?.fadeDurationSec ?? 2.0));
      this._fadeTo(targetVol, fadeSec);

      const maxDur = Math.max(5, Number(this.settings.music?.maxTrackDurationSec ?? 120));
      if (maxDur > fadeSec + 1) {
        this.fadeOutTimer = setTimeout(() => {
          this._fadeTo(0, fadeSec);
        }, (maxDur - fadeSec) * 1000);
      }
      this.maxDurationTimer = setTimeout(() => {
        this.skip();
      }, maxDur * 1000);
    } catch (err) {
      this.logger?.error('Music', `Eroare la pornirea piesei: ${err.message}`);
      this._onTrackEnded();
    }
  }

  _fadeTo(targetVol, durationSec) {
    if (!this.audio) return;
    if (this.fadeInterval) clearInterval(this.fadeInterval);

    const startVol = this.audio.volume;
    const steps = 20;
    const stepMs = (durationSec * 1000) / steps;
    let step = 0;

    this.fadeInterval = setInterval(() => {
      step++;
      const t = Math.min(1, step / steps);
      if (this.audio) {
        this.audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
      }
      if (t >= 1) {
        clearInterval(this.fadeInterval);
        this.fadeInterval = null;
      }
    }, stepMs);
  }

  _onTrackEnded() {
    this._clearTimers();
    this.current = null;
    this._emitState();
    this._playNext();
  }

  togglePause() {
    if (!this.audio || !this.current) return;
    if (this.isPaused) {
      this.audio.play().catch(() => {});
      this.isPaused = false;
    } else {
      this.audio.pause();
      this.isPaused = true;
    }
    this._emitState();
  }

  skip() {
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    this._onTrackEnded();
  }

  setVolume(vol) {
    const v = Math.max(0, Math.min(1, Number(vol)));
    this.settings.music.volume = v;
    if (this.audio && this.current && !this.isPaused) {
      this.audio.volume = v;
    }
    this._emitState();
  }

  removeFromQueue(id) {
    this.queue = this.queue.filter((item) => item.id !== id);
    this._emitState();
  }

  clearQueue() {
    this.queue = [];
    this._emitState();
  }

  _clearTimers() {
    if (this.fadeInterval) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (this.fadeOutTimer) {
      clearTimeout(this.fadeOutTimer);
      this.fadeOutTimer = null;
    }
  }

  getState() {
    return {
      enabled: Boolean(this.settings.music?.enabled),
      volume: Number(this.settings.music?.volume ?? 0.45),
      isPaused: this.isPaused,
      current: this.current,
      queue: [...this.queue],
      unavailableHistory: [...this.unavailableHistory],
      library: [...this.library]
    };
  }

  _emitState() {
    this.bus?.emit('music:updated', this.getState());
  }
}
