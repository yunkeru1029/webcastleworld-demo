import { emitUIEvent } from './events.js';
import { MAGIA_DEFS } from '../game/magia.js';

/**
 * Pure Read-Only Board State Diff Bridge (Phase 3 + Phase 4)
 * Observes GameState snapshots & DOM bounding rects before/after renderBoard()
 * and emits side-effect-free UI events via ui/events.js without modifying
 * any file in upload/game/*.js.
 */

const LIGHT_DARK = ['light', 'dark'];
const BASIC = ['fire', 'water', 'plant'];
const BEATS = { fire: 'plant', plant: 'water', water: 'fire' };

let prevSnap = null;
let pendingMagiaCast = null;

function getMagiaDefById(id) {
  return MAGIA_DEFS.find(d => d.id === id) || null;
}

function cloneCard(c) {
  if (!c) return null;
  return {
    id: c.id,
    element: c.element,
    image: c.image,
    faceUp: !!c.faceUp,
  };
}

function snapshotSide(s) {
  return {
    castle: s.castle.map(cloneCard),
    wall: Array.from({ length: 5 }, (_, i) => cloneCard(s.wall[i] || null)),
    battle: cloneCard(s.battle),
    hand: s.hand.map(cloneCard),
    deckIds: new Set(s.deck.map(c => c.id)),
    deckCount: s.deck.length,
    discard: s.discard.map(cloneCard),
    discardIds: new Set(s.discard.map(c => c.id)),
  };
}

function snapshotGameState(gs) {
  return {
    turn: gs.turn,
    phase: gs.phase,
    actionUsed: gs.actionUsed,
    pendingBattleResult: gs.pendingBattleResult,
    battleRolls: gs.battleRolls ? { ...gs.battleRolls } : null,
    player: snapshotSide(gs.player),
    cpu: snapshotSide(gs.cpu),
  };
}

function rectOf(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}

function captureDomGeometry() {
  const board = document.getElementById('game-board');
  if (!board) return null;
  const br = board.getBoundingClientRect();
  if (br.width <= 0 || br.height <= 0) return null;

  const cards = new Map();
  const cardEls = new Map();
  board.querySelectorAll('.card[data-id]').forEach(el => {
    const id = Number(el.dataset.id);
    const r = rectOf(el);
    if (r) {
      cards.set(id, r);
      cardEls.set(id, el);
    }
  });

  const wallSlots = { player: [], cpu: [] };
  for (const side of ['player', 'cpu']) {
    for (let i = 0; i < 5; i++) {
      const slot = document.querySelector(`#${side}-wall .wall-slot[data-slot-index="${i}"]`);
      wallSlots[side][i] = rectOf(slot);
    }
  }

  const castleTop = { player: null, cpu: null };
  for (const side of ['player', 'cpu']) {
    const topCard = document.querySelector(`#${side}-castle .castle-row .card`);
    castleTop[side] = rectOf(topCard) || rectOf(document.getElementById(`${side}-castle`));
  }

  const battleSlot = {
    player: rectOf(document.querySelector('#player-battle .card')) || rectOf(document.getElementById('player-battle')),
    cpu:    rectOf(document.querySelector('#cpu-battle .card'))    || rectOf(document.getElementById('cpu-battle')),
  };

  return {
    cards,
    cardEls,
    wallSlots,
    castleTop,
    battleSlot,
    deck: {
      player: rectOf(document.querySelector('#player-deck .stack-pile')) || rectOf(document.getElementById('player-deck')),
      cpu:    rectOf(document.querySelector('#cpu-deck .stack-pile'))    || rectOf(document.getElementById('cpu-deck')),
    },
    discard: {
      player: rectOf(document.querySelector('#player-discard .stack-pile')) || rectOf(document.getElementById('player-discard')),
      cpu:    rectOf(document.querySelector('#cpu-discard .stack-pile'))    || rectOf(document.getElementById('cpu-discard')),
    },
    hand: {
      player: rectOf(document.querySelector('#player-hand .hand-row')) || rectOf(document.getElementById('player-hand')),
      cpu:    rectOf(document.querySelector('#cpu-hand .hand-row'))    || rectOf(document.getElementById('cpu-hand')),
    },
  };
}

/**
 * Pure read-only mirror of game/battle.js affinity table for VFX display only.
 */
