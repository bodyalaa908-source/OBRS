// DESIGN PATTERN 3 - OBSERVER
// Business code (services) only announces WHAT happened ("order.placed"). It does not know who
// reacts. Observers (e-mail notifier, activity logger) subscribe once at start-up. New reactions
// can be added without touching the order/listing/user services (open-closed principle).
class EventPublisher {
  constructor() {
    this.observers = [];
  }

  /** Register an observer: an object with a `handle(eventName, payload)` method. */
  subscribe(observer) {
    this.observers.push(observer);
  }

  clear() {
    this.observers = [];
  }

  /** Notify every observer. One failing observer never breaks the business operation. */
  async publish(eventName, payload = {}) {
    for (const observer of this.observers) {
      try {
        await observer.handle(eventName, payload);
      } catch (err) {
        console.error(`[observer] ${observer.constructor.name} failed on ${eventName}:`, err.message);
      }
    }
  }
}

module.exports = new EventPublisher(); // one shared publisher for the application
module.exports.EventPublisher = EventPublisher;
