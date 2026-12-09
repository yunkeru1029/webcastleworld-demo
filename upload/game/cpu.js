import { GameState } from './state.js';
import { MAGIA_DEFS, canAffordMagia, executeMagia } from './magia.js';

// ── Affinity ───────────────────────────────────────────────────────────────
function getAffinity(cpuElem, playerElem) {
  const LIGHT_DARK = ['light', 'dark'];
  const BASIC = ['fire', 'water', 'plant'];
  if (LIGHT_DARK.includes(cpuElem) && BASIC.includes(playerElem))  return 'favorable';
  if (LIGHT_DARK.includes(playerElem) && BASIC.includes(cpuElem))  return 'unfavorable';
  const beats = { fire: 'plant', plant: 'water', water: 'fire' };
  if (beats[cpuElem] === playerElem) return 'favorable';
  if (beats[playerElem] === cpuElem) return 'unfavorable';
  return 'neutral';
}

// ── MAGIA finder ───────────────────────────────────────────────────────────
function getDef(id) { return MAGIA_DEFS.find(d => d.id === id); }

function cpuFindMagia() {
  const faceUp = GameState.cpu.wall.filter(c => c && c.faceUp);
  if (faceUp.length < 2) return null;

  const byElem = {};
  for (const c of faceUp) (byElem[c.element] ??= []).push(c);
  const elems = Object.keys(byElem);

  // 5カード (fire/water/plant のみ)
  for (const e of elems.filter(e => e !== 'light' && e !== 'dark'))
    if (byElem[e].length >= 5)
      return { def: getDef('five_card'), cards: byElem[e].slice(0, 5) };

  // 4カード
  for (const e of elems)
    if (byElem[e].length >= 4)
      return { def: getDef('four_card'), cards: byElem[e].slice(0, 4) };

  // フルハウス (3+2)
  for (const e3 of elems.filter(e => byElem[e].length >= 3)) {
    const e2 = elems.find(e => e !== e3 && byElem[e].length >= 2);
    if (e2) return {
      def: getDef('full_house'),
      cards: [...byElem[e3].slice(0, 3), ...byElem[e2].slice(0, 2)],
    };
  }

  // ストレート (5種 × 1枚ずつ)
  if (faceUp.length >= 5 && elems.length === 5)
    return { def: getDef('straight'), cards: elems.map(e => byElem[e][0]) };

  // 3カード
  for (const e of elems)
    if (byElem[e].length >= 3)
      return { def: getDef('three_card'), cards: byElem[e].slice(0, 3) };

  // 2ペア
  const pairElems = elems.filter(e => byElem[e].length >= 2);
  if (pairElems.length >= 2) return {
    def: getDef('two_pair'),
    cards: [...byElem[pairElems[0]].slice(0, 2), ...byElem[pairElems[1]].slice(0, 2)],
  };

  // 1ペア
  for (const e of elems)
    if (byElem[e].length >= 2)
      return { def: getDef('one_pair'), cards: byElem[e].slice(0, 2) };

  return null;
}

// ── Target chooser ─────────────────────────────────────────────────────────
function cpuChooseTarget(def) {
  const player = GameState.player;
  if (def.id === 'two_pair') {
    // Prefer to destroy battle card; fall back to any wall card
    return player.battle ?? player.wall.find(c => c) ?? null;
  }
  if (def.id === 'three_card') {
    // Flip a face-up card: prefer battle, then wall
    if (player.battle?.faceUp) return player.battle;
    return player.wall.find(c => c && c.faceUp) ?? null;
  }
  if (def.id === 'full_house') {
    // Swap player wall ↔ player battle: pick any player wall card
    return player.wall.find(c => c) ?? null;
  }
  return null;
}

// ── Main AI decision ───────────────────────────────────────────────────────
// Returns { magia, action, shouldBattle }
//   magia        : { def, target } | null
//   action       : { type: 'flip_battle' | '3-1', index? } | null
//   shouldBattle : boolean
export function cpuDecide() {
  const cpu    = GameState.cpu;
  const player = GameState.player;

  const cpuElem    = cpu.battle?.element ?? null;
  const playerElem = player.battle?.faceUp ? player.battle.element : null;
  const affinity   = cpuElem && playerElem
    ? getAffinity(cpuElem, playerElem) : 'neutral';

  // ── MAGIA decision ──────────────────────────────────────────────
  let magia = null;
  const candidate = cpuFindMagia();
  if (candidate && canAffordMagia(candidate.def, 'cpu')) {
    const { def } = candidate;
    const isHighValue  = ['five_card', 'four_card', 'full_house', 'straight'].includes(def.id);
    const isDefensive  = ['two_pair', 'three_card'].includes(def.id);
    const shouldUseMagia = isHighValue || (isDefensive && affinity === 'unfavorable');
    if (shouldUseMagia) {
      const target = def.needsTarget ? cpuChooseTarget(def) : null;
      if (!def.needsTarget || target) magia = { def, target };
    }
  }

  // ── Action & battle decision ────────────────────────────────────

  // Battle card is face-down → flip it, no battle this turn
  if (cpu.battle && !cpu.battle.faceUp) {
    return { magia, action: { type: 'flip_battle' }, shouldBattle: false };
  }

  let action       = null;
  let shouldBattle = false;

  if (affinity === 'favorable' && cpu.battle && player.battle) {
    // Attribute advantage → battle
    shouldBattle = true;
  } else if (affinity === 'unfavorable' && !magia) {
    // Disadvantaged and no defensive MAGIA → try to face up a wall card
    const slot = cpu.wall.map((c, i) => ({ c, i })).find(x => x.c && !x.c.faceUp);
    if (slot) action = { type: '3-1', index: slot.i };
    // No other option → accept the bad battle
    if (!action && cpu.battle && player.battle) shouldBattle = true;
  } else {
    // Neutral: flip a random face-down wall card ~60% of turns
    const faceDownSlots = cpu.wall
      .map((c, i) => ({ c, i }))
      .filter(x => x.c && !x.c.faceUp);
    if (faceDownSlots.length > 0 && Math.random() < 0.6) {
      const chosen = faceDownSlots[Math.floor(Math.random() * faceDownSlots.length)];
      action = { type: '3-1', index: chosen.i };
    }
    if (cpu.battle && player.battle) shouldBattle = true;
  }

  return { magia, action, shouldBattle };
}

// ── Execute CPU MAGIA ──────────────────────────────────────────────────────
export function cpuUseMagia({ def, target }) {
  executeMagia(def, target, 'cpu');
  // magiaUsedThisTurn は player 側のみ追跡するため、CPU 使用後は null に戻す
  // (player の blocked-next-turn ルールに干渉しないよう)
}