function computeBattleMaxes(playerElem, cpuElem) {
  if (LIGHT_DARK.includes(playerElem) && BASIC.includes(cpuElem)) return { playerMax: 200, cpuMax: 100 };
  if (LIGHT_DARK.includes(cpuElem) && BASIC.includes(playerElem)) return { playerMax: 100, cpuMax: 200 };
  if (LIGHT_DARK.includes(playerElem) && LIGHT_DARK.includes(cpuElem)) return { playerMax: 200, cpuMax: 200 };
  if (BEATS[playerElem] === cpuElem) return { playerMax: 200, cpuMax: 100 };
  if (BEATS[cpuElem] === playerElem) return { playerMax: 100, cpuMax: 200 };
  return { playerMax: 100, cpuMax: 100 };
}

/**
 * Infer which face-up wall slots formed a given MAGIA role (for CPU VFX highlighting).
 */
function inferWallIndicesForMagia(wall, magiaId) {
  const byElem = {};
  for (let i = 0; i < 5; i++) {
    const c = wall[i];
    if (c && c.faceUp) {
      (byElem[c.element] ??= []).push(i);
    }
  }
  const elems = Object.keys(byElem);

  if (magiaId === 'five_card') {
    for (const e of elems.filter(e => e !== 'light' && e !== 'dark')) {
      if (byElem[e].length >= 5) return byElem[e].slice(0, 5);
    }
  } else if (magiaId === 'four_card') {
    for (const e of elems) {
      if (byElem[e].length >= 4) return byElem[e].slice(0, 4);
    }
  } else if (magiaId === 'full_house') {
    for (const e3 of elems.filter(e => byElem[e].length >= 3)) {
      const e2 = elems.find(e => e !== e3 && byElem[e].length >= 2);
      if (e2) return [...byElem[e3].slice(0, 3), ...byElem[e2].slice(0, 2)].sort((a, b) => a - b);
    }
    for (const e of elems) {
      if (byElem[e].length >= 5) return byElem[e].slice(0, 5);
    }
  } else if (magiaId === 'straight') {
    if (elems.length === 5) return elems.map(e => byElem[e][0]).sort((a, b) => a - b);
  } else if (magiaId === 'three_card') {
    for (const e of elems) {
      if (byElem[e].length >= 3) return byElem[e].slice(0, 3);
    }
  } else if (magiaId === 'two_pair') {
    const pairs = elems.filter(e => byElem[e].length >= 2);
    if (pairs.length >= 2) return [...byElem[pairs[0]].slice(0, 2), ...byElem[pairs[1]].slice(0, 2)].sort((a, b) => a - b);
    for (const e of elems) {
      if (byElem[e].length >= 4) return byElem[e].slice(0, 4);
    }
  } else if (magiaId === 'one_pair') {
    for (const e of elems) {
      if (byElem[e].length >= 2) return byElem[e].slice(0, 2);
    }
  }
  return [];
}

/**
 * Determine the signature color element for a MAGIA cast.
 */
function resolvePrimaryElement(defId, selectedElements) {
  if (defId === 'two_pair') return 'fire';
  if (defId === 'three_card') return 'dark';
  if (defId === 'straight') return 'gold';
  if (defId === 'four_card') return selectedElements[0] || 'dark';
  if (defId === 'five_card') return selectedElements[0] || 'light';
  if (defId === 'full_house') return selectedElements[0] || 'fire';
  return selectedElements[0] || 'gold';
}

/**
 * Detect CPU MAGIA cast purely from state diff (zero modifications to upload/game/*.js).
 */
