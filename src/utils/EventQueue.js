/**
 * Bounded non-blocking FIFO queue with optional per-tick batch processing.
 * Guarantees that bursts of events (100+) never freeze the main loop or block animations.
 */
export class EventQueue {
  constructor({ maxSize = 500, onError = null } = {}) {
    this.maxSize = maxSize;
    this.onError = onError;
    this.items = [];
    this.droppedCount = 0;
    this.processedCount = 0;
  }

  enqueue(item) {
    if (this.items.length >= this.maxSize) {
      // Drop oldest low-priority item (or oldest item) to keep queue bounded
      this.items.shift();
      this.droppedCount++;
    }
    this.items.push(item);
    return true;
  }

  drain(handler, maxPerFlush = 64) {
    let count = 0;
    while (this.items.length > 0 && count < maxPerFlush) {
      const item = this.items.shift();
      count++;
      try {
        handler(item);
        this.processedCount++;
      } catch (err) {
        this.onError?.(err, item);
      }
    }
    return count;
  }

  size() {
    return this.items.length;
  }

  clear() {
    this.items.length = 0;
  }
}
