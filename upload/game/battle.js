import { GameState } from './state.js';

// ── ★★ (lv2) ────────────────────────────────────────────────────────────
// Cards carry no level field; lv2 is marked only by the image file name
// ('cards/fire-lv2-01.png') — the same rule card-detail.js uses for display.
// A lv2 card's own random-roll upper limit doubles (rulebook 「lv2のカードの扱い」).
export function isLv2Card(card) {
  if (!card) return false;
  if (card.level === 2) return true;
  return typeof card.image === 'string' && card.image.includes('-lv2-');
}

// Effective roll ranges for a battle, shared with the display so the numbers
// shown always match the numbers rolled:
// each side's max = affinity max (100 or 200 by element matchup) × 2 if
// that side's card is lv2, else × 1.
// e.g. fire lv2 vs plant lv1 = 400 vs 100; fire lv2 vs water lv1 = 200 vs 200;
// fire lv2 vs fire lv2 = 200 vs 200; fire lv2 vs light/dark = 200 vs 200.
export function getBattleMaxes(playerCard, cpuCard) {
  const base = getAffinity(playerCard?.element, cpuCard?.element);
  // Hidden boss "Metamore Beast": every CPU card counts as lv2 (roll max ×2)
  // regardless of its image filename. The player side is unchanged.
  const cpuLv2 = isLv2Card(cpuCard) || (GameState.bossMode && !!cpuCard);
  return {
    playerMax: base.playerMax * (isLv2Card(playerCard) ? 2 : 1),
    cpuMax:    base.cpuMax    * (cpuLv2 ? 2 : 1),
  };
}

function getAffinity(playerElem, cpuElem) {
  const LIGHT_DARK = ['light', 'dark'];
  const BASIC = ['fire', 'water', 'plant'];

  if (LIGHT_DARK.includes(playerElem) && BASIC.includes(cpuElem)) return { playerMax: 200, cpuMax: 100 };
  if (LIGHT_DARK.includes(cpuElem) && BASIC.includes(playerElem)) return { playerMax: 100, cpuMax: 200 };
  if (LIGHT_DARK.includes(playerElem) && LIGHT_DARK.includes(cpuElem)) return { playerMax: 200, cpuMax: 200 };

  // Fire > Plant > Water > Fire
  const beats = { fire: 'plant', plant: 'water', water: 'fire' };
  if (beats[playerElem] === cpuElem) return { playerMax: 200, cpuMax: 100 };
  if (beats[cpuElem] === playerElem) return { playerMax: 100, cpuMax: 200 };

  return { playerMax: 100, cpuMax: 100 };
}

export function resolveBattle() {
  const p = GameState.player;
  const c = GameState.cpu;

  const playerCard = p.battle;
  const cpuCard = c.battle;
  if (!playerCard || !cpuCard) return null;

  playerCard.faceUp = true;
  cpuCard.faceUp = true;

  const { playerMax, cpuMax } = getBattleMaxes(playerCard, cpuCard);
  const playerRoll = Math.floor(Math.random() * playerMax) + 1;
  const cpuRoll    = Math.floor(Math.random() * cpuMax) + 1;

  function releaseCount(loserCard) {
    // Light/dark losers release 2; lv2 fire/water/plant losers release 1,
    // same as lv1 (user correction 2026-12-10: lv2 doubles only the roll max).
    return (loserCard.element === 'light' || loserCard.element === 'dark') ? 2 : 1;
  }

  let outcome;
  if (playerRoll > cpuRoll) {
    outcome = 'player';
    c.discard.push(cpuCard);
    c.battle = null;
    GameState.releaseFromCastle('player', releaseCount(cpuCard));
  } else if (cpuRoll > playerRoll) {
    outcome = 'cpu';
    p.discard.push(playerCard);
    p.battle = null;
    GameState.releaseFromCastle('cpu', releaseCount(playerCard));
  } else {
    outcome = 'draw';
    p.discard.push(playerCard);
    c.discard.push(cpuCard);
    p.battle = null;
    c.battle = null;
  }

  GameState.battleRolls = { player: playerRoll, cpu: cpuRoll };
  GameState.pendingBattleResult = outcome;

  return { playerRoll, cpuRoll, outcome };
}