function detectCpuMagiaCast(prev, cur, releases) {
  const pCpu = prev.cpu;
  const cCpu = cur.cpu;
  const pPly = prev.player;
  const cPly = cur.player;

  // Check cards newly added to cpu.discard (accounting for possible deck reshuffle during draw)
  const cpuReshuffled = pCpu.deckCount === 0 && pCpu.discard.length > 0 && (cCpu.deckCount > 0 || cCpu.hand.length > pCpu.hand.length);
  const cpuNewDiscards = cpuReshuffled
    ? [...cCpu.discard]
    : cCpu.discard.filter(c => !pCpu.discardIds.has(c.id));

  if (cpuNewDiscards.length === 0) return null;

  let defId = null;

  // 1. 5-Card: CPU released castle cards
  if (releases.cpu && releases.cpu.count > 0) {
    defId = 'five_card';
  }
  // 2. 4-Card: Player castle grew from player hand
  else if (cPly.castle.length > pPly.castle.length) {
    defId = 'four_card';
  }
  // 3. Full House: Player battle & wall swapped
  else if (
    pPly.battle &&
    cPly.battle &&
    pPly.battle.id !== cPly.battle.id &&
    pPly.wall.some(w => w && w.id === cPly.battle.id) &&
    cPly.wall.some(w => w && w.id === pPly.battle.id)
  ) {
    defId = 'full_house';
  }
  // 4. Straight: Player hand wiped to discard (or player hand was already 0 while CPU dumped all hand with 5 elements on wall)
  else if (
    cPly.hand.length === 0 &&
    (
      (pPly.hand.length > 0 && pPly.hand.every(c => cPly.discardIds.has(c.id))) ||
      (cCpu.hand.length === 0 && new Set(cCpu.wall.filter(c => c && c.faceUp).map(c => c.element)).size === 5)
    )
  ) {
    defId = 'straight';
  }
  // 5. 3-Card: Player face-up battle or wall card forced face-down
  else if (
    (pPly.battle && cPly.battle && pPly.battle.id === cPly.battle.id && pPly.battle.faceUp && !cPly.battle.faceUp) ||
    pPly.wall.some((pw, i) => pw && cPly.wall[i] && pw.id === cPly.wall[i].id && pw.faceUp && !cPly.wall[i].faceUp)
  ) {
    defId = 'three_card';
  }
  // 6. 2-Pair: Player battle or wall card sent to player discard
  else if (
    (pPly.battle && cPly.discardIds.has(pPly.battle.id) && !pPly.discardIds.has(pPly.battle.id)) ||
    pPly.wall.some(pw => pw && cPly.discardIds.has(pw.id) && !pPly.discardIds.has(pw.id))
  ) {
    defId = 'two_pair';
  }
  // 7. 1-Pair fallback
  else if (cpuNewDiscards.length === 2) {
    defId = 'one_pair';
  }

  if (!defId) return null;
  const def = getMagiaDefById(defId);
  if (!def) return null;

  const selectedWallIndices = inferWallIndicesForMagia(pCpu.wall, defId);
  const selectedCards = selectedWallIndices.map(i => pCpu.wall[i]).filter(Boolean);

  return {
    side: 'cpu',
    def,
    selectedWallIndices,
    selectedCards,
    costCards: cpuNewDiscards,
  };
}

/**
 * Build complete geometry-enriched payload for 'magia:cast'.
 */
