// Hidden boss "Metamore Beast" checks (Node, no DOM).
// Run from the repo root: node tests/boss-mode.mjs
// Spec (user decisions 2026-12-11):
//   - 4th hidden difficulty "beast": General-level AI or better.
//   - Boss mode: every CPU card counts as lv2 (roll max x2) regardless of
//     its image filename; the player side is unchanged.
//   - Boss setup: CPU wall starts all face-up; castle stays face-down and
//     the battle card follows the normal setup (face-down until revealed).
//   - Castle release counts are the normal rules (lv2 loser releases 1;
//     only light/dark losers release 2) — boss mode changes only the roll max.
//   - Normal mode must be completely unchanged.
import { GameState } from '../upload/game/state.js';
import { getBattleMaxes, resolveBattle } from '../upload/game/battle.js';
import { CPU_DIFFICULTIES } from '../upload/game/cpu.js';
import { readFileSync, existsSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`);
  else { failures++; console.log(`FAIL: ${name} — ${detail}`); }
}

let _id = 1;
const card = (element, image, faceUp = false) => ({ id: _id++, element, image, faceUp });
const lv1 = (element) => card(element, `cards/${element}-lv1-01.png`);
const castle = (n) => Array.from({ length: n }, () => card('fire', 'cards/fire-lv1-01.png', false));

function setBattle(pCard, cCard, pCastleN = 6, cCastleN = 6) {
  GameState.player = { castle: castle(pCastleN), deck: [], discard: [], wall: [], battle: pCard, hand: [] };
  GameState.cpu = { castle: castle(cCastleN), deck: [], discard: [], wall: [], battle: cCard, hand: [] };
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;
}

const PLAYER_COUNTS = { fire: 5, water: 5, plant: 5, light: 5, dark: 5 };
const CPU_COUNTS = { fire: 6, water: 6, plant: 6, light: 6, dark: 6 };

// ── (1) Beast difficulty params are General-level or better ─────────────
{
  const beast = CPU_DIFFICULTIES.beast;
  const general = CPU_DIFFICULTIES.general;
  check('beast difficulty exists', !!beast);
  check('beast magiaChance is 1', beast.magiaChance === 1);
  check('beast flipChance >= general (0.95)', beast.flipChance >= general.flipChance);
  check('beast useOnePair is true', beast.useOnePair === true);
  check('beast place33 >= general (0.85)', beast.place33 >= general.place33);
  check('beast swap32 is 1', beast.swap32 === 1);
  check('beast aggressive33 is true', beast.aggressive33 === true);
  check('beast label is メタモルビースト', beast.label === 'メタモルビースト');
}

// ── (2) Normal mode is unchanged ────────────────────────────────────────
{
  GameState.init(PLAYER_COUNTS, CPU_COUNTS);
  check('normal init: bossMode is false', GameState.bossMode === false);
  check('normal init: cpu wall has 5 cards',
    GameState.cpu.wall.length === 5);
  check('normal init: cpu wall all face-down',
    GameState.cpu.wall.every(c => c && !c.faceUp));
  check('normal init: cpu battle face-down',
    !!GameState.cpu.battle && !GameState.cpu.battle.faceUp);
  check('normal init: cpu castle all face-down',
    GameState.cpu.castle.length === 6 && GameState.cpu.castle.every(c => !c.faceUp));

  const m1 = getBattleMaxes(lv1('fire'), lv1('fire'));
  check('normal maxes: fire lv1 vs fire lv1 = 100/100',
    m1.playerMax === 100 && m1.cpuMax === 100, JSON.stringify(m1));
  const m2 = getBattleMaxes(lv1('fire'), lv1('plant'));
  check('normal maxes: fire lv1 vs plant lv1 = 200/100',
    m2.playerMax === 200 && m2.cpuMax === 100, JSON.stringify(m2));
}

// ── (3) Boss setup: wall starts face-up, castle/battle stay as usual ───
{
  GameState.init(PLAYER_COUNTS, CPU_COUNTS, {}, { bossMode: true });
  check('boss init: bossMode is true', GameState.bossMode === true);
  check('boss init: cpu wall has 5 cards', GameState.cpu.wall.length === 5);
  check('boss init: cpu wall ALL face-up',
    GameState.cpu.wall.every(c => c && c.faceUp));
  check('boss init: cpu battle stays face-down (normal setup)',
    !!GameState.cpu.battle && !GameState.cpu.battle.faceUp);
  check('boss init: cpu castle stays face-down',
    GameState.cpu.castle.length === 6 && GameState.cpu.castle.every(c => !c.faceUp));
  check('boss init: player wall stays face-down',
    GameState.player.wall.every(c => c && !c.faceUp));
  // A fresh normal init clears boss mode again.
  GameState.init(PLAYER_COUNTS, CPU_COUNTS);
  check('re-init normal: bossMode cleared', GameState.bossMode === false);
  check('re-init normal: cpu wall face-down again',
    GameState.cpu.wall.every(c => c && !c.faceUp));
}

// ── (4) Boss maxes: every CPU card counts as lv2 ────────────────────────
{
  GameState.bossMode = true;
  const m1 = getBattleMaxes(lv1('fire'), lv1('fire'));
  check('boss maxes: fire lv1 vs fire lv1 = 100/200',
    m1.playerMax === 100 && m1.cpuMax === 200, JSON.stringify(m1));
  const m2 = getBattleMaxes(lv1('fire'), lv1('plant'));
  check('boss maxes: fire lv1 vs plant lv1 = 200/200 (cpu x2)',
    m2.playerMax === 200 && m2.cpuMax === 200, JSON.stringify(m2));
  const m3 = getBattleMaxes(lv1('fire'), lv1('water'));
  check('boss maxes: fire lv1 vs water lv1 = 100/400 (cpu x2)',
    m3.playerMax === 100 && m3.cpuMax === 400, JSON.stringify(m3));
  const m4 = getBattleMaxes(lv1('light'), lv1('fire'));
  check('boss maxes: light lv1 vs fire lv1 = 200/200 (cpu x2)',
    m4.playerMax === 200 && m4.cpuMax === 200, JSON.stringify(m4));
  const m5 = getBattleMaxes(lv1('dark'), lv1('dark'));
  check('boss maxes: dark lv1 vs dark lv1 = 200/400 (cpu x2)',
    m5.playerMax === 200 && m5.cpuMax === 400, JSON.stringify(m5));
  // Player-side lv2 still works the same way in boss mode.
  const pLv2 = card('fire', 'cards/fire-lv2-01.png');
  const m6 = getBattleMaxes(pLv2, lv1('plant'));
  check('boss maxes: player fire lv2 vs cpu plant lv1 = 400/200',
    m6.playerMax === 400 && m6.cpuMax === 200, JSON.stringify(m6));
  GameState.bossMode = false;
}

// ── (5) Release counts are the normal rules, even in boss mode ──────────
// Player fire (favorable vs plant) beats CPU plant most of the time; every
// CPU loss must release exactly 1 from the player's castle (fire loser = 1,
// same as lv1 — boss lv2 doubles only the roll max).
{
  GameState.bossMode = true;
  let playerWins = 0;
  let badRelease = 0;
  for (let i = 0; i < 200; i++) {
    setBattle(lv1('fire'), lv1('plant'), 6, 6);
    const r = resolveBattle();
    if (!r) { badRelease++; continue; }
    if (r.outcome === 'player') {
      playerWins++;
      if (GameState.player.castle.length !== 5) badRelease++;
    }
  }
  check('boss release: player wins happened (sanity)', playerWins > 50,
    `playerWins=${playerWins}`);
  check('boss release: every CPU fire/plant loss releases exactly 1',
    badRelease === 0, `badRelease=${badRelease}`);
  GameState.bossMode = false;
}

// ── (6) Dark rework (2026-12-11): red eye aura removed, black aura /
// chaotic stage / black battle VFX ────────────────────────────────────
{
  const mainJs = src('upload/main.js');
  const styleCss = src('upload/style.css');
  const vfxJs = src('upload/ui/vfx.js');
  const soundJs = src('upload/ui/sound.js');
  check('dark rework: no boss-eye-glow in main.js', !mainJs.includes('boss-eye-glow'));
  check('dark rework: no boss-eye-glow in style.css', !styleCss.includes('boss-eye-glow'));
  check('dark rework: no boss-eye-pulse keyframes', !styleCss.includes('boss-eye-pulse'));
  check('dark rework: black aura layers exist (::before/::after)',
    styleCss.includes('.card-boss::before') && styleCss.includes('.card-boss::after'));
  check('dark rework: aura pulse keyframes exist', styleCss.includes('@keyframes boss-aura-pulse'));
  check('dark rework: chaotic stage spin exists', styleCss.includes('@keyframes boss-chaos-spin'));
  check('dark rework: chaotic stage drift exists', styleCss.includes('@keyframes boss-chaos-drift'));
  check('dark rework: bossdark palette exists in vfx.js', vfxJs.includes('bossdark'));
  check('dark rework: clash reads boss-mode class', vfxJs.includes("classList.contains('boss-mode')"));
  check('dark rework: victory burst still gold (not blackened)',
    vfxJs.includes('playVictoryBurst') && vfxJs.includes("className = 'vfx-victory-banner'"));
}

// ── (7) Boss BGM track (2026-12-11): synthesized drone replaced by a real
// composed track file — the drone was too quiet and too monotonous ─────
{
  const mainJs = src('upload/main.js');
  const soundJs = src('upload/ui/sound.js');
  check('boss track: no synthesized drone remains in sound.js',
    !soundJs.includes('setBossAmbient') && !soundJs.includes('bossAmbient')
    && !soundJs.includes('AudioContext'));
  check('boss track: boss_battle scene uses audio/boss_battle.mp3',
    soundJs.includes('boss_battle:') && soundJs.includes('audio/boss_battle.mp3'));
  check('boss track: audio/boss_battle.mp3 exists',
    existsSync(new URL('../upload/audio/boss_battle.mp3', import.meta.url)));
  check('boss track: showScreen selects boss_battle in boss mode',
    mainJs.includes("scene = 'boss_battle'") && mainJs.includes('GameState.bossMode'));
  check('boss track: no setBossAmbient call remains in main.js',
    !mainJs.includes('setBossAmbient'));
}

// ── (8) Logo click unlock (2026-12-11): PC mouse click on the big
// "WebCastleWorld" title text counts the same as the crest tap ────────
{
  const mainJs = src('upload/main.js');
  check('logo click: .title-brand is a registerBeastTap click target',
    mainJs.includes('.title-brand') && mainJs.includes('registerBeastTap'));
  check('logo click: crest listener still present',
    mainJs.includes('.title-crest-wrap'));
  check('logo click: both targets share one querySelectorAll',
    mainJs.includes("querySelectorAll('.title-crest-wrap, .title-brand')"));
  check('logo click: ArrowUp keydown path still present',
    mainJs.includes("e.key === 'ArrowUp'"));
  check('logo click: GAME START / difficulty are NOT click targets',
    !mainJs.includes('.title-cta-wrap') && !mainJs.includes('.difficulty-select'));
}

if (failures === 0) console.log('ALL PASS');
else { console.log(`${failures} FAILURES`); process.exitCode = 1; }
