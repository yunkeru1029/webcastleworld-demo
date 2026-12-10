// WCW CPU MAGIA / action-rule tests (Node, no DOM).
// Run from the repo root: node tests/magia-parity.mjs
// Covers: one-action-per-turn, light/dark same-element rejection,
// same-magia-next-turn block, Big Bang setup, one_pair engine pattern,
// and the CPU-vs-player MAGIA parity fuzz (section h).
import { GameState } from '../upload/game/state.js';
import { cpuDecide, setCpuDifficulty, cpuFindMagia, cpuDecidePostActionMagia } from '../upload/game/cpu.js';
import { MAGIA_DEFS } from '../upload/game/magia.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`);
  else { failures++; console.log(`FAIL: ${name} — ${detail}`); }
}

let _id = 1;
const card = (element, faceUp = false) => ({ id: _id++, element, image: 'x.png', faceUp });
const hand = (n, element = 'fire') => Array.from({ length: n }, () => card(element, true));
const ELEMS = ['fire', 'water', 'plant', 'light', 'dark'];
const rndElem = () => ELEMS[Math.floor(Math.random() * ELEMS.length)];
const rndWall = () => Array.from({ length: 5 }, () =>
  Math.random() < 0.2 ? null : card(rndElem(), Math.random() < 0.6));
const rndHand = () => Array.from({ length: Math.floor(Math.random() * 9) }, () => card(rndElem(), true));

// cpuWall, cpuHand, playerWall, cpuBattle, playerBattle (+ castle sizes)
function setState(cpuWall, cpuHand, playerWall, cpuBattle, playerBattle, cpuCastleN = 6, playerCastleN = 6) {
  GameState.cpu = {
    castle: Array.from({ length: cpuCastleN }, () => card('fire', false)),
    deck: [], discard: [], wall: cpuWall,
    battle: cpuBattle, hand: cpuHand,
  };
  GameState.player = {
    castle: Array.from({ length: playerCastleN }, () => card('fire', false)),
    deck: [], discard: [], wall: playerWall,
    battle: playerBattle, hand: [],
  };
  GameState.phase = 'action';
  GameState.turn = 'cpu';
  GameState.actionUsed = false;
  GameState.magiaUsedThisTurn = null;
  GameState.magiaUsedLastTurn = null;
  GameState.cpuMagiaUsedThisTurn = null;
  GameState.cpuMagiaUsedLastTurn = null;
}

// ── (a) one action per turn, all difficulties ─────────────────────────────
for (const diff of ['mercenary', 'knight', 'general']) {
  setCpuDifficulty(diff);
  let violations = 0, flipBattle = 0;
  for (let i = 0; i < 5000; i++) {
    setState(rndWall(), rndHand(), rndWall(),
      Math.random() < 0.8 ? card(rndElem(), Math.random() < 0.5) : null,
      Math.random() < 0.8 ? card(rndElem(), Math.random() < 0.5) : null);
    const r = cpuDecide();
    if (r.action && r.shouldBattle) violations++;
    if (r.action?.type === 'flip_battle') flipBattle++;
  }
  check(`(a) ${diff}: no action+battle in one turn`, violations === 0, `${violations}/5000`);
  check(`(a) ${diff}: never flips its battle card`, flipBattle === 0, `${flipBattle}/5000`);
}