function buildMagiaPayload(castInfo, prev, cur, preDom, curDom, releases) {
  const { side, def, selectedWallIndices = [], selectedCards = [] } = castInfo;
  const enemySide = side === 'player' ? 'cpu' : 'player';
  const pSelf = prev[side];
  const cSelf = cur[side];
  const pEnemy = prev[enemySide];
  const cEnemy = cur[enemySide];

  // Cost cards paid from caster's hand
  let costCards = castInfo.costCards;
  if (!costCards) {
    const selfReshuffled = pSelf.deckCount === 0 && pSelf.discard.length > 0 && cSelf.deckCount > 0;
    costCards = selfReshuffled
      ? [...cSelf.discard]
      : cSelf.discard.filter(c => !pSelf.discardIds.has(c.id));
  }
  const costRects = costCards.map(c => preDom.cards.get(c.id) || preDom.hand[side]);

  const selectedRects = selectedWallIndices.map(i => {
    const c = pSelf.wall[i];
    return (c && preDom.cards.get(c.id)) || preDom.wallSlots[side][i];
  }).filter(Boolean);

  const selectedElements = selectedCards.map(c => c.element).filter(Boolean);
  const primaryElement = resolvePrimaryElement(def.id, selectedElements);

  const effect = {};
  const suppressed = {
    drawSide: null,
    destroyCardIds: new Set(),
    placeCardIds: new Set(),
    swapSide: null,
    releaseSide: null,
  };

  if (def.id === 'one_pair') {
    const prevHandIds = new Set(pSelf.hand.map(c => c.id));
    const prevCastleIds = new Set(pSelf.castle.map(c => c.id));
    const drawnCards = cSelf.hand.filter(c => !prevHandIds.has(c.id) && !prevCastleIds.has(c.id));
    const reshuffled = pSelf.deckCount === 0 && pSelf.discard.length > 0 && (cSelf.deckCount > 0 || drawnCards.length > 0);
    effect.drawnCards = drawnCards;
    effect.fromRect = preDom.deck[side];
    effect.toRects = drawnCards.map(c => curDom.cards.get(c.id) || curDom.hand[side]);
    effect.targetEls = drawnCards.map(c => curDom.cardEls.get(c.id) || null);
    effect.reshuffled = reshuffled;
    suppressed.drawSide = side;
  } else if (def.id === 'two_pair') {
    let targetCard = null;
    let targetLocation = null;
    let targetWallIndex = -1;
    let targetRect = null;
    let replacementCard = null;
    let replacementToRect = null;
    let replacementEl = null;

    if (pEnemy.battle && cEnemy.discardIds.has(pEnemy.battle.id) && !pEnemy.discardIds.has(pEnemy.battle.id)) {
      targetCard = pEnemy.battle;
      targetLocation = 'battle';
      targetRect = preDom.cards.get(targetCard.id) || preDom.battleSlot[enemySide];
      replacementCard = cEnemy.battle;
      replacementToRect = replacementCard
        ? (curDom.cards.get(replacementCard.id) || curDom.battleSlot[enemySide])
        : curDom.battleSlot[enemySide];
      replacementEl = replacementCard ? (curDom.cardEls.get(replacementCard.id) || null) : null;
    } else {
      for (let i = 0; i < 5; i++) {
        const pw = pEnemy.wall[i];
        if (pw && cEnemy.discardIds.has(pw.id) && !pEnemy.discardIds.has(pw.id)) {
          targetCard = pw;
          targetLocation = 'wall';
          targetWallIndex = i;
          targetRect = preDom.cards.get(pw.id) || preDom.wallSlots[enemySide][i];
          replacementCard = cEnemy.wall[i];
          replacementToRect = replacementCard
            ? (curDom.cards.get(replacementCard.id) || curDom.wallSlots[enemySide][i])
            : curDom.wallSlots[enemySide][i];
          replacementEl = replacementCard ? (curDom.cardEls.get(replacementCard.id) || null) : null;
          break;
        }
      }
    }

    const replacementFromRect = replacementCard
      ? (preDom.cards.get(replacementCard.id) || preDom.hand[enemySide])
      : null;

    if (targetCard) suppressed.destroyCardIds.add(targetCard.id);
    if (replacementCard) suppressed.placeCardIds.add(replacementCard.id);

    effect.targetCard = targetCard;
    effect.targetLocation = targetLocation;
    effect.targetWallIndex = targetWallIndex;
    effect.targetRect = targetRect;
    effect.replacementCard = replacementCard;
    effect.replacementFromRect = replacementFromRect;
    effect.replacementToRect = replacementToRect;
    effect.replacementEl = replacementEl;
  } else if (def.id === 'three_card') {
    let targetCard = null;
    let targetRect = null;
    let targetEl = null;
    let targetLocation = null;

    if (pEnemy.battle && cEnemy.battle && pEnemy.battle.id === cEnemy.battle.id && pEnemy.battle.faceUp && !cEnemy.battle.faceUp) {
      targetCard = pEnemy.battle;
      targetLocation = 'battle';
      targetRect = curDom.cards.get(cEnemy.battle.id) || curDom.battleSlot[enemySide];
      targetEl = curDom.cardEls.get(cEnemy.battle.id) || null;
    } else {
      for (let i = 0; i < 5; i++) {
        const pw = pEnemy.wall[i];
        const cw = cEnemy.wall[i];
        if (pw && cw && pw.id === cw.id && pw.faceUp && !cw.faceUp) {
          targetCard = pw;
          targetLocation = 'wall';
          targetRect = curDom.cards.get(cw.id) || curDom.wallSlots[enemySide][i];
          targetEl = curDom.cardEls.get(cw.id) || null;
          break;
        }
      }
    }

    effect.targetCard = targetCard;
    effect.targetRect = targetRect;
    effect.targetEl = targetEl;
    effect.targetLocation = targetLocation;
  } else if (def.id === 'straight') {
    effect.selfWipedCards = pSelf.hand;
    effect.selfWipedRects = pSelf.hand.map(c => preDom.cards.get(c.id) || preDom.hand[side]);
    effect.enemyWipedCards = pEnemy.hand;
    effect.enemyWipedRects = pEnemy.hand.map(c => preDom.cards.get(c.id) || preDom.hand[enemySide]);
  } else if (def.id === 'full_house') {
    let wallIndex = -1;
    let battleCard = pEnemy.battle;
    let wallCard = null;

    if (cEnemy.battle) {
      wallIndex = pEnemy.wall.findIndex(w => w && w.id === cEnemy.battle.id);
      if (wallIndex !== -1) {
        wallCard = pEnemy.wall[wallIndex];
      }
    } else if (pEnemy.battle) {
      wallIndex = cEnemy.wall.findIndex(w => w && w.id === pEnemy.battle.id);
    }

    effect.wallIndex = wallIndex;
    effect.battleCard = battleCard;
    effect.wallCard = wallCard;
    effect.battleRect = (battleCard && preDom.cards.get(battleCard.id)) || preDom.battleSlot[enemySide];
    effect.wallRect = (wallCard && preDom.cards.get(wallCard.id)) || (wallIndex >= 0 ? preDom.wallSlots[enemySide][wallIndex] : null);
    effect.newBattleEl = cEnemy.battle ? (curDom.cardEls.get(cEnemy.battle.id) || null) : null;
    effect.newWallEl = (wallIndex >= 0 && cEnemy.wall[wallIndex]) ? (curDom.cardEls.get(cEnemy.wall[wallIndex].id) || null) : null;
    suppressed.swapSide = enemySide;
  } else if (def.id === 'four_card') {
    const prevCastleIds = new Set(pEnemy.castle.map(c => c.id));
    const sealedCards = cEnemy.castle.filter(c => !prevCastleIds.has(c.id));
    effect.sealedCards = sealedCards;
    effect.fromRects = sealedCards.map(c => preDom.cards.get(c.id) || preDom.hand[enemySide]);
    effect.castleRect = curDom.castleTop[enemySide] || preDom.castleTop[enemySide];
    effect.newCastleCount = cEnemy.castle.length;
  } else if (def.id === 'five_card') {
    effect.releaseInfo = releases[side] || null;
    suppressed.releaseSide = side;
  }

  return {
    payload: {
      side,
      enemySide,
      def,
      selectedWallIndices,
      selectedCards,
      selectedRects,
      selectedElements,
      primaryElement,
      costCards,
      costRects,
      selfDiscardRect: curDom.discard[side],
      selfDeckRect: curDom.deck[side],
      selfCastleRect: preDom.castleTop[side] || curDom.castleTop[side],
      selfHandRect: curDom.hand[side],
      enemyDiscardRect: curDom.discard[enemySide],
      enemyCastleRect: curDom.castleTop[enemySide] || preDom.castleTop[enemySide],
      enemyHandRect: preDom.hand[enemySide] || curDom.hand[enemySide],
      enemyBattleRect: curDom.battleSlot[enemySide],
      effect,
    },
    suppressed,
  };
}

