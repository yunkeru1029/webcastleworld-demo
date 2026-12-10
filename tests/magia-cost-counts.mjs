// Throwaway verification for the MAGIA count observation (2026-12-10):
// at MAGIA activation, hand/deck/discard display changes did not look like
// exactly the 2-card cost. Check each MAGIA's exact deltas + total conservation.
import { GameState } from '../upload/game/state.js';
import { executeMagia, MAGIA_DEFS } from '../upload/game/magia.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`);
  else { failures++; console.log(`FAIL: ${name} — ${detail}`); }
}

let _id = 1;
const card = (element, faceUp = false) => ({ id: _id++, element, image: 'x.png', faceUp });
const mk = (n, element = 'fire', faceUp = false) => Array.from({ length: n }, () => card(element, faceUp));

function setState({ pHand = 5, pDeck = 10, pDiscard = 3, cHand = 5, cDeck = 10, cDiscard = 3 } = {}) {
  GameState.player = {
    castle: mk(6), wall: mk(5, 'water', true), battle: card('water', true),
    hand: mk(pHand), deck: mk(pDeck), discard: mk(pDiscard),
  };
  GameState.cpu = {
    castle: mk(6), wall: mk(5, 'water', true), battle: card('fire', true),
    hand: mk(cHand), deck: mk(cDeck), discard: mk(cDiscard),
  };
  GameState.magiaUsedThisTurn = null;
  GameState.magiaUsedLastTurn = null;
}
const total = (s) => s.hand.length + s.deck.length + s.discard.length + s.wall.filter(Boolean).length + s.castle.length + (s.battle ? 1 : 0);
const snap = () => ({
  ph: GameState.player.hand.length, pd: GameState.player.deck.length, px: GameState.player.discard.length,
  ch: GameState.cpu.hand.length, cd: GameState.cpu.deck.length, cx: GameState.cpu.discard.length,
  pc: GameState.player.castle.length, cc: GameState.cpu.castle.length,
  tot: total(GameState.player) + total(GameState.cpu),
});

// --- one_pair (cost 2, draws 1): the MAGIA from the 2026-12-10 verification ---
setState();
const before = snap();
const onePair = MAGIA_DEFS.find(d => d.id === 'one_pair');
executeMagia(onePair, null, 'player');
const after = snap();
console.log('one_pair before:', JSON.stringify(before));
console.log('one_pair after :', JSON.stringify(after));
check('one_pair: hand -1 net (pay 2, draw 1)', after.ph === before.ph - 1, `hand ${before.ph} -> ${after.ph}`);
check('one_pair: deck -1 (the draw)', after.pd === before.pd - 1, `deck ${before.pd} -> ${after.pd}`);
check('one_pair: discard +2 (the cost)', after.px === before.px + 2, `discard ${before.px} -> ${after.px}`);
check('one_pair: total cards conserved', after.tot === before.tot, `${before.tot} -> ${after.tot}`);
check('one_pair: CPU untouched', after.ch === before.ch && after.cd === before.cd && after.cx === before.cx, '');

// --- one_pair with empty deck: drawCard reshuffles discard ---
setState({ pDeck: 0, pDiscard: 4, pHand: 5 });
const b2 = snap();
executeMagia(onePair, null, 'player');
const a2 = snap();
console.log('one_pair empty-deck before:', JSON.stringify(b2));
console.log('one_pair empty-deck after :', JSON.stringify(a2));
// cost: hand 5->3, discard 4->6. draw: deck 0 -> reshuffle discard(6) into deck, discard 0, draw 1 -> deck 5, hand 4.
check('one_pair empty-deck: hand -1 net', a2.ph === b2.ph - 1, `hand ${b2.ph} -> ${a2.ph}`);
check('one_pair empty-deck: discard 0 after reshuffle+draw', a2.px === 0, `discard ${b2.px} -> ${a2.px}`);
check('one_pair empty-deck: deck = old discard - 1', a2.pd === b2.px + 2 - 1, `deck ${b2.pd} -> ${a2.pd}`);
check('one_pair empty-deck: total conserved', a2.tot === b2.tot, `${b2.tot} -> ${a2.tot}`);

// --- other MAGIAs: cost paid exactly, totals conserved ---
for (const def of MAGIA_DEFS) {
  if (def.id === 'one_pair') continue;
  setState({ pHand: 8, cHand: 6 });
  const b = snap();
  const target = def.needsTarget ? GameState.cpu.wall[0] : null;
  executeMagia(def, target, 'player');
  const a = snap();
  const expectedCost = def.handCost === null ? b.ph : def.handCost;
  // hand delta = -cost + effect draws (one_pair only draws; five_card releases castle->hand +3; straight empties enemy hand)
  let expectedHand = b.ph - expectedCost;
  if (def.id === 'five_card') expectedHand += 3;
  check(`${def.id}: hand delta matches cost (+effect)`, a.ph === expectedHand, `hand ${b.ph} -> ${a.ph}, expected ${expectedHand}`);
  check(`${def.id}: discard += cost`, a.px === b.px + expectedCost, `discard ${b.px} -> ${a.px}, expected +${expectedCost}`);
  // totals: straight moves enemy hand to enemy discard (conserved); four_card moves enemy hand to enemy castle (conserved);
  // two_pair destroys enemy card to discard + refills from enemy hand (conserved); five_card castle->hand (conserved)
  check(`${def.id}: total conserved`, a.tot === b.tot, `${b.tot} -> ${a.tot}`);
}

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
