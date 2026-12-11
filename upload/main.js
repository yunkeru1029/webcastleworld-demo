import { GameState, ELEMENTS } from './game/state.js';
import { SessionState } from './game/session.js';
import { renderDeckBuilder } from './game/deck.js';
import { startPlayerTurn, endPlayerTurn, completeBattleFill, setRenderCallback } from './game/turn.js';
import { canAct, action31, action31Battle, action32, action33, reorderHand, reorderWall } from './game/actions.js';
import { resolveBattle } from './game/battle.js';
import { checkMagia, checkMagiaOptions, canAffordMagia, isMagiaBlocked, executeMagia } from './game/magia.js';
import { BattleLog } from './game/log.js';
import { setCpuDifficulty, getCpuDifficulty, CPU_DIFFICULTIES } from './game/cpu.js';
import { enhanceDeckBuilder, getElementEmblemPath } from './ui/outgame.js';
import {
  getBattleAffinityPreview,
  renderAffinityBadge,
  createCastleHeader,
  renderStackPile,
  initCardHoverTilt,
} from './ui/board.js';
import { initVfxEngine, playVictoryBurst } from './ui/vfx.js';
import { initMagiaVfx, updateMagiaSelectionUI } from './ui/magia-vfx.js';
import {
  resetBoardTracker,
  capturePreRender,
  emitPostRenderDiff,
  setPendingMagiaCast,
} from './ui/vfx-bridge.js';
import { initSoundSystem, setBgmScene } from './ui/sound.js';
import { openCardDetail } from './ui/card-detail.js';

// ── Guide mode (Batch 2, item 5) ──────────────────────────────────
// ON: contextual hints at the start of each player turn. Persisted in
// localStorage; defaults to ON for first-time players.
const GUIDE_STORAGE_KEY = 'wcw-guide-mode';
let guideMode = 'on';
try {
  const saved = window.localStorage && localStorage.getItem(GUIDE_STORAGE_KEY);
  if (saved === 'off') guideMode = 'off';
} catch (e) { /* storage unavailable: stay ON */ }
function setGuideMode(mode) {
  guideMode = mode === 'off' ? 'off' : 'on';
  try { localStorage.setItem(GUIDE_STORAGE_KEY, guideMode); } catch (e) {}
  syncGuideToggleBtn();
}
function syncGuideToggleBtn() {
  const btn = document.getElementById('guide-toggle-btn');
  if (!btn) return;
  btn.textContent = guideMode === 'on' ? 'ガイド：ON' : 'ガイド：OFF';
  btn.setAttribute('aria-pressed', guideMode === 'on' ? 'true' : 'false');
}

// ── Hidden boss "Metamore Beast" ────────────────────────────────────────
// Secret command on the title screen: press ArrowUp 5 times in a row
// (PC keyboard) or click/tap the title logo 5 times — the crest emblem or
// the big "WebCastleWorld" title text, PC mouse and smartphone alike.
// Either path unlocks the same challenge; the two inputs share one
// counter. The unlock persists in localStorage. The boss is deliberately
// NOT mentioned in How-to (hidden element).
const BEAST_UNLOCK_KEY = 'wcw-beast-unlocked';
const BEAST_DEFEATED_KEY = 'wcw-beast-defeated';
let beastUnlocked = false;
try { beastUnlocked = window.localStorage && localStorage.getItem(BEAST_UNLOCK_KEY) === '1'; } catch (e) {}
function syncBeastButton() {
  const btn = document.querySelector('.difficulty-btn[data-difficulty="beast"]');
  if (btn) btn.hidden = !beastUnlocked;
}
syncBeastButton();
let beastTapCount = 0;
let beastTapLastAt = 0;
function registerBeastTap() {
  if (beastUnlocked) return;
  const now = Date.now();
  if (now - beastTapLastAt > 3000) beastTapCount = 0;
  beastTapLastAt = now;
  beastTapCount++;
  if (beastTapCount >= 5) {
    beastUnlocked = true;
    try { localStorage.setItem(BEAST_UNLOCK_KEY, '1'); } catch (e) {}
    syncBeastButton();
    showToast('隠しボス「メタモルビースト」への挑戦が解禁された！', 4000);
  }
}
document.addEventListener('keydown', (e) => {
  const title = document.getElementById('screen-title');
  if (!title || !title.classList.contains('active')) return;
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    registerBeastTap();
  } else {
    beastTapCount = 0;
  }
});
// Logo click (PC mouse + smartphone tap): both the crest emblem and the
// big "WebCastleWorld" title text count toward the same counter. Other
// title elements (GAME START, difficulty buttons) are NOT targets.
document.querySelectorAll('.title-crest-wrap, .title-brand').forEach((el) => {
  el.addEventListener('click', registerBeastTap);
});

