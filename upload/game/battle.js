import { GameState } from './state.js';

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

  const { playerMax, cpuMax } = getAffinity(playerCard.element, cpuCard.element);
  const playerRoll = Math.floor(Math.random() * playerMax) + 1;
  const cpuRoll    = Math.floor(Math.random() * cpuMax) + 1;

  function releaseCount(loserCard) {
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
