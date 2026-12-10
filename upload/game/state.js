const ELEMENTS = {
  fire:  { label: '火', color: '#FF0000', prefix: 'fire-lv1',  count: 10 },
  water: { label: '水', color: '#0000FF', prefix: 'water-lv1', count: 10 },
  plant: { label: '草', color: '#00AA00', prefix: 'plant-lv1', count: 10 },
  light: { label: '光', color: '#FFD700', prefix: 'light',     count: 10 },
  dark:  { label: '闇', color: '#800080', prefix: 'dark',      count: 10 },
};

let cardIdCounter = 0;
function makeCard(element, imageFile) {
  return { id: cardIdCounter++, element, image: imageFile, faceUp: false };
}

function buildFullPool() {
  const pool = {};
  for (const [elem, info] of Object.entries(ELEMENTS)) {
    pool[elem] = [];
    for (let i = 1; i <= info.count; i++) {
      const n = String(i).padStart(2, '0');
      pool[elem].push(`cards/${info.prefix}-${n}.png`);
    }
  }
  return pool;
}

const LV2_IMAGE_COUNTS = { fire: 1, water: 2, plant: 4 };

function buildLv2Pool() {
  const pool = {};
  for (const [elem, count] of Object.entries(LV2_IMAGE_COUNTS)) {
    pool[elem] = Array.from({ length: count }, (_, i) =>
      `cards/${elem}-lv2-${String(i + 1).padStart(2, '0')}.png`
    );
  }
  return pool;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDeck(counts, lv2Counts = {}) {
  const pool    = buildFullPool();
  const lv2Pool = buildLv2Pool();
  const deck = [];
  for (const [elem, count] of Object.entries(counts)) {
    if (!count) continue;
    const images = shuffle([...pool[elem]]);
    for (let i = 0; i < count; i++) deck.push(makeCard(elem, images[i % images.length]));
  }
  for (const [elem, count] of Object.entries(lv2Counts)) {
    if (!count || !lv2Pool[elem]) continue;
    const images = shuffle([...lv2Pool[elem]]);
    for (let i = 0; i < count; i++) deck.push(makeCard(elem, images[i % images.length]));
  }
  return shuffle(deck);
}

const GameState = {
  screen: 'title',
  deckCounts:    { fire: 5, water: 5, plant: 5, light: 5, dark: 5 },
  deckLv2Counts: { fire: 0, water: 0, plant: 0 },

  player: {
    castle: [],
    wall: [],
    battle: null,
    hand: [],
    deck: [],
    discard: [],
  },
  cpu: {
    castle: [],
    wall: [],
    battle: null,
    hand: [],
    deck: [],
    discard: [],
  },

  turn: 'player',
  actionUsed: false,
  phase: 'start',
  battleRolls: null,         // { player: number, cpu: number } | null
  pendingBattleResult: null, // 'player' | 'cpu' | 'draw' | null
  magiaUsedThisTurn: null,   // magia id used this turn, or null
  magiaUsedLastTurn: null,   // magia id used last turn (blocked next turn)
  cpuMagiaUsedThisTurn: null, // CPU version of the above (tracked separately:
  cpuMagiaUsedLastTurn: null, // CPU using a magia must not block the player's)
  bossMode: false, // hidden boss "Metamore Beast": CPU cards all count as lv2
                   // and its wall starts face-up (set via init opts).

  init(playerCounts, cpuCounts, playerLv2Counts = {}, opts = {}) {
    cardIdCounter = 0;
    this.turn = 'player';
    this.actionUsed = false;
    this.phase = 'start';
    this.battleRolls = null;
    this.pendingBattleResult = null;
    this.magiaUsedThisTurn = null;
    this.magiaUsedLastTurn = null;
    this.cpuMagiaUsedThisTurn = null;
    this.cpuMagiaUsedLastTurn = null;
    this.bossMode = !!opts.bossMode;

    const playerDeck = buildDeck(playerCounts, playerLv2Counts);
    const cpuDeck    = buildDeck(cpuCounts || { fire: 6, water: 6, plant: 6, light: 6, dark: 6 });

    this.player = this._setup(playerDeck);
    this.cpu    = this._setup(cpuDeck);
    if (this.bossMode) {
      // メタモルビースト：ウォールは初めから全てオープン（表向き）。
      // 城は通常通り裏向き、バトルカードも通常のセットアップ通り
      // （裏向きのまま。resolveBattle で表になる）。
      this.cpu.wall.forEach(c => { if (c) c.faceUp = true; });
    }
  },

  _setup(deck) {
    const castle = deck.splice(0, 6);
    const wall   = deck.splice(0, 5);
    const battle = deck.splice(0, 1)[0];
    return { castle, wall, battle, hand: [], deck, discard: [] };
  },

  drawCard(side) {
    const s = this[side];
    if (s.deck.length === 0) {
      if (s.discard.length === 0) return false;
      s.deck = shuffle(s.discard);
      s.discard = [];
      s.deck.forEach(c => { c.faceUp = false; });
    }
    const card = s.deck.shift();
    card.faceUp = true;
    s.hand.push(card);
    return true;
  },

  releaseFromCastle(side, count = 1) {
    const s = this[side];
    for (let i = 0; i < count; i++) {
      if (s.castle.length === 0) break;
      const card = s.castle.pop();
      card.faceUp = true;
      s.hand.push(card);
    }
  },

  isGameOver() {
    if (this.player.castle.length === 0) return 'player';
    if (this.cpu.castle.length === 0) return 'cpu';
    return null;
  },
};

export { GameState, ELEMENTS, shuffle };
