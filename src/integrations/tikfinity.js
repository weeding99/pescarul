/**
 * TikFinity WebSocket client adapter.
 * Connects to ws://127.0.0.1:21213/ (configurable), automatically reconnects,
 * logs raw payloads to the ADMIN Event Inspector, safely ignores malformed JSON,
 * and emits normalized internal events without ever freezing the game.
 */
export class TikFinityClient {
  constructor({ url = 'ws://127.0.0.1:21213/', autoReconnect = true, reconnectDelayMs = 3000, normalizer, onEvent, bus, logger }) {
    this.url = url;
    this.autoReconnect = autoReconnect;
    this.reconnectDelayMs = reconnectDelayMs;
    this.normalizer = normalizer;
    this.onEvent = onEvent;
    this.bus = bus;
    this.logger = logger;

    this.ws = null;
    this.status = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'error'
    this.reconnectTimer = null;
    this.manualDisconnect = false;
    this.rawHistory = [];
    this.maxRawHistory = 80;
  }

  setUrl(url) {
    this.url = url;
  }

  setAutoReconnect(enabled) {
    this.autoReconnect = Boolean(enabled);
  }

  connect() {
    this.manualDisconnect = false;
    this._clearReconnectTimer();

    // TikFinity exposes its Event API only on loopback. Browsers treat loopback
    // origins (localhost / 127.0.0.1) as potentially trustworthy, so allow this
    // local WebSocket from the HTTPS Vercel overlay. Never allow arbitrary ws://
    // hosts from an HTTPS page.
    const isLoopbackWs = /^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/i.test(this.url);
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' &&
        /^ws:\/\//i.test(this.url) && !isLoopbackWs) {
      this._setStatus('error');
      this.logger?.warn('TikFinity', 'Pe HTTPS este permis doar WebSocket-ul local TikFinity: ws://127.0.0.1:21213/.');
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      this._setStatus('connecting');
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this._setStatus('connected');
        this.logger?.info('TikFinity', `Conectat la ${this.url}`);
      };

      this.ws.onmessage = (msg) => {
        this._handleMessage(msg.data);
      };

      this.ws.onerror = () => {
        this._setStatus('error');
        this.logger?.warn('TikFinity', `Eroare conexiune WebSocket (${this.url})`);
      };

      this.ws.onclose = () => {
        this.ws = null;
        if (!this.manualDisconnect) {
          this._setStatus('disconnected');
          if (this.autoReconnect) {
            this._scheduleReconnect();
          }
        } else {
          this._setStatus('disconnected');
        }
      };
    } catch (err) {
      this._setStatus('error');
      this.logger?.error('TikFinity', `Nu s-a putut inițializa WebSocket: ${err.message}`);
      if (this.autoReconnect && !this.manualDisconnect) {
        this._scheduleReconnect();
      }
    }
  }

  disconnect() {
    this.manualDisconnect = true;
    this._clearReconnectTimer();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this._setStatus('disconnected');
  }

  _scheduleReconnect() {
    this._clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      if (!this.manualDisconnect) {
        this.connect();
      }
    }, this.reconnectDelayMs);
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _setStatus(status) {
    this.status = status;
    this.bus?.emit('tikfinity:status', { status, url: this.url });
  }

  _handleMessage(rawData) {
    let parsed;
    try {
      parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    } catch (err) {
      this.logger?.warn('TikFinity', `JSON invalid ignorat: ${err.message}`);
      this._recordRaw({ parseError: err.message, rawText: String(rawData).slice(0, 300) }, null);
      return;
    }

    const normalized = this.normalizer.normalize(parsed);
    this._recordRaw(parsed, normalized);

    if (normalized.type !== 'ignored' && normalized.type !== 'unknown') {
      this.onEvent?.(normalized);
    }
  }

  /**
   * Allows testing raw TikFinity JSON strings directly in ADMIN Event Inspector.
   */
  ingestRawTestPayload(rawInput) {
    this._handleMessage(rawInput);
  }

  _recordRaw(rawPayload, normalized) {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      raw: rawPayload,
      normalized
    };
    this.rawHistory.unshift(entry);
    if (this.rawHistory.length > this.maxRawHistory) {
      this.rawHistory.length = this.maxRawHistory;
    }
    this.bus?.emit('tikfinity:raw', entry);
  }

  getStatus() {
    return { status: this.status, url: this.url };
  }
}