/**
 * Record a player-initiated MAGIA cast immediately before executeMagia().
 * Pure read-only UI metadata; consumed on the very next renderBoard() diff.
 */
export function setPendingMagiaCast(info) {
  pendingMagiaCast = info ? {
    side: info.side || 'player',
    def: info.def,
    selectedWallIndices: Array.isArray(info.selectedWallIndices) ? [...info.selectedWallIndices] : [],
    selectedCards: Array.isArray(info.selectedCards) ? info.selectedCards.map(cloneCard).filter(Boolean) : [],
  } : null;
}

/**
 * Reset tracked state & clear active VFX (call on game start and screen exit).
 */
export function resetBoardTracker() {
  prevSnap = null;
  pendingMagiaCast = null;
  emitUIEvent('vfx:reset', {});
}

/**
 * Call immediately BEFORE renderBoard() rebuilds the board DOM.
 */
export function capturePreRender() {
  if (!prevSnap) return null;
  return captureDomGeometry();
}

/**
 * Call immediately AFTER renderBoard() finishes updating the board DOM.
 * Computes diffs between prevSnap and current GameState and emits UI events.
 */
export function emitPostRenderDiff(gs, preDom) {
  const curSnap = snapshotGameState(gs);
  const curDom = captureDomGeometry();

  if (!prevSnap || !preDom || !curDom) {
    prevSnap = curSnap;
    pendingMagiaCast = null;
    return;
  }

  const prev = prevSnap;
  prevSnap = curSnap;

  // Consume any pending player MAGIA metadata for this render frame
  const pendingCast = pendingMagiaCast;
  pendingMagiaCast = null;

  // ── 1. Battle Result Cleared (click skip or auto-advance) ──────────────
  if (prev.pendingBattleResult !== null && curSnap.pendingBattleResult === null) {
    emitUIEvent('battle:clear', {});
  }

  // ── 2. Detect Castle Releases (both sides) ─────────────────────────────
  const releases = { player: null, cpu: null };
  for (const side of ['player', 'cpu']) {
    const pSide = prev[side];
    const cSide = curSnap[side];
    const prevCastleIds = new Set(pSide.castle.map(c => c.id));
    const curCastleIds = new Set(cSide.castle.map(c => c.id));

    const releasedCards = cSide.hand.filter(c => prevCastleIds.has(c.id) && !curCastleIds.has(c.id));
    if (releasedCards.length > 0) {
      releases[side] = {
        side,
        cards: releasedCards,
        count: releasedCards.length,
        castleRect: preDom.castleTop[side],
        handRects: releasedCards.map(c => curDom.cards.get(c.id) || curDom.hand[side]),
        targetEls: releasedCards.map(c => curDom.cardEls.get(c.id) || null),
        remaining: cSide.castle.length,
      };
    }
  }

  // ── 3. Battle Clash Detection ──────────────────────────────────────────
  const isBattleClash =
    prev.pendingBattleResult === null &&
    curSnap.pendingBattleResult !== null &&
    curSnap.battleRolls !== null &&
    prev.player.battle &&
    prev.cpu.battle;

  // ── 4. CASTLE MAGIA Cast Detection (Player or CPU) ─────────────────────
  let magiaBundle = null;
  if (!isBattleClash) {
    if (pendingCast && pendingCast.def) {
      magiaBundle = buildMagiaPayload(pendingCast, prev, curSnap, preDom, curDom, releases);
    } else if (curSnap.turn === 'cpu') {
      const cpuCast = detectCpuMagiaCast(prev, curSnap, releases);
      if (cpuCast) {
        magiaBundle = buildMagiaPayload(cpuCast, prev, curSnap, preDom, curDom, releases);
      }
    }
  }

  const suppressed = magiaBundle ? magiaBundle.suppressed : {
    drawSide: null,
    destroyCardIds: new Set(),
    placeCardIds: new Set(),
    swapSide: null,
    releaseSide: null,
  };

  if (magiaBundle) {
    if (suppressed.releaseSide) {
      releases[suppressed.releaseSide] = null;
    }
    emitUIEvent('magia:cast', magiaBundle.payload);
  }

  // ── 5. Turn Start Cut-In Banner ────────────────────────────────────────
  const startedPlayerFirst =
    prev.phase === 'start' && (curSnap.phase === 'action' || curSnap.phase === 'fillBattle');
  const switchedToPlayer = prev.turn === 'cpu' && curSnap.turn === 'player';
  const switchedToCpu = prev.phase !== 'cpu' && curSnap.phase === 'cpu';

  if (startedPlayerFirst || switchedToPlayer) {
    emitUIEvent('turn:start', { side: 'player', isFirstTurn: startedPlayerFirst });
  } else if (switchedToCpu) {
    // When the player just cast a MAGIA, give the 1200ms stage exclusively to the MAGIA cinematic
    const playerJustCastMagia = magiaBundle && magiaBundle.payload.side === 'player';
    if (!playerJustCastMagia) {
      emitUIEvent('turn:start', { side: 'cpu', isFirstTurn: false });
    }
  }

  // ── 6. Battle Clash Emission (+ CPU Battle Declaration Indicator) ──────
  if (isBattleClash) {
    const pCard = prev.player.battle;
    const cCard = prev.cpu.battle;
    const { playerMax, cpuMax } = computeBattleMaxes(pCard.element, cCard.element);
    const outcome = curSnap.pendingBattleResult;
    const winnerRelease =
      outcome === 'player' ? releases.player :
      outcome === 'cpu' ? releases.cpu : null;

    if (winnerRelease) {
      releases[outcome] = null; // Handled synchronously inside battle clash timeline
    }

    if (curSnap.turn === 'cpu') {
      emitUIEvent('cpu:action', {
        kind: 'battle_declare',
        card: cCard,
        opponentCard: pCard,
        rect: preDom.cards.get(cCard.id) || preDom.battleSlot.cpu,
      });
    }

    emitUIEvent('battle:clash', {
      initiator: curSnap.turn,
      playerCard: pCard,
      cpuCard: cCard,
      playerMax,
      cpuMax,
      playerRoll: curSnap.battleRolls.player,
      cpuRoll: curSnap.battleRolls.cpu,
      outcome,
      playerRect: preDom.cards.get(pCard.id) || preDom.battleSlot.player,
      cpuRect: preDom.cards.get(cCard.id) || preDom.battleSlot.cpu,
      playerDiscardRect: curDom.discard.player,
      cpuDiscardRect: curDom.discard.cpu,
      releaseInfo: winnerRelease,
    });
  }

  // Emit any non-battle, non-MAGIA castle releases (e.g., 3-3 face-up destroy)
  for (const side of ['player', 'cpu']) {
    if (releases[side]) {
      emitUIEvent('castle:release', releases[side]);
    }
  }

  // ── 7. Per-side Basic Actions (Draw, Place, Destroy, Swap, Fill, Flip) ─
  for (const side of ['player', 'cpu']) {
    const pSide = prev[side];
    const cSide = curSnap[side];

    // 7a. Draws (cards newly in hand that did NOT come from castle)
    if (suppressed.drawSide !== side) {
      const prevHandIds = new Set(pSide.hand.map(c => c.id));
      const prevCastleIds = new Set(pSide.castle.map(c => c.id));
      const drawnCards = cSide.hand.filter(c => !prevHandIds.has(c.id) && !prevCastleIds.has(c.id));
      const reshuffled = pSide.deckCount === 0 && pSide.discard.length > 0 && (cSide.deckCount > 0 || drawnCards.length > 0);

      if (drawnCards.length > 0) {
        emitUIEvent('card:draw', {
          side,
          cards: drawnCards,
          fromRect: preDom.deck[side],
          toRects: drawnCards.map(c => curDom.cards.get(c.id) || curDom.hand[side]),
          targetEls: drawnCards.map(c => curDom.cardEls.get(c.id) || null),
          reshuffled,
        });
      }
    }

    // 7b. Battle ↔ Wall Swap / Fill (skip during battle clash or Full House MAGIA on this side)
    const battleChanged = (pSide.battle?.id ?? null) !== (cSide.battle?.id ?? null);
    let swappedWallIdx = -1;

    if (battleChanged && !isBattleClash && suppressed.swapSide !== side) {
      if (cSide.battle) {
        const fromWallIdx = pSide.wall.findIndex(w => w && w.id === cSide.battle.id);
        if (fromWallIdx !== -1) {
          swappedWallIdx = fromWallIdx;
          const prevBattle = pSide.battle;
          const isTrueSwap = !!(prevBattle && cSide.wall[fromWallIdx]?.id === prevBattle.id);

          emitUIEvent('card:swap', {
            side,
            kind: isTrueSwap ? 'swap' : 'fill',
            fromRect: preDom.cards.get(cSide.battle.id) || preDom.wallSlots[side][fromWallIdx],
            toRect: curDom.cards.get(cSide.battle.id) || curDom.battleSlot[side],
            cardA: cSide.battle,
            cardB: isTrueSwap ? prevBattle : null,
            showFaceA: cSide.battle.faceUp,
            showFaceB: isTrueSwap ? prevBattle.faceUp : false,
            targetElA: curDom.cardEls.get(cSide.battle.id) || null,
            targetElB: isTrueSwap ? (curDom.cardEls.get(prevBattle.id) || null) : null,
          });
        }
      } else if (pSide.battle) {
        const toWallIdx = cSide.wall.findIndex(w => w && w.id === pSide.battle.id);
        if (toWallIdx !== -1) {
          swappedWallIdx = toWallIdx;
          emitUIEvent('card:swap', {
            side,
            kind: 'fill',
            fromRect: preDom.cards.get(pSide.battle.id) || preDom.battleSlot[side],
            toRect: curDom.cards.get(pSide.battle.id) || curDom.wallSlots[side][toWallIdx],
            cardA: pSide.battle,
            cardB: null,
            showFaceA: pSide.battle.faceUp,
            showFaceB: false,
            targetElA: curDom.cardEls.get(pSide.battle.id) || null,
            targetElB: null,
          });
        }
      }
    }

    // 7c. Wall Reorder (2 slots swapped within wall)
    const changedWallSlots = [];
    for (let i = 0; i < 5; i++) {
      if (i === swappedWallIdx) continue;
      if ((pSide.wall[i]?.id ?? null) !== (cSide.wall[i]?.id ?? null)) {
        changedWallSlots.push(i);
      }
    }

    let handledReorder = false;
    if (changedWallSlots.length === 2 && suppressed.swapSide !== side) {
      const [i, j] = changedWallSlots;
      const pI = pSide.wall[i];
      const pJ = pSide.wall[j];
      const cI = cSide.wall[i];
      const cJ = cSide.wall[j];
      if ((pI?.id ?? null) === (cJ?.id ?? null) && (pJ?.id ?? null) === (cI?.id ?? null)) {
        handledReorder = true;
        emitUIEvent('card:swap', {
          side,
          kind: 'reorder',
          fromRect: preDom.wallSlots[side][i],
          toRect: curDom.wallSlots[side][j],
          cardA: cJ,
          cardB: cI,
          showFaceA: !!(cJ && cJ.faceUp),
          showFaceB: !!(cI && cI.faceUp),
          targetElA: cJ ? (curDom.cardEls.get(cJ.id) || null) : null,
          targetElB: cI ? (curDom.cardEls.get(cI.id) || null) : null,
        });
      }
    }

    // 7d. 3-3 Place (Hand → Wall) & Destroy (Wall/Battle → Discard)
    const prevHandIds = new Set(pSide.hand.map(c => c.id));
    if (!handledReorder) {
      for (const i of changedWallSlots) {
        const prevW = pSide.wall[i];
        const curW = cSide.wall[i];

        if (
          prevW &&
          !suppressed.destroyCardIds.has(prevW.id) &&
          cSide.discardIds.has(prevW.id) &&
          !pSide.discardIds.has(prevW.id)
        ) {
          emitUIEvent('card:destroy', {
            side,
            card: prevW,
            rect: preDom.cards.get(prevW.id) || preDom.wallSlots[side][i],
            discardRect: curDom.discard[side],
          });
        }

        if (curW && !suppressed.placeCardIds.has(curW.id) && prevHandIds.has(curW.id)) {
          emitUIEvent('card:place', {
            side,
            wallIndex: i,
            card: curW,
            faceUp: curW.faceUp,
            fromRect: preDom.cards.get(curW.id) || preDom.hand[side],
            toRect: curDom.cards.get(curW.id) || curDom.wallSlots[side][i],
            targetEl: curDom.cardEls.get(curW.id) || null,
          });
        }
      }
    }

    // Non-battle destruction of battle card (only if not handled by 2-Pair MAGIA)
    if (
      !isBattleClash &&
      pSide.battle &&
      !suppressed.destroyCardIds.has(pSide.battle.id) &&
      cSide.discardIds.has(pSide.battle.id) &&
      !pSide.discardIds.has(pSide.battle.id)
    ) {
      emitUIEvent('card:destroy', {
        side,
        card: pSide.battle,
        rect: preDom.cards.get(pSide.battle.id) || preDom.battleSlot[side],
        discardRect: curDom.discard[side],
      });
    }

    // 7e. 3-1 Face UP Flip (same card stays in slot, faceUp false → true)
    if (!isBattleClash && pSide.battle && cSide.battle && pSide.battle.id === cSide.battle.id) {
      if (!pSide.battle.faceUp && cSide.battle.faceUp) {
        const flipRect = curDom.cards.get(cSide.battle.id) || curDom.battleSlot[side];
        emitUIEvent('card:flip', {
          side,
          location: 'battle',
          index: 0,
          card: cSide.battle,
          rect: flipRect,
          targetEl: curDom.cardEls.get(cSide.battle.id) || null,
        });
        if (side === 'cpu' && curSnap.turn === 'cpu') {
          emitUIEvent('cpu:action', {
            kind: 'flip_battle',
            card: cSide.battle,
            rect: flipRect,
          });
        }
      }
    }

    for (let i = 0; i < 5; i++) {
      const pW = pSide.wall[i];
      const cW = cSide.wall[i];
      if (pW && cW && pW.id === cW.id && !pW.faceUp && cW.faceUp) {
        const flipRect = curDom.cards.get(cW.id) || curDom.wallSlots[side][i];
        emitUIEvent('card:flip', {
          side,
          location: 'wall',
          index: i,
          card: cW,
          rect: flipRect,
          targetEl: curDom.cardEls.get(cW.id) || null,
        });
        if (side === 'cpu' && curSnap.turn === 'cpu') {
          emitUIEvent('cpu:action', {
            kind: 'flip_wall',
            index: i,
            card: cW,
            rect: flipRect,
          });
        }
      }
    }
  }
}
