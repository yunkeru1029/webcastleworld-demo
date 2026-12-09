import { GameState, ELEMENTS } from './state.js';
import { resolveBattle } from './battle.js';
import { cpuDecide, cpuUseMagia, cpuPlace33, cpuSwap32, describeCpuAction, cpuDecidePostActionMagia } from './cpu.js';
import { BattleLog } from './log.js';

let _renderBoard = null;
export function setRenderCallback(fn) { _renderBoard = fn; }

// Draw-side refill: deck is empty but discard has cards, so drawCard will
// reshuffle the discard pile back into the deck (same rule as before).
function willRefill(side) {
  const s = GameState[side];
  return s.deck.length === 0 && s.discard.length > 0;
}

function elemLabel(elem) { return ELEMENTS[elem]?.label || elem; }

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
  if (willRefill('player')) BattleLog.add('DECKが0枚のためDISCARDをシャッフルして補填', 'info');
  const drew = GameState.drawCard('player');
  if (drew) BattleLog.add('あなたのターン：カードを1枚引いた', 'player');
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
  BattleLog.add(`BATTLEにWALLの${elemLabel(card.element)}を配置した`, 'player');
  GameState.player.battle = card;
  wall[wallIdx] = null;
  GameState.phase = 'action';
  if (!GameState.actionUsed) {
    if (willRefill('player')) BattleLog.add('DECKが0枚のためDISCARDをシャッフルして補填', 'info');
    const drew = GameState.drawCard('player');
    if (drew) BattleLog.add('カードを1枚引いた', 'player');
  }
  _renderBoard?.();
  return true;
}

export function endPlayerTurn() {
  // Guard: TURN END pressed twice (e.g. double-tap) during the handover
  // must not queue the CPU turn twice. phase is already 'cpu' after the
  // first press, so any further call is a no-op.
  if (GameState.phase === 'cpu') return;
  GameState.phase = 'cpu';
  _renderBoard?.();
  setTimeout(doCpuTurn, 1200);
}

function doCpuTurn() {
  GameState.turn = 'cpu';
  GameState.actionUsed = false;
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;
  // Rotate the CPU's own MAGIA tracking (same-effect-next-turn rule).
  GameState.cpuMagiaUsedLastTurn = GameState.cpuMagiaUsedThisTurn;
  GameState.cpuMagiaUsedThisTurn = null;

  if (!GameState.cpu.battle) cpuTakeFromWall();
  if (willRefill('cpu')) BattleLog.add('CPU：DECKが0枚のためDISCARDをシャッフルして補填', 'info');
  const drew = GameState.drawCard('cpu');
  if (drew) BattleLog.add('CPUのターン：カードを1枚引いた', 'cpu');

  const winner = GameState.isGameOver();
  if (winner) { _renderBoard?.(); return; }

  const { magia, action, shouldBattle } = cpuDecide();

  // MAGIA 発動
  if (magia) {
    cpuUseMagia(magia);
    BattleLog.add(`CPU：CASTLE MAGIA「${magia.def.name}（${magia.def.effectName}）」を発動！`, 'cpu');
  }

  // 3-1: wall カードを表にする
  if (action?.type === '3-1') {
    GameState.cpu.wall[action.index].faceUp = true;
    GameState.actionUsed = true;
  }

  // 3-2: BATTLE <-> WALL 交換
  if (action?.type === '3-2') {
    cpuSwap32(action.index);
    GameState.actionUsed = true;
  }

  // 3-3: 手札 -> WALL 配置
  let placeRelease = 0;
  if (action?.type === '3-3') {
    const res = cpuPlace33(action.handIndex, action.wallIndex, action.faceUp);
    if (res.success) {
      GameState.actionUsed = true;
      placeRelease = res.releaseCount;
    }
  }

  // CPU の行動をログに残す（Batch 3, item 17）
  const actionText = describeCpuAction(action);
  if (actionText) {
    let line = `CPU：${actionText}`;
    if (placeRelease > 0) line += `（あなたのCASTLEから${placeRelease}枚手札へ）`;
    BattleLog.add(line, 'cpu');
  }

  // Post-action MAGIA: if the action completed a strong MAGIA set
  // (e.g. a Big Bang setup), activate it now. MAGIA is separate from
  // the one action per turn, and only one MAGIA per turn is allowed,
  // so this only runs when no MAGIA was used at the start of the turn.
  let postMagia = null;
  if (!magia) {
    postMagia = cpuDecidePostActionMagia();
    if (postMagia) {
      cpuUseMagia(postMagia);
      BattleLog.add(`CPU：CASTLE MAGIA「${postMagia.def.name}（${postMagia.def.effectName}）」を発動！`, 'cpu');
    }
  }

  _renderBoard?.();

  if (shouldBattle && !GameState.actionUsed && GameState.cpu.battle && GameState.player.battle) {
    // actionUsed guard: a flip/swap/place this turn forbids battling (one action per turn)
    const pElem = GameState.player.battle.element;
    const cElem = GameState.cpu.battle.element;
    BattleLog.add('CPU：バトル宣言！', 'cpu');
    setTimeout(() => {
      const res = resolveBattle();
      if (res) {
        const outcomeText = res.outcome === 'player' ? 'あなたの勝利'
          : res.outcome === 'cpu' ? 'CPUの勝利' : '引き分け（CLASH）';
        BattleLog.add(
          `バトル結果：${elemLabel(pElem)} ${res.playerRoll} vs ${elemLabel(cElem)} ${res.cpuRoll} — ${outcomeText}`,
          'battle'
        );
      }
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
