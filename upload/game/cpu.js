import { GameState, ELEMENTS } from './state.js';
import { MAGIA_DEFS, canAffordMagia, executeMagia } from './magia.js';
import { getBattleMaxes } from './battle.js';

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
    useOnePair: false,
    place33: 0.25, swap32: 0.3, aggressive33: false,
  },
  knight: {
    id: 'knight', label: '騎士',
    desc: 'バランス型。MAGIA・配置・入れ替えをほどよく使う。',
    flipChance: 0.8, magiaChance: 0.85,
    useOnePair: true,
    place33: 0.6, swap32: 0.7, aggressive33: false,
  },
  general: {
    id: 'general', label: '将軍',
    desc: '手強い。MAGIAを積極的に使い、不利なBATTLEは避ける。',
    flipChance: 0.95, magiaChance: 1,
    useOnePair: true,
    place33: 0.85, swap32: 1, aggressive33: true,
  },
  // Hidden boss "Metamore Beast" (unlocked by a secret command on the
  // title screen; see main.js). General-level AI or better: never misses
  // a flip, always uses MAGIA when the situation allows, always swaps
  // away from a bad battle. Its deck is all-lv2 and its wall starts
  // face-up (GameState.bossMode), so the difficulty here is the AI side.
  beast: {
    id: 'beast', label: 'メタモルビースト',
    desc: '隠しボス。最強のデッキと最強の判断。油断すれば一瞬で城が落ちる。',
    flipChance: 1, magiaChance: 1,
    useOnePair: true,
    place33: 0.9, swap32: 1, aggressive33: true,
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
// Matchup reading from the CPU's side, lv2-aware: compare the effective
// roll maxes (same ×2 rule as game/battle.js getBattleMaxes). Our max
// higher → favorable, lower → unfavorable, equal → neutral.
function getAffinity(cpuCard, playerCard) {
  const { playerMax, cpuMax } = getBattleMaxes(playerCard, cpuCard);
  if (cpuMax > playerMax) return 'favorable';
  if (cpuMax < playerMax) return 'unfavorable';
  return 'neutral';
}

// ── MAGIA finder ───────────────────────────────────────────────────────────
function getDef(id) { return MAGIA_DEFS.find(d => d.id === id); }

const BASIC_ELEMS = ['fire', 'water', 'plant'];
const isBasic = (elem) => BASIC_ELEMS.includes(elem);

// Returns ALL currently available MAGIA candidates, highest priority first.
// Same-element magias only count for fire/water/plant (light/dark cannot
// activate MAGIA — they are battle-advantage cards instead). Straight needs
// all five elements, so it keeps light/dark. Magias blocked by the
// "same effect cannot be used next turn" rule are skipped.
// Exported for the parity test: every candidate must pass its own def.check.
export function cpuFindMagia() {
  const faceUp = GameState.cpu.wall.filter(c => c && c.faceUp);
  if (faceUp.length < 2) return [];

  const byElem = {};
  for (const c of faceUp) (byElem[c.element] ??= []).push(c);
  const elems = Object.keys(byElem);
  const basicElems = elems.filter(isBasic);
  const blockedId = GameState.cpuMagiaUsedLastTurn;

  const out = [];
  const push = (id, cards) => {
    if (id !== blockedId) out.push({ def: getDef(id), cards });
  };

  // 5カード (fire/water/plant のみ) — キャッスルビックバン
  for (const e of basicElems)
    if (byElem[e].length >= 5) push('five_card', byElem[e].slice(0, 5));

  // 4カード (fire/water/plant のみ)
  for (const e of basicElems)
    if (byElem[e].length >= 4) push('four_card', byElem[e].slice(0, 4));

  // フルハウス (3+2, both groups fire/water/plant)
  for (const e3 of basicElems.filter(e => byElem[e].length >= 3)) {
    const e2 = basicElems.find(e => e !== e3 && byElem[e].length >= 2);
    if (e2) push('full_house', [...byElem[e3].slice(0, 3), ...byElem[e2].slice(0, 2)]);
  }

  // ストレート (5種 × 1枚ずつ — 光・闇を含む)
  if (faceUp.length >= 5 && elems.length === 5)
    push('straight', elems.map(e => byElem[e][0]));

  // 3カード (fire/water/plant のみ)
  for (const e of basicElems)
    if (byElem[e].length >= 3) push('three_card', byElem[e].slice(0, 3));

  // 2ペア (both pairs fire/water/plant)
  const pairElems = basicElems.filter(e => byElem[e].length >= 2);
  if (pairElems.length >= 2) push('two_pair', [
    ...byElem[pairElems[0]].slice(0, 2),
    ...byElem[pairElems[1]].slice(0, 2),
  ]);

  // 1ペア (fire/water/plant のみ)
  for (const e of basicElems)
    if (byElem[e].length >= 2) push('one_pair', byElem[e].slice(0, 2));

  return out;
}

// A face-up player wall card that is part of a 3+ same-element group
// (i.e. the player is building a MAGIA). Preferred target for breaking it.
function playerMagiaThreatCard() {
  const player = GameState.player;
  const byElem = {};
  for (const c of player.wall) {
    if (c && c.faceUp && isBasic(c.element)) (byElem[c.element] ??= []).push(c);
  }
  for (const e of Object.keys(byElem)) {
    if (byElem[e].length >= 3) return byElem[e][0];
  }
  return null;
}

// Should the CPU use this magia in the current situation?
// Each effect is only worth its hand cost when it changes the situation.
// `cards` are the face-up wall cards forming this magia.
function shouldUseMagia(def, affinity, cards) {
  const cpu = GameState.cpu;
  const player = GameState.player;
  const diff = getCpuDifficulty();
  if (!canAffordMagia(def, 'cpu')) return false;

  switch (def.id) {
    case 'five_card':
      // Big Bang releases 3 from your own castle — always worth it.
      return Math.random() < diff.magiaChance;
    case 'four_card':
      // Pushes up to 2 cards back into the enemy castle: worth it while
      // the enemy is close to winning (castle low), or when the CPU is
      // considerably behind in the castle race (gap of 2+).
      return (player.castle.length <= 4
        || cpu.castle.length - player.castle.length >= 2)
        && Math.random() < diff.magiaChance;
    case 'full_house': {
      // Swap the enemy battle card away when it beats yours, or break
      // an enemy MAGIA setup on their wall.
      const badBattle = player.battle?.faceUp && affinity === 'unfavorable';
      return (badBattle || playerMagiaThreatCard()) && Math.random() < diff.magiaChance;
    }
    case 'straight':
      // Destroys both hands: only when the enemy has more hand to lose.
      return player.hand.length > cpu.hand.length && Math.random() < diff.magiaChance;
    case 'three_card':
      // Flipping the enemy battle card down no longer stops a battle
      // (face-down battle is allowed), so only use it to break an enemy
      // MAGIA setup on their wall.
      return !!playerMagiaThreatCard() && Math.random() < diff.magiaChance;
    case 'two_pair': {
      // Destroy the enemy battle card when it beats yours, or break an
      // enemy MAGIA setup on their wall.
      const badBattle = player.battle?.faceUp && affinity === 'unfavorable';
      return (badBattle || playerMagiaThreatCard()) && Math.random() < diff.magiaChance;
    }
    case 'one_pair': {
      // Only as an engine toward four/five card: using the pair does NOT
      // consume the wall cards, so the pair stays as the seed of a bigger
      // set and the draw hunts for the next piece. Fire only when the
      // CPU is building that set (2-4 face-up of the pair's element) and
      // does NOT already hold the next piece in hand (then just place it
      // instead of gambling on a draw), with a big enough hand to spare
      // the 2-card cost. No probability roll inside the pattern: when the
      // pattern matches, drawing for the missing piece is the right play.
      const elem = cards?.[0]?.element;
      if (!elem) return false;
      const faceUpCount = cpu.wall.filter(c => c && c.faceUp && c.element === elem).length;
      const hasNextInHand = cpu.hand.some(c => c.element === elem);
      return diff.useOnePair && faceUpCount >= 2 && faceUpCount <= 4
        && !hasNextInHand && cpu.hand.length >= 5;
    }
    default:
      return false;
  }
}

// Pick the best usable magia from the candidate list, or null.
function cpuPickMagia(affinity) {
  for (const { def, cards } of cpuFindMagia()) {
    if (!shouldUseMagia(def, affinity, cards)) continue;
    const target = def.needsTarget ? cpuChooseTarget(def, affinity) : null;
    if (def.needsTarget && !target) continue;
    return { def, target };
  }
  return null;
}

// After an action (e.g. a Big Bang setup placement) completes a strong
// MAGIA set, activate it now — MAGIA is separate from the one action.
export function cpuDecidePostActionMagia() {
  const cpu = GameState.cpu;
  const player = GameState.player;
  const affinity = cpu.battle && player.battle?.faceUp
    ? getAffinity(cpu.battle, player.battle) : 'neutral';
  const HIGH_VALUE = ['five_card', 'four_card', 'full_house', 'straight'];
  for (const { def, cards } of cpuFindMagia()) {
    if (!HIGH_VALUE.includes(def.id)) continue;
    if (!shouldUseMagia(def, affinity, cards)) continue;
    const target = def.needsTarget ? cpuChooseTarget(def, affinity) : null;
    if (def.needsTarget && !target) continue;
    return { def, target };
  }
  return null;
}

// ── Target chooser ─────────────────────────────────────────────────────────
function cpuChooseTarget(def, affinity) {
  const player = GameState.player;
  if (def.id === 'two_pair') {
    // Destroy the battle card when it beats ours; otherwise break an
    // enemy MAGIA setup on the wall.
    if (player.battle?.faceUp && affinity === 'unfavorable') return player.battle;
    return playerMagiaThreatCard()
      ?? player.wall.find(c => c && c.faceUp)
      ?? player.battle ?? player.wall.find(c => c) ?? null;
  }
  if (def.id === 'three_card') {
    // Only useful against a wall MAGIA setup now (face-down battle cards
    // can still battle, so flipping the battle card achieves nothing).
    return playerMagiaThreatCard()
      ?? player.wall.find(c => c && c.faceUp) ?? null;
  }
  if (def.id === 'full_house') {
    // Swap player wall ↔ player battle: prefer a wall card that is part
    // of the player's MAGIA setup, so the swap breaks it too.
    return playerMagiaThreatCard()
      ?? player.wall.find(c => c && c.faceUp)
      ?? player.wall.find(c => c) ?? null;
  }
  return null;
}

// ── 3-2 / 3-3 helpers (Batch 3, item 13) ──────────────────────────────────

// Swap candidate: a wall card worth moving into battle against the player's
// face-up battle card. Prefers favorable cards; general also accepts neutral.
// Prefers face-up cards (known good) over face-down ones.
function findSwapCandidate(playerCard) {
  if (!playerCard) return null;
  const diff = getCpuDifficulty();
  const scored = GameState.cpu.wall
    .map((c, i) => ({ c, i }))
    .filter(x => x.c);
  const good = scored.filter(({ c }) => {
    const a = getAffinity(c, playerCard);
    return a === 'favorable' || ((diff.id === 'general' || diff.id === 'beast') && a === 'neutral');
  });
  if (good.length === 0) return null;
  const faceUp = good.filter(({ c }) => c.faceUp);
  const pool = faceUp.length ? faceUp : good;
  return pool[Math.floor(Math.random() * pool.length)].i;
}

// Big Bang setup: the CPU has 4 face-up wall cards of one basic element
// and the 5th in hand (or face-down on the wall). Completing the 5-card set
// lets it fire Castle Big Bang (release 3 from its own castle).
// Returns a 3-3 placement (face-up, destroying the card in the way) or a
// 3-1 flip, or null. Never self-destructs: a face-up destroy that would let
// the player's castle reach 0 (handing them the win) is refused, and a
// destroy setup is only done when the CPU can afford the Big Bang cost
// (hand 5+: 1 for the placement + 4 for the cost) right away.
// Destroy setups are knight/general only; the free flip setup is any level.
function findBigBangSetup() {
  const cpu = GameState.cpu;
  const player = GameState.player;
  const diff = getCpuDifficulty();
  const wall = cpu.wall;
  const faceUpElems = wall.filter(c => c && c.faceUp).map(c => c.element);

  for (const elem of BASIC_ELEMS) {
    if (faceUpElems.filter(e => e === elem).length !== 4) continue;
    // The 5th slot: the one not holding a face-up card of this element.
    const fifthIdx = wall.findIndex(c => !(c && c.faceUp && c.element === elem));
    if (fifthIdx === -1) continue;
    const fifth = wall[fifthIdx];

    // Case 1: the 5th card is face-down on the wall — flip it to complete.
    if (fifth && !fifth.faceUp && fifth.element === elem) {
      return { type: '3-1', index: fifthIdx };
    }
    // Case 2: the 5th card is in hand — place it face-up.
    const handIdx = cpu.hand.findIndex(c => c.element === elem);
    if (handIdx === -1) continue;
    if (!fifth) {
      // Empty slot: free, no destruction.
      return { type: '3-3', handIndex: handIdx, wallIndex: fifthIdx, faceUp: true };
    }
    // Occupied slot: destroying it face-up releases the player's castle
    // (1 for fire/water/plant, 2 for light/dark). Only for knight/general,
    // only when the CPU can pay the Big Bang cost right away, and never
    // when the release would let the player's castle hit 0.
    if (diff.id === 'mercenary') continue;
    if (cpu.hand.length < 5) continue;
    const release = (fifth.element === 'light' || fifth.element === 'dark') ? 2 : 1;
    if (player.castle.length - release <= 0) continue;
    return { type: '3-3', handIndex: handIdx, wallIndex: fifthIdx, faceUp: true };
  }
  return null;
}

// 3-3 placement: hand card -> wall slot. Returns { handIndex, wallIndex, faceUp } | null.
// (a) Empty slot: a hand card matching a face-up wall element goes face-up
//     (MAGIA setup, no castle cost); otherwise any hand card face-down.
// (b) No empty slot: general only — destroy a face-up basic wall card to
//     complete a 3+ same-element set. Costs the player a castle release, so
//     only when it builds a trio and the destroyed card is fire/water/plant,
//     and never when the release would let the player's castle hit 0.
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

  // (b) No empty slot: general only — destroy a wall card that is NOT part
  // of a 2+ same-element set, and place a matching hand card face-up to
  // grow the set (2 -> 3). Costs the player a castle release, so only
  // when the destroyed card is fire/water/plant (release 1, never 2),
  // and never when the release would let the player's castle hit 0.
  if (getCpuDifficulty().aggressive33) {
    const candidates = [];
    for (let i = 0; i < wall.length; i++) {
      const existing = wall[i];
      if (!existing) continue;
      if (existing.element === 'light' || existing.element === 'dark') continue;
      const sameCount = faceUpElems.filter(e => e === existing.element).length;
      const handMatch = cpu.hand.findIndex(c => c.element === existing.element);
      if (sameCount < 2 || handMatch === -1) continue;
      // Destroy a slot that is NOT a face-up card of this element, so the
      // set actually grows instead of swapping one member for another.
      for (let j = 0; j < wall.length; j++) {
        const victim = wall[j];
        if (!victim) continue;
        if (victim.faceUp && victim.element === existing.element) continue;
        if (victim.element === 'light' || victim.element === 'dark') continue;
        candidates.push({ handIndex: handMatch, wallIndex: j, faceUp: true });
      }
    }
    if (candidates.length > 0 && GameState.player.castle.length - 1 > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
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

  const affinity   = cpu.battle && player.battle?.faceUp
    ? getAffinity(cpu.battle, player.battle) : 'neutral';

  // ── Big Bang setup first ────────────────────────────────────────
  // If Castle Big Bang is one placement/flip away, do that instead of
  // anything else (including a weaker MAGIA — MAGIA is once per turn,
  // and the setup + activation is worth more). The post-action check in
  // doCpuTurn fires the Big Bang right after the setup.
  const setup = findBigBangSetup();
  if (setup) {
    return { magia: null, action: setup, shouldBattle: false };
  }

  // ── MAGIA decision (situational, difficulty-gated) ───────────────
  const magia = cpuPickMagia(affinity);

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
      const swapIdx = findSwapCandidate(player.battle);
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
  // Track the CPU's own usage for the "same effect cannot be used next
  // turn" rule (separate from the player's tracking).
  GameState.cpuMagiaUsedThisTurn = def.id;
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
