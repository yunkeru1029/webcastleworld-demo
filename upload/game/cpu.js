import { GameState, ELEMENTS } from './state.js';
import { MAGIA_DEFS, canAffordMagia, executeMagia } from './magia.js';

// ── CPU difficulty (Batch 3, item A) ───────────────────────────────────────
// 傭兵：今の CPU より少し弱く、MAGIA はめったに使わない。初心者向け。
// 騎士：バランス型。MAGIA・3-3・3-2 を使う。デフォルト。
// 将軍：強い。MAGIA を積極的に使い、不利な BATTLE は交換で避け、
//       CASTLE を削る配置もいとわない。
export const CPU_DIFFICULTIES = {
  mercenary: {
    id: 'mercenary', label: '傭兵',
    desc: '初心者向け。MAGIAはめったに使わず、のんびり戦う。',
    flipChance: 0.35, magiaChance: 0.4,
    useOnePair: false, onePairChance: 0, defensiveMagia: 'unfavorable',
    place33: 0.25, swap32: 0.3, aggressive33: false,
  },
  knight: {
    id: 'knight', label: '騎士',
    desc: 'バランス型。MAGIA・配置・入れ替えをほどよく使う。',
    flipChance: 0.8, magiaChance: 0.85,
    useOnePair: true, onePairChance: 0.4, defensiveMagia: 'any',
    place33: 0.6, swap32: 0.7, aggressive33: false,
  },
  general: {
    id: 'general', label: '将軍',
    desc: '手強い。MAGIAを積極的に使い、不利なBATTLEは避ける。',
    flipChance: 0.95, magiaChance: 1,
    useOnePair: true, onePairChance: 0.8, defensiveMagia: 'any',
    place33: 0.85, swap32: 1, aggressive33: true,
  },
};

let cpuDifficultyId = 'knight';
export function setCpuDifficulty(id) {
  if (CPU_DIFFICULTIES[id]) cpuDifficultyId = id;
}
export function getCpuDifficulty() { return CPU_DIFFICULTIES[cpuDifficultyId]; }
export function getCpuDifficultyId() { return cpuDifficultyId; }

function elemLabel(elem) { return ELEMENTS[elem]?.label || elem; }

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

// ── 3-2 / 3-3 helpers (Batch 3, item 13) ──────────────────────────────────

// Swap candidate: a wall card worth moving into battle against the player's
// face-up battle card. Prefers favorable cards; general also accepts neutral.
// Prefers face-up cards (known good) over face-down ones.
function findSwapCandidate(playerElem) {
  if (!playerElem) return null;
  const diff = getCpuDifficulty();
  const scored = GameState.cpu.wall
    .map((c, i) => ({ c, i }))
    .filter(x => x.c);
  const good = scored.filter(({ c }) => {
    const a = getAffinity(c.element, playerElem);
    return a === 'favorable' || (diff.id === 'general' && a === 'neutral');
  });
  if (good.length === 0) return null;
  const faceUp = good.filter(({ c }) => c.faceUp);
  const pool = faceUp.length ? faceUp : good;
  return pool[Math.floor(Math.random() * pool.length)].i;
}