// ── (b) light/dark same-element MAGIA rejected; straight accepted ─────────
{
  const sameDefs = ['five_card', 'four_card', 'full_house', 'three_card', 'two_pair', 'one_pair'];
  for (const elem of ['light', 'dark']) {
    // A wall full of that element must offer no same-element magia.
    setCpuDifficulty('general');
    setState(
      [card(elem, true), card(elem, true), card(elem, true), card(elem, true), card(elem, true)],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    const found = cpuFindMagia().map(c => c.def.id);
    check(`(b) no ${elem} same-element magia offered`,
      !found.some(id => sameDefs.includes(id)), found.join(','));
    for (const id of sameDefs) {
      const def = MAGIA_DEFS.find(d => d.id === id);
      const n = id === 'five_card' ? 5 : id === 'four_card' ? 4 : id === 'full_house' ? 5
        : id === 'three_card' ? 3 : id === 'two_pair' ? 4 : 2;
      check(`(b) def.check rejects ${elem} ${id}`,
        def.check(Array.from({ length: n }, () => card(elem, true))) === false);
    }
  }
  // Straight (5 different incl. light/dark) is offered — current rule, pending decision.
  setState(
    [card('fire', true), card('water', true), card('plant', true), card('light', true), card('dark', true)],
    hand(6, 'water'), [null, null, null, null, null],
    card('fire', true), card('fire', true),
  );
  check('(b) straight offered for 5 different elements',
    cpuFindMagia().some(c => c.def.id === 'straight'));
}

// ── (c) same MAGIA never on consecutive CPU turns ─────────────────────────
{
  setCpuDifficulty('general');
  let prevUsedId = null, usedCount = 0, consecutive = 0;
  for (let turn = 0; turn < 300; turn++) {
    setState(
      [card('fire', true), card('fire', true), null, null, null],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    GameState.cpuMagiaUsedLastTurn = prevUsedId; // rotate like doCpuTurn
    GameState.cpuMagiaUsedThisTurn = null;
    const r = cpuDecide();
    const usedId = r.magia?.def.id ?? null;
    if (usedId) usedCount++;
    if (usedId && usedId === prevUsedId) consecutive++;
    prevUsedId = usedId;
  }
  check('(c) no same magia on consecutive CPU turns', consecutive === 0, `${consecutive} times`);
  check('(c) magia actually fired during the run (test is live)', usedCount > 20, `${usedCount}/300`);
}

// ── (d) Big Bang setup ───────────────────────────────────────────────────
{
  setCpuDifficulty('general');
  // Flip setup: 4 face-up fire + 5th face-down fire on the wall.
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('fire', false)],
    hand(6, 'water'), [null, null, null, null, null],
    card('fire', true), card('fire', true),
  );
  let r = cpuDecide();
  check('(d) flip setup used for face-down 5th fire',
    r.action?.type === '3-1' && r.action.index === 4 && r.magia === null, JSON.stringify(r.action));

  // Empty-slot setup: 4 face-up fire + empty slot + fire in hand.
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), null],
    [...hand(5, 'water'), card('fire', false)], [null, null, null, null, null],
    card('fire', true), card('fire', true),
  );
  r = cpuDecide();
  check('(d) empty-slot setup used',
    r.action?.type === '3-3' && r.action.faceUp === true && r.magia === null, JSON.stringify(r.action));

  // Destroy setup: 5th slot occupied by a basic card, hand 5+, castle safe.
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('water', true)],
    [...hand(5, 'water'), card('fire', false)], [null, null, null, null, null],
    card('fire', true), card('fire', true), 6, 6,
  );
  r = cpuDecide();
  check('(d) destroy setup used when safe',
    r.action?.type === '3-3' && r.action.faceUp === true && r.action.wallIndex === 4, JSON.stringify(r.action));

  // Destroy setup refused when it would hand the win (player castle 1).
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('water', true)],
    [...hand(5, 'water'), card('fire', false)], [null, null, null, null, null],
    card('fire', true), card('fire', true), 6, 1,
  );
  r = cpuDecide();
  check('(d) destroy setup refused when it would hand the win (castle 1)',
    !(r.action?.type === '3-3' && r.action.wallIndex === 4), JSON.stringify(r.action));

  // Destroy setup refused for a light card in the slot at player castle 2 (release 2).
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('light', true)],
    [...hand(5, 'water'), card('fire', false)], [null, null, null, null, null],
    card('fire', true), card('fire', true), 6, 2,
  );
  r = cpuDecide();
  check('(d) destroy setup refused for light card at castle 2',
    !(r.action?.type === '3-3' && r.action.wallIndex === 4), JSON.stringify(r.action));

  // Post-action: a completed 5-fire wall fires Big Bang right away.
  setState(
    [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('fire', true)],
    hand(6, 'water'), [null, null, null, null, null],
    card('fire', true), card('fire', true),
  );
  const post = cpuDecidePostActionMagia();
  check('(d) post-action check returns five_card for a completed set',
    post?.def.id === 'five_card', post?.def.id ?? 'null');
}

// ── (e) one_pair never fires with hand < 5 ───────────────────────────────
{
  setCpuDifficulty('general');
  let fired = 0;
  for (let i = 0; i < 100; i++) {
    setState(
      [card('fire', true), card('fire', true), null, null, null],
      hand(2, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    if (cpuDecide().magia?.def.id === 'one_pair') fired++;
  }
  check('(e) one_pair never fires with hand < 5', fired === 0, `${fired} times`);
}

// ── (f) four_card when considerably behind ───────────────────────────────
{
  setCpuDifficulty('general');
  // Gap 2+: CPU castle 7 vs player 5 -> fires.
  let fired = 0;
  for (let i = 0; i < 50; i++) {
    setState(
      [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('water', false)],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true), 7, 5,
    );
    if (cpuDecide().magia?.def.id === 'four_card') fired++;
  }
  check('(f) four_card fires when 2+ behind in the castle race', fired === 50, `${fired}/50`);
  // Gap 1: CPU 6 vs player 5 -> does not fire.
  fired = 0;
  for (let i = 0; i < 100; i++) {
    setState(
      [card('fire', true), card('fire', true), card('fire', true), card('fire', true), card('water', false)],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true), 6, 5,
    );
    if (cpuDecide().magia?.def.id === 'four_card') fired++;
  }
  check('(f) four_card does not fire when only 1 behind', fired === 0, `${fired} times`);
}

