import { GameState } from './state.js';

export function canAct() {
  return GameState.turn === 'player'
    && GameState.phase === 'action'
    && !GameState.actionUsed;
}

export function markActionUsed() {
  GameState.actionUsed = true;
}

// 3-1: Face-up a wall card
export function action31(wallIndex) {
  const card = GameState.player.wall[wallIndex];
  if (!card || card.faceUp) return false;
  card.faceUp = true;
  markActionUsed();
  return true;
}

// 3-1 (battle variant): Face-up the battle card
export function action31Battle() {
  const card = GameState.player.battle;
  if (!card || card.faceUp) return false;
  card.faceUp = true;
  markActionUsed();
  return true;
}

// 3-2: Swap battle ↔ wall[wallIndex]
export function action32(wallIndex) {
  const p = GameState.player;
  const wallCard = p.wall[wallIndex] ?? null;
  const battleCard = p.battle ?? null;
  p.battle = wallCard;
  p.wall[wallIndex] = battleCard;
  markActionUsed();
}

// 3-3: Hand → wall slot
// faceUp: only meaningful when slot is occupied (empty slot is always face-down)
export function action33(handIndex, wallIndex, faceUp) {
  const p = GameState.player;
  const handCard = p.hand[handIndex];
  if (!handCard) return { success: false };

  p.hand.splice(handIndex, 1);

  let releaseCount = 0;
  const existing = p.wall[wallIndex] ?? null;

  if (existing) {
    p.discard.push(existing);
    handCard.faceUp = faceUp;
    if (faceUp) {
      releaseCount = (existing.element === 'light' || existing.element === 'dark') ? 2 : 1;
    }
  } else {
    handCard.faceUp = faceUp; // 空きスロットでも表/裏を尊重
  }

  p.wall[wallIndex] = handCard;

  if (releaseCount > 0) {
    GameState.releaseFromCastle('cpu', releaseCount);
  }

  markActionUsed();
  return { success: true, releaseCount };
}

// Reorder hand (swap two positions)
export function reorderHand(fromIdx, toIdx) {
  if (fromIdx === toIdx) return;
  const h = GameState.player.hand;
  const [card] = h.splice(fromIdx, 1);
  h.splice(toIdx, 0, card);
}

// Reorder wall (swap two slots)
export function reorderWall(fromIdx, toIdx) {
  if (fromIdx === toIdx) return;
  const w = GameState.player.wall;
  [w[fromIdx], w[toIdx]] = [w[toIdx], w[fromIdx]];
}
