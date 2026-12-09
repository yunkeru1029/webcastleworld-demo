// ── Battle log (Batch 3, item 17) ──────────────────────────────────────────
// Display-only chronological record of what happened in the match.
// Game code appends entries; the UI (main.js) subscribes and renders them.
// No game state or rules live here — purely a view model.
const MAX_ENTRIES = 40;

const BattleLog = {
  entries: [],
  _listeners: new Set(),

  add(text, kind = 'info') {
    this.entries.push({ text, kind, at: Date.now() });
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    this._listeners.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
  },

  clear() {
    this.entries = [];
    this._listeners.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
  },

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  },
};

export { BattleLog };