// 3-3 placement: hand card -> wall slot. Returns { handIndex, wallIndex, faceUp } | null.
// (a) Empty slot: a hand card matching a face-up wall element goes face-up
//     (MAGIA setup, no castle cost); otherwise any hand card face-down.
// (b) No empty slot: general only — destroy a face-up basic wall card to
//     complete a 3+ same-element set. Costs the player a castle release, so
//     only when it builds a trio and the destroyed card is fire/water/plant.
function findPlace33() {
  const cpu = GameState.cpu;
  if (cpu.hand.length === 0) return null;
  const wall = cpu.wall;
  const faceUpElems = wall.filter(c => c && c.faceUp).map(c => c.element);
  const emptySlots = wall.map((c, i) => ({ c, i })).filter(x => !x.c).map(x => x.i);

  if (emptySlots.length > 0) {
    const slot = emptySlots[0];
    const matchIdx = cpu.hand.findIndex(c => faceUpElems.includes(c.element));
    if (matchIdx !== -1) return { handIndex: matchIdx, wallIndex: slot, faceUp: true };
    return { handIndex: Math.floor(Math.random() * cpu.hand.length), wallIndex: slot, faceUp: false };
  }

  if (getCpuDifficulty().aggressive33) {
    for (let i = 0; i < wall.length; i++) {
      const existing = wall[i];
      if (!existing || !existing.faceUp) continue;
      if (existing.element === 'light' || existing.element === 'dark') continue;
      const sameCount = faceUpElems.filter(e => e === existing.element).length;
      const handMatch = cpu.hand.findIndex(c => c.element === existing.element);
      if (sameCount >= 2 && handMatch !== -1) {
        return { handIndex: handMatch, wallIndex: i, faceUp: true };
      }
    }
  }
  return null;
}

// 3-1 flip: pick a face-down wall card, preferring one whose element matches
// an existing face-up wall card (MAGIA setup). Returns { type:'3-1', index } | null.
function tryFlip31(diff) {
  const faceDownSlots = GameState.cpu.wall
    .map((c, i) => ({ c, i }))
    .filter(x => x.c && !x.c.faceUp);
  if (faceDownSlots.length === 0 || Math.random() >= diff.flipChance) return null;
  const faceUpElems = GameState.cpu.wall.filter(c => c && c.faceUp).map(c => c.element);
  const matching = faceDownSlots.filter(x => faceUpElems.includes(x.c.element));
  const pool = matching.length ? matching : faceDownSlots;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return { type: '3-1', index: chosen.i };
}

