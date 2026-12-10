import { GameState } from './state.js';

// 光・闇は CASTLE MAGIA を発動できない（バトルで有利な代わり）。
// 同じ属性で揃える役は火・水・草のみ。ストレート（全て異なる属性）は
// 5属性すべてを使うため光・闇を含む。
const BASIC_ELEMS = ['fire', 'water', 'plant'];
const isBasic = (elem) => BASIC_ELEMS.includes(elem);

// ── MAGIA definitions (ordered highest → lowest priority) ──────────────────
// check(cards): cards = array of selected face-up wall cards
export const MAGIA_DEFS = [
  {
    id: 'five_card',
    name: '5カード',
    effectName: 'キャッスルビックバン',
    btnLabel: '5 Card : Castle Big Bang',
    handCost: 4,
    needsTarget: false,
    check(cards) {
      if (cards.length !== 5) return false;
      const elem = cards[0].element;
      if (elem === 'light' || elem === 'dark') return false;
      return cards.every(c => c.element === elem);
    },
  },
  {
    id: 'four_card',
    name: '4カード',
    effectName: 'フォーユー',
    btnLabel: '4 Card : For You',
    handCost: 4,
    needsTarget: false,
    check(cards) {
      if (cards.length !== 4) return false;
      const elem = cards[0].element;
      if (!isBasic(elem)) return false;
      return cards.every(c => c.element === elem);
    },
  },
  {
    id: 'full_house',
    name: 'フルハウス',
    effectName: 'ミシェルバーン',
    btnLabel: 'Full House : Michel Burn',
    handCost: 3,
    needsTarget: true,  // choose enemy wall card to swap with battle
    check(cards) {
      if (cards.length !== 5) return false;
      const counts = {};
      for (const c of cards) counts[c.element] = (counts[c.element] || 0) + 1;
      const vals = Object.values(counts).sort((a, b) => b - a);
      if (!(vals.length === 2 && vals[0] === 3 && vals[1] === 2)) return false;
      return Object.keys(counts).every(isBasic);
    },
  },
  {
    id: 'straight',
    name: 'ストレート',
    effectName: 'ジャイーロ',
    btnLabel: 'Straight : Jairo',
    handCost: null, // all hand cards
    needsTarget: false,
    check(cards) {
      if (cards.length !== 5) return false;
      return new Set(cards.map(c => c.element)).size === 5;
    },
  },
  {
    id: 'three_card',
    name: '3カード',
    effectName: 'シャドウコントロール',
    btnLabel: '3 Card : Shadow Control',
    handCost: 3,
    needsTarget: true,  // choose enemy face-up card to flip down
    check(cards) {
      if (cards.length !== 3) return false;
      const elem = cards[0].element;
      if (!isBasic(elem)) return false;
      return cards.every(c => c.element === elem);
    },
  },
  {
    id: 'two_pair',
    name: '2ペア',
    effectName: 'インフェルノデストロイ',
    btnLabel: '2 Pair : Inferno Destroy',
    handCost: 3,
    needsTarget: true,  // choose enemy wall/battle card to destroy
    check(cards) {
      if (cards.length !== 4) return false;
      const counts = {};
      for (const c of cards) counts[c.element] = (counts[c.element] || 0) + 1;
      const vals = Object.values(counts);
      if (!(vals.length === 2 && vals.every(v => v === 2))) return false;
      return Object.keys(counts).every(isBasic);
    },
  },
  {
    id: 'one_pair',
    name: '1ペア',
    effectName: 'エレメンタルブースト',
    btnLabel: '1 Pair : Elemental Boost',
    handCost: 2,
    needsTarget: false,
    check(cards) {
      if (cards.length !== 2) return false;
      if (!isBasic(cards[0].element)) return false;
      return cards[0].element === cards[1].element;
    },
  },
];

// ── Detection ──────────────────────────────────────────────────────────────

/**
 * Returns the matching MAGIA_DEF for the selected cards, or null.
 * All cards must be face-up.
 */
export function checkMagia(selectedCards) {
  if (selectedCards.length === 0) return null;
  if (!selectedCards.every(c => c.faceUp)) return null;
  for (const def of MAGIA_DEFS) {
    if (def.check(selectedCards)) return def;
  }
  return null;
}

/**
 * Returns ALL valid MAGIA_DEFs for the selected cards (including dual-role cases).
 * - 4 same element → [4カード, 2ペア]
 * - 5 same non-light/dark → [5カード, フルハウス]
 */
export function checkMagiaOptions(selectedCards) {
  if (selectedCards.length === 0) return [];
  if (!selectedCards.every(c => c.faceUp)) return [];

  const matches = [];
  for (const def of MAGIA_DEFS) {
    if (def.check(selectedCards)) matches.push(def);
  }

  // 4枚同属性（火・水・草のみ）→ 2ペアも選択肢に追加
  if (selectedCards.length === 4) {
    const allSame = selectedCards.every(c => c.element === selectedCards[0].element);
    if (allSame && isBasic(selectedCards[0].element) && !matches.some(d => d.id === 'two_pair')) {
      matches.push(MAGIA_DEFS.find(d => d.id === 'two_pair'));
    }
  }

  // 5枚同属性（光・闇以外）→ フルハウスも選択肢に追加
  if (selectedCards.length === 5) {
    const elem = selectedCards[0].element;
    const allSame = selectedCards.every(c => c.element === elem);
    if (allSame && elem !== 'light' && elem !== 'dark' && !matches.some(d => d.id === 'full_house')) {
      matches.push(MAGIA_DEFS.find(d => d.id === 'full_house'));
    }
  }

  return matches;
}

