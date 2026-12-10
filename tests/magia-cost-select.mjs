// Verification for MAGIA cost selection (2026-12-11):
// executeMagia(def, target, side, paidIndices) pays the cost with the
// player-chosen hand cards instead of always discarding the last N.
// Fallbacks: omitted / wrong count / invalid / duplicate indices,
// and straight (handCost null) all behave as before.
import { GameState } from '../upload/game/state.js';
import { executeMagia, MAGIA_DEFS } from '../upload/game/magia.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`);
  else { failures++; console.log(`FAIL: ${name} — ${detail}`); }
}

let _id = 100;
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
const handIds = () => GameState.player.hand.map(c => c.id);
const discardIds = () => GameState.player.discard.map(c => c.id);

const threeCard = MAGIA_DEFS.find(d => d.id === 'three_card');
const onePair = MAGIA_DEFS.find(d => d.id === 'one_pair');
const straight = MAGIA_DEFS.find(d => d.id === 'straight');

// --- 1. chosen indices only: three_card cost 3 from a 5-card hand ---
setState({ pHand: 5 });
const idsBefore = handIds();
const totBefore = total(GameState.player) + total(GameState.cpu);
const target = GameState.cpu.wall[0];
executeMagia(threeCard, target, 'player', [0, 2, 4]);
const paid = [idsBefore[0], idsBefore[2], idsBefore[4]];
const kept = [idsBefore[1], idsBefore[3]];
check('chosen: total conserved', total(GameState.player) + total(GameState.cpu) === totBefore, '');
check('chosen: hand keeps exactly the unchosen cards', JSON.stringify(handIds()) === JSON.stringify(kept), `hand ${JSON.stringify(handIds())} vs kept ${JSON.stringify(kept)}`);
check('chosen: discard = initial 3 + exactly the 3 paid', discardIds().length === 6 && paid.every(id => discardIds().includes(id)), `discard ${JSON.stringify(discardIds())} vs paid ${JSON.stringify(paid)}`);

// --- 2. chosen + draw effect: one_pair cost 2, choose [1, 3], draws 1 ---
setState({ pHand: 5, pDeck: 10 });
const ids2 = handIds();
executeMagia(onePair, null, 'player', [1, 3]);
const paid2 = [ids2[1], ids2[3]];
check('one_pair chosen: paid cards in discard', paid2.every(id => discardIds().includes(id)), `discard ${JSON.stringify(discardIds())} vs paid ${JSON.stringify(paid2)}`);
check('one_pair chosen: unchosen cards still in hand', [ids2[0], ids2[2], ids2[4]].every(id => handIds().includes(id)), `hand ${JSON.stringify(handIds())}`);
check('one_pair chosen: hand = kept 3 + drawn 1', handIds().length === 4, `hand size ${handIds().length}`);
check('one_pair chosen: deck -1 (the draw)', GameState.player.deck.length === 9, `deck ${GameState.player.deck.length}`);

// --- 3. omitted paidIndices → legacy last-N behavior ---
setState({ pHand: 5 });
const ids3 = handIds();
executeMagia(threeCard, GameState.cpu.wall[0], 'player');
check('omitted: last 3 discarded', JSON.stringify(handIds()) === JSON.stringify([ids3[0], ids3[1]]), `hand ${JSON.stringify(handIds())}`);
check('omitted: discard has the last 3 ids', [ids3[2], ids3[3], ids3[4]].every(id => discardIds().includes(id)), '');

// --- 4. wrong count → fallback to last N ---
setState({ pHand: 5 });
const ids4 = handIds();
executeMagia(threeCard, GameState.cpu.wall[0], 'player', [0]); // cost 3, only 1 given
check('wrong count: falls back to last 3', JSON.stringify(handIds()) === JSON.stringify([ids4[0], ids4[1]]), `hand ${JSON.stringify(handIds())}`);

// --- 5. out-of-range index → fallback to last N ---
setState({ pHand: 5 });
const ids5 = handIds();
executeMagia(threeCard, GameState.cpu.wall[0], 'player', [0, 2, 99]);
check('out-of-range: falls back to last 3', JSON.stringify(handIds()) === JSON.stringify([ids5[0], ids5[1]]), `hand ${JSON.stringify(handIds())}`);

// --- 6. duplicate indices → fallback to last N ---
setState({ pHand: 5 });
const ids6 = handIds();
executeMagia(threeCard, GameState.cpu.wall[0], 'player', [1, 1, 2]);
check('duplicate: falls back to last 3', JSON.stringify(handIds()) === JSON.stringify([ids6[0], ids6[1]]), `hand ${JSON.stringify(handIds())}`);

// --- 7. straight ignores paidIndices: whole hand consumed ---
setState({ pHand: 6, cHand: 4 });
const ids7 = handIds();
executeMagia(straight, null, 'player', [0, 1]);
check('straight: hand fully consumed', GameState.player.hand.length === 0, `hand ${GameState.player.hand.length}`);
check('straight: all 6 ids in discard', ids7.every(id => discardIds().includes(id)), '');
check('straight: enemy hand emptied (effect)', GameState.cpu.hand.length === 0, `cpu hand ${GameState.cpu.hand.length}`);

// --- 8. CPU side: legacy behavior untouched (no 4th arg) ---
setState({ cHand: 5 });
const cpuIds = GameState.cpu.hand.map(c => c.id);
executeMagia(threeCard, GameState.player.wall[0], 'cpu');
check('cpu: last 3 discarded (legacy)', JSON.stringify(GameState.cpu.hand.map(c => c.id)) === JSON.stringify([cpuIds[0], cpuIds[1]]), '');

// --- 9. unsorted paidIndices still pay exactly those cards ---
setState({ pHand: 5 });
const ids9 = handIds();
executeMagia(threeCard, GameState.cpu.wall[0], 'player', [4, 0, 2]);
check('unsorted: hand keeps exactly the unchosen', JSON.stringify(handIds()) === JSON.stringify([ids9[1], ids9[3]]), `hand ${JSON.stringify(handIds())}`);
check('unsorted: paid ids in discard', [ids9[4], ids9[0], ids9[2]].every(id => discardIds().includes(id)), '');

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