// ── CPU difficulty (Batch 3, item A) ──────────────────────────────────────
// 傭兵 / 騎士 / 将軍. Persisted in localStorage; defaults to 騎士.
const CPU_DIFFICULTY_KEY = 'wcw-cpu-difficulty';
let cpuDifficultyId = 'knight';
try {
  const saved = window.localStorage && localStorage.getItem(CPU_DIFFICULTY_KEY);
  if (saved && CPU_DIFFICULTIES[saved]) cpuDifficultyId = saved;
} catch (e) { /* storage unavailable: stay on knight */ }
if (cpuDifficultyId === 'beast' && !beastUnlocked) cpuDifficultyId = 'knight';
function applyCpuDifficulty(id, { save = true } = {}) {
  if (!CPU_DIFFICULTIES[id]) return;
  // The beast is only selectable after the secret unlock.
  if (id === 'beast' && !beastUnlocked) return;
  cpuDifficultyId = id;
  setCpuDifficulty(id);
  if (save) { try { localStorage.setItem(CPU_DIFFICULTY_KEY, id); } catch (e) {} }
  document.querySelectorAll('.difficulty-btn').forEach(btn => {
    const active = btn.dataset.difficulty === id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const desc = document.getElementById('difficulty-desc');
  if (desc) desc.textContent = CPU_DIFFICULTIES[id].desc;
}
applyCpuDifficulty(cpuDifficultyId, { save: false });
document.querySelectorAll('.difficulty-btn').forEach(btn => {
  btn.addEventListener('click', () => applyCpuDifficulty(btn.dataset.difficulty));
});

// ── How to Play screen (Batch 2, item 5) ──────────────────────────
// Opens from the title screen or mid-game via the "？" button; closing
// returns to wherever it was opened from.
let howtoReturnTo = 'screen-title';
function showHowto(from) {
  // 'game' is what the in-battle "?" button passes (see game-howto-btn);
  // accept both spellings so closing mid-battle returns to the match.
  howtoReturnTo = (from === 'game' || from === 'screen-game') ? 'screen-game' : 'screen-title';
  showScreen('screen-howto');
}
function closeHowto() {
  showScreen(howtoReturnTo);
  if (howtoReturnTo === 'screen-game') renderBoard();
}

initSoundSystem();

setRenderCallback(() => renderBoard());

function canFillBattle() {
  return GameState.turn === 'player'
    && GameState.phase === 'action'
    && GameState.actionUsed
    && !GameState.player.battle
    && !GameState.pendingBattleResult;
}

// ── Drag state ────────────────────────────────────────────────────
let dragState = null; // { source:'hand'|'wall'|'battle', index:number }

// ── Tap-to-select state (Phase 7-B click-and-swap) ────────────────
// Mirrors dragState semantically: tap a source card to set, tap a
// valid target to execute the same handler that drag-and-drop calls.
let selectionState = null; // { source:'hand'|'wall'|'battle', index:number }

function clearSelection() {
  selectionState = null;
  document.querySelectorAll('.tap-selected').forEach(el => el.classList.remove('tap-selected'));
}

function setSelection(source, index) {
  clearSelection();
  // Starting a new tap-selection cancels any open overlay (parity with the
  // pre-Phase 7-B behavior where clicking on hand closed overlays via the
  // document click handler).
  clearOverlays();
  selectionState = { source, index };
  // Highlight the source element
  let el = null;
  if (source === 'hand') {
    el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${index}"]`);
  } else if (source === 'wall') {
    el = document.querySelector(`#player-wall .wall-slot[data-slot-index="${index}"]`);
  } else if (source === 'battle') {
    el = document.querySelector('#player-battle .card[data-source="battle"]');
  }
  if (el) el.classList.add('tap-selected');
}

// ── MAGIA selection state ─────────────────────────────────────────
let magiaSelected   = new Set(); // wall slot indices selected for MAGIA combo
let magiaTargetMode = null;      // { def: MAGIA_DEF } | null
// ── MAGIA cost selection state ────────────────────────────────────
// After choosing a MAGIA (and its target, if needed), the player picks
// which hand cards to discard as the cost before the effect fires.
let magiaCostMode = null;        // { def: MAGIA_DEF, target: object|null } | null
let magiaCostSelected = new Set(); // hand indices chosen as the cost

// ── Victory burst state ───────────────────────────────────────────
// Fired once when the player's win first appears (updateCenterBtn).
// Reset on every new game in startGame().
let victoryBurstShown = false;

// ── Battle result display ─────────────────────────────────────────
// Player-initiated battles show You Win/Lose/Draw. The result stays on
// screen until the player taps the center button (no auto-advance),
// so the result can always be read before moving on.

function canSelectMagia() {
  return GameState.turn === 'player'
    && GameState.phase === 'action'
    && GameState.magiaUsedThisTurn === null
    && magiaTargetMode === null // ターゲット選択中は wall 選択不可
    && magiaCostMode === null;  // コスト選択中も wall 選択不可
}

// 役ごとの有効ターゲット判定
function isValidTarget(def, card, location) {
  if (def.id === 'two_pair')   return true;               // wall/battle どちらでも
  if (def.id === 'three_card') return card.faceUp;        // 表向きのみ
  if (def.id === 'full_house') return location === 'wall'; // wall カードのみ（battle と交換）
  return false;
}

function getTargetActionTag(def) {
  if (!def) return 'TARGET';
  if (def.id === 'two_pair') return 'DESTROY';
  if (def.id === 'three_card') return 'SEAL';
  if (def.id === 'full_house') return 'SWAP';
  return 'TARGET';
}

function buildTargetReticleMarkup(def) {
  const tag = getTargetActionTag(def);
  return (
    '<span class="target-reticle" aria-hidden="true">' +
      '<span class="target-reticle-ring-inner"></span>' +
      '<span class="target-bracket tb-tl"></span>' +
      '<span class="target-bracket tb-tr"></span>' +
      '<span class="target-bracket tb-bl"></span>' +
      '<span class="target-bracket tb-br"></span>' +
    '</span>' +
    `<span class="target-action-tag">${tag}</span>`
  );
}

function onMagiaTargetSelected(card) {
  const def = magiaTargetMode.def;
  magiaTargetMode = null; // ターゲット決定 → 次はコスト選択へ
  enterMagiaCostMode(def, card);
}

// ── MAGIA cost selection ──────────────────────────────────────────
// 役とターゲットが決まった後、コストとして捨てる手札をプレイヤーが選ぶ。
// straight（手札全部がコスト）は選択不要なのでここを通らない。
function enterMagiaCostMode(def, target) {
  magiaCostMode = { def, target };
  magiaCostSelected = new Set();
  clearSelection();
  renderBoard();
}

// コスト選択をやめる。マギア不発・コスト不払いで通常のアクションフェーズに戻る。
function cancelMagiaCostMode() {
  magiaCostMode = null;
  magiaCostSelected = new Set();
  magiaTargetMode = null;
  clearMagiaSelection();
  clearSelection();
  renderBoard();
}

// 選んだ手札でコストを払ってマギアを発動する。
function confirmMagiaCost() {
  if (!magiaCostMode) return;
  const { def, target } = magiaCostMode;
  if (magiaCostSelected.size !== def.handCost) return; // 安全弁：枚数不足では発動しない
  const selectedWallIndices = [...magiaSelected].sort((a, b) => a - b);
  const selectedCards = selectedWallIndices.map(i => GameState.player.wall[i]).filter(Boolean);
  setPendingMagiaCast({ side: 'player', def, selectedWallIndices, selectedCards });
  executeMagia(def, target, 'player', [...magiaCostSelected]);
  BattleLog.add(`CASTLE MAGIA「${def.name}（${def.effectName}）」を発動！`, 'player');
  magiaCostMode = null;
  magiaCostSelected = new Set();
  magiaTargetMode = null;
  clearMagiaSelection();
  clearSelection();
  // MAGIA はアクションに含まれない（1ターン1回まで）。ターンは終わらせず、
  // そのままアクションフェーズに戻る — この後バトル宣言や 3-1/3-2/3-3 もできる。
  renderBoard();
}

// 即時発動（ストレート専用：手札全部がコストで選択不要のため従来通り）。
function fireMagiaImmediate(def) {
  const selectedWallIndices = [...magiaSelected].sort((a, b) => a - b);
  const selectedCards = selectedWallIndices.map(i => GameState.player.wall[i]).filter(Boolean);
  setPendingMagiaCast({ side: 'player', def, selectedWallIndices, selectedCards });
  executeMagia(def);
  BattleLog.add(`CASTLE MAGIA「${def.name}（${def.effectName}）」を発動！`, 'player');
  clearMagiaSelection();
  // MAGIA はアクションに含まれない（1ターン1回まで）。ターンは終わらせず、
  // そのままアクションフェーズに戻る — この後バトル宣言や 3-1/3-2/3-3 もできる。
  renderBoard();
}

function getMagiaFromSelected() {
  if (magiaSelected.size === 0) return null;
  const cards = [...magiaSelected].map(i => GameState.player.wall[i]).filter(Boolean);
  return checkMagia(cards);
}

function getMagiaOptionsFromSelected() {
  if (magiaSelected.size === 0) return [];
  const cards = [...magiaSelected].map(i => GameState.player.wall[i]).filter(Boolean);
  return checkMagiaOptions(cards);
}

// MAGIAボタン1つ分の状態をセット。compact=true で小さいパディングを適用。
function setupMagiaBtn(btnEl, def, compact = false) {
  const base    = compact ? 'center-btn center-btn-compact' : 'center-btn';
  const blocked   = isMagiaBlocked(def);
  const canAfford = canAffordMagia(def);
  const costStr   = def.handCost === null
    ? `All hand (${GameState.player.hand.length})`
    : `${def.handCost} card${def.handCost !== 1 ? 's' : ''}`;
  const sub = s => `<span class="btn-sub">${s}</span>`;

  if (blocked) {
    btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub('Already used last turn');
    btnEl.className = `${base} btn-waiting`;
    btnEl.onclick = null;
  } else if (!canAfford) {
    const need = def.handCost === null ? 'at least 1' : def.handCost;
    btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Not Enough Hand (need ${need})`);
    btnEl.className = `${base} btn-waiting`;
    btnEl.onclick = null;
  } else if (def.needsTarget) {
    btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Cost: discard ${costStr} — クリックでターゲット選択`);
    btnEl.className = `${base} btn-magia`;
    btnEl.onclick = () => { magiaTargetMode = { def }; renderBoard(); };
  } else {
    btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Cost: discard ${costStr}`);
    btnEl.className = `${base} btn-magia`;
    btnEl.onclick = () => {
      // straight（手札全部がコスト）は選択不要で即発動。
      // それ以外はコスト選択モードに入り、捨てる手札をプレイヤーが選ぶ。
      if (def.handCost === null) fireMagiaImmediate(def);
      else enterMagiaCostMode(def, null);
    };
  }
}

// 5カード光/闇など、役が成立しない理由をユーザーに伝えるヒント
function getMagiaInvalidHint() {
  if (magiaSelected.size !== 5) return null;
  const cards = [...magiaSelected]
    .map(i => GameState.player.wall[i])
    .filter(c => c && c.faceUp);
  if (cards.length !== 5) return null;
  const elem = cards[0].element;
  if ((elem === 'light' || elem === 'dark') && cards.every(c => c.element === elem)) {
    const label = elem === 'light' ? '光' : '闇';
    return `<span class="btn-main-text">5カード — ${label}属性は使用不可</span><span class="btn-sub">fire / water / plant のみ有効</span>`;
  }
  return null;
}

function clearMagiaSelection() {
  magiaSelected.clear();
}

// ── Screen switching ──────────────────────────────────────────────
const SCREEN_BGM_MAP = {
  'screen-title':   'title',
  'screen-deck':    'deck',
  'screen-game':    'battle',
  'screen-win':     'win',
  'screen-lose':    'lose',
  'screen-reward':  'reward',
  'screen-history': 'history',
};

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  // Boss battle uses its own track ('boss_battle'); every other screen
  // uses the shared scene BGM. Leaving the game screen (win/lose/title)
  // switches back to the normal BGM automatically via the scene map.
  let scene = SCREEN_BGM_MAP[id];
  if (id === 'screen-game' && GameState.bossMode) scene = 'boss_battle';
  if (scene) setBgmScene(scene);
}

document.getElementById('game-start-btn').addEventListener('click', () => {
  SessionState.reset();
  goToDeckBuilder();
});

function goToDeckBuilder() {
  GameState.deckCounts    = { fire: 5, water: 5, plant: 5, light: 5, dark: 5 };
  GameState.deckLv2Counts = { fire: 0, water: 0, plant: 0 };
  showScreen('screen-deck');
  renderDeckBuilder(GameState.deckCounts, GameState.deckLv2Counts, startGame);
  enhanceDeckBuilder();
}

let interactionsInitialized = false;

function startGame() {
  const cpuCounts = { fire: 6, water: 6, plant: 6, light: 6, dark: 6 };
  GameState.init(GameState.deckCounts, cpuCounts, GameState.deckLv2Counts,
    { bossMode: cpuDifficultyId === 'beast' });
  // Apply the selected CPU difficulty (Batch 3, item A).
  setCpuDifficulty(cpuDifficultyId);
  // Fresh guide state for the new game (Batch 2, item 5).
  lastGuideKey = '';
  guideSetupShown = false;
  // Fresh victory-burst state for the new game.
  victoryBurstShown = false;
  // Fresh battle log for the new game (Batch 3, item 17).
  BattleLog.clear();
  BattleLog.add(`対戦開始！ CPUは「${getCpuDifficulty().label}」`, 'info');
  showScreen('screen-game');
  if (!interactionsInitialized) {
    initPlayerInteractions();
    interactionsInitialized = true;
  }
  initVfxEngine(document.getElementById('game-board'));
  initMagiaVfx();
  resetBoardTracker();
  renderBoard();
  setTimeout(startPlayerTurn, 400);
}

// ── Helpers ───────────────────────────────────────────────────────
function elemColor(elem) {
  return ELEMENTS[elem]?.color || '#888';
}

function makeCardEl(card, visible, opts = {}) {
  const el = document.createElement('div');
  el.className = 'card';
  el.dataset.id = card.id;

  if (opts.draggable) {
    el.draggable = true;
    if (opts.source !== undefined) el.dataset.source = opts.source;
    if (opts.index !== undefined) el.dataset.index = opts.index;
  }

  const img = document.createElement('img');
  const showFace = visible && card.faceUp;
  img.src = showFace ? card.image : 'cards/back.png';
  img.alt = showFace ? card.element : 'back';
  img.draggable = false;
  el.appendChild(img);

  if (showFace) {
    el.classList.add('card-face-up', `card-elem-${card.element}`);
    el.dataset.elem = card.element;
    el.style.outline = `3px solid ${elemColor(card.element)}`;
    el.style.outlineOffset = '-1px';
  } else {
    el.classList.add('card-face-down');
  }
  if (opts.boss) {
    // Hidden boss aura: an ominous black aura around the whole card
    // (see .card-boss in style.css). Applies to face-up AND face-down
    // cards alike. No red-eye layer: the user found the red eye aura
    // tacky, so the boss is black/chaos only.
    el.classList.add('card-boss');
  }
  return el;
}

// ── Zone renderers ────────────────────────────────────────────────
function renderCastle(zone, cards, visible, side = 'player') {
  zone.innerHTML = '';
  zone.className = `castle-zone castle-${side}`;
  zone.appendChild(createCastleHeader(cards.length, side));
  const pyramid = document.createElement('div');
  pyramid.className = 'castle-pyramid';
  const rows = [cards.slice(0, 3), cards.slice(3, 5), cards.slice(5, 6)];
  rows.reverse().forEach((row, tierIdx) => {
    const rowEl = document.createElement('div');
    rowEl.className = `castle-row castle-tier-${tierIdx}`;
    row.forEach(c => rowEl.appendChild(makeCardEl(c, visible,
      { boss: side === 'cpu' && GameState.bossMode })));
    pyramid.appendChild(rowEl);
  });
  zone.appendChild(pyramid);
}

function renderWall(zone, cards, visible, isPlayer = false) {
  zone.innerHTML = '';
  zone.className = `wall-zone wall-${isPlayer ? 'player' : 'cpu'}`;
  // アクション消費済みは WALL の空きスロットを暗くする（タップ時は理由トースト）
  if (isPlayer && GameState.turn === 'player' && GameState.phase === 'action' && GameState.actionUsed) {
    zone.classList.add('wall-action-used');
  }
  const lbl = document.createElement('div');
  lbl.className = 'zone-label wall-label';
  lbl.textContent = 'WALL';
  zone.appendChild(lbl);
  const row = document.createElement('div');
  row.className = 'wall-row';
  for (let i = 0; i < 5; i++) {
    const slot = document.createElement('div');
    slot.className = cards[i] ? 'wall-slot wall-slot-occupied' : 'wall-slot wall-slot-empty';
    slot.dataset.slotIndex = i;
    const isMagiaSel = isPlayer && magiaSelected.has(i);
    if (isMagiaSel) slot.classList.add('magia-sel');
    if (cards[i]) {
      slot.appendChild(makeCardEl(cards[i], visible,
        isPlayer ? { draggable: true, source: 'wall', index: i }
                 : { boss: GameState.bossMode }
      ));
    }
    if (isMagiaSel) {
      const check = document.createElement('div');
      check.className = 'magia-check';
      check.textContent = '✓';
      slot.appendChild(check);
    }
    // CPU wall カードのターゲット選択オーバーレイ
    if (!isPlayer && magiaTargetMode && cards[i] && isValidTarget(magiaTargetMode.def, cards[i], 'wall')) {
      const tgt = document.createElement('div');
      tgt.className = 'magia-target-overlay';
      tgt.dataset.magiaId = magiaTargetMode.def.id;
      tgt.innerHTML = buildTargetReticleMarkup(magiaTargetMode.def);
      tgt.onclick = e => { e.stopPropagation(); onMagiaTargetSelected(cards[i]); };
      slot.appendChild(tgt);
    }
    row.appendChild(slot);
  }
  zone.appendChild(row);
}

function renderBattle(zone, card, visible, isPlayer = false) {
  zone.innerHTML = '';
  zone.className = `battle-zone battle-zone-${isPlayer ? 'player' : 'cpu'}`;
  const rolls = GameState.battleRolls;
  const rollValue = rolls ? (isPlayer ? rolls.player : rolls.cpu) : null;
  const result = GameState.pendingBattleResult;
  const rollOutcomeClass = result
    ? (result === 'draw' ? 'roll-draw' : ((result === 'player') === isPlayer ? 'roll-winner' : 'roll-loser'))
    : '';

  if (card) {
    const cardEl = makeCardEl(card, visible,
      isPlayer ? { draggable: true, source: 'battle', index: 0 }
               : { boss: GameState.bossMode }
    );
    if (rollValue !== null) {
      const rollEl = document.createElement('div');
      rollEl.className = `battle-roll ${rollOutcomeClass}`.trim();
      rollEl.textContent = rollValue;
      cardEl.appendChild(rollEl);
    }
    // CPU battle カードのターゲット選択オーバーレイ
    if (!isPlayer && magiaTargetMode && isValidTarget(magiaTargetMode.def, card, 'battle')) {
      const tgt = document.createElement('div');
      tgt.className = 'magia-target-overlay';
      tgt.dataset.magiaId = magiaTargetMode.def.id;
      tgt.innerHTML = buildTargetReticleMarkup(magiaTargetMode.def);
      tgt.onclick = e => { e.stopPropagation(); onMagiaTargetSelected(card); };
      cardEl.appendChild(tgt);
    }
    zone.appendChild(cardEl);
  } else {
    zone.classList.add('battle-slot-empty');
    const empty = document.createElement('div');
    empty.className = rollValue !== null
      ? `card-empty battle-roll-empty ${rollOutcomeClass}`.trim()
      : 'card-empty';
    empty.textContent = rollValue !== null ? rollValue : '—';
    zone.appendChild(empty);
  }
}

function renderHand(zone, cards, visible) {
  zone.innerHTML = '';
  zone.className = `hand-zone ${visible ? 'hand-player' : 'hand-cpu'}`;
  const lbl = document.createElement('div');
  lbl.className = 'zone-label hand-label';
  lbl.innerHTML =
    `<span class="hand-title">${visible ? 'HAND' : 'CPU HAND'}</span>` +
    `<span class="hand-count-pill">${cards.length}</span>`;
  zone.appendChild(lbl);
  const row = document.createElement('div');
  row.className = 'hand-row';
  if (cards.length === 0) {
    row.classList.add('hand-row-empty');
  }
  cards.forEach((c, i) => {
    row.appendChild(makeCardEl(c, visible,
      visible ? { draggable: true, source: 'hand', index: i }
              : { boss: GameState.bossMode }
    ));
  });
  zone.appendChild(row);
}

function renderStack(zone, label, count, kind = 'deck') {
  renderStackPile(zone, label, count, kind);
}

// ── Toast (short reason messages) ─────────────────────────────────
// Small transient message near the bottom of the screen. Used instead of
// silent no-ops so the player always learns *why* an action was refused.
let toastTimer = null;
function showToast(msg, ms) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), ms || 2600);
}

// Brief shake feedback for a button that cannot be used right now.
function shakeButton(btn) {
  if (!btn) return;
  btn.classList.remove('btn-shake');
  void btn.offsetWidth; // restart the animation
  btn.classList.add('btn-shake');
  setTimeout(() => btn.classList.remove('btn-shake'), 400);
}

// Shared reason text when the turn's single action is already spent.
function actionUsedReason() {
  return 'このターンはアクション済みです';
}

// ── Action indicator ──────────────────────────────────────────────
// Shows how many of the one-per-turn actions (3-1..3-4) the player has left.
function updateActionIndicator() {
  const el = document.getElementById('action-indicator');
  if (!el) return;
  const show = GameState.turn === 'player'
    && GameState.phase === 'action'
    && !GameState.pendingBattleResult;
  if (!show) { el.style.display = 'none'; return; }
  el.style.display = '';
  if (GameState.actionUsed) {
    el.textContent = 'アクション：使用済み';
    el.classList.add('is-used');
    el.classList.remove('is-ready');
  } else {
    el.textContent = 'アクション：残り 1 回';
    el.classList.add('is-ready');
    el.classList.remove('is-used');
  }
}

// ── Battle log panel (Batch 3, item 17) ───────────────────────────────────
// Shows the last few actions (player + CPU + battle results). The panel is a
// toggleable drawer; the log itself lives in game/log.js.
function logElemLabel(elem) { return ELEMENTS[elem]?.label || elem; }

function renderBattleLog() {
  const list = document.getElementById('battle-log-list');
  if (!list) return;
  const entries = BattleLog.entries.slice(-8);
  list.innerHTML = '';
  for (const e of entries) {
    const li = document.createElement('li');
    li.className = `battle-log-entry log-${e.kind}`;
    li.textContent = e.text;
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
  const cpuName = document.getElementById('battle-log-cpu');
  if (cpuName) cpuName.textContent = `CPU：${getCpuDifficulty().label}`;
}
BattleLog.subscribe(renderBattleLog);

// ── "CPU考え中…" indicator (Batch 3, item 17) ───────────────────────────
// Shown from the moment TURN END is pressed (phase 'cpu') until the CPU
// turn finishes, so the board never looks frozen.
function updateCpuThinking() {
  const thinking = (GameState.phase === 'cpu' || GameState.turn === 'cpu')
    && !GameState.isGameOver();
  const el = document.getElementById('cpu-thinking');
  if (el) el.style.display = thinking ? '' : 'none';
  const logThinking = document.getElementById('battle-log-thinking');
  if (logThinking) logThinking.style.display = thinking ? '' : 'none';
}

// ── CLASH banner (Batch 3, item F) ────────────────────────────────────────
// A one-shot flash banner on the VFX layer when a battle ends in a draw.
// Keyed on the roll values so re-renders don't re-fire it.
let clashBannerKey = null;
function showClashBanner() {
  const rolls = GameState.battleRolls;
  const key = rolls ? `${rolls.player}-${rolls.cpu}` : '';
  if (!key || clashBannerKey === key) return;
  clashBannerKey = key;
  const host = document.getElementById('vfx-banner-host');
  if (!host) return;
  const b = document.createElement('div');
  b.className = 'vfx-clash-banner';
  b.textContent = 'CLASH！';
  host.appendChild(b);
  setTimeout(() => b.remove(), 1800);
}

// ── Battle detail for the result display (Batch 2, items 6 & 7) ─────
// Rebuilt from the current GameState only (read-only): the winner's card
// is still in the battle zone, the loser's card is the last card in its
// discard pile. Works for player- and CPU-initiated battles alike.
function buildBattleDetailFromState() {
  const rolls = GameState.battleRolls;
  const outcome = GameState.pendingBattleResult;
  if (!rolls || !outcome) return null;
  let pCard = GameState.player.battle;
  let cCard = GameState.cpu.battle;
  if (outcome === 'player') {
    cCard = GameState.cpu.discard[GameState.cpu.discard.length - 1];
  } else if (outcome === 'cpu') {
    pCard = GameState.player.discard[GameState.player.discard.length - 1];
  } else { // draw: both battle cards went to discard
    pCard = GameState.player.discard[GameState.player.discard.length - 1];
    cCard = GameState.cpu.discard[GameState.cpu.discard.length - 1];
  }
  if (!pCard || !cCard) return null;
  const affinity = getBattleAffinityPreview(pCard, cCard);
  const loserCard = outcome === 'player' ? cCard : outcome === 'cpu' ? pCard : null;
  // Must match the actual release in resolveBattle (game/battle.js):
  // light/dark losers release 2; lv2 losers release 1, same as lv1.
  const release = outcome === 'draw' ? 0
    : (loserCard.element === 'light' || loserCard.element === 'dark') ? 2 : 1;
  return {
    pElem: pCard.element, cElem: cCard.element,
    pMax: affinity.player?.max ?? 100, cMax: affinity.cpu?.max ?? 100,
    pRoll: rolls.player, cRoll: rolls.cpu,
    outcome, release,
    pCastleAfter: GameState.player.castle.length,
    cCastleAfter: GameState.cpu.castle.length,
  };
}

function battleDetailLines(detail) {
  if (!detail) return { calc: '', release: '' };
  const pLabel = ELEMENTS[detail.pElem]?.label || detail.pElem;
  const cLabel = ELEMENTS[detail.cElem]?.label || detail.cElem;
  const calc = `${pLabel} ${detail.pRoll}（1〜${detail.pMax}） vs ${cLabel} ${detail.cRoll}（1〜${detail.cMax}）`;
  let release = '';
  if (detail.outcome === 'player') {
    release = `勝利！CASTLEから${detail.release}枚手札へ！あと${detail.pCastleAfter}枚で勝利`;
  } else if (detail.outcome === 'cpu') {
    release = `敗北…CPUのCASTLEから${detail.release}枚手札へ。CPUあと${detail.cCastleAfter}枚で勝利`;
  } else {
    release = '同値！両方のBATTLEカードが捨て札へ・リリースなし';
  }
  return { calc, release };
}

// ── Guide hints (Batch 2, item 5) ───────────────────────────────────
// One contextual hint toast at the start of each player turn, only when
// guide mode is ON. Keyed on the turn state so it fires once per state
// change instead of on every render.
let lastGuideKey = '';
let guideSetupShown = false; // reset every game (see startGame)

function anyMagiaAvailable() {
  if (GameState.magiaUsedThisTurn !== null) return null;
  const faceUp = GameState.player.wall.filter(c => c && c.faceUp);
  if (faceUp.length < 2) return null;
  // checkMagia needs the exact combo set; try every subset (max 26).
  const n = faceUp.length;
  for (let size = 2; size <= n; size++) {
    const idx = Array.from({ length: size }, (_, i) => i);
    while (true) {
      const def = checkMagia(idx.map(i => faceUp[i]));
      if (def && canAffordMagia(def) && !isMagiaBlocked(def)) return def;
      let k = size - 1;
      while (k >= 0 && idx[k] === n - size + k) k--;
      if (k < 0) break;
      idx[k]++;
      for (let j = k + 1; j < size; j++) idx[j] = idx[j - 1] + 1;
    }
  }
  return null;
}

function updateGuideHint() {
  if (guideMode !== 'on') return;
  if (GameState.turn !== 'player') return;
  if (GameState.pendingBattleResult) return;
  const faceUpWall = GameState.player.wall.filter(c => c && c.faceUp);
  const magia = GameState.phase === 'action' ? anyMagiaAvailable() : null;
  const key = [
    GameState.phase,
    GameState.actionUsed ? 'used' : 'ready',
    faceUpWall.length,
    magia ? magia.id : '',
    GameState.player.battle ? 'b' : '-',
    GameState.cpu.battle ? 'c' : '-',
  ].join('|');
  if (key === lastGuideKey) return;
  lastGuideKey = key;
  let msg = null;
  if (GameState.phase === 'fillBattle') {
    msg = 'BATTLE が空です。WALL のカードをタップして BATTLE へ置こう';
  } else if (GameState.phase !== 'action') {
    msg = null;
  } else if (!guideSetupShown) {
    guideSetupShown = true;
    msg = 'あなたが先行です。最初に 1 枚引いた状態から始まります。まず WALL のカードを 1 枚表にしよう';
  } else if (GameState.actionUsed) {
    msg = 'アクション済み。TURN END でターンを終えよう';
  } else if (magia) {
    msg = 'CASTLE MAGIA が使える！表の WALL カードをタップして役を選ぼう';
  } else if (faceUpWall.length === 0) {
    msg = 'まず WALL のカードを 1 枚タップして表にしよう';
  } else if (GameState.player.battle && GameState.cpu.battle) {
    msg = 'GO TO BATTLE で勝負！有利な属性は 1〜200 の乱数になるよ';
  } else {
    msg = 'WALL を表にする・手札を WALL に出す・バトル宣言 — 1ターンに1つだけ';
  }
  if (msg) showToast(msg, 6000); // guide hints are long sentences: give time to read
}

// ── Center button ─────────────────────────────────────────────────
function updateCenterBtn() {
  const btn    = document.getElementById('center-btn');
  const endBtn = document.getElementById('turn-end-btn');
  const badge  = document.getElementById('player-turn-badge');
  const winner = GameState.isGameOver();

  updateActionIndicator();

  // デフォルト: TURN END・altボタンを非表示
  const altBtn = document.getElementById('center-btn-alt');
  endBtn.style.display = 'none';
  endBtn.onclick = null;
  endBtn.textContent = 'TURN END'; // コスト選択モードで「キャンセル」に変えた場合の復帰
  endBtn.className = 'center-btn btn-end';
  altBtn.style.display = 'none';
  altBtn.onclick = null;

  // 1. ゲームオーバー
  if (winner) {
    // Victory burst: once per game, player win only (never on defeat).
    // Visual only — does not block input or the result-screen transition.
    if (winner === 'player' && !victoryBurstShown) {
      victoryBurstShown = true;
      playVictoryBurst();
    }
    btn.textContent = winner === 'player' ? 'You Win!' : 'You Lose!';
    btn.className = 'center-btn ' + (winner === 'player' ? 'btn-win' : 'btn-lose');
    btn.onclick = () => winner === 'player' ? showWin() : showLose();
    return;
  }

  // 2. バトル結果表示中（タップするまで表示）
  // 計算過程と release（CASTLE→手札）の内訳も一緒に表示する（Batch 2: 6・7）。
  // CPU発動バトルの結果もここで表示する: CPUターン中（turn==='cpu'）でも
  // pendingBattleResult が立っている間は結果を優先する。CPUバトルは
  // turn.js 側の 1.5s タイマーで自動的にクリアされるため、表示が残り続ける
  // ことはない（Batch 3, item F の CLASH 表示もここが入口）。
  if (GameState.pendingBattleResult) {
    const r = GameState.pendingBattleResult;
    const detail = buildBattleDetailFromState();
    const lines = battleDetailLines(detail);
    if (r === 'draw') {
      // CLASH: same roll — special display (Batch 3, item F).
      showClashBanner();
      btn.innerHTML = `<span class="btn-main-text">CLASH！ ▶</span>` +
        (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : '') +
        (lines.release ? `<span class="btn-sub">${lines.release}</span>` : '');
      btn.className = 'center-btn btn-clash';
    } else if (r === 'player') {
      btn.innerHTML = `<span class="btn-main-text">You Win!  ▶</span>` +
        (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : '') +
        (lines.release ? `<span class="btn-sub">${lines.release}</span>` : '');
      btn.className = 'center-btn btn-win';
    } else {
      btn.innerHTML = `<span class="btn-main-text">You Lose!  ▶</span>` +
        (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : '') +
        (lines.release ? `<span class="btn-sub">${lines.release}</span>` : '');
      btn.className = 'center-btn btn-lose';
    }
    // No auto-advance: the result stays until the player taps the button.
    // (CPUバトルの場合は turn.js のタイマーが 1.5s 後にクリアする。)
    const advance = () => {
      if (!GameState.pendingBattleResult) return; // already cleared elsewhere
      GameState.pendingBattleResult = null;
      GameState.battleRolls = null;
      clashBannerKey = null;
      renderBoard();
    };
    btn.onclick = advance;
    return;
  }

  // 3. CPUターン（TURN END 直後の受け渡し中 phase==='cpu' を含む。
  // phase が 'cpu' の間はボタン類を無効化し、TURN END の連打で
  // CPU ターンが二重に走るのを防ぐ）
  if (GameState.turn === 'cpu' || GameState.phase === 'cpu') {
    btn.textContent = 'WAITING...';
    btn.className = 'center-btn btn-waiting';
    btn.onclick = null;
    if (badge) badge.style.display = 'none';
    const cpuBadge = document.getElementById('cpu-turn-badge');
    if (cpuBadge) cpuBadge.style.display = '';
    return;
  }
  if (badge) badge.style.display = '';
  const cpuBadge = document.getElementById('cpu-turn-badge');
  if (cpuBadge) cpuBadge.style.display = 'none';

  // 3.5 ターン開始時の battle 強制補填フェーズ (Phase 7-B-2)
  // 「Choose the battle card」プロンプト。wall タップで補填、その後 draw + action phase へ。
  if (GameState.phase === 'fillBattle') {
    btn.innerHTML = `<span class="btn-main-text">Choose the battle card</span><span class="btn-sub">wall のカードをタップして battle へ配置</span>`;
    btn.className = 'center-btn btn-prompt';
    btn.onclick = null;
    return;
  }

  // 4a'. コスト選択モード中（TURN END 非表示 → キャンセルボタンに転用）
  if (magiaCostMode !== null) {
    const def = magiaCostMode.def;
    const need = def.handCost;
    const remaining = need - magiaCostSelected.size;
    const ready = remaining === 0;
    btn.innerHTML = `<span class="btn-main-text">消費カードを ${need} 枚選んでください（あと ${remaining} 枚）</span><span class="btn-sub">${def.name}（${def.effectName}）— 手札をタップして選択</span>`;
    btn.className = 'center-btn btn-prompt' + (ready ? ' btn-magia-cost-ready' : '');
    btn.onclick = () => {
      if (ready) confirmMagiaCost();
      else { shakeButton(btn); showToast('消費カードを選んでください'); }
    };
    // 確定ボタン：N 枚ちょうど選んだときだけ有効
    altBtn.style.display = '';
    altBtn.innerHTML = `<span class="btn-main-text">このカードで支払う</span>`;
    altBtn.className = 'center-btn center-btn-compact' + (ready ? ' btn-magia' : ' btn-waiting');
    altBtn.onclick = ready
      ? () => confirmMagiaCost()
      : () => { shakeButton(altBtn); showToast('消費カードを選んでください'); };
    // キャンセル：マギア不発・コスト不払いでアクションフェーズに戻る
    endBtn.style.display = '';
    endBtn.textContent = 'キャンセル';
    endBtn.className = 'center-btn btn-end';
    endBtn.onclick = cancelMagiaCostMode;
    return;
  }

  // 4a. ターゲット選択モード中（TURN END 非表示）
  if (magiaTargetMode !== null) {
    btn.innerHTML = `<span class="btn-main-text">${magiaTargetMode.def.btnLabel}</span><span class="btn-sub">敵カードをクリックして選択 — ボタンでキャンセル</span>`;
    btn.className = 'center-btn btn-magia btn-magia-targeting';
    btn.onclick = () => { magiaTargetMode = null; renderBoard(); };
    return;
  }

  // 4b. CASTLE MAGIA（役が成立している場合）— TURN END も同列表示
  if (magiaSelected.size > 0 && GameState.magiaUsedThisTurn === null) {
    const options = getMagiaOptionsFromSelected();
    if (options.length > 0) {
      const dual = options.length >= 2;

      // 1つ目のボタン
      setupMagiaBtn(btn, options[0], dual);

      // 2つ目のボタン（dual roleの場合）
      if (dual) {
        altBtn.style.display = '';
        setupMagiaBtn(altBtn, options[1], true);
      }

      endBtn.style.display = '';
      endBtn.onclick = endPlayerTurn;
      return;
    }
    // 役は成立しないが無効理由がある場合（例: 5カード光/闇）
    const hint = getMagiaInvalidHint();
    if (hint) {
      btn.innerHTML = hint;
      btn.className = 'center-btn btn-waiting';
      btn.onclick = null;
      endBtn.style.display = '';
      endBtn.onclick = endPlayerTurn;
      return;
    }
  }

  // 5. アクション使用済み後、battle が空なら必須補充（TURN END 非表示）
  if (GameState.actionUsed && !GameState.player.battle) {
    btn.textContent = 'Put a card into Battle';
    btn.className = 'center-btn btn-waiting';
    btn.onclick = () => {
      shakeButton(btn);
      showToast('BATTLE カードを WALL から選んでください');
    };
    return;
  }

  // 6. GO TO BATTLE（アクション未使用かつ両者 battle 有）/ 待機
  const canBattle = !!GameState.player.battle && !!GameState.cpu.battle && !GameState.actionUsed;
  btn.textContent = 'GO TO BATTLE';
  btn.className = canBattle ? 'center-btn btn-battle' : 'center-btn btn-waiting';
  if (canBattle) {
    btn.onclick = () => {
      const pElem = GameState.player.battle?.element;
      const cElem = GameState.cpu.battle?.element;
      const res = resolveBattle();
      if (res) {
        const outcomeText = res.outcome === 'player' ? 'あなたの勝利'
          : res.outcome === 'cpu' ? 'CPUの勝利' : '引き分け（CLASH）';
        BattleLog.add(
          `バトル宣言！ ${logElemLabel(pElem)} ${res.playerRoll} vs ${logElemLabel(cElem)} ${res.cpuRoll} — ${outcomeText}`,
          'battle'
        );
      }
      GameState.actionUsed = true;
      renderBoard();
    };
  } else {
    // Disabled, but still tappable: explain *why* instead of staying silent.
    const reason = GameState.actionUsed
      ? actionUsedReason()
      : !GameState.player.battle
        ? 'BATTLE カードがありません。WALL から選んでください'
        : '相手の BATTLE カードがありません';
    btn.onclick = () => {
      shakeButton(btn);
      showToast(reason);
    };
  }

  // TURN END を常に表示（プレイヤーターン通常状態）
  endBtn.style.display = '';
  endBtn.onclick = endPlayerTurn;
}

// ── Overlay helpers ───────────────────────────────────────────────
function clearOverlays() {
  document.querySelectorAll('.action-overlay').forEach(o => o.remove());
  document.querySelectorAll('.slot-selecting').forEach(s => s.classList.remove('slot-selecting'));
}

// 3-1 overlay: Face UP / Cancel — generic, takes an onConfirm callback
function showFaceUpOverlay(containerEl, onConfirm) {
  clearOverlays();
  containerEl.classList.add('slot-selecting');

  const overlay = document.createElement('div');
  overlay.className = 'action-overlay';

  const faceUpBtn = document.createElement('button');
  faceUpBtn.className = 'overlay-btn overlay-confirm';
  faceUpBtn.textContent = 'Face UP';
  faceUpBtn.onclick = e => {
    e.stopPropagation();
    onConfirm();
    renderBoard();
  };

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'overlay-btn overlay-cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.onclick = e => {
    e.stopPropagation();
    clearOverlays();
  };

  overlay.append(faceUpBtn, cancelBtn);
  containerEl.appendChild(overlay);
}

// 3-3 overlay: 表で配置 / 裏で配置 when dropping on an occupied slot
function showFaceChoiceOverlay(handIndex, wallIndex, slotEl) {
  clearOverlays();
  slotEl.classList.add('slot-selecting');

  const destroyed = GameState.player.wall[wallIndex];
  const releaseCount = destroyed
    ? (destroyed.element === 'light' || destroyed.element === 'dark') ? 2 : 1
    : 0;

  const overlay = document.createElement('div');
  overlay.className = 'action-overlay action-overlay-choice';

  const faceUpBtn = document.createElement('button');
  faceUpBtn.className = 'overlay-btn overlay-confirm';
  const hint = releaseCount > 0 ? `<span class="overlay-hint">CPU -${releaseCount} castle</span>` : '';
  faceUpBtn.innerHTML = `表で配置${hint}`;
  faceUpBtn.onclick = e => {
    e.stopPropagation();
    const card = GameState.player.hand[handIndex];
    const res = action33(handIndex, wallIndex, true);
    if (res.success && card) {
      let line = `手札の${logElemLabel(card.element)}をWALLに表で配置した`;
      if (res.releaseCount > 0) line += `（CPUのCASTLEから${res.releaseCount}枚手札へ）`;
      BattleLog.add(line, 'player');
    }
    renderBoard();
  };

  const faceDownBtn = document.createElement('button');
  faceDownBtn.className = 'overlay-btn overlay-neutral';
  faceDownBtn.textContent = '裏で配置';
  faceDownBtn.onclick = e => {
    e.stopPropagation();
    const card = GameState.player.hand[handIndex];
    const res = action33(handIndex, wallIndex, false);
    if (res.success && card) {
      BattleLog.add(`手札の${logElemLabel(card.element)}をWALLに裏で配置した`, 'player');
    }
    renderBoard();
  };

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'overlay-btn overlay-cancel';
  cancelBtn.textContent = '✕';
  cancelBtn.onclick = e => {
    e.stopPropagation();
    clearOverlays();
  };

  overlay.append(faceUpBtn, faceDownBtn, cancelBtn);
  slotEl.appendChild(overlay);
}

// ── Player interactions (event delegation, attached ONCE per game) ─
function initPlayerInteractions() {
  const wallZone    = document.getElementById('player-wall');
  const handZone    = document.getElementById('player-hand');
  const battleEl    = document.getElementById('player-battle');
  // .battle-area wraps the label + battle zone inside player panel
  const battleArea  = document.querySelector('.player-panel .battle-area');

  // ── dragstart ──
  function onDragStart(source, e) {
    // コスト選択モード中はドラッグ操作をブロック
    if (magiaCostMode !== null) return;
    const card = e.target.closest('.card[data-source]');
    if (!card) return;
    dragState = { source: card.dataset.source, index: parseInt(card.dataset.index ?? '0') };
    e.dataTransfer.effectAllowed = 'move';
    requestAnimationFrame(() => card.classList.add('dragging'));
  }
  function onDragEnd() {
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    dragState = null;
  }

  handZone.addEventListener('dragstart', e => onDragStart('hand', e));
  handZone.addEventListener('dragend', onDragEnd);
  wallZone.addEventListener('dragstart', e => onDragStart('wall', e));
  wallZone.addEventListener('dragend', onDragEnd);
  battleEl.addEventListener('dragstart', e => {
    if (!e.target.closest('.card')) return;
    dragState = { source: 'battle', index: 0 };
    e.dataTransfer.effectAllowed = 'move';
  });
  battleEl.addEventListener('dragend', onDragEnd);

  // ── Wall slot drop target ──
  wallZone.addEventListener('dragover', e => {
    if (!dragState) return;
    const slot = e.target.closest('.wall-slot');
    if (slot) { e.preventDefault(); slot.classList.add('drag-over'); }
  });
  wallZone.addEventListener('dragleave', e => {
    const slot = e.target.closest('.wall-slot');
    if (slot) slot.classList.remove('drag-over');
  });
  wallZone.addEventListener('drop', e => {
    e.preventDefault();
    const slot = e.target.closest('.wall-slot');
    if (!slot || !dragState) return;
    slot.classList.remove('drag-over');
    const wallIdx = parseInt(slot.dataset.slotIndex);
    handleWallDrop(dragState, wallIdx, slot);
    dragState = null;
  });

  // ── Battle area drop target (wall → battle: 3-2 or mandatory fill) ──
  if (battleArea) {
    battleArea.addEventListener('dragover', e => {
      if (dragState?.source === 'wall' &&
          (canAct() || canFillBattle() || GameState.phase === 'fillBattle')) {
        e.preventDefault();
        battleArea.classList.add('drag-over');
      }
    });
    battleArea.addEventListener('dragleave', e => {
      if (!battleArea.contains(e.relatedTarget)) {
        battleArea.classList.remove('drag-over');
      }
    });
    battleArea.addEventListener('drop', e => {
      e.preventDefault();
      battleArea.classList.remove('drag-over');
      if (dragState?.source === 'wall') {
        if (GameState.phase === 'fillBattle') {
          // Turn-start manual battle fill via drag (Phase 7-B-2)
          completeBattleFill(dragState.index);
        } else if (canAct()) {
          const wCard = GameState.player.wall[dragState.index];
          action32(dragState.index);
          if (wCard) BattleLog.add(`BATTLEとWALLの${logElemLabel(wCard.element)}を入れ替えた`, 'player');
          renderBoard();
        } else if (canFillBattle()) {
          // 必須補充（アクション消費なし） — mid-turn legacy path
          const p = GameState.player;
          const wallCard = p.wall[dragState.index];
          if (wallCard) {
            p.battle = wallCard;
            p.wall[dragState.index] = null;
            renderBoard();
          }
        }
      }
      dragState = null;
    });
  }

  // ── Hand drop target (reorder hand) ──
  handZone.addEventListener('dragover', e => {
    if (dragState?.source === 'hand') {
      e.preventDefault();
      const target = e.target.closest('.card');
      if (target) target.classList.add('drag-over');
    }
  });
  handZone.addEventListener('dragleave', e => {
    const target = e.target.closest('.card');
    if (target) target.classList.remove('drag-over');
  });
  handZone.addEventListener('drop', e => {
    e.preventDefault();
    if (dragState?.source !== 'hand') return;
    const target = e.target.closest('.card');
    if (target) {
      const toIdx = parseInt(target.dataset.index ?? '0');
      reorderHand(dragState.index, toIdx);
      renderBoard();
    }
    dragState = null;
  });

  // ── Wall card click ─────────────────────────────────────────────
  //   • When selectionState is set → wall slot acts as a drop target
  //     (mirrors the existing handleWallDrop drag flow).
  //   • Otherwise → existing behavior: MAGIA toggle / 3-1 Face Up overlay.
  wallZone.addEventListener('click', e => {
    if (e.target.closest('.action-overlay')) return;
    const slot = e.target.closest('.wall-slot');
    if (!slot) return;
    const i = parseInt(slot.dataset.slotIndex);
    const card = GameState.player.wall[i];

    // ── fillBattle phase: tap a wall card to fill battle (rule 1, manual) ─
    if (GameState.phase === 'fillBattle') {
      if (card) {
        clearSelection();
        completeBattleFill(i);
      }
      return;
    }

    // コスト選択モード中は壁タップをブロック
    if (magiaCostMode !== null) { showToast('消費カードを選んでください'); return; }

    // Active selection → resolve as drop target
    if (selectionState) {
      const src = selectionState;
      // Same wall slot → deselect
      if (src.source === 'wall' && src.index === i) { clearSelection(); return; }
      if (src.source === 'hand') {
        if (!canAct()) { clearSelection(); showToast(actionUsedReason()); return; }
        clearSelection();
        showFaceChoiceOverlay(src.index, i, slot); // 3-3
        return;
      }
      if (src.source === 'battle') {
        if (!canAct()) { clearSelection(); showToast(actionUsedReason()); return; }
        const wCard = GameState.player.wall[i];
        action32(i); // 3-2 (battle ↔ wall)
        if (wCard) BattleLog.add(`BATTLEとWALLの${logElemLabel(wCard.element)}を入れ替えた`, 'player');
        clearSelection();
        renderBoard();
        return;
      }
      // src.source === 'wall' (different idx): wall ↔ wall reorder is not
      // exposed via tap in Phase 7-B (face-up wall tap is reserved for MAGIA).
      // Fall through to normal behavior after dropping the stale selection.
      clearSelection();
    }

    if (!card) {
      // Empty slot: nothing to flip, but explain the dimmed state when the
      // action for this turn is already spent.
      if (GameState.turn === 'player' && GameState.phase === 'action' && GameState.actionUsed) {
        showToast(actionUsedReason());
      }
      return;
    }
    if (card.faceUp) {
      if (!canSelectMagia()) return;
      magiaSelected.has(i) ? magiaSelected.delete(i) : magiaSelected.add(i);
      renderBoard();
    } else {
      if (!canAct()) { showToast(actionUsedReason()); return; }
      showFaceUpOverlay(slot, () => {
        const c = GameState.player.wall[i];
        if (action31(i) && c) BattleLog.add(`WALLの${logElemLabel(c.element)}を表にした`, 'player');
      });
    }
  });

  // ── Battle card click ───────────────────────────────────────────
  //   • selectionState=wall  → 3-2 (or mandatory battle fill if empty)
  //   • selectionState=battle → deselect (tap same)
  //   • No selection, face-down battle → 3-1 Face Up overlay
  //   • No selection, face-up   battle → start move selection (for 3-2)
  battleEl.addEventListener('click', e => {
    if (e.target.closest('.action-overlay')) return;

    // コスト選択モード中はバトルタップをブロック
    if (magiaCostMode !== null) { showToast('消費カードを選んでください'); return; }

    // Active selection → resolve as drop target
    if (selectionState) {
      const src = selectionState;
      if (src.source === 'battle') { clearSelection(); return; }
      if (src.source === 'wall') {
        if (canAct()) {
          const wCard = GameState.player.wall[src.index];
          action32(src.index);
          if (wCard) BattleLog.add(`BATTLEとWALLの${logElemLabel(wCard.element)}を入れ替えた`, 'player');
          clearSelection();
          renderBoard();
          return;
        } else if (canFillBattle()) {
          const p = GameState.player;
          const wallCard = p.wall[src.index];
          if (wallCard) {
            p.battle = wallCard;
            p.wall[src.index] = null;
            clearSelection();
            renderBoard();
            return;
          }
        }
        if (!canAct() && !canFillBattle()) showToast(actionUsedReason());
        clearSelection();
        return;
      }
      // hand → battle is not a valid game move; just clear and continue
      clearSelection();
    }

    if (!e.target.closest('.card')) return;
    const card = GameState.player.battle;
    if (!card) return;

    if (!card.faceUp) {
      if (!canAct()) { showToast(actionUsedReason()); return; }
      showFaceUpOverlay(battleEl, () => {
        if (action31Battle()) BattleLog.add('BATTLEカードを表にした', 'player');
      });
    } else {
      // Face-up battle: enter move-selection so user can tap a wall slot (3-2)
      // Only meaningful when an action can still be performed.
      if (!canAct()) { showToast(actionUsedReason()); return; }
      setSelection('battle', 0);
    }
  });

  // ── Hand card click (Phase 7-B click-and-swap) ──────────────────
  //   • No selection            → start selection on tapped card
  //   • Selection is hand[same] → deselect
  //   • Selection is hand[diff] → hand ↔ hand reorder
  //   • Selection is wall/battle → switch selection to this hand card
  //     (hand → battle is not a valid game move; we just rebase selection)
  handZone.addEventListener('click', e => {
    if (e.target.closest('.action-overlay')) return;
    // During fillBattle phase, hand interactions are locked
    if (GameState.phase === 'fillBattle') return;

    // コスト選択モード中：手札タップで消費カードの選択をトグルする
    if (magiaCostMode !== null) {
      const costCard = e.target.closest('.card[data-source="hand"]');
      if (!costCard) return; // 空白タップでは何もしない（キャンセルはボタンで）
      const costIdx = parseInt(costCard.dataset.index ?? '0');
      if (magiaCostSelected.has(costIdx)) {
        magiaCostSelected.delete(costIdx);
      } else {
        if (magiaCostSelected.size >= magiaCostMode.def.handCost) {
          showToast(`消費カードは ${magiaCostMode.def.handCost} 枚までです`);
          return;
        }
        magiaCostSelected.add(costIdx);
      }
      renderBoard();
      return;
    }

    const card = e.target.closest('.card[data-source="hand"]');
    if (!card) {
      // Clicked on empty space inside hand zone → cancel everything
      clearOverlays();
      if (selectionState) clearSelection();
      return;
    }
    const idx = parseInt(card.dataset.index ?? '0');

    if (!selectionState) {
      setSelection('hand', idx);
      return;
    }
    if (selectionState.source === 'hand') {
      if (selectionState.index === idx) {
        clearSelection();
      } else {
        const fromIdx = selectionState.index;
        clearSelection();
        reorderHand(fromIdx, idx);
        renderBoard();
      }
      return;
    }
    // Other source selected → switch to this hand card
    setSelection('hand', idx);
  });

  // Close overlays / clear tap-selection when clicking elsewhere
  document.addEventListener('click', e => {
    const insidePlayArea =
      e.target.closest('.wall-slot') ||
      e.target.closest('#player-battle') ||
      e.target.closest('#player-hand') ||
      e.target.closest('.action-overlay');
    if (!insidePlayArea) {
      clearOverlays();
      if (selectionState) clearSelection();
    }
  });

  // ── Card detail view (Batch 2, item 8): long-press a face-up card ──
  // Long-press (500ms, no move) opens the card large so the text band
  // baked into the artwork is readable. The click that follows a
  // long-press is swallowed so it cannot toggle MAGIA or start a move.
  const boardEl = document.getElementById('game-board');
  let lpTimer = null;
  let lpCard = null;
  let lpStart = null;

  function resolveDetailCard(target) {
    const cardEl = target.closest('.card');
    if (!cardEl) return null;
    if (target.closest('#player-hand .card')) {
      const card = GameState.player.hand[parseInt(cardEl.dataset.index ?? '0')];
      return card && card.faceUp ? card : null;
    }
    if (target.closest('#player-wall .card')) {
      const slot = cardEl.closest('.wall-slot');
      const card = GameState.player.wall[parseInt(slot?.dataset.slotIndex ?? '-1')];
      return card && card.faceUp ? card : null;
    }
    if (target.closest('#player-battle .card')) {
      const card = GameState.player.battle;
      return card && card.faceUp ? card : null;
    }
    if (target.closest('#cpu-battle .card')) {
      const card = GameState.cpu.battle;
      return card && card.faceUp ? card : null;
    }
    if (target.closest('#cpu-wall .card')) {
      const slot = cardEl.closest('.wall-slot');
      const card = GameState.cpu.wall[parseInt(slot?.dataset.slotIndex ?? '-1')];
      return card && card.faceUp ? card : null;
    }
    return null;
  }

  function cancelLongPress() {
    if (lpTimer) clearTimeout(lpTimer);
    lpTimer = null;
    lpCard = null;
    lpStart = null;
  }

  boardEl.addEventListener('pointerdown', e => {
    if (e.target.closest('.action-overlay')) return;
    const card = resolveDetailCard(e.target);
    if (!card) return;
    lpCard = card;
    lpStart = { x: e.clientX, y: e.clientY };
    clearTimeout(lpTimer);
    lpTimer = setTimeout(() => {
      openCardDetail(lpCard.image, lpCard.element);
      const swallow = ev => {
        ev.stopPropagation();
        ev.preventDefault();
        document.removeEventListener('click', swallow, true);
      };
      document.addEventListener('click', swallow, true);
      setTimeout(() => document.removeEventListener('click', swallow, true), 900);
      cancelLongPress();
    }, 500);
  });
  boardEl.addEventListener('pointermove', e => {
    if (!lpStart) return;
    const dx = e.clientX - lpStart.x;
    const dy = e.clientY - lpStart.y;
    if (dx * dx + dy * dy > 144) cancelLongPress(); // moved > 12px: it's a drag
  });
  boardEl.addEventListener('pointerup', cancelLongPress);
  boardEl.addEventListener('pointercancel', cancelLongPress);
  boardEl.addEventListener('dragstart', cancelLongPress);
  boardEl.addEventListener('contextmenu', e => {
    if (e.target.closest('.card')) e.preventDefault();
  });

  // Desktop 3D card hover tilt (purely visual, fine-pointer only)
  initCardHoverTilt(document.getElementById('game-board'));
}

function handleWallDrop(drag, wallIdx, slotEl) {
  if (drag.source === 'hand') {
    if (!canAct()) { showToast(actionUsedReason()); return; }
    // 空きスロットでも表/裏を選べる（どちらも release なし）
    showFaceChoiceOverlay(drag.index, wallIdx, slotEl);
  } else if (drag.source === 'wall') {
    // Always: reorder wall
    reorderWall(drag.index, wallIdx);
    renderBoard();
  } else if (drag.source === 'battle') {
    if (!canAct()) { showToast(actionUsedReason()); return; }
    const wCard = GameState.player.wall[wallIdx];
    action32(wallIdx);
    if (wCard) BattleLog.add(`BATTLEとWALLの${logElemLabel(wCard.element)}を入れ替えた`, 'player');
    renderBoard();
  }
}

// ── Win / Lose / Reward / History screens ─────────────────────────
function showWin() {
  resetBoardTracker();
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;
  const score = GameState.cpu.castle.length;
  SessionState.addWinScore(score);
  document.getElementById('win-score').textContent = score;
  document.getElementById('win-total').textContent = SessionState.totalScore;
  // Hidden boss defeated: show the BEAST SLAYER title and record the
  // defeat (localStorage). The normal reward flow is unchanged; the
  // title is the prize for now, and can be expanded later.
  const beastTitle = document.getElementById('beast-slayer-title');
  if (beastTitle) {
    const isBeastWin = !!GameState.bossMode;
    beastTitle.hidden = !isBeastWin;
    if (isBeastWin) { try { localStorage.setItem(BEAST_DEFEATED_KEY, '1'); } catch (e) {} }
  }
  showScreen('screen-win');
}

function showLose() {
  resetBoardTracker();
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;
  document.getElementById('lose-total').textContent = SessionState.totalScore;
  showScreen('screen-lose');
}

function showReward() {
  SessionState.pickNextLv2();
  const container = document.getElementById('reward-cards');
  container.innerHTML = '';

  const rewards = [];

  if (!SessionState.isLv2AllUnlocked()) {
    const lv2 = SessionState.pendingLv2;
    const elemLabels = { fire: '火', water: '水', plant: '草' };
    rewards.push({
      title: 'Get ★★ Card',
      sub: `${elemLabels[lv2.element]}★★ を解放`,
      badge: 'RARE ★★',
      element: lv2.element,
      imgSrc: lv2.image,
      onClick: () => { SessionState.applyRewardLv2(); goToDeckBuilder(); },
    });
  }

  if (SessionState.lightMax < 10) {
    rewards.push({
      title: 'Light +1',
      sub: `光の上限: ${SessionState.lightMax} → ${SessionState.lightMax + 1}`,
      badge: 'LIGHT BLESSING',
      element: 'light',
      imgSrc: 'cards/light-02.png',
      onClick: () => { SessionState.applyRewardLight(); goToDeckBuilder(); },
    });
  }

  if (SessionState.darkMax < 10) {
    rewards.push({
      title: 'Dark +1',
      sub: `闇の上限: ${SessionState.darkMax} → ${SessionState.darkMax + 1}`,
      badge: 'DARK BLESSING',
      element: 'dark',
      imgSrc: 'cards/dark-01.png',
      onClick: () => { SessionState.applyRewardDark(); goToDeckBuilder(); },
    });
  }

  for (const r of rewards) {
    const card = document.createElement('div');
    card.className = 'reward-card';
    if (r.element) card.dataset.elem = r.element;

    const topMeta = document.createElement('div');
    topMeta.className = 'reward-card-meta';
    if (r.element) {
      const emb = document.createElement('img');
      emb.src = getElementEmblemPath(r.element);
      emb.alt = r.element;
      emb.className = 'reward-emblem';
      emb.draggable = false;
      topMeta.appendChild(emb);
    }
    if (r.badge) {
      const badgeEl = document.createElement('span');
      badgeEl.className = 'reward-badge';
      badgeEl.textContent = r.badge;
      topMeta.appendChild(badgeEl);
    }
    card.appendChild(topMeta);

    const titleEl = document.createElement('div');
    titleEl.className = 'reward-card-title';
    titleEl.textContent = r.title;
    card.appendChild(titleEl);

    if (r.imgSrc) {
      const imgFrame = document.createElement('div');
      imgFrame.className = 'reward-card-img-wrap';
      const img = document.createElement('img');
      img.src = r.imgSrc;
      img.className = 'reward-card-img';
      img.draggable = false;
      imgFrame.appendChild(img);
      card.appendChild(imgFrame);
    } else if (r.icon) {
      const icon = document.createElement('div');
      icon.className = 'reward-card-icon';
      icon.textContent = r.icon;
      card.appendChild(icon);
    }

    const sub = document.createElement('div');
    sub.className = 'reward-card-sub';
    sub.textContent = r.sub;
    card.appendChild(sub);

    const cta = document.createElement('div');
    cta.className = 'reward-card-cta';
    cta.textContent = 'SELECT';
    card.appendChild(cta);

    card.addEventListener('click', r.onClick);
    container.appendChild(card);
  }

  showScreen('screen-reward');
}

function showHistory() {
  document.getElementById('history-total').textContent = SessionState.totalScore;
  const grid = document.getElementById('history-grid');
  grid.innerHTML = '';
  if (SessionState.roundScores.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'まだ勝利の記録がありません — 新たな挑戦を始めましょう';
    grid.appendChild(empty);
  } else {
    for (let i = 0; i < SessionState.roundScores.length; i++) {
      const { round, score } = SessionState.roundScores[i];
      const cell = document.createElement('div');
      cell.className = 'history-cell';
      cell.innerHTML =
        `<span class="history-round">ROUND ${round}</span>` +
        `<span class="history-divider"></span>` +
        `<span class="history-score">+${score}</span>` +
        `<span class="history-unit">PTS</span>`;
      grid.appendChild(cell);
    }
  }
  showScreen('screen-history');
}

// ── Static screen button listeners (set up once) ──────────────────
document.getElementById('win-next-btn').addEventListener('click', () => {
  SessionState.isAllRewardsMaxed() ? goToDeckBuilder() : showReward();
});
document.getElementById('win-exit-btn').addEventListener('click', showHistory);
document.getElementById('lose-exit-btn').addEventListener('click', showHistory);
document.getElementById('history-share-btn').addEventListener('click', () => {
  const text =
    `【Web Castle World】Web版を遊びました！\n最終得点：${SessionState.totalScore}\nあなたもやってみよう！#webcastleworld\n\n↓ ここからプレイ\nhttps://game.webcastleworld.com`;
  window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
});
document.getElementById('history-exit-btn').addEventListener('click', () => {
  SessionState.reset();
  showScreen('screen-title');
});

// ── How to Play + guide mode (Batch 2, item 5) ────────────────────
document.getElementById('howto-btn').addEventListener('click', () => showHowto('title'));
document.getElementById('howto-close-btn').addEventListener('click', closeHowto);
document.getElementById('guide-toggle-btn').addEventListener('click', () => {
  setGuideMode(guideMode === 'on' ? 'off' : 'on');
  showToast(guideMode === 'on' ? 'ガイドモード：ON — 各ターンのはじめにヒントが出ます' : 'ガイドモード：OFF');
});
document.getElementById('game-howto-btn').addEventListener('click', () => showHowto('game'));
syncGuideToggleBtn();

// ── Battle log panel toggle (Batch 3, item 17) ───────────────────────
document.getElementById('battle-log-btn')?.addEventListener('click', () => {
  const panel = document.getElementById('battle-log-panel');
  if (!panel) return;
  panel.classList.toggle('is-open');
  if (panel.classList.contains('is-open')) renderBattleLog();
});
document.getElementById('battle-log-close-btn')?.addEventListener('click', () => {
  document.getElementById('battle-log-panel')?.classList.remove('is-open');
});

// ── Fullscreen toggle (Phase 7-D, touch-landscape only via CSS) ───
const fullscreenBtn = document.getElementById('fullscreen-btn');
if (fullscreenBtn) {
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const enter = () => {
    const el = document.documentElement;
    if (el.requestFullscreen) return el.requestFullscreen();
    if (el.webkitRequestFullscreen) return el.webkitRequestFullscreen();
  };
  const exit = () => {
    if (document.exitFullscreen) return document.exitFullscreen();
    if (document.webkitExitFullscreen) return document.webkitExitFullscreen();
  };
  fullscreenBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try { isFs() ? await exit() : await enter(); }
    catch (err) { console.warn('Fullscreen API failed:', err); }
  });
  const syncFlag = () => document.body.classList.toggle('is-fullscreen', isFs());
  document.addEventListener('fullscreenchange', syncFlag);
  document.addEventListener('webkitfullscreenchange', syncFlag);
}