// ── (g) one_pair only as an engine toward four/five card ────────────────
{
  setCpuDifficulty('general');
  // Pattern matches: 2 face-up fire, no fire in hand, hand 6 -> one_pair fires.
  let fired = 0;
  for (let i = 0; i < 50; i++) {
    setState(
      [card('fire', true), card('fire', true), null, null, null],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    if (cpuDecide().magia?.def.id === 'one_pair') fired++;
  }
  check('(g) one_pair fires when building (2 face-up, piece missing)', fired === 50, `${fired}/50`);
  // Pattern matches with 3 face-up fire.
  fired = 0;
  for (let i = 0; i < 50; i++) {
    setState(
      [card('fire', true), card('fire', true), card('fire', true), null, null],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    if (cpuDecide().magia?.def.id === 'one_pair') fired++;
  }
  check('(g) one_pair fires when building (3 face-up, piece missing)', fired === 50, `${fired}/50`);
  // Has the piece in hand -> do NOT gamble on a draw; place it instead.
  fired = 0; let placed = 0;
  for (let i = 0; i < 50; i++) {
    setState(
      [card('fire', true), card('fire', true), null, null, null],
      [...hand(5, 'water'), card('fire', false)], [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    const r = cpuDecide();
    if (r.magia?.def.id === 'one_pair') fired++;
    if (r.action?.type === '3-3' && r.action.faceUp === true) placed++;
  }
  check('(g) one_pair does not fire when the piece is in hand', fired === 0, `${fired} times`);
  // Placing is probabilistic (place33 0.85 on general); the rest of the
  // time it battles instead. Just check placement is the dominant move.
  check('(g) ...instead it usually places the piece face-up', placed >= 35, `${placed}/50`);
}

// ── (h) CPU MAGIA parity fuzz: finder must agree with the shared defs ───
// The user's exact report: CPU wall with a light pair + a fire pair must
// never offer two_pair (Inferno Destroy), or any same-element magia
// involving light/dark. Only straight (5 different elements) may do so.
{
  // Targeted: light pair + fire pair.
  setCpuDifficulty('general');
  setState(
    [card('light', true), card('light', true), card('fire', true), card('fire', true), null],
    hand(6, 'water'), [null, null, null, null, null],
    card('fire', true), card('fire', true),
  );
  const found = cpuFindMagia().map(c => c.def.id);
  check('(h) light pair + fire pair offers no two_pair', !found.includes('two_pair'), found.join(','));
  let twoPairFired = 0;
  for (let i = 0; i < 100; i++) {
    setState(
      [card('light', true), card('light', true), card('fire', true), card('fire', true), null],
      hand(6, 'water'), [null, null, null, null, null],
      card('fire', true), card('fire', true),
    );
    if (cpuDecide().magia?.def.id === 'two_pair') twoPairFired++;
  }
  check('(h) CPU never fires two_pair from a light pair', twoPairFired === 0, `${twoPairFired} times`);

  // Fuzz: every candidate the CPU finder returns must pass its own
  // def.check (the same validation the player side uses), and only
  // straight may contain light/dark.
  const BASIC = ['fire', 'water', 'plant'];
  let checked = 0, checkMismatches = 0, lightNonStraight = 0, lightStraight = 0;
  for (const diff of ['mercenary', 'knight', 'general']) {
    setCpuDifficulty(diff);
    for (let i = 0; i < 7000; i++) {
      setState(rndWall(), rndHand(), rndWall(),
        Math.random() < 0.8 ? card(rndElem(), true) : null,
        Math.random() < 0.8 ? card(rndElem(), true) : null);
      for (const { def, cards } of cpuFindMagia()) {
        checked++;
        if (!def.check(cards)) checkMismatches++;
        const hasLightDark = cards.some(c => c.element === 'light' || c.element === 'dark');
        if (hasLightDark && def.id !== 'straight') lightNonStraight++;
        if (hasLightDark && def.id === 'straight') lightStraight++;
        if (def.id !== 'straight' && !cards.every(c => BASIC.includes(c.element))) lightNonStraight++;
      }
    }
  }
  check('(h) all CPU magia candidates pass their shared def.check',
    checkMismatches === 0, `${checkMismatches}/${checked}`);
  check('(h) no non-straight CPU magia involves light/dark',
    lightNonStraight === 0, `${lightNonStraight} cases`);
  console.log(`(h) info: ${checked} candidates checked, ${lightStraight} straight candidates involved light/dark`);
}

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