// ── Main AI decision ───────────────────────────────────────────────────────
// Returns { magia, action, shouldBattle }
//   magia        : { def, target } | null
//   action       : { type: 'flip_battle' | '3-1' | '3-2' | '3-3', index?, handIndex?, wallIndex?, faceUp? } | null
//   shouldBattle : boolean
export function cpuDecide() {
  const cpu    = GameState.cpu;
  const player = GameState.player;
  const diff   = getCpuDifficulty();

  const cpuElem    = cpu.battle?.element ?? null;
  const playerElem = player.battle?.faceUp ? player.battle.element : null;
  const affinity   = cpuElem && playerElem
    ? getAffinity(cpuElem, playerElem) : 'neutral';

  // ── MAGIA decision (difficulty-gated) ────────────────────────────
  let magia = null;
  const candidate = cpuFindMagia();
  if (candidate && canAffordMagia(candidate.def, 'cpu')) {
    const { def } = candidate;
    const isHighValue  = ['five_card', 'four_card', 'full_house', 'straight'].includes(def.id);
    const isDefensive  = ['two_pair', 'three_card'].includes(def.id);
    const isOnePair    = def.id === 'one_pair';
    let use = false;
    if (isHighValue)      use = Math.random() < diff.magiaChance;
    else if (isDefensive) use = (diff.defensiveMagia === 'any' || affinity === 'unfavorable')
      && Math.random() < diff.magiaChance;
    else if (isOnePair)   use = diff.useOnePair && Math.random() < diff.onePairChance;
    if (use) {
      const target = def.needsTarget ? cpuChooseTarget(def) : null;
      if (!def.needsTarget || target) magia = { def, target };
    }
  }

  // ── Action & battle decision ────────────────────────────────────
  // NOTE: the CPU never flips its battle card face-up on purpose.
  // resolveBattle() reveals both battle cards anyway, so flipping early
  // only tells the player the CPU's element for free. A face-down battle
  // card can battle as-is.

  let action       = null;
  let shouldBattle = false;

  if (affinity === 'favorable' && cpu.battle && player.battle) {
    // Attribute advantage → battle straight away
    shouldBattle = true;
  } else if (affinity === 'unfavorable') {
    // 3-2: swap the bad battle card out for a better wall card
    if (cpu.battle && player.battle && Math.random() < diff.swap32) {
      const swapIdx = findSwapCandidate(playerElem);
      if (swapIdx !== null) {
        return { magia, action: { type: '3-2', index: swapIdx }, shouldBattle: false };
      }
    }
    // 3-3: build the wall from hand (no battle after placing)
    if (Math.random() < diff.place33) {
      const place = findPlace33();
      if (place) return { magia, action: { type: '3-3', ...place }, shouldBattle: false };
    }
    // 3-1: flip a wall card instead of taking the bad battle
    const flipped = tryFlip31(diff);
    if (flipped) return { magia, action: flipped, shouldBattle: false };
    // No other option → accept the bad battle
    if (cpu.battle && player.battle) shouldBattle = true;
  } else {
    // Neutral: build (3-3), then flip (3-1), then battle.
    // One action per turn: an action (3-3/3-1) and a battle can never
    // happen in the same turn — flip/place OR battle, never both.
    if (Math.random() < diff.place33) {
      const place = findPlace33();
      if (place) {
        action = { type: '3-3', ...place };
        return { magia, action, shouldBattle: false };
      }
    }
    const flipped = tryFlip31(diff);
    if (flipped) {
      action = flipped;
      return { magia, action, shouldBattle: false };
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

// ── CPU-side 3-3 / 3-2 executors (Batch 3, item 13) ───────────────────────
// Mirror actions.js action33/action32 with the sides swapped — same rules,
// same release counts, no rule change. Only the CPU uses these.

// 3-3: CPU hand -> wall slot. faceUp only matters on an occupied slot
// (empty slot placement never releases the opponent's castle).
export function cpuPlace33(handIndex, wallIndex, faceUp) {
  const c = GameState.cpu;
  const handCard = c.hand[handIndex];
  if (!handCard) return { success: false, releaseCount: 0 };
  c.hand.splice(handIndex, 1);

  let releaseCount = 0;
  const existing = c.wall[wallIndex] ?? null;
  if (existing) {
    c.discard.push(existing);
    handCard.faceUp = faceUp;
    if (faceUp) {
      releaseCount = (existing.element === 'light' || existing.element === 'dark') ? 2 : 1;
    }
  } else {
    handCard.faceUp = faceUp;
  }
  c.wall[wallIndex] = handCard;

  if (releaseCount > 0) GameState.releaseFromCastle('player', releaseCount);
  return { success: true, releaseCount };
}

// 3-2: CPU battle <-> wall swap.
export function cpuSwap32(wallIndex) {
  const c = GameState.cpu;
  const wallCard = c.wall[wallIndex] ?? null;
  const battleCard = c.battle ?? null;
  c.battle = wallCard;
  c.wall[wallIndex] = battleCard;
}

// ── Log text for a decided CPU action (Batch 3, item 17) ──────────────────
// Call AFTER executing the action, so wall/battle already hold the new cards.
export function describeCpuAction(action) {
  if (!action) return null;
  const cpu = GameState.cpu;
  switch (action.type) {
    case 'flip_battle': return 'BATTLEカードを表にした';
    case '3-1': {
      const c = cpu.wall[action.index];
      return c ? `WALLの${elemLabel(c.element)}を表にした` : 'WALLのカードを表にした';
    }
    case '3-2': {
      const c = cpu.battle;
      return c ? `BATTLEとWALLの${elemLabel(c.element)}を入れ替えた` : 'BATTLEとWALLを入れ替えた';
    }
    case '3-3': {
      const c = cpu.wall[action.wallIndex];
      return c ? `手札の${elemLabel(c.element)}をWALLに${action.faceUp ? '表' : '裏'}で配置した` : '手札をWALLに配置した';
    }
    default: return null;
  }
}
