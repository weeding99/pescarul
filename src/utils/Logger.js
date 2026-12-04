export class Logger {
  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
    this.entries = [];
    this.listeners = new Set();
  }

  _add(level, source, message, data = null) {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      level,
      source,
      message,
      data
    };
    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
    for (const cb of this.listeners) {
      try {
        cb(entry, this.entries);
      } catch {
        // Isolate listener error
      }
    }
    return entry;
  }

  info(source, message, data) {
    return this._add('info', source, message, data);
  }

  warn(source, message, data) {
    return this._add('warn', source, message, data);
  }

  error(source, message, data) {
    return this._add('error', source, message, data);
  }

  event(source, message, data) {
    return this._add('event', source, message, data);
  }

  subscribe(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  clear() {
    this.entries = [];
    for (const cb of this.listeners) {
      try {
        cb(null, this.entries);
      } catch {
        // Ignore
      }
    }
  }
}