/**
 * Returns true if the player has enough hand cards to pay the cost.
 * handCost: null → all cards (requires at least 1).
 */
export function canAffordMagia(def, side = 'player') {
  const n = GameState[side].hand.length;
  return def.handCost === null ? n > 0 : n >= def.handCost;
}

/**
 * Returns true if this magia is blocked by the "can't use same effect next turn" rule.
 */
export function isMagiaBlocked(def) {
  return GameState.magiaUsedLastTurn === def.id;
}

// ── Effect execution ───────────────────────────────────────────────────────

/**
 * Execute a magia effect.
 * @param {object} def        - MAGIA_DEF entry
 * @param {object|null} target - For needsTarget magias: the enemy card object chosen by the player
 * @param {string} side       - 'player' | 'cpu' — who is using the magia
 * @param {number[]|null} paidIndices - Player-chosen hand indices to pay the cost with.
 *   When it holds exactly `handCost` valid, distinct indices, only those cards are
 *   discarded. Otherwise (null, omitted, wrong count, invalid index) the cost falls
 *   back to discarding the last N hand cards, as before. straight (handCost null)
 *   always discards the whole hand and ignores paidIndices.
 */
export function executeMagia(def, target = null, side = 'player', paidIndices = null) {
  const self  = GameState[side];
  const enemy = GameState[side === 'player' ? 'cpu' : 'player'];

  // Pay hand cost
  const cost = def.handCost === null ? self.hand.length : def.handCost;
  const chosen = _validPaidIndices(paidIndices, cost, self.hand.length);
  if (chosen) {
    // Descending order so earlier splices don't shift later indices.
    const paid = chosen.map(i => self.hand[i]);
    chosen.forEach(i => self.hand.splice(i, 1));
    self.discard.push(...paid);
  } else {
    self.discard.push(...self.hand.splice(self.hand.length - cost, cost));
  }

  switch (def.id) {
    case 'one_pair':
      GameState.drawCard(side);
      break;

    case 'two_pair':
      if (target) _destroyAndFill(target, enemy);
      break;

    case 'three_card':
      if (target) target.faceUp = false;
      break;

    case 'straight':
      enemy.discard.push(...enemy.hand.splice(0));
      break;

    case 'full_house':
      if (target) _swapEnemyWallBattle(target, enemy);
      break;

    case 'four_card':
      for (let i = 0; i < 2; i++) {
        if (enemy.hand.length === 0) break;
        const idx = Math.floor(Math.random() * enemy.hand.length);
        const card = enemy.hand.splice(idx, 1)[0];
        card.faceUp = false;
        enemy.castle.push(card);
      }
      break;

    case 'five_card':
      GameState.releaseFromCastle(side, 3);
      break;
  }

  // Player-side only: CPU usage doesn't affect player's blocked-next-turn rule
  if (side === 'player') GameState.magiaUsedThisTurn = def.id;
}

// ── Internal helpers ───────────────────────────────────────────────────────

/**
 * Validate a player-chosen cost payment: exactly `cost` distinct integer
 * indices inside [0, handLength). Returns the indices sorted descending
 * (safe splice order) or null when the choice is unusable → caller falls
 * back to discarding the last N hand cards.
 */
function _validPaidIndices(paidIndices, cost, handLength) {
  if (!Array.isArray(paidIndices) || paidIndices.length !== cost) return null;
  if (cost === 0) return null;
  const uniq = new Set(paidIndices);
  if (uniq.size !== cost) return null;
  for (const i of paidIndices) {
    if (!Number.isInteger(i) || i < 0 || i >= handLength) return null;
  }
  return [...paidIndices].sort((a, b) => b - a);
}

function _destroyAndFill(target, cpu) {
  if (cpu.battle === target) {
    cpu.discard.push(target);
    cpu.battle = null;
    if (cpu.hand.length > 0) {
      const idx = Math.floor(Math.random() * cpu.hand.length);
      cpu.battle = cpu.hand.splice(idx, 1)[0];
    }
  } else {
    const wi = cpu.wall.findIndex(c => c === target);
    if (wi !== -1) {
      cpu.discard.push(target);
      cpu.wall[wi] = null;
      if (cpu.hand.length > 0) {
        const idx = Math.floor(Math.random() * cpu.hand.length);
        cpu.wall[wi] = cpu.hand.splice(idx, 1)[0];
      }
    }
  }
}

function _swapEnemyWallBattle(wallCard, cpu) {
  const wi = cpu.wall.findIndex(c => c === wallCard);
  if (wi === -1) return;
  const tmp = cpu.battle;
  cpu.battle = wallCard;
  cpu.wall[wi] = tmp;
}