// ── Main render ───────────────────────────────────────────────────
export function renderBoard() {
  // Capture pre-render DOM rects for VFX flight/flip/clash origin coordinates
  const preVfxDom = capturePreRender();

  // ── Mid-turn auto-enter fillBattle phase (Phase 7-B-2 extension) ──
  // After a player-initiated battle loss or a 3-2 swap with an empty wall
  // slot, battle becomes empty while phase is still 'action'. Transition to
  // fillBattle phase so tap (not just drag) can complete the refill, with
  // the same prompt + visual hint as the turn-start fill.
  // Guard: don't change phase while a battle result banner is showing.
  if (GameState.turn === 'player' && GameState.phase === 'action'
      && GameState.actionUsed && !GameState.player.battle
      && GameState.player.wall.some(c => c)
      && !GameState.pendingBattleResult) {
    GameState.phase = 'fillBattle';
    clearMagiaSelection();
  }

  // CPUターン中 or MAGIA使用済み → 選択を解除
  if (GameState.turn !== 'player' || GameState.magiaUsedThisTurn !== null) {
    clearMagiaSelection();
    magiaTargetMode = null;
  } else {
    // 裏向きになったスロットを選択から除外
    for (const i of [...magiaSelected]) {
      const card = GameState.player.wall[i];
      if (!card || !card.faceUp) magiaSelected.delete(i);
    }
  }
  // Clear stale tap-selection when out of player action context (Phase 7-B)
  if (GameState.turn !== 'player' || GameState.phase !== 'action') {
    selectionState = null; // highlights will be rebuilt below; nothing to remove
  }
  // Toggle the fill-battle visual hint on body (Phase 7-B-2)
  document.body.classList.toggle('fill-battle-active', GameState.phase === 'fillBattle');
  clearOverlays();
  const p = GameState.player;
  const c = GameState.cpu;

  const boardEl = document.getElementById('game-board');
  if (boardEl) {
    boardEl.dataset.activeTurn = GameState.turn;
    boardEl.classList.toggle('is-targeting', magiaTargetMode !== null);
    boardEl.classList.toggle('boss-mode', !!GameState.bossMode);
  }
  const cpuPanelEl = document.getElementById('cpu-panel');
  const playerPanelEl = document.getElementById('player-panel');
  if (cpuPanelEl) cpuPanelEl.classList.toggle('panel-active-turn', GameState.turn === 'cpu');
  if (playerPanelEl) playerPanelEl.classList.toggle('panel-active-turn', GameState.turn === 'player');

  renderStack(  document.getElementById('cpu-discard'), 'DISCARD', c.discard.length, 'discard');
  renderStack(  document.getElementById('cpu-deck'),    'DECK',    c.deck.length,    'deck');
  renderWall(   document.getElementById('cpu-wall'),    c.wall,    true,  false);
  renderBattle( document.getElementById('cpu-battle'),  c.battle,  c.battle?.faceUp ?? false, false);
  renderCastle( document.getElementById('cpu-castle'),  c.castle,  false, 'cpu');
  renderHand(   document.getElementById('cpu-hand'),    c.hand,    false);

  renderCastle( document.getElementById('player-castle'),  p.castle,  true, 'player');
  renderBattle( document.getElementById('player-battle'),  p.battle,  true, true);
  renderWall(   document.getElementById('player-wall'),    p.wall,    true, true);
  renderHand(   document.getElementById('player-hand'),    p.hand,    true);
  renderStack(  document.getElementById('player-deck'),    'DECK',    p.deck.length,    'deck');
  renderStack(  document.getElementById('player-discard'), 'DISCARD', p.discard.length, 'discard');

  // Battle elemental affinity indicators (only evaluates face-up cards)
  const affinity = getBattleAffinityPreview(p.battle, c.battle);
  renderAffinityBadge(document.getElementById('cpu-affinity'),    affinity.cpu,    affinity.player, 'CPU', 'YOU');
  renderAffinityBadge(document.getElementById('player-affinity'), affinity.player, affinity.cpu,    'YOU', 'CPU');

  // Re-apply tap-selection highlight after DOM rebuild (Phase 7-B)
  if (selectionState) {
    const { source, index } = selectionState;
    let el = null;
    if (source === 'hand') {
      el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${index}"]`);
    } else if (source === 'wall') {
      el = document.querySelector(`#player-wall .wall-slot[data-slot-index="${index}"]`);
    } else if (source === 'battle') {
      el = document.querySelector('#player-battle .card[data-source="battle"]');
    }
    if (el) el.classList.add('tap-selected');
    else selectionState = null; // selected element no longer exists
  }

  // Re-apply MAGIA cost-selection highlight after DOM rebuild.
  // Stale indices (hand shrank since selection) are pruned.
  if (magiaCostMode !== null) {
    for (const idx of [...magiaCostSelected]) {
      if (idx >= GameState.player.hand.length) { magiaCostSelected.delete(idx); continue; }
      const el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${idx}"]`);
      if (el) el.classList.add('magia-cost-selected');
    }
  }

  updateCenterBtn();

  // "CPU考え中…" indicator (Batch 3, item 17).
  updateCpuThinking();

  // Guide hint for the current turn state (Batch 2, item 5).
  updateGuideHint();

  // Emit read-only state-diff UI events for VFX / Sound listeners
  emitPostRenderDiff(GameState, preVfxDom);

  // Update luminous combo-link overlay on selected player wall cards (Phase 4)
  const canShowCombo = GameState.turn === 'player'
    && GameState.phase === 'action'
    && GameState.magiaUsedThisTurn === null
    && magiaSelected.size >= 2;
  const activeMagiaOpts = canShowCombo ? getMagiaOptionsFromSelected() : [];
  const canAffordAny = activeMagiaOpts.some(d => !isMagiaBlocked(d) && canAffordMagia(d));
  updateMagiaSelectionUI({
    selectedIndices: canShowCombo ? [...magiaSelected] : [],
    options: activeMagiaOpts,
    canAffordAny,
    isTargeting: magiaTargetMode !== null,
  });
}
