// ★★ (lv2) check: does battle apply the rulebook's lv2 rules?
// Rulebook (specs/WCW_RuleBook.md, 「lv2のカードの扱い」):
//   - lv2 exists only for fire/water/plant.
//   - lv2 doubles the random-roll upper limit
//     (e.g. fire lv2 vs plant lv1 = 400 vs 100; fire lv2 vs fire lv2 = 200 vs 200).
//   - When a lv2 card loses, the winner releases 1, same as lv1
//     (user correction 2026-12-10: lv2 doubles ONLY the roll max;
//     the rulebook's earlier "lv2 loser releases 2" was wrong and is fixed).
// Cards carry no level field; lv2 is identified by the image filename
// ('cards/fire-lv2-01.png'), exactly as the game builds them in state.js.
// Run from the repo root: node tests/lv2-check.mjs
// NOTE (2026-12-10): implemented per the rulebook, then corrected the same
// day — the rulebook's "lv2 loser releases 2" was wrong; the user confirmed
// lv2 doubles ONLY the roll max and a lv2 loser releases 1, same as lv1.
// This test asserts the corrected rule.
import { GameState } from '../upload/game/state.js';
import { resolveBattle } from '../upload/game/battle.js';
import { getBattleMaxes } from '../upload/game/battle.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`);
  else { failures++; console.log(`FAIL: ${name} — ${detail}`); }
}

let _id = 1;
const card = (element, image, faceUp = false) => ({ id: _id++, element, image, faceUp });
const lv1 = (element) => card(element, `cards/${element}-lv1-01.png`);
const lv2 = (element) => card(element, `cards/${element}-lv2-01.png`);
const castle = (n) => Array.from({ length: n }, () => card('fire', 'cards/fire-lv1-01.png', false));

function setBattle(pCard, cCard, pCastleN = 6, cCastleN = 6) {
  GameState.player = { castle: castle(pCastleN), deck: [], discard: [], wall: [], battle: pCard, hand: [] };
  GameState.cpu = { castle: castle(cCastleN), deck: [], discard: [], wall: [], battle: cCard, hand: [] };
  GameState.battleRolls = null;
  GameState.pendingBattleResult = null;
}

// (0) Direct max computation: getBattleMaxes must match the rulebook table
// exactly, including the asymmetric cases (unfavorable lv2 vs favorable lv1).
// The display (affinity badge, battle calc line) shares this helper.
{
  const cases = [
    // [player card, cpu card, expected playerMax, expected cpuMax, label]
    [lv2('fire'), lv1('plant'), 400, 100, 'fire lv2 vs plant lv1'],
    [lv2('plant'), lv1('fire'), 200, 200, 'plant lv2 vs fire lv1 (unfavorable lv2)'],
    [lv2('fire'), lv1('water'), 200, 200, 'fire lv2 vs water lv1'],
    [lv2('plant'), lv1('water'), 400, 100, 'plant lv2 vs water lv1'],
    [lv1('fire'), lv1('plant'), 200, 100, 'fire lv1 vs plant lv1 (control)'],
    [lv2('fire'), lv2('fire'), 200, 200, 'fire lv2 vs fire lv2'],
    [lv2('fire'), lv1('light'), 200, 200, 'fire lv2 vs light lv1'],
  ];
  for (const [p, c, expP, expC, label] of cases) {
    const { playerMax, cpuMax } = getBattleMaxes(p, c);
    console.log(`(0) ${label}: ${playerMax} vs ${cpuMax} (rulebook: ${expP} vs ${expC})`);
    check(`(0) getBattleMaxes ${label}`, playerMax === expP && cpuMax === expC, `got ${playerMax} vs ${cpuMax}`);
  }
}

