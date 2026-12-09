import { GameState } from './state.js';
import { resolveBattle } from './battle.js';
import { cpuDecide, cpuUseMagia } from './cpu.js';

let _renderBoard = null;
export function setRenderCallback(fn) { _renderBoard = fn; }

// CPU wall を密な配列に保ちながら先頭カードを取り出すヘルパー
function cpuTakeFromWall() {
  GameState.cpu.wall = GameState.cpu.wall.filter(c => c);
  if (GameState.cpu.wall.length > 0) {
    GameState.cpu.battle = GameState.cpu.wall.shift();
  }
}

export function startPlayerTurn() {
  GameState.magiaUsedLastTurn = GameState.magiaUsedThisTurn;
  GameState.magiaUsedThisTurn = null;
  GameState.actionUsed = false;

  // ── Battle fill (manual choice version, per rule "wall から 1 枚選択し battle へ配置") ─
  // If battle is empty AND wall has at least one card, enter the 'fillBattle' phase
  // so the user can pick which wall card goes to battle. Draw step happens AFTER fill.
  // If wall is also empty, skip the fill step entirely and proceed normally.
  const needsFill = !GameState.player.battle;
  const wallHasCards = GameState.player.wall.some(c => c);

  if (needsFill && wallHasCards) {
    GameState.phase = 'fillBattle';
    _renderBoard?.();
    return; // draw will happen inside completeBattleFill()
  }

  GameState.phase = 'action';
  GameState.drawCard('player');
  _renderBoard?.();
}

// User selected a wall card to fill battle (during the 'fillBattle' phase).
// After fill: enter the regular action phase. Draw a card only if this is
// the turn-start fill (= !actionUsed). Mid-turn fills (post-battle-loss or
// 3-2 swap with empty wall slot) skip the draw — turn already drew once.
export function completeBattleFill(wallIdx) {
  if (GameState.phase !== 'fillBattle') return false;
  const wall = GameState.player.wall;
  const card = wall[wallIdx];
  if (!card) return false;
  GameState.player.battle = card;
  wall[wallIdx] = null;
  GameState.phase = 'action';
  if (!GameState.actionUsed) {
    GameState.drawCard('player');
  }
  _renderBoard?.();
  return true;
}

export function endPlayerTurn() {
  GameState.phase = 'cpu';
  _renderBoard?.();
  setTimeout(doCpuTurn, 1200);
}

function doCpuTurn() {
  GameState.turn = 'cpu';
  GameState.actionUsed = false;
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;

  if (!GameState.cpu.battle) cpuTakeFromWall();
  GameState.drawCard('cpu');

  const winner = GameState.isGameOver();
  if (winner) { _renderBoard?.(); return; }

  const { magia, action, shouldBattle } = cpuDecide();

  // MAGIA 発動
  if (magia) cpuUseMagia(magia);

  // battle カードを表にするだけでバトル宣言しない
  if (action?.type === 'flip_battle') {
    GameState.cpu.battle.faceUp = true;
    _renderBoard?.();
    setTimeout(() => { GameState.turn = 'player'; startPlayerTurn(); }, 800);
    return;
  }

  // 3-1: wall カードを表にする
  if (action?.type === '3-1') {
    GameState.cpu.wall[action.index].faceUp = true;
    GameState.actionUsed = true;
  }

  _renderBoard?.();

  if (shouldBattle && GameState.cpu.battle && GameState.player.battle) {
    setTimeout(() => {
      resolveBattle();
      if (!GameState.cpu.battle) cpuTakeFromWall();
      _renderBoard?.();
      setTimeout(() => {
        const w = GameState.isGameOver();
        GameState.battleRolls = null;
        GameState.pendingBattleResult = null;
        if (w) { _renderBoard?.(); return; }
        GameState.turn = 'player';
        startPlayerTurn();
      }, 1500);
    }, 800);
  } else {
    setTimeout(() => { GameState.turn = 'player'; startPlayerTurn(); }, 800);
  }
}
