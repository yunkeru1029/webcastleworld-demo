/**
 * Lightweight, side-effect-free UI Event Bus (Phase 3+).
 * Decouples read-only game state observations from VFX (Phase 3/4) and Sound (Phase 5).
 * Errors inside listeners are isolated so visual/audio hooks can never disrupt gameplay.
 *
 * Standard Event Protocol:
 *   Phase 3: 'turn:start', 'card:draw', 'card:flip', 'card:swap', 'card:place',
 *            'card:destroy', 'castle:release', 'battle:clash', 'battle:clear', 'vfx:reset'
 *   Phase 4: 'magia:ready', 'magia:cast', 'cpu:action'
 */

const listeners = new Map();

/**
 * Subscribe to a UI event (or '*' for all events).
 * Returns an unsubscribe function.
 */
export function onUIEvent(type, handler) {
  if (typeof handler !== 'function') return () => {};
  let set = listeners.get(type);
  if (!set) {
    set = new Set();
    listeners.set(type, set);
  }
  set.add(handler);
  return () => offUIEvent(type, handler);
}

/**
 * Unsubscribe a previously registered handler.
 */
export function offUIEvent(type, handler) {
  const set = listeners.get(type);
  if (!set) return;
  set.delete(handler);
  if (set.size === 0) listeners.delete(type);
}

/**
 * Emit a read-only UI event to all subscribers.
 */
export function emitUIEvent(type, payload = {}) {
  const exact = listeners.get(type);
  if (exact) {
    for (const fn of exact) {
      try {
        fn(payload, type);
      } catch (err) {
        console.warn(`[UIEvent] listener error for "${type}":`, err);
      }
    }
  }
  const wildcard = listeners.get('*');
  if (wildcard) {
    for (const fn of wildcard) {
      try {
        fn(payload, type);
      } catch (err) {
        console.warn(`[UIEvent] wildcard listener error for "${type}":`, err);
      }
    }
  }
}

/**
 * Remove all registered listeners (useful for tests or hard resets).
 */
export function clearUIEvents() {
  listeners.clear();
}
