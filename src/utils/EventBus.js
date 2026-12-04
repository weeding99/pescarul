export class EventBus {
  constructor(logger = null) {
    this.logger = logger;
    this.handlers = new Map();
  }

  on(eventName, handler) {
    if (!this.handlers.has(eventName)) {
      this.handlers.set(eventName, new Set());
    }
    this.handlers.get(eventName).add(handler);
    return () => this.off(eventName, handler);
  }

  off(eventName, handler) {
    this.handlers.get(eventName)?.delete(handler);
  }

  emit(eventName, payload) {
    const set = this.handlers.get(eventName);
    if (!set || set.size === 0) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (err) {
        this.logger?.error('EventBus', `Handler error on "${eventName}": ${err.message}`);
      }
    }
  }
}