// (1) Roll range: fire lv2 (player, favorable) vs plant lv1 (cpu).
// Rulebook: 400 vs 100. Without the lv2 rule: 200 vs 100.
{
  let maxPlayer = 0, maxCpu = 0;
  for (let i = 0; i < 3000; i++) {
    setBattle(lv2('fire'), lv1('plant'));
    const res = resolveBattle();
    if (res.playerRoll > maxPlayer) maxPlayer = res.playerRoll;
    if (res.cpuRoll > maxCpu) maxCpu = res.cpuRoll;
  }
  console.log(`(1) fire lv2 vs plant lv1: max player roll ${maxPlayer}, max cpu roll ${maxCpu} (rulebook: 400 vs 100)`);
  check('(1) lv2 doubles the roll max (fire lv2 vs plant lv1 = 400)', maxPlayer > 300, `max ${maxPlayer}`);
  check('(1) loser side unchanged (plant lv1 max 100)', maxCpu <= 100 && maxCpu > 80, `max ${maxCpu}`);
}

// (1b) Control: fire lv1 vs plant lv1 -> 200 vs 100 (harness sanity check).
{
  let maxPlayer = 0;
  for (let i = 0; i < 3000; i++) {
    setBattle(lv1('fire'), lv1('plant'));
    const res = resolveBattle();
    if (res.playerRoll > maxPlayer) maxPlayer = res.playerRoll;
  }
  console.log(`(1b) fire lv1 vs plant lv1: max player roll ${maxPlayer} (expected 200)`);
  check('(1b) control: lv1 favorable max is 200', maxPlayer <= 200 && maxPlayer > 150, `max ${maxPlayer}`);
}

// (1c) No affinity: fire lv2 vs fire lv2 -> 200 vs 200 per rulebook (100 vs 100 without the rule).
{
  let maxPlayer = 0, maxCpu = 0;
  for (let i = 0; i < 3000; i++) {
    setBattle(lv2('fire'), lv2('fire'));
    const res = resolveBattle();
    if (res.playerRoll > maxPlayer) maxPlayer = res.playerRoll;
    if (res.cpuRoll > maxCpu) maxCpu = res.cpuRoll;
  }
  console.log(`(1c) fire lv2 vs fire lv2: max ${maxPlayer} vs ${maxCpu} (rulebook: 200 vs 200)`);
  check('(1c) lv2 doubles the roll max with no affinity', maxPlayer > 150 && maxCpu > 150, `max ${maxPlayer}/${maxCpu}`);
}

// (2) Release when a lv2 card loses: player lv2 fire vs cpu lv1 water
// (water beats fire, so the player loses most of the time).
// Corrected rule (user 2026-12-10): winner releases 1, same as lv1.
{
  let losses = 0, releasedTwo = 0, releasedOne = 0;
  for (let i = 0; i < 3000 && losses < 200; i++) {
    setBattle(lv2('fire'), lv1('water'), 6, 6);
    const res = resolveBattle();
    if (res.outcome !== 'cpu') continue; // player did not lose
    losses++;
    if (GameState.cpu.castle.length === 4) releasedTwo++;
    else if (GameState.cpu.castle.length === 5) releasedOne++;
  }
  console.log(`(2) lv2 loser: ${losses} losses, release 2: ${releasedTwo} times, release 1: ${releasedOne} times (corrected rule: 1)`);
  check('(2) lv2 loser makes the winner release 1, same as lv1', releasedOne === losses && losses > 0, `${releasedOne}/${losses} released 1`);
}

// (2b) Control: lv1 loser releases 1.
{
  let losses = 0, releasedOne = 0;
  for (let i = 0; i < 3000 && losses < 200; i++) {
    setBattle(lv1('fire'), lv1('water'), 6, 6);
    const res = resolveBattle();
    if (res.outcome !== 'cpu') continue;
    losses++;
    if (GameState.cpu.castle.length === 5) releasedOne++;
  }
  console.log(`(2b) lv1 loser: ${losses} losses, release 1: ${releasedOne} times (expected 1)`);
  check('(2b) control: lv1 loser makes the winner release 1', releasedOne === losses && losses > 0, `${releasedOne}/${losses} released 1`);
}

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
