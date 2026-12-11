(() => {
  // game/state.js
  var ELEMENTS = {
    fire: { label: "\u706B", color: "#FF0000", prefix: "fire-lv1", count: 10 },
    water: { label: "\u6C34", color: "#0000FF", prefix: "water-lv1", count: 10 },
    plant: { label: "\u8349", color: "#00AA00", prefix: "plant-lv1", count: 10 },
    light: { label: "\u5149", color: "#FFD700", prefix: "light", count: 10 },
    dark: { label: "\u95C7", color: "#800080", prefix: "dark", count: 10 }
  };
  var cardIdCounter = 0;
  function makeCard(element, imageFile) {
    return { id: cardIdCounter++, element, image: imageFile, faceUp: false };
  }
  function buildFullPool() {
    const pool = {};
    for (const [elem, info] of Object.entries(ELEMENTS)) {
      pool[elem] = [];
      for (let i = 1; i <= info.count; i++) {
        const n = String(i).padStart(2, "0");
        pool[elem].push(`cards/${info.prefix}-${n}.png`);
      }
    }
    return pool;
  }
  var LV2_IMAGE_COUNTS = { fire: 1, water: 2, plant: 4 };
  function buildLv2Pool() {
    const pool = {};
    for (const [elem, count] of Object.entries(LV2_IMAGE_COUNTS)) {
      pool[elem] = Array.from(
        { length: count },
        (_, i) => `cards/${elem}-lv2-${String(i + 1).padStart(2, "0")}.png`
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
    const pool = buildFullPool();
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
  var GameState = {
    screen: "title",
    deckCounts: { fire: 5, water: 5, plant: 5, light: 5, dark: 5 },
    deckLv2Counts: { fire: 0, water: 0, plant: 0 },
    player: {
      castle: [],
      wall: [],
      battle: null,
      hand: [],
      deck: [],
      discard: []
    },
    cpu: {
      castle: [],
      wall: [],
      battle: null,
      hand: [],
      deck: [],
      discard: []
    },
    turn: "player",
    actionUsed: false,
    phase: "start",
    battleRolls: null,
    // { player: number, cpu: number } | null
    pendingBattleResult: null,
    // 'player' | 'cpu' | 'draw' | null
    magiaUsedThisTurn: null,
    // magia id used this turn, or null
    magiaUsedLastTurn: null,
    // magia id used last turn (blocked next turn)
    cpuMagiaUsedThisTurn: null,
    // CPU version of the above (tracked separately:
    cpuMagiaUsedLastTurn: null,
    // CPU using a magia must not block the player's)
    bossMode: false,
    // hidden boss "Metamore Beast": CPU cards all count as lv2
    // and its wall starts face-up (set via init opts).
    init(playerCounts, cpuCounts, playerLv2Counts = {}, opts = {}) {
      cardIdCounter = 0;
      this.turn = "player";
      this.actionUsed = false;
      this.phase = "start";
      this.battleRolls = null;
      this.pendingBattleResult = null;
      this.magiaUsedThisTurn = null;
      this.magiaUsedLastTurn = null;
      this.cpuMagiaUsedThisTurn = null;
      this.cpuMagiaUsedLastTurn = null;
      this.bossMode = !!opts.bossMode;
      const playerDeck = buildDeck(playerCounts, playerLv2Counts);
      const cpuDeck = buildDeck(cpuCounts || { fire: 6, water: 6, plant: 6, light: 6, dark: 6 });
      this.player = this._setup(playerDeck);
      this.cpu = this._setup(cpuDeck);
      if (this.bossMode) {
        this.cpu.wall.forEach((c) => {
          if (c) c.faceUp = true;
        });
      }
    },
    _setup(deck) {
      const castle = deck.splice(0, 6);
      const wall = deck.splice(0, 5);
      const battle = deck.splice(0, 1)[0];
      return { castle, wall, battle, hand: [], deck, discard: [] };
    },
    drawCard(side) {
      const s = this[side];
      if (s.deck.length === 0) {
        if (s.discard.length === 0) return false;
        s.deck = shuffle(s.discard);
        s.discard = [];
        s.deck.forEach((c) => {
          c.faceUp = false;
        });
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
      if (this.player.castle.length === 0) return "player";
      if (this.cpu.castle.length === 0) return "cpu";
      return null;
    }
  };

  // game/session.js
  var LV2_CARDS = {
    fire: ["cards/fire-lv2-01.png"],
    water: ["cards/water-lv2-01.png", "cards/water-lv2-02.png"],
    plant: ["cards/plant-lv2-01.png", "cards/plant-lv2-02.png", "cards/plant-lv2-03.png", "cards/plant-lv2-04.png"]
  };
  var LV2_AVAILABLE = Object.fromEntries(
    Object.entries(LV2_CARDS).map(([e, arr]) => [e, arr.length])
  );
  var SessionState = {
    totalScore: 0,
    roundScores: [],
    currentRound: 1,
    lv2Unlocked: { fire: 0, water: 0, plant: 0 },
    lightMax: 5,
    darkMax: 5,
    pendingLv2: null,
    reset() {
      this.totalScore = 0;
      this.roundScores = [];
      this.currentRound = 1;
      this.lv2Unlocked = { fire: 0, water: 0, plant: 0 };
      this.lightMax = 5;
      this.darkMax = 5;
      this.pendingLv2 = null;
    },
    addWinScore(cpuCastleCount) {
      this.totalScore += cpuCastleCount;
      this.roundScores.push({ round: this.currentRound, score: cpuCastleCount });
      this.currentRound++;
      this.pendingLv2 = null;
    },
    isLv2AllUnlocked() {
      return Object.entries(LV2_AVAILABLE).every(([e, n]) => this.lv2Unlocked[e] >= n);
    },
    isAllRewardsMaxed() {
      return this.isLv2AllUnlocked() && this.lightMax >= 10 && this.darkMax >= 10;
    },
    pickNextLv2() {
      const pool = [];
      for (const [elem, cards] of Object.entries(LV2_CARDS)) {
        for (let i = this.lv2Unlocked[elem]; i < cards.length; i++) {
          pool.push({ element: elem, image: cards[i] });
        }
      }
      if (pool.length === 0) return null;
      this.pendingLv2 = pool[Math.floor(Math.random() * pool.length)];
      return this.pendingLv2;
    },
    applyRewardLv2() {
      if (!this.pendingLv2) return;
      this.lv2Unlocked[this.pendingLv2.element]++;
      this.pendingLv2 = null;
    },
    applyRewardLight() {
      if (this.lightMax < 10) this.lightMax++;
    },
    applyRewardDark() {
      if (this.darkMax < 10) this.darkMax++;
    }
  };

  // game/deck.js
  var TOTAL_REQUIRED = 30;
  var LV1_MIN = 5;
  function getDeckTotal(counts, lv2Counts) {
    const lv1 = Object.values(counts).reduce((a, b) => a + b, 0);
    const lv2 = Object.values(lv2Counts).reduce((a, b) => a + b, 0);
    return lv1 + lv2;
  }
  function renderDeckBuilder(counts, lv2Counts, onStart) {
    const container = document.getElementById("deck-builder");
    container.innerHTML = "";
    const title = document.createElement("h2");
    title.textContent = "Build Your Deck";
    container.appendChild(title);
    const totalEl = document.createElement("div");
    totalEl.className = "deck-total";
    container.appendChild(totalEl);
    const grid = document.createElement("div");
    grid.className = "deck-grid";
    container.appendChild(grid);
    const refreshers = [];
    function updateTotal() {
      const total = getDeckTotal(counts, lv2Counts);
      totalEl.innerHTML = `Total : <span>${total} / ${TOTAL_REQUIRED}</span>`;
      const btn = document.getElementById("deck-start-btn");
      if (btn) {
        btn.disabled = total !== TOTAL_REQUIRED;
        btn.classList.toggle("active", total === TOTAL_REQUIRED);
      }
      refreshers.forEach((fn) => fn());
    }
    for (const [elem, info] of Object.entries(ELEMENTS)) {
      const maxForElem = elem === "light" ? SessionState.lightMax : elem === "dark" ? SessionState.darkMax : Infinity;
      const col = document.createElement("div");
      col.className = "deck-col";
      const label = document.createElement("div");
      label.className = "deck-elem-label";
      label.style.color = info.color;
      label.textContent = `${info.label} \u2605`;
      const countDisplay = document.createElement("div");
      countDisplay.className = "deck-count-display";
      countDisplay.textContent = counts[elem];
      const plus = document.createElement("button");
      plus.textContent = "\uFF0B";
      plus.className = "deck-btn";
      const minus = document.createElement("button");
      minus.textContent = "\uFF0D";
      minus.className = "deck-btn";
      refreshers.push(() => {
        plus.disabled = getDeckTotal(counts, lv2Counts) >= TOTAL_REQUIRED || counts[elem] >= maxForElem;
        minus.disabled = counts[elem] <= LV1_MIN;
      });
      plus.addEventListener("click", () => {
        if (getDeckTotal(counts, lv2Counts) < TOTAL_REQUIRED && counts[elem] < maxForElem) {
          counts[elem]++;
          countDisplay.textContent = counts[elem];
          updateTotal();
        }
      });
      minus.addEventListener("click", () => {
        if (counts[elem] > LV1_MIN) {
          counts[elem]--;
          countDisplay.textContent = counts[elem];
          updateTotal();
        }
      });
      const btnRow = document.createElement("div");
      btnRow.className = "deck-btn-row";
      btnRow.append(plus, minus);
      col.append(label, countDisplay, btnRow);
      grid.appendChild(col);
    }
    const anyLv2Unlocked = Object.values(SessionState.lv2Unlocked).some((v) => v > 0);
    const lv2title = document.createElement("div");
    lv2title.style.cssText = "font-size:.75rem;text-align:center;margin-top:4px;";
    lv2title.style.color = anyLv2Unlocked ? "#ccc" : "#888";
    lv2title.textContent = anyLv2Unlocked ? "\u2605\u2605 \u30AB\u30FC\u30C9" : "\u2605\u2605 \u30AB\u30FC\u30C9\uFF08\u521D\u56DE\u30D7\u30EC\u30A4\u4F7F\u7528\u4E0D\u53EF\uFF09";
    container.appendChild(lv2title);
    const lv2grid = document.createElement("div");
    lv2grid.className = "deck-lv2-row";
    container.appendChild(lv2grid);
    for (const [elem, maxAvail] of Object.entries(LV2_AVAILABLE)) {
      const info = ELEMENTS[elem];
      const unlocked2 = SessionState.lv2Unlocked[elem];
      const isActive = unlocked2 > 0;
      const col = document.createElement("div");
      col.className = isActive ? "deck-col" : "deck-col deck-col-disabled";
      const label = document.createElement("div");
      label.className = "deck-elem-label";
      label.style.color = info.color;
      label.textContent = `${info.label} \u2605\u2605`;
      const plus = document.createElement("button");
      plus.textContent = "\uFF0B";
      plus.className = "deck-btn";
      const minus = document.createElement("button");
      minus.textContent = "\uFF0D";
      minus.className = "deck-btn";
      const btnRow = document.createElement("div");
      btnRow.className = "deck-btn-row";
      btnRow.append(plus, minus);
      if (isActive) {
        const countDisplay = document.createElement("div");
        countDisplay.className = "deck-count-display";
        countDisplay.textContent = lv2Counts[elem];
        refreshers.push(() => {
          plus.disabled = getDeckTotal(counts, lv2Counts) >= TOTAL_REQUIRED || lv2Counts[elem] >= unlocked2;
          minus.disabled = lv2Counts[elem] <= 0;
          countDisplay.textContent = lv2Counts[elem];
        });
        plus.addEventListener("click", () => {
          if (getDeckTotal(counts, lv2Counts) < TOTAL_REQUIRED && lv2Counts[elem] < unlocked2) {
            lv2Counts[elem]++;
            countDisplay.textContent = lv2Counts[elem];
            updateTotal();
          }
        });
        minus.addEventListener("click", () => {
          if (lv2Counts[elem] > 0) {
            lv2Counts[elem]--;
            countDisplay.textContent = lv2Counts[elem];
            updateTotal();
          }
        });
        col.append(label, countDisplay, btnRow);
      } else {
        plus.disabled = true;
        minus.disabled = true;
        const note = document.createElement("div");
        note.className = "deck-disabled-note";
        note.textContent = `0 / ${maxAvail}`;
        col.append(label, note, btnRow);
      }
      lv2grid.appendChild(col);
    }
    const startBtn = document.createElement("button");
    startBtn.id = "deck-start-btn";
    startBtn.textContent = "START";
    startBtn.disabled = true;
    startBtn.className = "start-btn";
    startBtn.addEventListener("click", () => {
      if (getDeckTotal(counts, lv2Counts) === TOTAL_REQUIRED) onStart();
    });
    container.appendChild(startBtn);
    updateTotal();
  }

  // game/battle.js
  function isLv2Card(card) {
    if (!card) return false;
    if (card.level === 2) return true;
    return typeof card.image === "string" && card.image.includes("-lv2-");
  }
  function getBattleMaxes(playerCard, cpuCard) {
    const base = getAffinity(playerCard?.element, cpuCard?.element);
    const cpuLv2 = isLv2Card(cpuCard) || GameState.bossMode && !!cpuCard;
    return {
      playerMax: base.playerMax * (isLv2Card(playerCard) ? 2 : 1),
      cpuMax: base.cpuMax * (cpuLv2 ? 2 : 1)
    };
  }
  function getAffinity(playerElem, cpuElem) {
    const LIGHT_DARK2 = ["light", "dark"];
    const BASIC2 = ["fire", "water", "plant"];
    if (LIGHT_DARK2.includes(playerElem) && BASIC2.includes(cpuElem)) return { playerMax: 200, cpuMax: 100 };
    if (LIGHT_DARK2.includes(cpuElem) && BASIC2.includes(playerElem)) return { playerMax: 100, cpuMax: 200 };
    if (LIGHT_DARK2.includes(playerElem) && LIGHT_DARK2.includes(cpuElem)) return { playerMax: 200, cpuMax: 200 };
    const beats = { fire: "plant", plant: "water", water: "fire" };
    if (beats[playerElem] === cpuElem) return { playerMax: 200, cpuMax: 100 };
    if (beats[cpuElem] === playerElem) return { playerMax: 100, cpuMax: 200 };
    return { playerMax: 100, cpuMax: 100 };
  }
  function resolveBattle() {
    const p = GameState.player;
    const c = GameState.cpu;
    const playerCard = p.battle;
    const cpuCard = c.battle;
    if (!playerCard || !cpuCard) return null;
    playerCard.faceUp = true;
    cpuCard.faceUp = true;
    const { playerMax, cpuMax } = getBattleMaxes(playerCard, cpuCard);
    const playerRoll = Math.floor(Math.random() * playerMax) + 1;
    const cpuRoll = Math.floor(Math.random() * cpuMax) + 1;
    function releaseCount(loserCard) {
      return loserCard.element === "light" || loserCard.element === "dark" ? 2 : 1;
    }
    let outcome;
    if (playerRoll > cpuRoll) {
      outcome = "player";
      c.discard.push(cpuCard);
      c.battle = null;
      GameState.releaseFromCastle("player", releaseCount(cpuCard));
    } else if (cpuRoll > playerRoll) {
      outcome = "cpu";
      p.discard.push(playerCard);
      p.battle = null;
      GameState.releaseFromCastle("cpu", releaseCount(playerCard));
    } else {
      outcome = "draw";
      p.discard.push(playerCard);
      c.discard.push(cpuCard);
      p.battle = null;
      c.battle = null;
    }
    GameState.battleRolls = { player: playerRoll, cpu: cpuRoll };
    GameState.pendingBattleResult = outcome;
    return { playerRoll, cpuRoll, outcome };
  }

  // game/magia.js
  var BASIC_ELEMS = ["fire", "water", "plant"];
  var isBasic = (elem) => BASIC_ELEMS.includes(elem);
  var MAGIA_DEFS = [
    {
      id: "five_card",
      name: "5\u30AB\u30FC\u30C9",
      effectName: "\u30AD\u30E3\u30C3\u30B9\u30EB\u30D3\u30C3\u30AF\u30D0\u30F3",
      btnLabel: "5 Card : Castle Big Bang",
      handCost: 4,
      needsTarget: false,
      check(cards) {
        if (cards.length !== 5) return false;
        const elem = cards[0].element;
        if (elem === "light" || elem === "dark") return false;
        return cards.every((c) => c.element === elem);
      }
    },
    {
      id: "four_card",
      name: "4\u30AB\u30FC\u30C9",
      effectName: "\u30D5\u30A9\u30FC\u30E6\u30FC",
      btnLabel: "4 Card : For You",
      handCost: 4,
      needsTarget: false,
      check(cards) {
        if (cards.length !== 4) return false;
        const elem = cards[0].element;
        if (!isBasic(elem)) return false;
        return cards.every((c) => c.element === elem);
      }
    },
    {
      id: "full_house",
      name: "\u30D5\u30EB\u30CF\u30A6\u30B9",
      effectName: "\u30DF\u30B7\u30A7\u30EB\u30D0\u30FC\u30F3",
      btnLabel: "Full House : Michel Burn",
      handCost: 3,
      needsTarget: true,
      // choose enemy wall card to swap with battle
      check(cards) {
        if (cards.length !== 5) return false;
        const counts = {};
        for (const c of cards) counts[c.element] = (counts[c.element] || 0) + 1;
        const vals = Object.values(counts).sort((a, b) => b - a);
        if (!(vals.length === 2 && vals[0] === 3 && vals[1] === 2)) return false;
        return Object.keys(counts).every(isBasic);
      }
    },
    {
      id: "straight",
      name: "\u30B9\u30C8\u30EC\u30FC\u30C8",
      effectName: "\u30B8\u30E3\u30A4\u30FC\u30ED",
      btnLabel: "Straight : Jairo",
      handCost: null,
      // all hand cards
      needsTarget: false,
      check(cards) {
        if (cards.length !== 5) return false;
        return new Set(cards.map((c) => c.element)).size === 5;
      }
    },
    {
      id: "three_card",
      name: "3\u30AB\u30FC\u30C9",
      effectName: "\u30B7\u30E3\u30C9\u30A6\u30B3\u30F3\u30C8\u30ED\u30FC\u30EB",
      btnLabel: "3 Card : Shadow Control",
      handCost: 3,
      needsTarget: true,
      // choose enemy face-up card to flip down
      check(cards) {
        if (cards.length !== 3) return false;
        const elem = cards[0].element;
        if (!isBasic(elem)) return false;
        return cards.every((c) => c.element === elem);
      }
    },
    {
      id: "two_pair",
      name: "2\u30DA\u30A2",
      effectName: "\u30A4\u30F3\u30D5\u30A7\u30EB\u30CE\u30C7\u30B9\u30C8\u30ED\u30A4",
      btnLabel: "2 Pair : Inferno Destroy",
      handCost: 3,
      needsTarget: true,
      // choose enemy wall/battle card to destroy
      check(cards) {
        if (cards.length !== 4) return false;
        const counts = {};
        for (const c of cards) counts[c.element] = (counts[c.element] || 0) + 1;
        const vals = Object.values(counts);
        if (!(vals.length === 2 && vals.every((v) => v === 2))) return false;
        return Object.keys(counts).every(isBasic);
      }
    },
    {
      id: "one_pair",
      name: "1\u30DA\u30A2",
      effectName: "\u30A8\u30EC\u30E1\u30F3\u30BF\u30EB\u30D6\u30FC\u30B9\u30C8",
      btnLabel: "1 Pair : Elemental Boost",
      handCost: 2,
      needsTarget: false,
      check(cards) {
        if (cards.length !== 2) return false;
        if (!isBasic(cards[0].element)) return false;
        return cards[0].element === cards[1].element;
      }
    }
  ];
  function checkMagia(selectedCards) {
    if (selectedCards.length === 0) return null;
    if (!selectedCards.every((c) => c.faceUp)) return null;
    for (const def of MAGIA_DEFS) {
      if (def.check(selectedCards)) return def;
    }
    return null;
  }
  function checkMagiaOptions(selectedCards) {
    if (selectedCards.length === 0) return [];
    if (!selectedCards.every((c) => c.faceUp)) return [];
    const matches = [];
    for (const def of MAGIA_DEFS) {
      if (def.check(selectedCards)) matches.push(def);
    }
    if (selectedCards.length === 4) {
      const allSame = selectedCards.every((c) => c.element === selectedCards[0].element);
      if (allSame && isBasic(selectedCards[0].element) && !matches.some((d) => d.id === "two_pair")) {
        matches.push(MAGIA_DEFS.find((d) => d.id === "two_pair"));
      }
    }
    if (selectedCards.length === 5) {
      const elem = selectedCards[0].element;
      const allSame = selectedCards.every((c) => c.element === elem);
      if (allSame && elem !== "light" && elem !== "dark" && !matches.some((d) => d.id === "full_house")) {
        matches.push(MAGIA_DEFS.find((d) => d.id === "full_house"));
      }
    }
    return matches;
  }
  function canAffordMagia(def, side = "player") {
    const n = GameState[side].hand.length;
    return def.handCost === null ? n > 0 : n >= def.handCost;
  }
  function isMagiaBlocked(def) {
    return GameState.magiaUsedLastTurn === def.id;
  }
  function executeMagia(def, target = null, side = "player", paidIndices = null) {
    const self = GameState[side];
    const enemy = GameState[side === "player" ? "cpu" : "player"];
    const cost = def.handCost === null ? self.hand.length : def.handCost;
    const chosen = _validPaidIndices(paidIndices, cost, self.hand.length);
    if (chosen) {
      const paid = chosen.map((i) => self.hand[i]);
      chosen.forEach((i) => self.hand.splice(i, 1));
      self.discard.push(...paid);
    } else {
      self.discard.push(...self.hand.splice(self.hand.length - cost, cost));
    }
    switch (def.id) {
      case "one_pair":
        GameState.drawCard(side);
        break;
      case "two_pair":
        if (target) _destroyAndFill(target, enemy);
        break;
      case "three_card":
        if (target) target.faceUp = false;
        break;
      case "straight":
        enemy.discard.push(...enemy.hand.splice(0));
        break;
      case "full_house":
        if (target) _swapEnemyWallBattle(target, enemy);
        break;
      case "four_card":
        for (let i = 0; i < 2; i++) {
          if (enemy.hand.length === 0) break;
          const idx = Math.floor(Math.random() * enemy.hand.length);
          const card = enemy.hand.splice(idx, 1)[0];
          card.faceUp = false;
          enemy.castle.push(card);
        }
        break;
      case "five_card":
        GameState.releaseFromCastle(side, 3);
        break;
    }
    if (side === "player") GameState.magiaUsedThisTurn = def.id;
  }
  function _validPaidIndices(paidIndices, cost, handLength) {
    if (!Array.isArray(paidIndices) || paidIndices.length !== cost) return null;
    if (cost === 0) return null;
    const uniq = new Set(paidIndices);
    if (uniq.size !== cost) return null;
    for (const i of paidIndices) {
      if (!Number.isInteger(i) || i < 0 || i >= handLength) return null;
    }
    return [...paidIndices].sort((a, b) => b - a);
  }
  function _destroyAndFill(target, cpu) {
    if (cpu.battle === target) {
      cpu.discard.push(target);
      cpu.battle = null;
      if (cpu.hand.length > 0) {
        const idx = Math.floor(Math.random() * cpu.hand.length);
        cpu.battle = cpu.hand.splice(idx, 1)[0];
      }
    } else {
      const wi = cpu.wall.findIndex((c) => c === target);
      if (wi !== -1) {
        cpu.discard.push(target);
        cpu.wall[wi] = null;
        if (cpu.hand.length > 0) {
          const idx = Math.floor(Math.random() * cpu.hand.length);
          cpu.wall[wi] = cpu.hand.splice(idx, 1)[0];
        }
      }
    }
  }
  function _swapEnemyWallBattle(wallCard, cpu) {
    const wi = cpu.wall.findIndex((c) => c === wallCard);
    if (wi === -1) return;
    const tmp = cpu.battle;
    cpu.battle = wallCard;
    cpu.wall[wi] = tmp;
  }

  // game/cpu.js
  var CPU_DIFFICULTIES = {
    mercenary: {
      id: "mercenary",
      label: "\u50AD\u5175",
      desc: "\u521D\u5FC3\u8005\u5411\u3051\u3002MAGIA\u306F\u3081\u3063\u305F\u306B\u4F7F\u308F\u305A\u3001\u306E\u3093\u3073\u308A\u6226\u3046\u3002",
      flipChance: 0.35,
      magiaChance: 0.4,
      useOnePair: false,
      place33: 0.25,
      swap32: 0.3,
      aggressive33: false
    },
    knight: {
      id: "knight",
      label: "\u9A0E\u58EB",
      desc: "\u30D0\u30E9\u30F3\u30B9\u578B\u3002MAGIA\u30FB\u914D\u7F6E\u30FB\u5165\u308C\u66FF\u3048\u3092\u307B\u3069\u3088\u304F\u4F7F\u3046\u3002",
      flipChance: 0.8,
      magiaChance: 0.85,
      useOnePair: true,
      place33: 0.6,
      swap32: 0.7,
      aggressive33: false
    },
    general: {
      id: "general",
      label: "\u5C06\u8ECD",
      desc: "\u624B\u5F37\u3044\u3002MAGIA\u3092\u7A4D\u6975\u7684\u306B\u4F7F\u3044\u3001\u4E0D\u5229\u306ABATTLE\u306F\u907F\u3051\u308B\u3002",
      flipChance: 0.95,
      magiaChance: 1,
      useOnePair: true,
      place33: 0.85,
      swap32: 1,
      aggressive33: true
    },
    // Hidden boss "Metamore Beast" (unlocked by a secret command on the
    // title screen; see main.js). General-level AI or better: never misses
    // a flip, always uses MAGIA when the situation allows, always swaps
    // away from a bad battle. Its deck is all-lv2 and its wall starts
    // face-up (GameState.bossMode), so the difficulty here is the AI side.
    beast: {
      id: "beast",
      label: "\u30E1\u30BF\u30E2\u30EB\u30D3\u30FC\u30B9\u30C8",
      desc: "\u96A0\u3057\u30DC\u30B9\u3002\u6700\u5F37\u306E\u30C7\u30C3\u30AD\u3068\u6700\u5F37\u306E\u5224\u65AD\u3002\u6CB9\u65AD\u3059\u308C\u3070\u4E00\u77AC\u3067\u57CE\u304C\u843D\u3061\u308B\u3002",
      flipChance: 1,
      magiaChance: 1,
      useOnePair: true,
      place33: 0.9,
      swap32: 1,
      aggressive33: true
    }
  };
  var cpuDifficultyId = "knight";
  function setCpuDifficulty(id) {
    if (CPU_DIFFICULTIES[id]) cpuDifficultyId = id;
  }
  function getCpuDifficulty() {
    return CPU_DIFFICULTIES[cpuDifficultyId];
  }
  function elemLabel(elem) {
    return ELEMENTS[elem]?.label || elem;
  }
  function getAffinity2(cpuCard, playerCard) {
    const { playerMax, cpuMax } = getBattleMaxes(playerCard, cpuCard);
    if (cpuMax > playerMax) return "favorable";
    if (cpuMax < playerMax) return "unfavorable";
    return "neutral";
  }
  function getDef(id) {
    return MAGIA_DEFS.find((d) => d.id === id);
  }
  var BASIC_ELEMS2 = ["fire", "water", "plant"];
  var isBasic2 = (elem) => BASIC_ELEMS2.includes(elem);
  function cpuFindMagia() {
    const faceUp = GameState.cpu.wall.filter((c) => c && c.faceUp);
    if (faceUp.length < 2) return [];
    const byElem = {};
    for (const c of faceUp) (byElem[c.element] ??= []).push(c);
    const elems = Object.keys(byElem);
    const basicElems = elems.filter(isBasic2);
    const blockedId = GameState.cpuMagiaUsedLastTurn;
    const out = [];
    const push = (id, cards) => {
      if (id !== blockedId) out.push({ def: getDef(id), cards });
    };
    for (const e of basicElems)
      if (byElem[e].length >= 5) push("five_card", byElem[e].slice(0, 5));
    for (const e of basicElems)
      if (byElem[e].length >= 4) push("four_card", byElem[e].slice(0, 4));
    for (const e3 of basicElems.filter((e) => byElem[e].length >= 3)) {
      const e2 = basicElems.find((e) => e !== e3 && byElem[e].length >= 2);
      if (e2) push("full_house", [...byElem[e3].slice(0, 3), ...byElem[e2].slice(0, 2)]);
    }
    if (faceUp.length >= 5 && elems.length === 5)
      push("straight", elems.map((e) => byElem[e][0]));
    for (const e of basicElems)
      if (byElem[e].length >= 3) push("three_card", byElem[e].slice(0, 3));
    const pairElems = basicElems.filter((e) => byElem[e].length >= 2);
    if (pairElems.length >= 2) push("two_pair", [
      ...byElem[pairElems[0]].slice(0, 2),
      ...byElem[pairElems[1]].slice(0, 2)
    ]);
    for (const e of basicElems)
      if (byElem[e].length >= 2) push("one_pair", byElem[e].slice(0, 2));
    return out;
  }
  function playerMagiaThreatCard() {
    const player = GameState.player;
    const byElem = {};
    for (const c of player.wall) {
      if (c && c.faceUp && isBasic2(c.element)) (byElem[c.element] ??= []).push(c);
    }
    for (const e of Object.keys(byElem)) {
      if (byElem[e].length >= 3) return byElem[e][0];
    }
    return null;
  }
  function shouldUseMagia(def, affinity, cards) {
    const cpu = GameState.cpu;
    const player = GameState.player;
    const diff = getCpuDifficulty();
    if (!canAffordMagia(def, "cpu")) return false;
    switch (def.id) {
      case "five_card":
        return Math.random() < diff.magiaChance;
      case "four_card":
        return (player.castle.length <= 4 || cpu.castle.length - player.castle.length >= 2) && Math.random() < diff.magiaChance;
      case "full_house": {
        const badBattle = player.battle?.faceUp && affinity === "unfavorable";
        return (badBattle || playerMagiaThreatCard()) && Math.random() < diff.magiaChance;
      }
      case "straight":
        return player.hand.length > cpu.hand.length && Math.random() < diff.magiaChance;
      case "three_card":
        return !!playerMagiaThreatCard() && Math.random() < diff.magiaChance;
      case "two_pair": {
        const badBattle = player.battle?.faceUp && affinity === "unfavorable";
        return (badBattle || playerMagiaThreatCard()) && Math.random() < diff.magiaChance;
      }
      case "one_pair": {
        const elem = cards?.[0]?.element;
        if (!elem) return false;
        const faceUpCount = cpu.wall.filter((c) => c && c.faceUp && c.element === elem).length;
        const hasNextInHand = cpu.hand.some((c) => c.element === elem);
        return diff.useOnePair && faceUpCount >= 2 && faceUpCount <= 4 && !hasNextInHand && cpu.hand.length >= 5;
      }
      default:
        return false;
    }
  }
  function cpuPickMagia(affinity) {
    for (const { def, cards } of cpuFindMagia()) {
      if (!shouldUseMagia(def, affinity, cards)) continue;
      const target = def.needsTarget ? cpuChooseTarget(def, affinity) : null;
      if (def.needsTarget && !target) continue;
      return { def, target };
    }
    return null;
  }
  function cpuDecidePostActionMagia() {
    const cpu = GameState.cpu;
    const player = GameState.player;
    const affinity = cpu.battle && player.battle?.faceUp ? getAffinity2(cpu.battle, player.battle) : "neutral";
    const HIGH_VALUE = ["five_card", "four_card", "full_house", "straight"];
    for (const { def, cards } of cpuFindMagia()) {
      if (!HIGH_VALUE.includes(def.id)) continue;
      if (!shouldUseMagia(def, affinity, cards)) continue;
      const target = def.needsTarget ? cpuChooseTarget(def, affinity) : null;
      if (def.needsTarget && !target) continue;
      return { def, target };
    }
    return null;
  }
  function cpuChooseTarget(def, affinity) {
    const player = GameState.player;
    if (def.id === "two_pair") {
      if (player.battle?.faceUp && affinity === "unfavorable") return player.battle;
      return playerMagiaThreatCard() ?? player.wall.find((c) => c && c.faceUp) ?? player.battle ?? player.wall.find((c) => c) ?? null;
    }
    if (def.id === "three_card") {
      return playerMagiaThreatCard() ?? player.wall.find((c) => c && c.faceUp) ?? null;
    }
    if (def.id === "full_house") {
      return playerMagiaThreatCard() ?? player.wall.find((c) => c && c.faceUp) ?? player.wall.find((c) => c) ?? null;
    }
    return null;
  }
  function findSwapCandidate(playerCard) {
    if (!playerCard) return null;
    const diff = getCpuDifficulty();
    const scored = GameState.cpu.wall.map((c, i) => ({ c, i })).filter((x) => x.c);
    const good = scored.filter(({ c }) => {
      const a = getAffinity2(c, playerCard);
      return a === "favorable" || (diff.id === "general" || diff.id === "beast") && a === "neutral";
    });
    if (good.length === 0) return null;
    const faceUp = good.filter(({ c }) => c.faceUp);
    const pool = faceUp.length ? faceUp : good;
    return pool[Math.floor(Math.random() * pool.length)].i;
  }
  function findBigBangSetup() {
    const cpu = GameState.cpu;
    const player = GameState.player;
    const diff = getCpuDifficulty();
    const wall = cpu.wall;
    const faceUpElems = wall.filter((c) => c && c.faceUp).map((c) => c.element);
    for (const elem of BASIC_ELEMS2) {
      if (faceUpElems.filter((e) => e === elem).length !== 4) continue;
      const fifthIdx = wall.findIndex((c) => !(c && c.faceUp && c.element === elem));
      if (fifthIdx === -1) continue;
      const fifth = wall[fifthIdx];
      if (fifth && !fifth.faceUp && fifth.element === elem) {
        return { type: "3-1", index: fifthIdx };
      }
      const handIdx = cpu.hand.findIndex((c) => c.element === elem);
      if (handIdx === -1) continue;
      if (!fifth) {
        return { type: "3-3", handIndex: handIdx, wallIndex: fifthIdx, faceUp: true };
      }
      if (diff.id === "mercenary") continue;
      if (cpu.hand.length < 5) continue;
      const release = fifth.element === "light" || fifth.element === "dark" ? 2 : 1;
      if (player.castle.length - release <= 0) continue;
      return { type: "3-3", handIndex: handIdx, wallIndex: fifthIdx, faceUp: true };
    }
    return null;
  }
  function findPlace33() {
    const cpu = GameState.cpu;
    if (cpu.hand.length === 0) return null;
    const wall = cpu.wall;
    const faceUpElems = wall.filter((c) => c && c.faceUp).map((c) => c.element);
    const emptySlots = wall.map((c, i) => ({ c, i })).filter((x) => !x.c).map((x) => x.i);
    if (emptySlots.length > 0) {
      const slot = emptySlots[0];
      const matchIdx = cpu.hand.findIndex((c) => faceUpElems.includes(c.element));
      if (matchIdx !== -1) return { handIndex: matchIdx, wallIndex: slot, faceUp: true };
      return { handIndex: Math.floor(Math.random() * cpu.hand.length), wallIndex: slot, faceUp: false };
    }
    if (getCpuDifficulty().aggressive33) {
      const candidates = [];
      for (let i = 0; i < wall.length; i++) {
        const existing = wall[i];
        if (!existing) continue;
        if (existing.element === "light" || existing.element === "dark") continue;
        const sameCount = faceUpElems.filter((e) => e === existing.element).length;
        const handMatch = cpu.hand.findIndex((c) => c.element === existing.element);
        if (sameCount < 2 || handMatch === -1) continue;
        for (let j = 0; j < wall.length; j++) {
          const victim = wall[j];
          if (!victim) continue;
          if (victim.faceUp && victim.element === existing.element) continue;
          if (victim.element === "light" || victim.element === "dark") continue;
          candidates.push({ handIndex: handMatch, wallIndex: j, faceUp: true });
        }
      }
      if (candidates.length > 0 && GameState.player.castle.length - 1 > 0) {
        return candidates[Math.floor(Math.random() * candidates.length)];
      }
    }
    return null;
  }
  function tryFlip31(diff) {
    const faceDownSlots = GameState.cpu.wall.map((c, i) => ({ c, i })).filter((x) => x.c && !x.c.faceUp);
    if (faceDownSlots.length === 0 || Math.random() >= diff.flipChance) return null;
    const faceUpElems = GameState.cpu.wall.filter((c) => c && c.faceUp).map((c) => c.element);
    const matching = faceDownSlots.filter((x) => faceUpElems.includes(x.c.element));
    const pool = matching.length ? matching : faceDownSlots;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return { type: "3-1", index: chosen.i };
  }
  function cpuDecide() {
    const cpu = GameState.cpu;
    const player = GameState.player;
    const diff = getCpuDifficulty();
    const affinity = cpu.battle && player.battle?.faceUp ? getAffinity2(cpu.battle, player.battle) : "neutral";
    const setup = findBigBangSetup();
    if (setup) {
      return { magia: null, action: setup, shouldBattle: false };
    }
    const magia = cpuPickMagia(affinity);
    let action = null;
    let shouldBattle = false;
    if (affinity === "favorable" && cpu.battle && player.battle) {
      shouldBattle = true;
    } else if (affinity === "unfavorable") {
      if (cpu.battle && player.battle && Math.random() < diff.swap32) {
        const swapIdx = findSwapCandidate(player.battle);
        if (swapIdx !== null) {
          return { magia, action: { type: "3-2", index: swapIdx }, shouldBattle: false };
        }
      }
      if (Math.random() < diff.place33) {
        const place = findPlace33();
        if (place) return { magia, action: { type: "3-3", ...place }, shouldBattle: false };
      }
      const flipped = tryFlip31(diff);
      if (flipped) return { magia, action: flipped, shouldBattle: false };
      if (cpu.battle && player.battle) shouldBattle = true;
    } else {
      if (Math.random() < diff.place33) {
        const place = findPlace33();
        if (place) {
          action = { type: "3-3", ...place };
          return { magia, action, shouldBattle: false };
        }
      }
      const flipped = tryFlip31(diff);
      if (flipped) {
        action = flipped;
        return { magia, action, shouldBattle: false };
      }
      if (cpu.battle && player.battle) shouldBattle = true;
    }
    return { magia, action, shouldBattle };
  }
  function cpuUseMagia({ def, target }) {
    executeMagia(def, target, "cpu");
    GameState.cpuMagiaUsedThisTurn = def.id;
  }
  function cpuPlace33(handIndex, wallIndex, faceUp) {
    const c = GameState.cpu;
    const handCard = c.hand[handIndex];
    if (!handCard) return { success: false, releaseCount: 0 };
    c.hand.splice(handIndex, 1);
    let releaseCount = 0;
    const existing = c.wall[wallIndex] ?? null;
    if (existing) {
      c.discard.push(existing);
      handCard.faceUp = faceUp;
      if (faceUp) {
        releaseCount = existing.element === "light" || existing.element === "dark" ? 2 : 1;
      }
    } else {
      handCard.faceUp = faceUp;
    }
    c.wall[wallIndex] = handCard;
    if (releaseCount > 0) GameState.releaseFromCastle("player", releaseCount);
    return { success: true, releaseCount };
  }
  function cpuSwap32(wallIndex) {
    const c = GameState.cpu;
    const wallCard = c.wall[wallIndex] ?? null;
    const battleCard = c.battle ?? null;
    c.battle = wallCard;
    c.wall[wallIndex] = battleCard;
  }
  function describeCpuAction(action) {
    if (!action) return null;
    const cpu = GameState.cpu;
    switch (action.type) {
      case "flip_battle":
        return "BATTLE\u30AB\u30FC\u30C9\u3092\u8868\u306B\u3057\u305F";
      case "3-1": {
        const c = cpu.wall[action.index];
        return c ? `WALL\u306E${elemLabel(c.element)}\u3092\u8868\u306B\u3057\u305F` : "WALL\u306E\u30AB\u30FC\u30C9\u3092\u8868\u306B\u3057\u305F";
      }
      case "3-2": {
        const c = cpu.battle;
        return c ? `BATTLE\u3068WALL\u306E${elemLabel(c.element)}\u3092\u5165\u308C\u66FF\u3048\u305F` : "BATTLE\u3068WALL\u3092\u5165\u308C\u66FF\u3048\u305F";
      }
      case "3-3": {
        const c = cpu.wall[action.wallIndex];
        return c ? `\u624B\u672D\u306E${elemLabel(c.element)}\u3092WALL\u306B${action.faceUp ? "\u8868" : "\u88CF"}\u3067\u914D\u7F6E\u3057\u305F` : "\u624B\u672D\u3092WALL\u306B\u914D\u7F6E\u3057\u305F";
      }
      default:
        return null;
    }
  }

  // game/log.js
  var MAX_ENTRIES = 40;
  var BattleLog = {
    entries: [],
    _listeners: /* @__PURE__ */ new Set(),
    add(text, kind = "info") {
      this.entries.push({ text, kind, at: Date.now() });
      if (this.entries.length > MAX_ENTRIES) {
        this.entries.splice(0, this.entries.length - MAX_ENTRIES);
      }
      this._listeners.forEach((fn) => {
        try {
          fn();
        } catch (e) {
        }
      });
    },
    clear() {
      this.entries = [];
      this._listeners.forEach((fn) => {
        try {
          fn();
        } catch (e) {
        }
      });
    },
    subscribe(fn) {
      this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }
  };

  // game/turn.js
  var _renderBoard = null;
  function setRenderCallback(fn) {
    _renderBoard = fn;
  }
  function willRefill(side) {
    const s = GameState[side];
    return s.deck.length === 0 && s.discard.length > 0;
  }
  function elemLabel2(elem) {
    return ELEMENTS[elem]?.label || elem;
  }
  function cpuTakeFromWall() {
    GameState.cpu.wall = GameState.cpu.wall.filter((c) => c);
    if (GameState.cpu.wall.length > 0) {
      GameState.cpu.battle = GameState.cpu.wall.shift();
    }
  }
  function startPlayerTurn() {
    GameState.magiaUsedLastTurn = GameState.magiaUsedThisTurn;
    GameState.magiaUsedThisTurn = null;
    GameState.actionUsed = false;
    const needsFill = !GameState.player.battle;
    const wallHasCards = GameState.player.wall.some((c) => c);
    if (needsFill && wallHasCards) {
      GameState.phase = "fillBattle";
      _renderBoard?.();
      return;
    }
    GameState.phase = "action";
    if (willRefill("player")) BattleLog.add("DECK\u304C0\u679A\u306E\u305F\u3081DISCARD\u3092\u30B7\u30E3\u30C3\u30D5\u30EB\u3057\u3066\u88DC\u586B", "info");
    const drew = GameState.drawCard("player");
    if (drew) BattleLog.add("\u3042\u306A\u305F\u306E\u30BF\u30FC\u30F3\uFF1A\u30AB\u30FC\u30C9\u30921\u679A\u5F15\u3044\u305F", "player");
    _renderBoard?.();
  }
  function completeBattleFill(wallIdx) {
    if (GameState.phase !== "fillBattle") return false;
    const wall = GameState.player.wall;
    const card = wall[wallIdx];
    if (!card) return false;
    BattleLog.add(`BATTLE\u306BWALL\u306E${elemLabel2(card.element)}\u3092\u914D\u7F6E\u3057\u305F`, "player");
    GameState.player.battle = card;
    wall[wallIdx] = null;
    GameState.phase = "action";
    if (!GameState.actionUsed) {
      if (willRefill("player")) BattleLog.add("DECK\u304C0\u679A\u306E\u305F\u3081DISCARD\u3092\u30B7\u30E3\u30C3\u30D5\u30EB\u3057\u3066\u88DC\u586B", "info");
      const drew = GameState.drawCard("player");
      if (drew) BattleLog.add("\u30AB\u30FC\u30C9\u30921\u679A\u5F15\u3044\u305F", "player");
    }
    _renderBoard?.();
    return true;
  }
  function endPlayerTurn() {
    if (GameState.phase === "cpu") return;
    GameState.phase = "cpu";
    _renderBoard?.();
    setTimeout(doCpuTurn, 1200);
  }
  function doCpuTurn() {
    GameState.turn = "cpu";
    GameState.actionUsed = false;
    GameState.battleRolls = null;
    GameState.pendingBattleResult = null;
    GameState.cpuMagiaUsedLastTurn = GameState.cpuMagiaUsedThisTurn;
    GameState.cpuMagiaUsedThisTurn = null;
    if (!GameState.cpu.battle) cpuTakeFromWall();
    if (willRefill("cpu")) BattleLog.add("CPU\uFF1ADECK\u304C0\u679A\u306E\u305F\u3081DISCARD\u3092\u30B7\u30E3\u30C3\u30D5\u30EB\u3057\u3066\u88DC\u586B", "info");
    const drew = GameState.drawCard("cpu");
    if (drew) BattleLog.add("CPU\u306E\u30BF\u30FC\u30F3\uFF1A\u30AB\u30FC\u30C9\u30921\u679A\u5F15\u3044\u305F", "cpu");
    const winner = GameState.isGameOver();
    if (winner) {
      _renderBoard?.();
      return;
    }
    const { magia, action, shouldBattle } = cpuDecide();
    if (magia) {
      cpuUseMagia(magia);
      BattleLog.add(`CPU\uFF1ACASTLE MAGIA\u300C${magia.def.name}\uFF08${magia.def.effectName}\uFF09\u300D\u3092\u767A\u52D5\uFF01`, "cpu");
    }
    if (action?.type === "3-1") {
      GameState.cpu.wall[action.index].faceUp = true;
      GameState.actionUsed = true;
    }
    if (action?.type === "3-2") {
      cpuSwap32(action.index);
      GameState.actionUsed = true;
    }
    let placeRelease = 0;
    if (action?.type === "3-3") {
      const res = cpuPlace33(action.handIndex, action.wallIndex, action.faceUp);
      if (res.success) {
        GameState.actionUsed = true;
        placeRelease = res.releaseCount;
      }
    }
    const actionText = describeCpuAction(action);
    if (actionText) {
      let line = `CPU\uFF1A${actionText}`;
      if (placeRelease > 0) line += `\uFF08\u3042\u306A\u305F\u306ECASTLE\u304B\u3089${placeRelease}\u679A\u624B\u672D\u3078\uFF09`;
      BattleLog.add(line, "cpu");
    }
    let postMagia = null;
    if (!magia) {
      postMagia = cpuDecidePostActionMagia();
      if (postMagia) {
        cpuUseMagia(postMagia);
        BattleLog.add(`CPU\uFF1ACASTLE MAGIA\u300C${postMagia.def.name}\uFF08${postMagia.def.effectName}\uFF09\u300D\u3092\u767A\u52D5\uFF01`, "cpu");
      }
    }
    _renderBoard?.();
    if (shouldBattle && !GameState.actionUsed && GameState.cpu.battle && GameState.player.battle) {
      const pElem = GameState.player.battle.element;
      const cElem = GameState.cpu.battle.element;
      BattleLog.add("CPU\uFF1A\u30D0\u30C8\u30EB\u5BA3\u8A00\uFF01", "cpu");
      setTimeout(() => {
        const res = resolveBattle();
        if (res) {
          const outcomeText = res.outcome === "player" ? "\u3042\u306A\u305F\u306E\u52DD\u5229" : res.outcome === "cpu" ? "CPU\u306E\u52DD\u5229" : "\u5F15\u304D\u5206\u3051\uFF08CLASH\uFF09";
          BattleLog.add(
            `\u30D0\u30C8\u30EB\u7D50\u679C\uFF1A${elemLabel2(pElem)} ${res.playerRoll} vs ${elemLabel2(cElem)} ${res.cpuRoll} \u2014 ${outcomeText}`,
            "battle"
          );
        }
        if (!GameState.cpu.battle) cpuTakeFromWall();
        _renderBoard?.();
        setTimeout(() => {
          const w = GameState.isGameOver();
          GameState.battleRolls = null;
          GameState.pendingBattleResult = null;
          if (w) {
            _renderBoard?.();
            return;
          }
          GameState.turn = "player";
          startPlayerTurn();
        }, 1500);
      }, 800);
    } else {
      setTimeout(() => {
        GameState.turn = "player";
        startPlayerTurn();
      }, 800);
    }
  }

  // game/actions.js
  function canAct() {
    return GameState.turn === "player" && GameState.phase === "action" && !GameState.actionUsed;
  }
  function markActionUsed() {
    GameState.actionUsed = true;
  }
  function action31(wallIndex) {
    const card = GameState.player.wall[wallIndex];
    if (!card || card.faceUp) return false;
    card.faceUp = true;
    markActionUsed();
    return true;
  }
  function action31Battle() {
    const card = GameState.player.battle;
    if (!card || card.faceUp) return false;
    card.faceUp = true;
    markActionUsed();
    return true;
  }
  function action32(wallIndex) {
    const p = GameState.player;
    const wallCard = p.wall[wallIndex] ?? null;
    const battleCard = p.battle ?? null;
    p.battle = wallCard;
    p.wall[wallIndex] = battleCard;
    markActionUsed();
  }
  function action33(handIndex, wallIndex, faceUp) {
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
        releaseCount = existing.element === "light" || existing.element === "dark" ? 2 : 1;
      }
    } else {
      handCard.faceUp = faceUp;
    }
    p.wall[wallIndex] = handCard;
    if (releaseCount > 0) {
      GameState.releaseFromCastle("cpu", releaseCount);
    }
    markActionUsed();
    return { success: true, releaseCount };
  }
  function reorderHand(fromIdx, toIdx) {
    if (fromIdx === toIdx) return;
    const h = GameState.player.hand;
    const [card] = h.splice(fromIdx, 1);
    h.splice(toIdx, 0, card);
  }
  function reorderWall(fromIdx, toIdx) {
    if (fromIdx === toIdx) return;
    const w = GameState.player.wall;
    [w[fromIdx], w[toIdx]] = [w[toIdx], w[fromIdx]];
  }

  // ui/card-detail.js
  var ELEM_JA = { fire: "\u706B", water: "\u6C34", plant: "\u8349", light: "\u5149", dark: "\u95C7" };
  function cardLevelFromImage(imageSrc) {
    return typeof imageSrc === "string" && imageSrc.includes("-lv2-") ? 2 : 1;
  }
  function openCardDetail(imageSrc, element) {
    if (!imageSrc) return;
    let overlay = document.getElementById("card-detail-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "card-detail-overlay";
      overlay.className = "card-detail-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-label", "\u30AB\u30FC\u30C9\u8A73\u7D30");
      overlay.innerHTML = '<div class="card-detail-frame"><img class="card-detail-img" alt=""><div class="card-detail-info"></div><div class="card-detail-note">\u30AB\u30FC\u30C9\u306E\u6587\u5B57\u306F\u30A4\u30E9\u30B9\u30C8\u306E\u4E2D\u306B\u63CF\u304B\u308C\u3066\u3044\u307E\u3059</div><button type="button" class="card-detail-close">\u2715 \u9589\u3058\u308B</button></div>';
      overlay.addEventListener("click", closeCardDetail);
      document.body.appendChild(overlay);
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeCardDetail();
      });
    }
    const img = overlay.querySelector(".card-detail-img");
    img.src = imageSrc;
    const lv = cardLevelFromImage(imageSrc);
    const elemJa = ELEM_JA[element] || "";
    const info = overlay.querySelector(".card-detail-info");
    info.textContent = elemJa ? `${elemJa}\u5C5E\u6027 \u30FB ${lv === 2 ? "\u2605\u2605 Lv2" : "\u2605 Lv1"}` : lv === 2 ? "\u2605\u2605 Lv2" : "\u2605 Lv1";
    overlay.classList.add("show");
    document.body.classList.add("card-detail-open");
  }
  function closeCardDetail() {
    const overlay = document.getElementById("card-detail-overlay");
    if (overlay) overlay.classList.remove("show");
    document.body.classList.remove("card-detail-open");
  }

  // ui/outgame.js
  var LV1_ELEM_ORDER = ["fire", "water", "plant", "light", "dark"];
  var LV2_ELEM_ORDER = ["fire", "water", "plant"];
  var ELEM_PREVIEW_CARD = {
    fire: "cards/fire-lv1-01.png",
    water: "cards/water-lv1-01.png",
    plant: "cards/plant-lv1-01.png",
    light: "cards/light-02.png",
    dark: "cards/dark-01.png"
  };
  var LV2_PREVIEW_CARD = {
    fire: "cards/fire-lv2-01.png",
    water: "cards/water-lv2-01.png",
    plant: "cards/plant-lv2-01.png"
  };
  var ELEM_EMBLEM = {
    fire: "metadeta/elem-fire.png",
    water: "metadeta/elem-water.png",
    plant: "metadeta/elem-plant.png",
    light: "metadeta/elem-light.png",
    dark: "metadeta/elem-dark.png"
  };
  var ELEM_EN_NAME = {
    fire: "FIRE",
    water: "WATER",
    plant: "PLANT",
    light: "LIGHT",
    dark: "DARK"
  };
  var totalObserver = null;
  function enhanceDeckBuilder() {
    const container = document.getElementById("deck-builder");
    if (!container) return;
    if (totalObserver) {
      totalObserver.disconnect();
      totalObserver = null;
    }
    container.classList.add("arcane-panel");
    const h2 = container.querySelector("h2");
    if (h2) {
      const headerWrap = document.createElement("div");
      headerWrap.className = "deck-header";
      const eyebrow = document.createElement("div");
      eyebrow.className = "arcane-eyebrow";
      eyebrow.textContent = "ARCANE GRIMOIRE";
      const divider = document.createElement("div");
      divider.className = "arcane-divider";
      h2.parentNode.insertBefore(headerWrap, h2);
      headerWrap.append(eyebrow, h2, divider);
    }
    const totalEl = container.querySelector(".deck-total");
    if (totalEl) {
      const gaugeWrap = document.createElement("div");
      gaugeWrap.className = "deck-gauge-wrap";
      gaugeWrap.innerHTML = '<div class="deck-gauge-track"><div class="deck-gauge-fill"></div><div class="deck-gauge-glow"></div></div><div class="deck-gauge-status"></div>';
      totalEl.insertAdjacentElement("afterend", gaugeWrap);
      const fillEl = gaugeWrap.querySelector(".deck-gauge-fill");
      const statusEl = gaugeWrap.querySelector(".deck-gauge-status");
      const syncGauge = () => {
        const span = totalEl.querySelector("span");
        const text = span ? span.textContent : totalEl.textContent;
        const m = text.match(/(\d+)\s*\/\s*(\d+)/);
        const cur = m ? parseInt(m[1], 10) : 0;
        const req = m ? parseInt(m[2], 10) : 30;
        const pct = Math.max(0, Math.min(100, cur / req * 100));
        fillEl.style.width = `${pct}%`;
        const isComplete = cur === req;
        totalEl.classList.toggle("is-complete", isComplete);
        gaugeWrap.classList.toggle("is-complete", isComplete);
        if (isComplete) {
          statusEl.textContent = "READY FOR BATTLE";
        } else {
          const remain = req - cur;
          statusEl.textContent = remain > 0 ? `\u3042\u3068 ${remain} \u679A` : `${Math.abs(remain)} \u679A\u8D85\u904E`;
        }
      };
      syncGauge();
      totalObserver = new MutationObserver(syncGauge);
      totalObserver.observe(totalEl, { childList: true, subtree: true, characterData: true });
    }
    const lv1Cols = container.querySelectorAll(".deck-grid > .deck-col");
    lv1Cols.forEach((col, idx) => {
      const elem = LV1_ELEM_ORDER[idx];
      if (!elem) return;
      col.dataset.elem = elem;
      col.classList.add("deck-col-lv1");
      const label = col.querySelector(".deck-elem-label");
      const countDisplay = col.querySelector(".deck-count-display");
      const btns = col.querySelectorAll(".deck-btn");
      if (btns[0]) btns[0].classList.add("deck-btn-plus");
      if (btns[1]) btns[1].classList.add("deck-btn-minus");
      const visual = document.createElement("div");
      visual.className = "deck-visual";
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "deck-thumb-frame";
      const thumb = document.createElement("img");
      thumb.src = ELEM_PREVIEW_CARD[elem];
      thumb.alt = ELEM_EN_NAME[elem];
      thumb.className = "deck-card-thumb";
      thumb.draggable = false;
      thumbWrap.appendChild(thumb);
      thumbWrap.addEventListener("click", () => openCardDetail(ELEM_PREVIEW_CARD[elem], elem));
      const emblem = document.createElement("img");
      emblem.src = ELEM_EMBLEM[elem];
      emblem.alt = `${ELEM_EN_NAME[elem]} emblem`;
      emblem.className = "deck-elem-emblem";
      emblem.draggable = false;
      visual.append(thumbWrap, emblem);
      col.insertBefore(visual, label || col.firstChild);
      if (elem === "light" || elem === "dark") {
        const cap = elem === "light" ? SessionState.lightMax : SessionState.darkMax;
        const capBadge = document.createElement("span");
        capBadge.className = "deck-cap-badge";
        capBadge.textContent = `MAX ${cap}`;
        if (countDisplay) {
          countDisplay.insertAdjacentElement("afterend", capBadge);
        } else {
          col.appendChild(capBadge);
        }
      }
    });
    const lv2Grid = container.querySelector(".deck-lv2-row");
    if (lv2Grid && lv2Grid.previousElementSibling) {
      const lv2Title = lv2Grid.previousElementSibling;
      lv2Title.classList.add("deck-lv2-heading");
      lv2Title.removeAttribute("style");
    }
    const lv2Cols = container.querySelectorAll(".deck-lv2-row > .deck-col");
    lv2Cols.forEach((col, idx) => {
      const elem = LV2_ELEM_ORDER[idx];
      if (!elem) return;
      col.dataset.elem = elem;
      col.classList.add("deck-col-lv2");
      const isLocked = col.classList.contains("deck-col-disabled");
      const label = col.querySelector(".deck-elem-label");
      const btns = col.querySelectorAll(".deck-btn");
      if (btns[0]) btns[0].classList.add("deck-btn-plus");
      if (btns[1]) btns[1].classList.add("deck-btn-minus");
      const visual = document.createElement("div");
      visual.className = "deck-lv2-visual";
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "deck-thumb-frame deck-thumb-lv2";
      const thumb = document.createElement("img");
      thumb.src = LV2_PREVIEW_CARD[elem];
      thumb.alt = `${ELEM_EN_NAME[elem]} Lv2`;
      thumb.className = "deck-card-thumb";
      thumb.draggable = false;
      thumbWrap.appendChild(thumb);
      thumbWrap.addEventListener("click", () => openCardDetail(LV2_PREVIEW_CARD[elem], elem));
      if (isLocked) {
        const lockSeal = document.createElement("div");
        lockSeal.className = "deck-lock-seal";
        lockSeal.innerHTML = '<span class="lock-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span><span class="lock-text">SEALED</span>';
        thumbWrap.appendChild(lockSeal);
      }
      const emblem = document.createElement("img");
      emblem.src = ELEM_EMBLEM[elem];
      emblem.alt = `${ELEM_EN_NAME[elem]} emblem`;
      emblem.className = "deck-elem-emblem deck-elem-emblem-sm";
      emblem.draggable = false;
      visual.append(thumbWrap, emblem);
      const body = document.createElement("div");
      body.className = "deck-lv2-body";
      const existingChildren = [...col.children];
      existingChildren.forEach((ch) => body.appendChild(ch));
      col.append(visual, body);
      if (!isLocked) {
        const unlocked2 = SessionState.lv2Unlocked[elem] || 0;
        const capBadge = document.createElement("span");
        capBadge.className = "deck-cap-badge deck-cap-lv2";
        capBadge.textContent = `\u6240\u6301 ${unlocked2}`;
        if (label) label.insertAdjacentElement("afterend", capBadge);
      }
    });
    const startBtnEl = container.querySelector("#deck-start-btn");
    if (startBtnEl && !container.querySelector(".deck-notes")) {
      const notes = document.createElement("div");
      notes.className = "deck-notes";
      const u = SessionState.lv2Unlocked;
      notes.innerHTML = `<div class="deck-note"><span class="deck-note-q">\u5149\u30FB\u95C7\u306E MAX 5 \u3068\u306F\uFF1F</span>\u5149\u3068\u95C7\u306F\u6700\u521D 5 \u679A\u307E\u3067\u3057\u304B\u5165\u308C\u3089\u308C\u307E\u305B\u3093\u3002\u52DD\u5229\u5831\u916C\u3067\u4E0A\u9650\u304C 1 \u305A\u3064\u4E0A\u304C\u308A\u3001\u6700\u5927 10 \u679A\u307E\u3067\u5165\u308C\u3089\u308C\u307E\u3059\u3002\uFF08\u73FE\u5728\uFF1A\u5149 MAX ${SessionState.lightMax} \uFF0F \u95C7 MAX ${SessionState.darkMax}\uFF09</div><div class="deck-note"><span class="deck-note-q">\u2605\u2605\u30AB\u30FC\u30C9\u3068\u306F\uFF1F</span>\u706B\u30FB\u6C34\u30FB\u8349\u306E\u7279\u5225\u306A\u30AB\u30FC\u30C9\u3002\u52DD\u5229\u5831\u916C\u3067 1 \u7A2E\u305A\u3064\u89E3\u653E\u3055\u308C\u307E\u3059\u3002\u30D0\u30C8\u30EB\u3067\u306F\u4E71\u6570\u306E\u4E0A\u9650\u304C 2 \u500D\u306B\u306A\u308A\u307E\u3059\u3002\u8CA0\u3051\u305F\u3068\u304D\u306E\u30EA\u30EA\u30FC\u30B9\u306F 1 \u679A\u306E\u307E\u307E\u3067\u3059\u3002\u89E3\u653E\u6E08\u307F\uFF1A\u706B ${u.fire || 0}/1 \u30FB \u6C34 ${u.water || 0}/2 \u30FB \u8349 ${u.plant || 0}/4</div><div class="deck-note deck-note-tip">\u30AB\u30FC\u30C9\u306E\u7D75\u3092\u30BF\u30C3\u30D7\u3059\u308B\u3068\u5927\u304D\u304F\u8868\u793A\u3067\u304D\u307E\u3059\u3002</div>`;
      startBtnEl.insertAdjacentElement("beforebegin", notes);
    }
  }
  function getElementEmblemPath(element) {
    return ELEM_EMBLEM[element] || "metadeta/elem-light.png";
  }

  // ui/board.js
  var ELEM_META = {
    fire: { key: "fire", en: "FIRE", ja: "\u706B" },
    water: { key: "water", en: "WATER", ja: "\u6C34" },
    plant: { key: "plant", en: "PLANT", ja: "\u8349" },
    light: { key: "light", en: "LIGHT", ja: "\u5149" },
    dark: { key: "dark", en: "DARK", ja: "\u95C7" }
  };
  function getBattleAffinityPreview(playerCard, cpuCard) {
    const pVis = !!(playerCard && playerCard.faceUp);
    const cVis = !!(cpuCard && cpuCard.faceUp);
    if (!pVis && !cVis) {
      return {
        player: playerCard ? { state: "hidden" } : null,
        cpu: cpuCard ? { state: "hidden" } : null
      };
    }
    if (pVis && !cVis) {
      return {
        player: { state: "element", elem: playerCard.element },
        cpu: cpuCard ? { state: "hidden" } : null
      };
    }
    if (!pVis && cVis) {
      return {
        player: playerCard ? { state: "hidden" } : null,
        cpu: { state: "element", elem: cpuCard.element }
      };
    }
    const pElem = playerCard.element;
    const cElem = cpuCard.element;
    const { playerMax, cpuMax } = getBattleMaxes(playerCard, cpuCard);
    const stateOf = (myMax, oppMax) => {
      if (myMax > oppMax) return "adv";
      if (myMax < oppMax) return "dis";
      if (myMax > 100) return "clash";
      return "even";
    };
    return {
      player: { state: stateOf(playerMax, cpuMax), max: playerMax, elem: pElem },
      cpu: { state: stateOf(cpuMax, playerMax), max: cpuMax, elem: cElem }
    };
  }
  function renderAffinityBadge(container, info, otherInfo = null, selfLabel = "", otherLabel = "") {
    if (!container) return;
    container.innerHTML = "";
    container.className = "battle-affinity";
    if (!info) {
      container.classList.add("is-empty");
      return;
    }
    if (info.state === "hidden") {
      container.classList.add("affinity-hidden");
      container.innerHTML = '<span class="affinity-mystery" aria-hidden="true">?</span><span class="affinity-tag">HIDDEN</span>';
      return;
    }
    const meta = ELEM_META[info.elem] || { key: "light", en: "?", ja: "?" };
    container.classList.add(`affinity-${info.state}`, `affinity-elem-${meta.key}`);
    const img = document.createElement("img");
    img.src = getElementEmblemPath(meta.key);
    img.alt = meta.en;
    img.className = "affinity-emblem";
    img.draggable = false;
    container.appendChild(img);
    const textWrap = document.createElement("div");
    textWrap.className = "affinity-text";
    if (info.state === "element") {
      textWrap.innerHTML = `<span class="affinity-elem-name">${meta.en}</span>`;
    } else {
      const labelMap = {
        adv: "ADV",
        dis: "WEAK",
        clash: "CLASH",
        even: "EVEN"
      };
      const bothKnown = otherInfo && typeof otherInfo.max === "number" && otherInfo.state !== "hidden" && otherInfo.state !== "element" && selfLabel && otherLabel;
      if (bothKnown) {
        textWrap.classList.add("affinity-text-dual");
        textWrap.innerHTML = `<span class="affinity-row affinity-row-self"><span class="affinity-who">${selfLabel}</span><span class="affinity-state">${labelMap[info.state]}</span><span class="affinity-mult">\xD7${info.max}</span></span><span class="affinity-row affinity-row-other"><span class="affinity-who">${otherLabel}</span><span class="affinity-state">${labelMap[otherInfo.state]}</span><span class="affinity-mult">\xD7${otherInfo.max}</span></span>`;
      } else {
        textWrap.innerHTML = `<span class="affinity-state">${labelMap[info.state]}</span><span class="affinity-mult">\xD7${info.max}</span>`;
      }
    }
    container.appendChild(textWrap);
  }
  function createCastleHeader(count, side) {
    const header = document.createElement("div");
    header.className = `zone-header castle-header castle-header-${side}`;
    if (count <= 2 && count > 0) header.classList.add("castle-critical");
    if (count === 0) header.classList.add("castle-cleared");
    header.innerHTML = `<span class="zone-label castle-title">CASTLE</span><span class="castle-shield-badge" title="Remaining Castle Cards"><svg class="castle-shield-svg" viewBox="0 0 28 32" aria-hidden="true"><path d="M14 1.5L25.5 6V15.2C25.5 22.3 20.6 27.9 14 30.5C7.4 27.9 2.5 22.3 2.5 15.2V6L14 1.5Z"/></svg><span class="castle-shield-num">${count}</span></span>`;
    if (count > 0) {
      const hint = document.createElement("span");
      hint.className = "castle-win-hint";
      hint.textContent = side === "player" ? `\u3042\u3068 ${count} \u679A\u3067\u52DD\u5229` : `CPU \u3042\u3068 ${count} \u679A`;
      header.appendChild(hint);
    }
    return header;
  }
  function renderStackPile(zone, label, count, kind) {
    zone.innerHTML = "";
    zone.className = `zone stack-zone stack-${kind}`;
    if (count === 0) zone.classList.add("stack-empty");
    let layers = 0;
    if (count >= 19) layers = 5;
    else if (count >= 13) layers = 4;
    else if (count >= 7) layers = 3;
    else if (count >= 2) layers = 2;
    else if (count >= 1) layers = 1;
    const pile = document.createElement("div");
    pile.className = `stack-pile stack-layers-${layers}`;
    pile.setAttribute("aria-hidden", "true");
    if (layers > 0) {
      for (let i = 0; i < layers; i++) {
        const slice = document.createElement("span");
        slice.className = "stack-slice";
        slice.style.setProperty("--layer-i", i);
        pile.appendChild(slice);
      }
      const topFace = document.createElement("div");
      topFace.className = "stack-top";
      topFace.style.setProperty("--top-offset", layers);
      if (kind === "deck") {
        const img = document.createElement("img");
        img.src = "cards/back.png";
        img.alt = "";
        img.draggable = false;
        topFace.appendChild(img);
      } else {
        topFace.innerHTML = '<span class="stack-discard-sigil">\u2726</span>';
      }
      pile.appendChild(topFace);
    } else {
      const tray = document.createElement("div");
      tray.className = "stack-tray-empty";
      tray.textContent = kind === "deck" ? "0" : "\u2205";
      pile.appendChild(tray);
    }
    const meta = document.createElement("div");
    meta.className = "stack-meta";
    const countBadge = document.createElement("div");
    countBadge.className = "stack-count";
    countBadge.textContent = count;
    const lbl = document.createElement("div");
    lbl.className = "stack-label";
    lbl.textContent = label;
    meta.append(countBadge, lbl);
    zone.append(pile, meta);
  }
  function initCardHoverTilt(boardEl) {
    if (!boardEl || !window.matchMedia) return;
    const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)");
    let activeCard = null;
    const resetCard = (card) => {
      if (!card) return;
      card.classList.remove("is-tilting");
      card.style.removeProperty("--tilt-x");
      card.style.removeProperty("--tilt-y");
      card.style.removeProperty("--glare-x");
      card.style.removeProperty("--glare-y");
    };
    boardEl.addEventListener("pointermove", (e) => {
      if (!fineHover.matches) return;
      const card = e.target.closest("#player-hand .card, #player-wall .card, #player-battle .card");
      if (card !== activeCard) {
        resetCard(activeCard);
        activeCard = card;
      }
      if (!card || card.classList.contains("dragging")) return;
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const tiltY = ((nx - 0.5) * 14).toFixed(2);
      const tiltX = ((0.5 - ny) * 14).toFixed(2);
      card.classList.add("is-tilting");
      card.style.setProperty("--tilt-x", `${tiltX}deg`);
      card.style.setProperty("--tilt-y", `${tiltY}deg`);
      card.style.setProperty("--glare-x", `${(nx * 100).toFixed(1)}%`);
      card.style.setProperty("--glare-y", `${(ny * 100).toFixed(1)}%`);
    });
    boardEl.addEventListener("pointerleave", () => {
      resetCard(activeCard);
      activeCard = null;
    });
    boardEl.addEventListener("dragstart", () => {
      resetCard(activeCard);
      activeCard = null;
    });
  }

  // ui/events.js
  var listeners = /* @__PURE__ */ new Map();
  function onUIEvent(type, handler) {
    if (typeof handler !== "function") return () => {
    };
    let set = listeners.get(type);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      listeners.set(type, set);
    }
    set.add(handler);
    return () => offUIEvent(type, handler);
  }
  function offUIEvent(type, handler) {
    const set = listeners.get(type);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) listeners.delete(type);
  }
  function emitUIEvent(type, payload = {}) {
    const exact = listeners.get(type);
    if (exact) {
      for (const fn of exact) {
        try {
          fn(payload, type);
        } catch (err) {
          console.warn(`[UIEvent] listener error for "${type}":`, err);
        }
      }
    }
    const wildcard = listeners.get("*");
    if (wildcard) {
      for (const fn of wildcard) {
        try {
          fn(payload, type);
        } catch (err) {
          console.warn(`[UIEvent] wildcard listener error for "${type}":`, err);
        }
      }
    }
  }

  // ui/vfx.js
  var ELEM_PALETTE = {
    fire: { primary: "#ff3b2f", glow: "#ff8547", core: "#fff2cc", edge: "#ff6b4a" },
    water: { primary: "#2979ff", glow: "#4ce8ff", core: "#e6fcff", edge: "#58c8ff" },
    plant: { primary: "#1db954", glow: "#7dff9b", core: "#ebfff0", edge: "#5ee382" },
    light: { primary: "#ffd700", glow: "#fff5b8", core: "#ffffff", edge: "#ffe875" },
    dark: { primary: "#9b30ff", glow: "#df70ff", core: "#fae0ff", edge: "#c668ff" },
    gold: { primary: "#d4af37", glow: "#f5d98e", core: "#fffbe6", edge: "#f5d98e" },
    // Boss battle palette: near-black particles with a dark-violet glow.
    // Used for EVERY battle effect while fighting Metamore Beast, both
    // directions (boss attacking and boss being attacked). The VICTORY
    // burst deliberately keeps its own gold palette (playVictoryBurst).
    bossdark: { primary: "#050508", glow: "#6d28a8", core: "#c9a7ff", edge: "#2e1065" }
  };
  var CRACK_SVG_MARKUP = '<svg class="vfx-crack-svg" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true"><path d="M50 8 L44 38 L58 64 L36 96 L52 132"/><path d="M44 38 L14 52"/><path d="M58 64 L88 54"/><path d="M58 64 L84 94"/><path d="M36 96 L12 108"/></svg>';
  function pal(element) {
    return ELEM_PALETTE[element] || ELEM_PALETTE.gold;
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  var ParticleEngine = class {
    constructor(canvas, boardEl) {
      this.canvas = canvas;
      this.boardEl = boardEl;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.rafId = null;
      this.lastTs = 0;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.maxParticles = 240;
      this.resize();
      this._onResize = () => this.resize();
      window.addEventListener("resize", this._onResize, { passive: true });
      if (typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(this._onResize);
        this._ro.observe(boardEl);
      }
    }
    resize() {
      const rect = this.boardEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.width = rect.width;
      this.height = rect.height;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.maxParticles = Math.min(this.width, this.height) < 500 ? 130 : 250;
    }
    _ensureSize() {
      if (this.width <= 0 || this.height <= 0) this.resize();
    }
    _push(p) {
      this._ensureSize();
      if (this.width <= 0) return;
      if (this.particles.length >= this.maxParticles) {
        const dropIdx = this.particles.findIndex((item) => item.kind === "spark" || item.kind === "shard");
        this.particles.splice(dropIdx !== -1 ? dropIdx : 0, 1);
      }
      this.particles.push(p);
      this._startLoop();
    }
    _startLoop() {
      if (this.rafId !== null) return;
      this.lastTs = performance.now();
      const tick = (ts) => {
        const dt = Math.min(0.05, Math.max(1e-3, (ts - this.lastTs) / 1e3));
        this.lastTs = ts;
        this._updateAndRender(dt);
        if (this.particles.length > 0) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          if (this.ctx) {
            this.ctx.setTransform(1, 0, 0, 1, 0, 0);
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
          }
        }
      };
      this.rafId = requestAnimationFrame(tick);
    }
    clear() {
      this.particles.length = 0;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.ctx) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }
    // ── Emitters ──
    spawnFlash(x, y, radius, element = "gold", life = 0.24) {
      const c = pal(element);
      this._push({
        kind: "flash",
        x,
        y,
        radius,
        color: c.glow,
        core: c.core,
        age: 0,
        life
      });
    }
    spawnRing(x, y, startR, endR, element = "gold", lineWidth = 4, life = 0.42) {
      const c = pal(element);
      this._push({
        kind: "ring",
        x,
        y,
        startR,
        endR,
        color: c.glow,
        edge: c.core,
        lineWidth,
        age: 0,
        life
      });
    }
    spawnPillar(x, y, width, height, element = "gold", life = 0.48) {
      const c = pal(element);
      this._push({
        kind: "pillar",
        x,
        y,
        width,
        height,
        color: c.glow,
        core: c.core,
        age: 0,
        life
      });
    }
    spawnBurst(x, y, element = "gold", count = 18, speedScale = 1) {
      const c = pal(element);
      const mobile = this.maxParticles < 160;
      const n = mobile ? Math.max(8, Math.round(count * 0.65)) : count;
      for (let i = 0; i < n; i++) {
        const angle = Math.PI * 2 * i / n + rand(-0.28, 0.28);
        const speed = rand(65, 250) * speedScale;
        const isStar = element === "light" || i % 5 === 0;
        let gy = 140;
        if (element === "fire") gy = -160;
        else if (element === "water") gy = 260;
        else if (element === "plant") gy = 60;
        else if (element === "dark") gy = -40;
        else if (element === "bossdark") gy = -40;
        else if (element === "light") gy = -50;
        this._push({
          kind: isStar ? "star" : "spark",
          x: x + rand(-6, 6),
          y: y + rand(-6, 6),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gy,
          drag: element === "plant" ? 0.92 : 0.94,
          size: isStar ? rand(4.5, 9) : rand(2.2, 5.2),
          color: i % 3 === 0 ? c.core : i % 2 === 0 ? c.glow : c.primary,
          age: 0,
          life: rand(0.32, 0.68),
          swirl: element === "dark" || element === "bossdark" ? rand(-2.8, 2.8) : 0
        });
      }
    }
    spawnShatterShards(x, y, w, h, element = "gold", count = 16) {
      const c = pal(element);
      const mobile = this.maxParticles < 160;
      const n = mobile ? Math.max(9, Math.round(count * 0.6)) : count;
      for (let i = 0; i < n; i++) {
        const ox = rand(-w * 0.42, w * 0.42);
        const oy = rand(-h * 0.42, h * 0.42);
        const angle = Math.atan2(oy, ox) + rand(-0.45, 0.45);
        const speed = rand(90, 270);
        this._push({
          kind: "shard",
          x: x + ox,
          y: y + oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(40, 120),
          gy: 460,
          drag: 0.97,
          rot: rand(0, Math.PI * 2),
          vrot: rand(-11, 11),
          size: rand(5, 11.5),
          aspect: rand(0.45, 0.95),
          color: i % 3 === 0 ? c.glow : i % 3 === 1 ? c.primary : "#1e2438",
          edge: c.core,
          age: 0,
          life: rand(0.42, 0.78)
        });
      }
    }
    spawnHomingOrb({ x0, y0, x1, y1, element = "gold", duration = 0.5, size = 7, arc = 55, onArrive = null }) {
      const c = pal(element);
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const bend = rand(-arc, arc);
      const cx = mx + nx * bend;
      const cy = my + ny * bend - Math.abs(arc) * 0.35;
      this._push({
        kind: "orb",
        x0,
        y0,
        cx,
        cy,
        x1,
        y1,
        x: x0,
        y: y0,
        size,
        color: c.glow,
        core: c.core,
        primary: c.primary,
        age: 0,
        life: duration,
        trailTimer: 0,
        onArrive
      });
    }
    spawnTurnSweep(side) {
      this._ensureSize();
      if (this.width <= 0) return;
      const yCenter = this.height * 0.5;
      const elem = side === "player" ? "gold" : "dark";
      const c = pal(elem);
      const n = this.maxParticles < 160 ? 16 : 28;
      const dir = side === "player" ? 1 : -1;
      for (let i = 0; i < n; i++) {
        this._push({
          kind: i % 3 === 0 ? "star" : "spark",
          x: dir > 0 ? rand(0, this.width * 0.45) : rand(this.width * 0.55, this.width),
          y: yCenter + rand(-28, 28),
          vx: dir * rand(280, 620),
          vy: rand(-26, 26),
          gy: 0,
          drag: 0.96,
          size: rand(2.5, 6.5),
          color: i % 2 === 0 ? c.core : c.glow,
          age: 0,
          life: rand(0.38, 0.72),
          swirl: 0
        });
      }
    }
    // ── Phase 4 MAGIA Particle Primitives ──
    spawnBeam({ x0, y0, x1, y1, element = "gold", width = 5, life = 0.44 }) {
      const c = pal(element);
      this._push({
        kind: "beam",
        x0,
        y0,
        x1,
        y1,
        width,
        color: c.glow,
        core: c.core,
        primary: c.primary,
        age: 0,
        life
      });
    }
    spawnMist(x, y, element = "dark", count = 16, spread = 42) {
      const c = pal(element);
      const mobile = this.maxParticles < 160;
      const n = mobile ? Math.max(7, Math.round(count * 0.6)) : count;
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const dist = rand(4, spread);
        this._push({
          kind: "mist",
          x: x + Math.cos(ang) * dist,
          y: y + Math.sin(ang) * dist,
          vx: Math.cos(ang) * rand(14, 52),
          vy: Math.sin(ang) * rand(14, 52) - rand(10, 32),
          radius: rand(14, 34),
          color: i % 2 === 0 ? c.primary : c.glow,
          age: 0,
          life: rand(0.42, 0.76)
        });
      }
    }
    spawnVortexRibbon({ x0, x1, yCenter, ampY, element = "fire", count = 14, duration = 0.78, phaseOffset = 0 }) {
      const c = pal(element);
      const mobile = this.maxParticles < 160;
      const n = mobile ? Math.max(6, Math.round(count * 0.6)) : count;
      for (let i = 0; i < n; i++) {
        const delayRatio = i / n * 0.28;
        this._push({
          kind: "vortex",
          x0,
          x1,
          yCenter: yCenter + rand(-18, 18),
          ampY: ampY * rand(0.7, 1.15),
          freq: rand(3.2, 4.6),
          phase: phaseOffset + i / n * Math.PI * 2,
          size: rand(3.5, 7.5),
          color: i % 3 === 0 ? c.core : i % 2 === 0 ? c.glow : c.primary,
          age: -delayRatio * duration,
          life: duration,
          prevX: x0,
          prevY: yCenter,
          started: false
        });
      }
    }
    // ── Frame Update & Draw ──
    _updateAndRender(dt) {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      const alive = [];
      const arrivedCallbacks = [];
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age < 0) {
          alive.push(p);
          continue;
        }
        if (p.age >= p.life) {
          if (p.kind === "orb" && typeof p.onArrive === "function") {
            arrivedCallbacks.push({ fn: p.onArrive, x: p.x1, y: p.y1 });
          }
          continue;
        }
        const t = p.age / p.life;
        const inv = 1 - t;
        if (p.kind === "spark" || p.kind === "star") {
          const px = p.x;
          const py = p.y;
          if (p.swirl) {
            const cs = Math.cos(p.swirl * dt);
            const sn = Math.sin(p.swirl * dt);
            const nvx = p.vx * cs - p.vy * sn;
            const nvy = p.vx * sn + p.vy * cs;
            p.vx = nvx;
            p.vy = nvy;
          }
          const damp = Math.pow(p.drag, dt * 60);
          p.vx *= damp;
          p.vy = p.vy * damp + p.gy * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = Math.max(0, Math.min(1, inv * 1.15));
          if (p.kind === "spark") {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(1, p.size * inv);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.8, p.size * 0.58 * inv), 0, Math.PI * 2);
            ctx.fill();
          } else {
            const r = p.size * (0.4 + 0.6 * inv);
            ctx.translate(p.x, p.y);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
            ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
            ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
            ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
            ctx.fill();
          }
          ctx.restore();
        } else if (p.kind === "shard") {
          const damp = Math.pow(p.drag, dt * 60);
          p.vx *= damp;
          p.vy = p.vy * damp + p.gy * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.max(0, inv);
          const s = p.size;
          const h = s * p.aspect;
          ctx.fillStyle = p.color;
          ctx.strokeStyle = p.edge;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-s * 0.6, -h * 0.5);
          ctx.lineTo(s * 0.7, -h * 0.25);
          ctx.lineTo(s * 0.35, h * 0.65);
          ctx.lineTo(-s * 0.5, h * 0.35);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === "ring") {
          const ease = 1 - Math.pow(1 - t, 3);
          const r = p.startR + (p.endR - p.startR) * ease;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = inv * 0.92;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.lineWidth * (0.25 + 0.75 * inv));
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = inv * 0.55;
          ctx.strokeStyle = p.edge;
          ctx.lineWidth = Math.max(0.8, p.lineWidth * 0.4 * inv);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 0.97, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === "flash") {
          const r = p.radius * (0.45 + 0.75 * t);
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          grad.addColorStop(0, p.core);
          grad.addColorStop(0.35, p.color);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = Math.pow(inv, 1.4);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === "pillar") {
          const w = p.width * (0.35 + 0.65 * inv);
          const h = p.height * (0.55 + 0.65 * t);
          const top = p.y - h * 0.72;
          const grad = ctx.createLinearGradient(p.x - w, 0, p.x + w, 0);
          grad.addColorStop(0, "rgba(0,0,0,0)");
          grad.addColorStop(0.3, p.color);
          grad.addColorStop(0.5, p.core);
          grad.addColorStop(0.7, p.color);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          const vGrad = ctx.createLinearGradient(0, top, 0, top + h);
          vGrad.addColorStop(0, "rgba(255,255,255,0)");
          vGrad.addColorStop(0.25, "rgba(255,255,255,1)");
          vGrad.addColorStop(0.82, "rgba(255,255,255,1)");
          vGrad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = inv * 0.82;
          ctx.fillStyle = grad;
          ctx.fillRect(p.x - w, top, w * 2, h);
          ctx.globalAlpha = inv * 0.55;
          ctx.fillStyle = vGrad;
          ctx.fillRect(p.x - w * 0.24, top + h * 0.1, w * 0.48, h * 0.8);
          ctx.restore();
        } else if (p.kind === "orb") {
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const u = 1 - ease;
          p.x = u * u * p.x0 + 2 * u * ease * p.cx + ease * ease * p.x1;
          p.y = u * u * p.y0 + 2 * u * ease * p.cy + ease * ease * p.y1;
          p.trailTimer += dt;
          if (p.trailTimer >= 0.022) {
            p.trailTimer = 0;
            alive.push({
              kind: "spark",
              x: p.x + rand(-2, 2),
              y: p.y + rand(-2, 2),
              vx: rand(-22, 22),
              vy: rand(-22, 22),
              gy: -20,
              drag: 0.9,
              size: p.size * 0.48,
              color: p.color,
              age: 0,
              life: 0.24,
              swirl: 0
            });
          }
          const r = p.size * (0.9 + 0.25 * Math.sin(t * Math.PI));
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
          grad.addColorStop(0, p.core);
          grad.addColorStop(0.35, p.color);
          grad.addColorStop(0.7, p.primary);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === "beam") {
          const w = Math.max(1, p.width * (0.4 + 0.6 * Math.sin(t * Math.PI)));
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          ctx.globalAlpha = inv * 0.55;
          ctx.strokeStyle = p.primary;
          ctx.lineWidth = w * 2.8;
          ctx.beginPath();
          ctx.moveTo(p.x0, p.y0);
          ctx.lineTo(p.x1, p.y1);
          ctx.stroke();
          ctx.globalAlpha = inv * 0.88;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = w * 1.45;
          ctx.beginPath();
          ctx.moveTo(p.x0, p.y0);
          ctx.lineTo(p.x1, p.y1);
          ctx.stroke();
          ctx.globalAlpha = inv;
          ctx.strokeStyle = p.core;
          ctx.lineWidth = Math.max(1.2, w * 0.55);
          ctx.beginPath();
          ctx.moveTo(p.x0, p.y0);
          ctx.lineTo(p.x1, p.y1);
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === "mist") {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const r = p.radius * (0.65 + 0.8 * t);
          const alpha = Math.sin(t * Math.PI) * 0.42;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          grad.addColorStop(0, p.color);
          grad.addColorStop(0.55, p.color);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === "vortex") {
          const ease = t;
          const x = p.x0 + (p.x1 - p.x0) * ease;
          const envelope = Math.sin(t * Math.PI);
          const theta = p.phase + t * Math.PI * 2 * p.freq;
          const y = p.yCenter + Math.sin(theta) * p.ampY * (0.35 + 0.65 * envelope);
          const depth = 0.65 + 0.35 * Math.cos(theta);
          if (!p.started) {
            p.prevX = x;
            p.prevY = y;
            p.started = true;
          }
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = Math.max(0, Math.min(1, envelope * 1.25 * depth));
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, p.size * depth);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.prevX, p.prevY);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.2, p.size * 0.52 * depth), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          p.prevX = x;
          p.prevY = y;
        }
        alive.push(p);
      }
      this.particles = alive;
      for (const cb of arrivedCallbacks) {
        try {
          cb.fn(cb.x, cb.y);
        } catch (_) {
        }
      }
    }
  };
  var initialized = false;
  var controller = null;
  var sharedRuntime = null;
  function getVfxRuntime() {
    return sharedRuntime;
  }
  function initVfxEngine(boardEl) {
    if (initialized) {
      controller?.resize();
      return controller;
    }
    if (!boardEl) return null;
    const canvas = document.getElementById("vfx-canvas");
    const layer = document.getElementById("vfx-layer");
    const bannerHost = document.getElementById("vfx-banner-host");
    if (!canvas || !layer || !bannerHost) return null;
    initialized = true;
    const engine = new ParticleEngine(canvas, boardEl);
    const activeTimers = /* @__PURE__ */ new Set();
    const activeDomNodes = /* @__PURE__ */ new Set();
    let activeBattle = null;
    let activeTurnBanner = null;
    function boardMetrics() {
      const br = boardEl.getBoundingClientRect();
      return br.width > 0 && br.height > 0 ? br : null;
    }
    function toLocal(rect) {
      const br = boardMetrics();
      if (!br || !rect || rect.width <= 0 || rect.height <= 0) return null;
      const left = rect.left - br.left;
      const top = rect.top - br.top;
      return {
        left,
        top,
        width: rect.width,
        height: rect.height,
        cx: left + rect.width * 0.5,
        cy: top + rect.height * 0.5
      };
    }
    function schedule(fn, ms, bucket = null) {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        fn();
      }, ms);
      activeTimers.add(id);
      if (bucket) bucket.push(id);
      return id;
    }
    function trackNode(node, parent = layer, bucket = null) {
      parent.appendChild(node);
      activeDomNodes.add(node);
      if (bucket) bucket.push(node);
      return node;
    }
    function removeNode(node) {
      activeDomNodes.delete(node);
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }
    function hideTemp(el, maxMs = 600, bucketRestore = null) {
      if (!el) return () => {
      };
      el.classList.add("vfx-temp-hidden");
      let done = false;
      const restore = () => {
        if (done) return;
        done = true;
        el.classList.remove("vfx-temp-hidden");
      };
      const tid = schedule(restore, maxMs);
      const wrapped = () => {
        clearTimeout(tid);
        activeTimers.delete(tid);
        restore();
      };
      if (bucketRestore) bucketRestore.push(wrapped);
      return wrapped;
    }
    function pulseLandGlow(el) {
      if (!el || !el.isConnected) return;
      el.classList.remove("vfx-land-glow");
      void el.offsetWidth;
      el.classList.add("vfx-land-glow");
      schedule(() => {
        if (el && el.isConnected) el.classList.remove("vfx-land-glow");
      }, 390);
    }
    function triggerBoardShake(heavy = true) {
      if (prefersReducedMotion()) return;
      const cls = heavy ? "vfx-board-shake" : "vfx-board-shake-light";
      boardEl.classList.remove("vfx-board-shake", "vfx-board-shake-light");
      void boardEl.offsetWidth;
      boardEl.classList.add(cls);
      schedule(() => boardEl.classList.remove(cls), heavy ? 280 : 190);
    }
    function createGhost(card, showFace, localRect, extraClass = "") {
      const el = document.createElement("div");
      el.className = `vfx-ghost-card ${extraClass}`.trim();
      el.style.width = `${localRect.width}px`;
      el.style.height = `${localRect.height}px`;
      el.style.transform = `translate3d(${localRect.left}px, ${localRect.top}px, 0)`;
      const elem = showFace && card?.element ? card.element : "gold";
      const c = pal(elem);
      el.style.setProperty("--vfx-glow", c.glow);
      el.style.setProperty("--vfx-edge", c.edge);
      if (showFace && card?.element) {
        el.style.outline = `2.5px solid ${c.primary}`;
        el.style.outlineOffset = "-1px";
      }
      const img = document.createElement("img");
      img.src = showFace && card?.image ? card.image : "cards/back.png";
      img.alt = "";
      img.draggable = false;
      el.appendChild(img);
      return el;
    }
    function spawnFloatTag(x, y, text, variant = "") {
      const tag = document.createElement("div");
      tag.className = `vfx-float-tag ${variant}`.trim();
      tag.textContent = text;
      tag.style.left = `${x}px`;
      tag.style.top = `${y}px`;
      trackNode(tag);
      if (tag.animate) {
        const anim = tag.animate(
          [
            { transform: "translate(-50%, -20%) scale(0.75)", opacity: 0 },
            { transform: "translate(-50%, -75%) scale(1.06)", opacity: 1, offset: 0.22 },
            { transform: "translate(-50%, -115%) scale(1)", opacity: 1, offset: 0.72 },
            { transform: "translate(-50%, -165%) scale(0.92)", opacity: 0 }
          ],
          { duration: 760, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
        );
        anim.onfinish = () => removeNode(tag);
        anim.oncancel = () => removeNode(tag);
      }
      schedule(() => removeNode(tag), 820);
    }
    function flyCard({
      card,
      showFace,
      fromRect,
      toRect,
      duration = 320,
      arcX = 0,
      arcY = -42,
      scalePeak = 1.14,
      rotateMid = 0,
      targetEl = null,
      onLand = null,
      delay = 0
    }) {
      const from = toLocal(fromRect);
      const to = toLocal(toRect);
      if (!from || !to) {
        if (onLand) onLand();
        return;
      }
      const restoreHidden = targetEl ? hideTemp(targetEl, duration + delay + 160) : null;
      const scaleX0 = from.width / to.width;
      const scaleY0 = from.height / to.height;
      const launch = () => {
        const ghost = createGhost(card, showFace, to);
        trackNode(ghost);
        const dx0 = from.left - to.left + (from.width - to.width) * 0.5;
        const dy0 = from.top - to.top + (from.height - to.height) * 0.5;
        const mx = dx0 * 0.5 + arcX;
        const my = dy0 * 0.5 + arcY;
        let landed = false;
        const finish = () => {
          if (landed) return;
          landed = true;
          removeNode(ghost);
          if (restoreHidden) restoreHidden();
          if (targetEl) pulseLandGlow(targetEl);
          if (onLand) onLand(to);
        };
        if (ghost.animate && !prefersReducedMotion()) {
          const anim = ghost.animate(
            [
              {
                transform: `translate3d(${to.left + dx0}px, ${to.top + dy0}px, 0) scale(${scaleX0.toFixed(3)}, ${scaleY0.toFixed(3)}) rotate(0deg)`,
                opacity: 0.92
              },
              {
                transform: `translate3d(${to.left + mx}px, ${to.top + my}px, 0) scale(${scalePeak}) rotate(${rotateMid}deg)`,
                opacity: 1,
                offset: 0.52
              },
              {
                transform: `translate3d(${to.left}px, ${to.top}px, 0) scale(1) rotate(0deg)`,
                opacity: 1
              }
            ],
            { duration, easing: "cubic-bezier(0.22, 0.9, 0.28, 1)", fill: "forwards" }
          );
          anim.onfinish = finish;
          anim.oncancel = finish;
          schedule(finish, duration + 90);
        } else {
          finish();
        }
      };
      if (delay > 0) schedule(launch, delay);
      else launch();
    }
    function handleDraw({ side, cards, fromRect, toRects, targetEls, reshuffled }) {
      const from = toLocal(fromRect);
      if (reshuffled && from) {
        engine.spawnRing(from.cx, from.cy, 8, Math.max(from.width, 42) * 1.4, "gold", 3, 0.45);
        engine.spawnBurst(from.cx, from.cy, "gold", 14, 0.8);
        spawnFloatTag(from.cx, from.cy - 18, "RESHUFFLE", side === "cpu" ? "tag-cpu" : "");
      }
      if (!cards || !cards.length) return;
      const isPlayer = side === "player";
      cards.forEach((card, idx) => {
        const toRect = toRects?.[idx];
        const targetEl = targetEls?.[idx] || null;
        const delay = idx * 85;
        flyCard({
          card,
          showFace: isPlayer,
          fromRect,
          toRect,
          duration: 290,
          arcY: isPlayer ? -46 : 36,
          scalePeak: 1.15,
          rotateMid: isPlayer ? -8 : 8,
          targetEl,
          delay,
          onLand: (to) => {
            if (!to) return;
            const elem = isPlayer ? card?.element || "gold" : "dark";
            engine.spawnRing(to.cx, to.cy, 6, Math.max(to.width, 38) * 0.9, elem, 2.4, 0.3);
            engine.spawnBurst(to.cx, to.cy, elem, 10, 0.6);
          }
        });
      });
    }
    function handleFlip({ side, card, rect, targetEl }) {
      const loc = toLocal(rect);
      if (!loc || !card) return;
      const elem = card.element || "gold";
      const c = pal(elem);
      const restoreHidden = targetEl ? hideTemp(targetEl, 460) : null;
      const scene = document.createElement("div");
      scene.className = "vfx-flip-scene";
      scene.style.width = `${loc.width}px`;
      scene.style.height = `${loc.height}px`;
      scene.style.transform = `translate3d(${loc.left}px, ${loc.top}px, 0)`;
      const inner = document.createElement("div");
      inner.className = "vfx-flip-inner";
      const backFace = document.createElement("div");
      backFace.className = "vfx-flip-face vfx-flip-back";
      const backImg = document.createElement("img");
      backImg.src = "cards/back.png";
      backImg.alt = "";
      backFace.appendChild(backImg);
      const frontFace = document.createElement("div");
      frontFace.className = "vfx-flip-face vfx-flip-front";
      frontFace.style.setProperty("--vfx-glow", c.glow);
      frontFace.style.setProperty("--vfx-edge", c.edge);
      frontFace.style.outline = `2.5px solid ${c.primary}`;
      frontFace.style.outlineOffset = "-1px";
      const frontImg = document.createElement("img");
      frontImg.src = card.image;
      frontImg.alt = "";
      frontFace.appendChild(frontImg);
      inner.append(backFace, frontFace);
      scene.appendChild(inner);
      trackNode(scene);
      schedule(() => {
        engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, loc.height) * 0.95, elem, 0.26);
        engine.spawnPillar(loc.cx, loc.cy, loc.width * 0.52, loc.height * 2.1, elem, 0.44);
        engine.spawnRing(loc.cx, loc.cy, 8, Math.max(loc.width, loc.height) * 0.95, elem, 3.2, 0.38);
        engine.spawnBurst(loc.cx, loc.cy, elem, 20, 0.85);
      }, 150);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        removeNode(scene);
        if (restoreHidden) restoreHidden();
        if (targetEl) pulseLandGlow(targetEl);
      };
      if (inner.animate && !prefersReducedMotion()) {
        const anim = inner.animate(
          [
            { transform: "rotateY(0deg) scale(1)" },
            { transform: "rotateY(90deg) scale(1.18) translateY(-6px)", offset: 0.45 },
            { transform: "rotateY(180deg) scale(1.06) translateY(-2px)", offset: 0.82 },
            { transform: "rotateY(180deg) scale(1) translateY(0)" }
          ],
          { duration: 380, easing: "cubic-bezier(0.25, 0.85, 0.32, 1)", fill: "forwards" }
        );
        anim.onfinish = finish;
        anim.oncancel = finish;
        schedule(finish, 440);
      } else {
        finish();
      }
    }
    function handleSwap({ fromRect, toRect, cardA, cardB, showFaceA, showFaceB, targetElA, targetElB, kind = "swap" }) {
      const dur = kind === "reorder" ? 210 : 300;
      const arc = kind === "reorder" ? 24 : 44;
      if (cardA && fromRect && toRect) {
        flyCard({
          card: cardA,
          showFace: !!showFaceA,
          fromRect,
          toRect,
          duration: dur,
          arcX: kind === "swap" ? -30 : 0,
          arcY: -arc,
          scalePeak: kind === "reorder" ? 1.07 : 1.15,
          rotateMid: kind === "swap" ? -7 : 0,
          targetEl: targetElA,
          onLand: (to) => {
            if (!to) return;
            const elem = showFaceA && cardA.element ? cardA.element : "gold";
            engine.spawnRing(to.cx, to.cy, 6, to.width * 0.9, elem, 2.6, 0.3);
            engine.spawnBurst(to.cx, to.cy, elem, kind === "reorder" ? 7 : 13, 0.65);
          }
        });
      }
      if (cardB && fromRect && toRect) {
        flyCard({
          card: cardB,
          showFace: !!showFaceB,
          fromRect: toRect,
          toRect: fromRect,
          duration: dur,
          arcX: kind === "swap" ? 30 : 0,
          arcY: arc * 0.7,
          scalePeak: kind === "reorder" ? 1.05 : 1.12,
          rotateMid: kind === "swap" ? 7 : 0,
          targetEl: targetElB,
          onLand: (to) => {
            if (!to) return;
            const elem = showFaceB && cardB.element ? cardB.element : "gold";
            engine.spawnBurst(to.cx, to.cy, elem, kind === "reorder" ? 6 : 11, 0.58);
          }
        });
        const f = toLocal(fromRect);
        const t = toLocal(toRect);
        if (f && t && kind === "swap") {
          schedule(() => {
            const mx = (f.cx + t.cx) * 0.5;
            const my = (f.cy + t.cy) * 0.5;
            engine.spawnFlash(mx, my, 36, "gold", 0.18);
            engine.spawnBurst(mx, my, "gold", 10, 0.6);
          }, Math.round(dur * 0.45));
        }
      }
    }
    function handlePlace({ card, faceUp, fromRect, toRect, targetEl }) {
      flyCard({
        card,
        showFace: !!faceUp,
        fromRect,
        toRect,
        duration: 280,
        arcY: -54,
        scalePeak: 1.22,
        rotateMid: -5,
        targetEl,
        onLand: (to) => {
          if (!to) return;
          const elem = faceUp && card?.element ? card.element : "gold";
          triggerBoardShake(false);
          engine.spawnFlash(to.cx, to.cy, Math.max(to.width, to.height) * 0.9, elem, 0.22);
          engine.spawnRing(to.cx, to.cy, 8, Math.max(to.width, to.height) * 1.15, elem, 3.8, 0.38);
          engine.spawnBurst(to.cx, to.cy, elem, 18, 0.88);
        }
      });
    }
    function playShatterEffect({ rect, discardRect, element = "gold", showTag = false }) {
      const loc = toLocal(rect);
      if (!loc) return;
      const disc = toLocal(discardRect);
      engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, loc.height) * 1.05, element, 0.26);
      engine.spawnRing(loc.cx, loc.cy, 6, Math.max(loc.width, loc.height) * 1.15, element, 3.6, 0.38);
      engine.spawnShatterShards(loc.cx, loc.cy, loc.width, loc.height, element, 18);
      engine.spawnBurst(loc.cx, loc.cy, element, 16, 0.85);
      if (showTag) {
        spawnFloatTag(loc.cx, loc.cy - loc.height * 0.35, "SHATTERED", "tag-destroy");
      }
      if (disc) {
        const orbCount = 6;
        for (let i = 0; i < orbCount; i++) {
          schedule(() => {
            engine.spawnHomingOrb({
              x0: loc.cx + rand(-loc.width * 0.25, loc.width * 0.25),
              y0: loc.cy + rand(-loc.height * 0.25, loc.height * 0.25),
              x1: disc.cx,
              y1: disc.cy,
              element,
              duration: rand(0.36, 0.52),
              size: rand(4.5, 6.8),
              arc: 46,
              onArrive: (ax, ay) => {
                engine.spawnBurst(ax, ay, element, 5, 0.42);
              }
            });
          }, i * 32);
        }
      }
    }
    function handleDestroy({ card, rect, discardRect }) {
      playShatterEffect({
        rect,
        discardRect,
        element: card?.element || "gold",
        showTag: false
      });
    }
    function handleCastleRelease({ side, cards, count, castleRect, handRects, targetEls, remaining }) {
      const from = toLocal(castleRect);
      if (!from) return;
      const n = count || cards?.length || 1;
      const isPlayer = side === "player";
      const orbElem = isPlayer ? "gold" : "dark";
      engine.spawnFlash(from.cx, from.cy, 64, orbElem, 0.3);
      engine.spawnRing(from.cx, from.cy, 10, 88, orbElem, 3.5, 0.46);
      engine.spawnBurst(from.cx, from.cy, orbElem, 20, 0.9);
      const label = remaining === 0 ? "CASTLE CLEARED!" : `CASTLE -${n}`;
      spawnFloatTag(from.cx, from.cy - 18, label, isPlayer ? "" : "tag-cpu");
      if (remaining === 0) {
        engine.spawnRing(from.cx, from.cy, 16, 150, "light", 5, 0.62);
        engine.spawnBurst(from.cx, from.cy, "light", 34, 1.25);
      }
      for (let i = 0; i < n; i++) {
        const targetRect = handRects?.[i] || handRects?.[0];
        const to = toLocal(targetRect);
        const targetEl = targetEls?.[i] || null;
        const restore = targetEl ? hideTemp(targetEl, 640 + i * 110) : null;
        if (!to) {
          if (restore) restore();
          continue;
        }
        schedule(() => {
          engine.spawnHomingOrb({
            x0: from.cx + rand(-14, 14),
            y0: from.cy + rand(-14, 14),
            x1: to.cx,
            y1: to.cy,
            element: isPlayer ? cards?.[i]?.element || "light" : "dark",
            duration: 0.46,
            size: 7.5,
            arc: 68,
            onArrive: (ax, ay) => {
              if (restore) restore();
              if (targetEl) pulseLandGlow(targetEl);
              const landElem = isPlayer ? cards?.[i]?.element || "gold" : "dark";
              engine.spawnFlash(ax, ay, 42, landElem, 0.24);
              engine.spawnRing(ax, ay, 6, 48, landElem, 2.8, 0.36);
              engine.spawnBurst(ax, ay, landElem, 15, 0.72);
            }
          });
        }, i * 110);
      }
    }
    function handleTurnStart({ side }) {
      if (activeTurnBanner) {
        removeNode(activeTurnBanner);
        activeTurnBanner = null;
      }
      const isPlayer = side === "player";
      const banner = document.createElement("div");
      banner.className = `vfx-turn-banner ${isPlayer ? "turn-player" : "turn-cpu"}`;
      banner.innerHTML = `<div class="vfx-turn-eyebrow">${isPlayer ? "\u2726 COMMAND PHASE \u2726" : "\u2726 OPPONENT PHASE \u2726"}</div><div class="vfx-turn-title">${isPlayer ? "YOUR TURN" : "ENEMY TURN"}</div>`;
      trackNode(banner, bannerHost);
      activeTurnBanner = banner;
      engine.spawnTurnSweep(side);
      const cleanup = () => {
        if (activeTurnBanner === banner) activeTurnBanner = null;
        removeNode(banner);
      };
      if (banner.animate && !prefersReducedMotion()) {
        const startX = isPlayer ? "-26%" : "26%";
        const endX = isPlayer ? "18%" : "-18%";
        const anim = banner.animate(
          [
            { transform: `translate3d(${startX}, -50%, 0) scaleY(0.4)`, opacity: 0 },
            { transform: "translate3d(0%, -50%, 0) scaleY(1)", opacity: 1, offset: 0.18 },
            { transform: "translate3d(0%, -50%, 0) scaleY(1)", opacity: 1, offset: 0.76 },
            { transform: `translate3d(${endX}, -50%, 0) scaleY(0.85)`, opacity: 0 }
          ],
          { duration: 840, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
        );
        anim.onfinish = cleanup;
        anim.oncancel = cleanup;
        schedule(cleanup, 900);
      } else {
        schedule(cleanup, 650);
      }
    }
    function cancelBattleClash() {
      if (!activeBattle) return;
      const b = activeBattle;
      activeBattle = null;
      b.timers.forEach((id) => {
        clearTimeout(id);
        activeTimers.delete(id);
      });
      b.rafs.forEach((id) => cancelAnimationFrame(id));
      b.nodes.forEach((node) => removeNode(node));
      b.restoreFns.forEach((fn) => {
        try {
          fn();
        } catch (_) {
        }
      });
    }
    function handleBattleClash(payload) {
      cancelBattleClash();
      const pLoc = toLocal(payload.playerRect);
      const cLoc = toLocal(payload.cpuRect);
      const br = boardMetrics();
      if (!pLoc || !cLoc || !br) {
        if (payload.releaseInfo) handleCastleRelease(payload.releaseInfo);
        return;
      }
      const isCpu = payload.initiator === "cpu";
      const b = { timers: [], rafs: [], nodes: [], restoreFns: [] };
      activeBattle = b;
      const pCard = payload.playerCard;
      const cCard = payload.cpuCard;
      const pElem = pCard?.element || "gold";
      const cElem = cCard?.element || "gold";
      const pMax = payload.playerMax || 100;
      const cMax = payload.cpuMax || 100;
      const pAdv = pMax > cMax;
      const cAdv = cMax > pMax;
      const bothAdv = pMax === 200 && cMax === 200;
      const bossBattle = boardEl.classList.contains("boss-mode");
      const pFx = bossBattle ? "bossdark" : pElem;
      const cFx = bossBattle ? "bossdark" : cElem;
      const flashFx = bossBattle ? "bossdark" : "light";
      const goldFx = bossBattle ? "bossdark" : "gold";
      const darkFx = bossBattle ? "bossdark" : "dark";
      const waterFx = bossBattle ? "bossdark" : "water";
      const tChargeEnd = isCpu ? 170 : 195;
      const tImpact = isCpu ? 300 : 335;
      const tReturnEnd = isCpu ? 420 : 460;
      const tRollStart = isCpu ? 330 : 365;
      const tRollLock = isCpu ? 690 : 760;
      const tShatter = tRollLock + 95;
      const tRelease = tRollLock + 70;
      const tCleanup = isCpu ? 990 : 1120;
      const pZone = document.getElementById("player-battle");
      const cZone = document.getElementById("cpu-battle");
      if (pZone) hideTemp(pZone, tCleanup + 140, b.restoreFns);
      if (cZone) hideTemp(cZone, tCleanup + 140, b.restoreFns);
      const pGhost = createGhost(pCard, true, pLoc, `vfx-ghost-clash ${pAdv || bothAdv ? "vfx-ghost-adv" : ""}`);
      const cGhost = createGhost(cCard, true, cLoc, `vfx-ghost-clash ${cAdv || bothAdv ? "vfx-ghost-adv" : ""}`);
      trackNode(pGhost, layer, b.nodes);
      trackNode(cGhost, layer, b.nodes);
      const affBanner = document.createElement("div");
      affBanner.className = "vfx-affinity-banner";
      const pTag = pAdv ? "ADVANTAGE" : bothAdv ? "DIVINE" : cAdv ? "WEAK" : "EVEN";
      const cTag = cAdv ? "ADVANTAGE" : bothAdv ? "DIVINE" : pAdv ? "WEAK" : "EVEN";
      affBanner.innerHTML = `<span class="vfx-aff-side ${pAdv || bothAdv ? "is-adv" : ""}"><img src="${getElementEmblemPath(pElem)}" alt=""><span class="vfx-aff-tag">${pTag}</span><span class="vfx-aff-mult">\xD7${pMax}</span></span><span class="vfx-aff-vs">VS</span><span class="vfx-aff-side ${cAdv || bothAdv ? "is-adv" : ""}"><span class="vfx-aff-mult">\xD7${cMax}</span><span class="vfx-aff-tag">${cTag}</span><img src="${getElementEmblemPath(cElem)}" alt=""></span>`;
      trackNode(affBanner, bannerHost, b.nodes);
      if (affBanner.animate && !prefersReducedMotion()) {
        affBanner.animate(
          [
            { transform: "translate(-50%, -50%) scale(0.72)", opacity: 0 },
            { transform: "translate(-50%, -50%) scale(1.04)", opacity: 1, offset: 0.16 },
            { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0.78 },
            { transform: "translate(-50%, -50%) scale(0.92)", opacity: 0 }
          ],
          { duration: tRollLock - 40, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
        );
      }
      if (pAdv || bothAdv) {
        engine.spawnRing(pLoc.cx, pLoc.cy, 8, Math.max(pLoc.width, pLoc.height) * 1.05, pFx, 3.6, 0.36);
        engine.spawnBurst(pLoc.cx, pLoc.cy, pFx, 14, 0.72);
      }
      if (cAdv || bothAdv) {
        engine.spawnRing(cLoc.cx, cLoc.cy, 8, Math.max(cLoc.width, cLoc.height) * 1.05, cFx, 3.6, 0.36);
        engine.spawnBurst(cLoc.cx, cLoc.cy, cFx, 14, 0.72);
      }
      const clashX = (pLoc.cx + cLoc.cx) * 0.5;
      const clashY = (pLoc.cy + cLoc.cy) * 0.5;
      const pClashLeft = clashX - pLoc.width * 0.5;
      const pClashTop = clashY - pLoc.height * 0.22;
      const cClashLeft = clashX - cLoc.width * 0.5;
      const cClashTop = clashY - cLoc.height * 0.78;
      const tChargeRatio = tChargeEnd / tReturnEnd;
      const tImpactRatio = tImpact / tReturnEnd;
      if (!prefersReducedMotion() && pGhost.animate && cGhost.animate) {
        pGhost.animate(
          [
            { transform: `translate3d(${pLoc.left}px, ${pLoc.top}px, 0) scale(1) rotate(0deg)` },
            { transform: `translate3d(${pLoc.left}px, ${pLoc.top + 14}px, 0) scale(1.06) rotate(-4deg)`, offset: tChargeRatio },
            { transform: `translate3d(${pClashLeft}px, ${pClashTop}px, 0) scale(1.2) rotate(3deg)`, offset: tImpactRatio },
            { transform: `translate3d(${pLoc.left}px, ${pLoc.top}px, 0) scale(1) rotate(0deg)` }
          ],
          { duration: tReturnEnd, easing: "cubic-bezier(0.22, 0.9, 0.25, 1)", fill: "forwards" }
        );
        cGhost.animate(
          [
            { transform: `translate3d(${cLoc.left}px, ${cLoc.top}px, 0) scale(1) rotate(0deg)` },
            { transform: `translate3d(${cLoc.left}px, ${cLoc.top - 14}px, 0) scale(1.06) rotate(4deg)`, offset: tChargeRatio },
            { transform: `translate3d(${cClashLeft}px, ${cClashTop}px, 0) scale(1.2) rotate(-3deg)`, offset: tImpactRatio },
            { transform: `translate3d(${cLoc.left}px, ${cLoc.top}px, 0) scale(1) rotate(0deg)` }
          ],
          { duration: tReturnEnd, easing: "cubic-bezier(0.22, 0.9, 0.25, 1)", fill: "forwards" }
        );
      }
      schedule(() => {
        if (activeBattle !== b) return;
        triggerBoardShake(true);
        const impactR = Math.min(br.width, br.height) * 0.22;
        engine.spawnFlash(clashX, clashY, impactR * 1.1, flashFx, 0.28);
        engine.spawnRing(clashX, clashY, 10, impactR * 1.25, pFx, 5, 0.44);
        engine.spawnRing(clashX, clashY, 16, impactR * 0.95, cFx, 3.6, 0.36);
        engine.spawnBurst(clashX, clashY, pFx, 22, 1.15);
        engine.spawnBurst(clashX, clashY, cFx, 22, 1.15);
      }, tImpact, b.timers);
      const makeRollBox = (loc, maxVal) => {
        const box = document.createElement("div");
        box.className = "vfx-roll-box is-rolling";
        box.style.left = `${loc.left}px`;
        box.style.top = `${loc.top}px`;
        box.style.width = `${loc.width}px`;
        box.style.height = `${loc.height}px`;
        const numEl = document.createElement("div");
        numEl.className = "vfx-roll-num";
        numEl.textContent = "0";
        const capEl = document.createElement("div");
        capEl.className = "vfx-roll-cap";
        capEl.textContent = `MAX ${maxVal}`;
        box.append(numEl, capEl);
        trackNode(box, layer, b.nodes);
        return { box, numEl, capEl };
      };
      schedule(() => {
        if (activeBattle !== b) return;
        const pRollUI = makeRollBox(pLoc, pMax);
        const cRollUI = makeRollBox(cLoc, cMax);
        const rollDuration = Math.max(160, tRollLock - tRollStart);
        const startTs = performance.now();
        let lastSwap = 0;
        const rollTick = (ts) => {
          if (activeBattle !== b) return;
          const elapsed = ts - startTs;
          const progress = Math.min(1, elapsed / rollDuration);
          if (progress < 1) {
            const stepMs = 24 + progress * progress * 55;
            if (ts - lastSwap >= stepMs) {
              lastSwap = ts;
              pRollUI.numEl.textContent = String(Math.floor(Math.random() * pMax) + 1);
              cRollUI.numEl.textContent = String(Math.floor(Math.random() * cMax) + 1);
            }
            const rid2 = requestAnimationFrame(rollTick);
            b.rafs.push(rid2);
          } else {
            pRollUI.box.classList.remove("is-rolling");
            cRollUI.box.classList.remove("is-rolling");
            pRollUI.numEl.textContent = String(payload.playerRoll);
            cRollUI.numEl.textContent = String(payload.cpuRoll);
            pRollUI.capEl.textContent = "";
            cRollUI.capEl.textContent = "";
            const outcome = payload.outcome;
            if (outcome === "player") {
              pRollUI.box.classList.add("is-winner");
              cRollUI.box.classList.add("is-loser");
              engine.spawnFlash(pLoc.cx, pLoc.cy, Math.max(pLoc.width, pLoc.height) * 1.1, flashFx, 0.32);
              engine.spawnPillar(pLoc.cx, pLoc.cy, pLoc.width * 0.65, pLoc.height * 2.2, goldFx, 0.52);
              engine.spawnRing(pLoc.cx, pLoc.cy, 8, pLoc.width * 1.35, goldFx, 4, 0.44);
              engine.spawnBurst(pLoc.cx, pLoc.cy, flashFx, 22, 1);
              cGhost.insertAdjacentHTML("beforeend", CRACK_SVG_MARKUP);
            } else if (outcome === "cpu") {
              cRollUI.box.classList.add("is-winner");
              pRollUI.box.classList.add("is-loser");
              engine.spawnFlash(cLoc.cx, cLoc.cy, Math.max(cLoc.width, cLoc.height) * 1.1, darkFx, 0.32);
              engine.spawnPillar(cLoc.cx, cLoc.cy, cLoc.width * 0.65, cLoc.height * 2.2, darkFx, 0.52);
              engine.spawnRing(cLoc.cx, cLoc.cy, 8, cLoc.width * 1.35, darkFx, 4, 0.44);
              engine.spawnBurst(cLoc.cx, cLoc.cy, darkFx, 22, 1);
              pGhost.insertAdjacentHTML("beforeend", CRACK_SVG_MARKUP);
            } else {
              pRollUI.box.classList.add("is-draw");
              cRollUI.box.classList.add("is-draw");
              engine.spawnRing(clashX, clashY, 12, Math.min(br.width, br.height) * 0.32, waterFx, 4.5, 0.48);
              engine.spawnRing(clashX, clashY, 24, Math.min(br.width, br.height) * 0.24, flashFx, 3, 0.38);
              engine.spawnBurst(clashX, clashY, waterFx, 20, 0.95);
              pGhost.insertAdjacentHTML("beforeend", CRACK_SVG_MARKUP);
              cGhost.insertAdjacentHTML("beforeend", CRACK_SVG_MARKUP);
            }
          }
        };
        const rid = requestAnimationFrame(rollTick);
        b.rafs.push(rid);
      }, tRollStart, b.timers);
      schedule(() => {
        if (activeBattle !== b) return;
        const outcome = payload.outcome;
        if (outcome === "player" || outcome === "draw") {
          removeNode(cGhost);
          playShatterEffect({
            rect: payload.cpuRect,
            discardRect: payload.cpuDiscardRect,
            element: cFx,
            showTag: false
          });
        }
        if (outcome === "cpu" || outcome === "draw") {
          removeNode(pGhost);
          playShatterEffect({
            rect: payload.playerRect,
            discardRect: payload.playerDiscardRect,
            element: pFx,
            showTag: false
          });
        }
      }, tShatter, b.timers);
      if (payload.releaseInfo) {
        schedule(() => {
          if (activeBattle !== b) return;
          handleCastleRelease(payload.releaseInfo);
        }, tRelease, b.timers);
      }
      schedule(() => {
        if (activeBattle !== b) return;
        cancelBattleClash();
      }, tCleanup, b.timers);
    }
    function clearAll() {
      cancelBattleClash();
      activeTimers.forEach((id) => clearTimeout(id));
      activeTimers.clear();
      activeDomNodes.forEach((node) => {
        if (node && node.parentNode) node.parentNode.removeChild(node);
      });
      activeDomNodes.clear();
      activeTurnBanner = null;
      boardEl.querySelectorAll(".vfx-temp-hidden").forEach((el) => el.classList.remove("vfx-temp-hidden"));
      boardEl.classList.remove("vfx-board-shake", "vfx-board-shake-light");
      engine.clear();
    }
    onUIEvent("turn:start", handleTurnStart);
    onUIEvent("card:draw", handleDraw);
    onUIEvent("card:flip", handleFlip);
    onUIEvent("card:swap", handleSwap);
    onUIEvent("card:place", handlePlace);
    onUIEvent("card:destroy", handleDestroy);
    onUIEvent("castle:release", handleCastleRelease);
    onUIEvent("battle:clash", handleBattleClash);
    onUIEvent("battle:clear", cancelBattleClash);
    onUIEvent("vfx:reset", clearAll);
    sharedRuntime = {
      boardEl,
      canvas,
      layer,
      bannerHost,
      engine,
      pal,
      rand,
      prefersReducedMotion,
      CRACK_SVG_MARKUP,
      boardMetrics,
      toLocal,
      schedule,
      trackNode,
      removeNode,
      hideTemp,
      pulseLandGlow,
      triggerBoardShake,
      createGhost,
      spawnFloatTag,
      flyCard,
      playShatterEffect
    };
    controller = {
      clearAll,
      cancelBattleClash,
      resize: () => engine.resize(),
      getActiveParticleCount: () => engine.particles.length,
      runtime: sharedRuntime
    };
    return controller;
  }
  function playVictoryBurst() {
    const r = sharedRuntime;
    if (!r) return;
    const br = r.boardMetrics();
    if (!br) return;
    const cx = br.width * 0.5;
    const cy = br.height * 0.5;
    const reduced = r.prefersReducedMotion();
    const flash = document.createElement("div");
    flash.className = "vfx-victory-flash";
    r.trackNode(flash, r.bannerHost);
    const banner = document.createElement("div");
    banner.className = "vfx-victory-banner";
    banner.innerHTML = '<div class="vfx-victory-kicker">\u2726 CASTLE CLEARED \u2726</div><div class="vfx-victory-title">VICTORY</div><div class="vfx-victory-sub">\u57CE\u3092\u3059\u3079\u3066\u89E3\u653E\uFF01</div>';
    r.trackNode(banner, r.bannerHost);
    if (!reduced) {
      if (flash.animate) {
        flash.animate(
          [
            { opacity: 0 },
            { opacity: 0.85, offset: 0.12 },
            { opacity: 0.25, offset: 0.38 },
            { opacity: 0.6, offset: 0.55 },
            { opacity: 0 }
          ],
          { duration: 900, easing: "ease-out", fill: "forwards" }
        );
      }
      if (banner.animate) {
        banner.animate(
          [
            { transform: "translate(-50%, -50%) scale(0.55)", opacity: 0 },
            { transform: "translate(-50%, -50%) scale(1.16)", opacity: 1, offset: 0.18 },
            { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0.3 },
            { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0.72 },
            { transform: "translate(-50%, -50%) scale(1.05)", opacity: 0 }
          ],
          { duration: 3e3, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
        );
      }
      r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.4, "gold", 0.4);
      r.engine.spawnRing(cx, cy, 16, Math.max(br.width, br.height) * 0.6, "gold", 6, 0.6);
      r.engine.spawnRing(cx, cy, 24, Math.max(br.width, br.height) * 0.45, "light", 4.5, 0.5);
      r.engine.spawnBurst(cx, cy, "gold", 56, 1.35);
      r.engine.spawnBurst(cx, cy, "light", 28, 1.1);
      for (let i = 0; i < 6; i++) {
        r.schedule(() => {
          r.engine.spawnBurst(r.rand(br.width * 0.1, br.width * 0.9), r.rand(br.height * 0.12, br.height * 0.5), "gold", 10, 0.9);
        }, 120 + i * 90);
      }
      r.triggerBoardShake(false);
    } else if (banner.animate) {
      banner.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }],
        { duration: 1200, easing: "ease-out", fill: "forwards" }
      );
    }
    r.schedule(() => {
      r.removeNode(flash);
      r.removeNode(banner);
    }, 3200);
  }

  // ui/magia-vfx.js
  var MAGIA_META = {
    one_pair: {
      enRole: "1 PAIR",
      enName: "ELEMENTAL BOOST",
      jpSub: "1\u30DA\u30A2 \u2500\u2500 \u30A8\u30EC\u30E1\u30F3\u30BF\u30EB\u30D6\u30FC\u30B9\u30C8",
      theme: "theme-boost",
      vignetteColor: "rgba(42, 168, 255, 0.22)"
    },
    two_pair: {
      enRole: "2 PAIR",
      enName: "INFERNO DESTROY",
      jpSub: "2\u30DA\u30A2 \u2500\u2500 \u30A4\u30F3\u30D5\u30A7\u30EB\u30CE\u30C7\u30B9\u30C8\u30ED\u30A4",
      theme: "theme-inferno",
      vignetteColor: "rgba(255, 58, 28, 0.28)"
    },
    three_card: {
      enRole: "3 CARD",
      enName: "SHADOW CONTROL",
      jpSub: "3\u30AB\u30FC\u30C9 \u2500\u2500 \u30B7\u30E3\u30C9\u30A6\u30B3\u30F3\u30C8\u30ED\u30FC\u30EB",
      theme: "theme-shadow",
      vignetteColor: "rgba(138, 36, 255, 0.30)"
    },
    straight: {
      enRole: "STRAIGHT",
      enName: "JAIRO",
      jpSub: "\u30B9\u30C8\u30EC\u30FC\u30C8 \u2500\u2500 \u30B8\u30E3\u30A4\u30FC\u30ED",
      theme: "theme-jairo",
      vignetteColor: "rgba(245, 198, 68, 0.24)"
    },
    full_house: {
      enRole: "FULL HOUSE",
      enName: "MICHEL BURN",
      jpSub: "\u30D5\u30EB\u30CF\u30A6\u30B9 \u2500\u2500 \u30DF\u30B7\u30A7\u30EB\u30D0\u30FC\u30F3",
      theme: "theme-michel",
      vignetteColor: "rgba(224, 92, 255, 0.26)"
    },
    four_card: {
      enRole: "4 CARD",
      enName: "FOR YOU",
      jpSub: "4\u30AB\u30FC\u30C9 \u2500\u2500 \u30D5\u30A9\u30FC\u30E6\u30FC",
      theme: "theme-foryou",
      vignetteColor: "rgba(162, 68, 255, 0.28)"
    },
    five_card: {
      enRole: "5 CARD",
      enName: "CASTLE BIG BANG",
      jpSub: "5\u30AB\u30FC\u30C9 \u2500\u2500 \u30AD\u30E3\u30C3\u30B9\u30EB\u30D3\u30C3\u30AF\u30D0\u30F3",
      theme: "theme-bigbang",
      vignetteColor: "rgba(255, 208, 72, 0.34)"
    }
  };
  var ALL_FIVE_ELEMENTS = ["fire", "water", "plant", "light", "dark"];
  var initialized2 = false;
  var activeMagia = null;
  var comboSvgEl = null;
  var lastReadySignature = "";
  var activeCpuPill = null;
  function rt() {
    return getVfxRuntime();
  }
  function cancelActiveMagia() {
    if (!activeMagia) return;
    const m = activeMagia;
    activeMagia = null;
    const r = rt();
    m.timers.forEach((id) => clearTimeout(id));
    m.nodes.forEach((node) => {
      if (r) r.removeNode(node);
      else if (node && node.parentNode) node.parentNode.removeChild(node);
    });
    m.restoreFns.forEach((fn) => {
      try {
        fn();
      } catch (_) {
      }
    });
  }
  function clearComboLinks() {
    if (comboSvgEl && comboSvgEl.parentNode) {
      comboSvgEl.parentNode.removeChild(comboSvgEl);
    }
    comboSvgEl = null;
  }
  function clearCpuPill() {
    const r = rt();
    if (activeCpuPill) {
      if (r) r.removeNode(activeCpuPill);
      else if (activeCpuPill.parentNode) activeCpuPill.parentNode.removeChild(activeCpuPill);
      activeCpuPill = null;
    }
  }
  function clearAllMagiaVfx() {
    cancelActiveMagia();
    clearComboLinks();
    clearCpuPill();
    lastReadySignature = "";
  }
  function updateMagiaSelectionUI({
    selectedIndices = [],
    options = [],
    canAffordAny = false,
    isTargeting = false
  } = {}) {
    const r = rt();
    if (!r) return;
    if (!options.length || selectedIndices.length < 2) {
      clearComboLinks();
      lastReadySignature = "";
      return;
    }
    const sorted = [...selectedIndices].sort((a, b) => a - b);
    const br = r.boardMetrics();
    if (!br) {
      clearComboLinks();
      return;
    }
    const points = [];
    const elems = [];
    for (const idx of sorted) {
      const slot = document.querySelector(`#player-wall .wall-slot[data-slot-index="${idx}"]`);
      if (!slot) continue;
      const loc = r.toLocal(slot.getBoundingClientRect());
      if (!loc) continue;
      const cardEl = slot.querySelector(".card");
      points.push({ x: loc.cx, y: loc.cy, w: loc.width, h: loc.height });
      elems.push(cardEl?.dataset?.elem || "gold");
    }
    if (points.length < 2) {
      clearComboLinks();
      return;
    }
    const primaryDef = options[0];
    const isDual = options.length >= 2;
    const sig = `${sorted.join(",")}|${options.map((o) => o.id).join("+")}`;
    const newlyFormed = sig !== lastReadySignature;
    lastReadySignature = sig;
    const linkElem = primaryDef.id === "straight" ? "gold" : primaryDef.id === "two_pair" ? "fire" : primaryDef.id === "three_card" ? "dark" : elems[0] || "gold";
    const c = r.pal(linkElem);
    const secondaryColor = isDual ? "#df70ff" : c.glow;
    clearComboLinks();
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", `vfx-combo-link-svg ${isDual ? "is-dual" : ""} ${canAffordAny ? "is-affordable" : "is-unaffordable"} ${isTargeting ? "is-targeting" : ""}`.trim());
    svg.setAttribute("viewBox", `0 0 ${br.width} ${br.height}`);
    svg.setAttribute("width", String(br.width));
    svg.setAttribute("height", String(br.height));
    svg.setAttribute("aria-hidden", "true");
    const pathD = points.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");
    const auraPath = document.createElementNS(svgNS, "path");
    auraPath.setAttribute("d", pathD);
    auraPath.setAttribute("class", "vfx-combo-path-aura");
    auraPath.style.stroke = c.primary;
    svg.appendChild(auraPath);
    const energyPath = document.createElementNS(svgNS, "path");
    energyPath.setAttribute("d", pathD);
    energyPath.setAttribute("class", "vfx-combo-path-energy");
    energyPath.style.stroke = secondaryColor;
    svg.appendChild(energyPath);
    const corePath = document.createElementNS(svgNS, "path");
    corePath.setAttribute("d", pathD);
    corePath.setAttribute("class", "vfx-combo-path-core");
    corePath.style.stroke = c.core;
    svg.appendChild(corePath);
    points.forEach((pt, i) => {
      const nodePal = r.pal(elems[i] || linkElem);
      const outer = document.createElementNS(svgNS, "circle");
      outer.setAttribute("cx", pt.x.toFixed(1));
      outer.setAttribute("cy", pt.y.toFixed(1));
      outer.setAttribute("r", "9");
      outer.setAttribute("class", "vfx-combo-node-ring");
      outer.style.stroke = nodePal.glow;
      svg.appendChild(outer);
      const core = document.createElementNS(svgNS, "circle");
      core.setAttribute("cx", pt.x.toFixed(1));
      core.setAttribute("cy", pt.y.toFixed(1));
      core.setAttribute("r", "3.5");
      core.setAttribute("class", "vfx-combo-node-core");
      core.style.fill = nodePal.core;
      svg.appendChild(core);
    });
    r.layer.appendChild(svg);
    comboSvgEl = svg;
    if (newlyFormed && canAffordAny) {
      emitUIEvent("magia:ready", {
        options,
        selectedIndices: sorted,
        dual: isDual,
        primaryElement: linkElem
      });
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const ptElem = elems[i] || linkElem;
        r.engine.spawnRing(pt.x, pt.y, 6, Math.max(pt.w, 44) * 0.72, ptElem, 2.5, 0.34);
        r.engine.spawnBurst(pt.x, pt.y, ptElem, 8, 0.55);
        if (i > 0) {
          const prevPt = points[i - 1];
          r.engine.spawnBeam({
            x0: prevPt.x,
            y0: prevPt.y,
            x1: pt.x,
            y1: pt.y,
            element: isDual ? "light" : ptElem,
            width: 4.5,
            life: 0.36
          });
        }
      }
    }
  }
  function playReverseShadowFlip(r, m, { card, rect, targetEl, duration = 420 }) {
    const loc = r.toLocal(rect);
    if (!loc || !card) return;
    const restoreHidden = targetEl ? r.hideTemp(targetEl, duration + 140, m.restoreFns) : null;
    const c = r.pal(card.element || "dark");
    const scene = document.createElement("div");
    scene.className = "vfx-flip-scene vfx-shadow-flip";
    scene.style.width = `${loc.width}px`;
    scene.style.height = `${loc.height}px`;
    scene.style.transform = `translate3d(${loc.left}px, ${loc.top}px, 0)`;
    const inner = document.createElement("div");
    inner.className = "vfx-flip-inner";
    const frontFace = document.createElement("div");
    frontFace.className = "vfx-flip-face";
    frontFace.style.outline = `2.5px solid ${c.primary}`;
    frontFace.style.outlineOffset = "-1px";
    const fImg = document.createElement("img");
    fImg.src = card.image;
    fImg.alt = "";
    frontFace.appendChild(fImg);
    const backFace = document.createElement("div");
    backFace.className = "vfx-flip-face vfx-flip-front vfx-shadow-sealed-back";
    const bImg = document.createElement("img");
    bImg.src = "cards/back.png";
    bImg.alt = "";
    backFace.appendChild(bImg);
    inner.append(frontFace, backFace);
    scene.appendChild(inner);
    r.trackNode(scene, r.layer, m.nodes);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, loc.height) * 1.1, "dark", 0.28);
      r.engine.spawnPillar(loc.cx, loc.cy, loc.width * 0.56, loc.height * 2.2, "dark", 0.44);
      r.engine.spawnRing(loc.cx, loc.cy, 8, Math.max(loc.width, loc.height) * 1.15, "dark", 3.6, 0.42);
      r.engine.spawnBurst(loc.cx, loc.cy, "dark", 22, 0.9);
    }, Math.round(duration * 0.46), m.timers);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      r.removeNode(scene);
      if (restoreHidden) restoreHidden();
      if (targetEl) r.pulseLandGlow(targetEl);
    };
    if (inner.animate && !r.prefersReducedMotion()) {
      const anim = inner.animate(
        [
          { transform: "rotateY(0deg) scale(1)", filter: "brightness(1)" },
          { transform: "rotateY(90deg) scale(1.18) translateY(-5px)", filter: "brightness(0.55) hue-rotate(35deg)", offset: 0.48 },
          { transform: "rotateY(180deg) scale(1.04)", filter: "brightness(1.2)", offset: 0.85 },
          { transform: "rotateY(180deg) scale(1)", filter: "brightness(1)" }
        ],
        { duration, easing: "cubic-bezier(0.25, 0.85, 0.32, 1)", fill: "forwards" }
      );
      anim.onfinish = finish;
      anim.oncancel = finish;
      r.schedule(finish, duration + 80, m.timers);
    } else {
      finish();
    }
  }
  function handleMagiaCast(payload) {
    const r = rt();
    if (!r || !payload || !payload.def) return;
    cancelActiveMagia();
    clearComboLinks();
    const br = r.boardMetrics();
    if (!br) return;
    const isCpu = payload.side === "cpu";
    const def = payload.def;
    const meta = MAGIA_META[def.id] || MAGIA_META.one_pair;
    const elem = payload.primaryElement || "gold";
    const palColor = r.pal(elem);
    const cx = br.width * 0.5;
    const cy = br.height * 0.5;
    const T = (ms) => Math.round(ms * (isCpu ? 0.68 : 1));
    const totalLife = def.id === "five_card" ? isCpu ? 900 : 1320 : isCpu ? 770 : 1060;
    const m = { timers: [], nodes: [], restoreFns: [] };
    activeMagia = m;
    const vignette = document.createElement("div");
    vignette.className = `vfx-magia-vignette ${meta.theme} ${isCpu ? "is-cpu" : "is-player"}`;
    vignette.style.setProperty("--magia-tint", meta.vignetteColor);
    r.trackNode(vignette, r.bannerHost, m.nodes);
    if (vignette.animate && !r.prefersReducedMotion()) {
      vignette.animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.14 },
          { opacity: 1, offset: 0.78 },
          { opacity: 0 }
        ],
        { duration: totalLife, easing: "ease-out", fill: "forwards" }
      );
    }
    const circle = document.createElement("div");
    circle.className = `vfx-magia-circle ${meta.theme} ${def.id === "five_card" ? "is-supernova" : ""}`;
    circle.style.setProperty("--magia-glow", palColor.glow);
    circle.innerHTML = '<div class="vfx-magia-ring-outer"></div><div class="vfx-magia-ring-inner"></div><img src="metadeta/arena-crest.png" alt="" class="vfx-magia-crest-img" draggable="false">';
    r.trackNode(circle, r.bannerHost, m.nodes);
    if (circle.animate && !r.prefersReducedMotion()) {
      circle.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.22) rotate(-40deg)", opacity: 0 },
          { transform: "translate(-50%, -50%) scale(1.06) rotate(22deg)", opacity: 0.92, offset: 0.24 },
          { transform: "translate(-50%, -50%) scale(1.0) rotate(58deg)", opacity: 0.85, offset: 0.74 },
          { transform: "translate(-50%, -50%) scale(1.22) rotate(95deg)", opacity: 0 }
        ],
        { duration: totalLife, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
    }
    const banner = document.createElement("div");
    banner.className = `vfx-magia-banner ${meta.theme} ${isCpu ? "is-cpu" : "is-player"}`;
    banner.style.setProperty("--magia-accent", palColor.primary);
    banner.style.setProperty("--magia-glow", palColor.glow);
    const emblemHtml = def.id === "straight" ? ALL_FIVE_ELEMENTS.map((e) => `<img src="${getElementEmblemPath(e)}" alt="" class="vfx-magia-mini-emblem">`).join("") : `<img src="${getElementEmblemPath(elem === "gold" ? "light" : elem)}" alt="" class="vfx-magia-emblem">`;
    banner.innerHTML = `<div class="vfx-magia-eyebrow">${isCpu ? "\u2726 ENEMY CASTLE MAGIA \u2726" : "\u2726 CASTLE MAGIA \u2726"}</div><div class="vfx-magia-headline"><span class="vfx-magia-emblem-row">${emblemHtml}</span><span class="vfx-magia-role">${meta.enRole}</span><span class="vfx-magia-dash">\u2014</span><span class="vfx-magia-title">${meta.enName}</span></div><div class="vfx-magia-jp">${meta.jpSub}</div>`;
    r.trackNode(banner, r.bannerHost, m.nodes);
    const isBigBang = def.id === "five_card";
    const bannerDur = isBigBang ? isCpu ? 900 : 1320 : isCpu ? 700 : 960;
    if (banner.animate && !r.prefersReducedMotion()) {
      const enterX = isCpu ? "24%" : "-24%";
      const exitX = isCpu ? "-16%" : "16%";
      const keyframes = isBigBang ? [
        { transform: `translate3d(${enterX}, -50%, 0) scale(0.6, 0.35)`, opacity: 0 },
        { transform: "translate3d(0%, -50%, 0) scale(1.14, 1.12)", opacity: 1, offset: 0.2 },
        { transform: "translate3d(0%, -50%, 0) scale(1, 1)", opacity: 1, offset: 0.32 },
        { transform: "translate3d(0%, -50%, 0) scale(1, 1)", opacity: 1, offset: 0.8 },
        { transform: `translate3d(${exitX}, -50%, 0) scale(0.94, 0.85)`, opacity: 0 }
      ] : [
        { transform: `translate3d(${enterX}, -50%, 0) scaleY(0.35)`, opacity: 0 },
        { transform: "translate3d(0%, -50%, 0) scaleY(1.04)", opacity: 1, offset: 0.16 },
        { transform: "translate3d(0%, -50%, 0) scaleY(1)", opacity: 1, offset: 0.78 },
        { transform: `translate3d(${exitX}, -50%, 0) scaleY(0.85)`, opacity: 0 }
      ];
      banner.animate(keyframes, { duration: bannerDur, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
    }
    const selLocs = (payload.selectedRects || []).map((rc) => r.toLocal(rc)).filter(Boolean);
    for (let i = 0; i < selLocs.length; i++) {
      const sl = selLocs[i];
      const sElem = payload.selectedElements?.[i] || elem;
      r.engine.spawnRing(sl.cx, sl.cy, 6, Math.max(sl.width, 48) * 1.05, sElem, 3.2, 0.42);
      r.engine.spawnBurst(sl.cx, sl.cy, sElem, 10, 0.75);
      if (i > 0) {
        r.engine.spawnBeam({
          x0: selLocs[i - 1].cx,
          y0: selLocs[i - 1].cy,
          x1: sl.cx,
          y1: sl.cy,
          element: sElem,
          width: 5,
          life: 0.44
        });
      }
    }
    const costRects = payload.costRects || [];
    const costCards = payload.costCards || [];
    const costLimit = Math.min(costRects.length, 6);
    for (let i = 0; i < costLimit; i++) {
      const loc = r.toLocal(costRects[i]);
      if (!loc) continue;
      const cElem = costCards[i]?.element || elem;
      r.schedule(() => {
        if (activeMagia !== m) return;
        r.engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, 36) * 0.9, cElem, 0.22);
        r.engine.spawnBurst(loc.cx, loc.cy, cElem, 8, 0.65);
        r.engine.spawnHomingOrb({
          x0: loc.cx,
          y0: loc.cy,
          x1: cx,
          y1: cy,
          element: cElem,
          duration: isCpu ? 0.24 : 0.34,
          size: 6.5,
          arc: 56,
          onArrive: (ax, ay) => {
            r.engine.spawnFlash(ax, ay, 48, elem, 0.18);
            r.engine.spawnBurst(ax, ay, elem, 6, 0.55);
          }
        });
      }, i * T(35), m.timers);
    }
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.2, elem, 0.28);
      r.engine.spawnRing(cx, cy, 16, Math.min(br.width, br.height) * 0.28, elem, 4, 0.44);
    }, T(180), m.timers);
    const eff = payload.effect || {};
    switch (def.id) {
      case "one_pair":
        playOnePairEffect(r, m, payload, eff, selLocs, elem, cx, cy, T, isCpu);
        break;
      case "two_pair":
        playTwoPairEffect(r, m, payload, eff, cx, cy, T, isCpu);
        break;
      case "three_card":
        playThreeCardEffect(r, m, payload, eff, cx, cy, T, isCpu);
        break;
      case "straight":
        playStraightEffect(r, m, payload, eff, br, cx, cy, T, isCpu);
        break;
      case "full_house":
        playFullHouseEffect(r, m, payload, eff, cx, cy, T, isCpu);
        break;
      case "four_card":
        playFourCardEffect(r, m, payload, eff, cx, cy, T, isCpu);
        break;
      case "five_card":
        playFiveCardEffect(r, m, payload, eff, br, elem, cx, cy, T, isCpu);
        break;
    }
    r.schedule(() => {
      if (activeMagia === m) cancelActiveMagia();
    }, totalLife + 80, m.timers);
  }
  function playOnePairEffect(r, m, payload, eff, selLocs, elem, cx, cy, T, isCpu) {
    const deckLoc = r.toLocal(eff.fromRect || payload.selfDeckRect);
    for (let w = 0; w < 3; w++) {
      r.schedule(() => {
        if (activeMagia !== m) return;
        selLocs.forEach((sl) => {
          r.engine.spawnRing(sl.cx, sl.cy, 12, 130 + w * 45, elem, 3.8 - w * 0.7, 0.48);
        });
      }, T(140 + w * 95), m.timers);
    }
    r.schedule(() => {
      if (activeMagia !== m) return;
      if (deckLoc) {
        r.engine.spawnBeam({ x0: cx, y0: cy, x1: deckLoc.cx, y1: deckLoc.cy, element: elem, width: 6, life: 0.4 });
        r.engine.spawnPillar(deckLoc.cx, deckLoc.cy, Math.max(deckLoc.width, 46) * 0.9, 260, "gold", 0.56);
        r.engine.spawnPillar(deckLoc.cx, deckLoc.cy, Math.max(deckLoc.width, 46) * 0.55, 220, elem, 0.52);
        r.engine.spawnFlash(deckLoc.cx, deckLoc.cy, 78, "light", 0.3);
        r.engine.spawnRing(deckLoc.cx, deckLoc.cy, 10, 96, "gold", 4, 0.46);
        r.engine.spawnBurst(deckLoc.cx, deckLoc.cy, elem, 22, 0.95);
        r.spawnFloatTag(deckLoc.cx, deckLoc.cy - 26, "BOOST DRAW +1", isCpu ? "tag-cpu" : "");
      }
      const drawn = eff.drawnCards || [];
      drawn.forEach((card, idx) => {
        const toRect = eff.toRects?.[idx];
        const targetEl = eff.targetEls?.[idx] || null;
        r.flyCard({
          card,
          showFace: payload.side === "player",
          fromRect: eff.fromRect || payload.selfDeckRect,
          toRect,
          duration: T(360),
          arcY: payload.side === "player" ? -64 : 52,
          scalePeak: 1.24,
          rotateMid: payload.side === "player" ? -10 : 10,
          targetEl,
          delay: idx * 70,
          onLand: (to) => {
            if (!to) return;
            r.engine.spawnFlash(to.cx, to.cy, 54, "gold", 0.26);
            r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.15, elem, 3.4, 0.4);
            r.engine.spawnBurst(to.cx, to.cy, elem, 18, 0.82);
          }
        });
      });
    }, T(280), m.timers);
  }
  function playTwoPairEffect(r, m, payload, eff, cx, cy, T, isCpu) {
    const tLoc = r.toLocal(eff.targetRect);
    if (!tLoc) return;
    const restoreRep = eff.replacementEl ? r.hideTemp(eff.replacementEl, T(820), m.restoreFns) : null;
    const victimGhost = eff.targetCard ? r.createGhost(eff.targetCard, !!eff.targetCard.faceUp, tLoc, "vfx-ghost-inferno-victim") : null;
    if (victimGhost) r.trackNode(victimGhost, r.layer, m.nodes);
    const sigil = document.createElement("div");
    sigil.className = "vfx-inferno-sigil";
    sigil.style.left = `${tLoc.cx}px`;
    sigil.style.top = `${tLoc.cy}px`;
    const sigSize = Math.max(tLoc.width, tLoc.height) * 1.55;
    sigil.style.width = `${sigSize}px`;
    sigil.style.height = `${sigSize}px`;
    r.trackNode(sigil, r.layer, m.nodes);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.engine.spawnBeam({ x0: cx, y0: cy, x1: tLoc.cx, y1: tLoc.cy, element: "fire", width: 7, life: 0.36 });
      r.engine.spawnRing(tLoc.cx, tLoc.cy, 8, sigSize * 0.72, "fire", 4.2, 0.42);
      if (victimGhost) victimGhost.insertAdjacentHTML("beforeend", r.CRACK_SVG_MARKUP);
    }, T(180), m.timers);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.triggerBoardShake(true);
      r.removeNode(victimGhost);
      r.removeNode(sigil);
      r.engine.spawnPillar(tLoc.cx, tLoc.cy, tLoc.width * 1.15, Math.max(tLoc.height * 3.4, 280), "fire", 0.54);
      r.engine.spawnPillar(tLoc.cx, tLoc.cy, tLoc.width * 0.5, Math.max(tLoc.height * 3, 240), "light", 0.4);
      r.playShatterEffect({
        rect: eff.targetRect,
        discardRect: payload.enemyDiscardRect,
        element: "fire",
        showTag: false
      });
      r.engine.spawnBurst(tLoc.cx, tLoc.cy, "fire", 30, 1.25);
      r.spawnFloatTag(tLoc.cx, tLoc.cy - tLoc.height * 0.38, "INFERNO DESTROY", "tag-destroy");
    }, T(340), m.timers);
    if (eff.replacementCard && eff.replacementFromRect && eff.replacementToRect) {
      r.schedule(() => {
        if (activeMagia !== m) return;
        const fromL = r.toLocal(eff.replacementFromRect);
        if (fromL) {
          r.engine.spawnMist(fromL.cx, fromL.cy, "dark", 10, 28);
          r.engine.spawnBurst(fromL.cx, fromL.cy, "fire", 10, 0.65);
        }
        r.flyCard({
          card: eff.replacementCard,
          showFace: payload.enemySide === "player" ? !!eff.replacementCard.faceUp : !!eff.replacementCard.faceUp,
          fromRect: eff.replacementFromRect,
          toRect: eff.replacementToRect,
          duration: T(300),
          arcY: isCpu ? -48 : 48,
          scalePeak: 1.18,
          rotateMid: 6,
          targetEl: null,
          onLand: (to) => {
            if (restoreRep) restoreRep();
            if (eff.replacementEl) r.pulseLandGlow(eff.replacementEl);
            if (!to) return;
            r.engine.spawnRing(to.cx, to.cy, 6, to.width * 1.1, "dark", 3.4, 0.38);
            r.engine.spawnRing(to.cx, to.cy, 10, to.width * 0.85, "fire", 2.4, 0.34);
            r.engine.spawnMist(to.cx, to.cy, "dark", 12, 34);
            r.engine.spawnBurst(to.cx, to.cy, "fire", 14, 0.78);
          }
        });
      }, T(480), m.timers);
    } else if (restoreRep) {
      r.schedule(restoreRep, T(500), m.timers);
    }
  }
  function playThreeCardEffect(r, m, payload, eff, cx, cy, T) {
    const tLoc = r.toLocal(eff.targetRect);
    if (!tLoc) return;
    const restoreEl = eff.targetEl ? r.hideTemp(eff.targetEl, T(760), m.restoreFns) : null;
    r.engine.spawnMist(tLoc.cx, tLoc.cy, "dark", 22, Math.max(tLoc.width, tLoc.height) * 0.75);
    r.engine.spawnBeam({ x0: cx, y0: cy, x1: tLoc.cx, y1: tLoc.cy, element: "dark", width: 6, life: 0.4 });
    const chains = document.createElement("div");
    chains.className = "vfx-shadow-chains";
    chains.style.left = `${tLoc.cx}px`;
    chains.style.top = `${tLoc.cy}px`;
    const chSize = Math.max(tLoc.width, tLoc.height) * 1.65;
    chains.style.width = `${chSize}px`;
    chains.style.height = `${chSize}px`;
    chains.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true"><line class="vfx-chain-line" x1="8" y1="8" x2="112" y2="112"/><line class="vfx-chain-line" x1="112" y1="8" x2="8" y2="112"/><circle class="vfx-chain-seal" cx="60" cy="60" r="34"/></svg>';
    r.trackNode(chains, r.layer, m.nodes);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.triggerBoardShake(false);
      if (restoreEl) restoreEl();
      playReverseShadowFlip(r, m, {
        card: eff.targetCard,
        rect: eff.targetRect,
        targetEl: eff.targetEl,
        duration: T(420)
      });
      r.engine.spawnMist(tLoc.cx, tLoc.cy, "dark", 16, 46);
    }, T(210), m.timers);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.removeNode(chains);
      r.spawnFloatTag(tLoc.cx, tLoc.cy - tLoc.height * 0.35, "SHADOW SEALED", "tag-cpu");
    }, T(540), m.timers);
  }
  function playStraightEffect(r, m, payload, eff, br, cx, cy, T, isCpu) {
    const fromLeft = !isCpu;
    const xStart = fromLeft ? -40 : br.width + 40;
    const xEnd = fromLeft ? br.width + 40 : -40;
    const cyclone = document.createElement("div");
    cyclone.className = `vfx-jairo-cyclone ${fromLeft ? "dir-ltr" : "dir-rtl"}`;
    r.trackNode(cyclone, r.layer, m.nodes);
    if (cyclone.animate && !r.prefersReducedMotion()) {
      cyclone.animate(
        [
          { transform: `translate3d(${fromLeft ? "-110%" : "110%"}, -50%, 0) scaleY(0.6)`, opacity: 0 },
          { transform: "translate3d(0%, -50%, 0) scaleY(1.15)", opacity: 0.95, offset: 0.45 },
          { transform: `translate3d(${fromLeft ? "110%" : "-110%"}, -50%, 0) scaleY(0.7)`, opacity: 0 }
        ],
        { duration: T(760), easing: "cubic-bezier(0.2, 0.85, 0.3, 1)", fill: "forwards" }
      );
    }
    ALL_FIVE_ELEMENTS.forEach((el, idx) => {
      r.engine.spawnVortexRibbon({
        x0: xStart,
        x1: xEnd,
        yCenter: cy + (idx - 2) * (br.height * 0.085),
        ampY: Math.min(br.height * 0.22, 130),
        element: el,
        count: 14,
        duration: isCpu ? 0.56 : 0.78,
        phaseOffset: idx * Math.PI * 2 / 5
      });
    });
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.triggerBoardShake(true);
      ALL_FIVE_ELEMENTS.forEach((el, idx) => {
        r.engine.spawnRing(cx, cy, 18 + idx * 14, Math.min(br.width, br.height) * (0.28 + idx * 0.06), el, 3.2, 0.48);
      });
      r.spawnFloatTag(cx, cy - 34, "ALL HANDS WIPED!", "");
    }, T(220), m.timers);
    const sweepHand = (cards, rects, showFace, discardRect, sideIndex) => {
      const discLoc = r.toLocal(discardRect);
      const limit = Math.min((cards || []).length, 7);
      for (let i = 0; i < limit; i++) {
        const card = cards[i];
        const loc = r.toLocal(rects?.[i]);
        if (!card || !loc) continue;
        r.schedule(() => {
          if (activeMagia !== m) return;
          const ghost = r.createGhost(card, showFace, loc, "vfx-ghost-jairo");
          r.trackNode(ghost, r.layer, m.nodes);
          const elem = showFace ? card.element || "gold" : ALL_FIVE_ELEMENTS[i % 5];
          r.engine.spawnBurst(loc.cx, loc.cy, elem, 9, 0.75);
          const destX = discLoc ? discLoc.left : fromLeft ? br.width + 60 : -80;
          const destY = discLoc ? discLoc.top : cy;
          const spinDeg = (fromLeft ? 1 : -1) * (360 + i * 75);
          if (ghost.animate && !r.prefersReducedMotion()) {
            const anim = ghost.animate(
              [
                { transform: `translate3d(${loc.left}px, ${loc.top}px, 0) scale(1) rotate(0deg)`, opacity: 1 },
                {
                  transform: `translate3d(${(loc.left + cx) * 0.5}px, ${cy + (sideIndex === 0 ? -36 : 36)}px, 0) scale(0.88) rotate(${spinDeg * 0.5}deg)`,
                  opacity: 0.92,
                  offset: 0.48
                },
                { transform: `translate3d(${destX}px, ${destY}px, 0) scale(0.25) rotate(${spinDeg}deg)`, opacity: 0 }
              ],
              { duration: T(460), easing: "cubic-bezier(0.35, 0, 0.25, 1)", fill: "forwards" }
            );
            anim.onfinish = () => r.removeNode(ghost);
            anim.oncancel = () => r.removeNode(ghost);
          } else {
            r.removeNode(ghost);
          }
        }, T(120 + i * 42), m.timers);
      }
    };
    sweepHand(eff.selfWipedCards, eff.selfWipedRects, payload.side === "player", payload.selfDiscardRect, 0);
    sweepHand(eff.enemyWipedCards, eff.enemyWipedRects, payload.enemySide === "player", payload.enemyDiscardRect, 1);
  }
  function playFullHouseEffect(r, m, payload, eff, cx, cy, T) {
    const bLoc = r.toLocal(eff.battleRect);
    const wLoc = r.toLocal(eff.wallRect);
    if (!bLoc || !wLoc) return;
    const restoreBattle = eff.newBattleEl ? r.hideTemp(eff.newBattleEl, T(760), m.restoreFns) : null;
    const restoreWall = eff.newWallEl ? r.hideTemp(eff.newWallEl, T(760), m.restoreFns) : null;
    const makeSigil = (loc) => {
      const s = document.createElement("div");
      s.className = "vfx-warp-sigil";
      const sz = Math.max(loc.width, loc.height) * 1.42;
      s.style.left = `${loc.cx}px`;
      s.style.top = `${loc.cy}px`;
      s.style.width = `${sz}px`;
      s.style.height = `${sz}px`;
      r.trackNode(s, r.layer, m.nodes);
      return s;
    };
    const sigA = makeSigil(bLoc);
    const sigB = makeSigil(wLoc);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.engine.spawnBeam({ x0: bLoc.cx, y0: bLoc.cy, x1: wLoc.cx, y1: wLoc.cy, element: "dark", width: 8, life: 0.46 });
      r.engine.spawnBeam({ x0: bLoc.cx, y0: bLoc.cy, x1: wLoc.cx, y1: wLoc.cy, element: "gold", width: 4, life: 0.42 });
      r.engine.spawnRing(bLoc.cx, bLoc.cy, 8, Math.max(bLoc.width, 54) * 1.15, "dark", 3.5, 0.4);
      r.engine.spawnRing(wLoc.cx, wLoc.cy, 8, Math.max(wLoc.width, 54) * 1.15, "gold", 3.5, 0.4);
      r.engine.spawnBurst(bLoc.cx, bLoc.cy, "dark", 14, 0.78);
      r.engine.spawnBurst(wLoc.cx, wLoc.cy, "gold", 14, 0.78);
    }, T(170), m.timers);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.triggerBoardShake(false);
      if (eff.wallCard) {
        r.flyCard({
          card: eff.wallCard,
          showFace: !!eff.wallCard.faceUp,
          fromRect: eff.wallRect,
          toRect: eff.battleRect,
          duration: T(350),
          arcX: -36,
          arcY: -44,
          scalePeak: 1.2,
          rotateMid: -9,
          onLand: (to) => {
            if (restoreBattle) restoreBattle();
            if (eff.newBattleEl) r.pulseLandGlow(eff.newBattleEl);
            if (!to) return;
            r.engine.spawnFlash(to.cx, to.cy, 54, "gold", 0.24);
            r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.15, "gold", 3.5, 0.38);
            r.engine.spawnBurst(to.cx, to.cy, eff.wallCard.element || "gold", 16, 0.8);
          }
        });
        r.engine.spawnHomingOrb({
          x0: wLoc.cx,
          y0: wLoc.cy,
          x1: bLoc.cx,
          y1: bLoc.cy,
          element: "gold",
          duration: isFinite(T(340)) ? T(340) / 1e3 : 0.34,
          size: 6.5,
          arc: 52
        });
      } else if (restoreBattle) {
        restoreBattle();
      }
      if (eff.battleCard) {
        r.flyCard({
          card: eff.battleCard,
          showFace: !!eff.battleCard.faceUp,
          fromRect: eff.battleRect,
          toRect: eff.wallRect,
          duration: T(350),
          arcX: 36,
          arcY: 40,
          scalePeak: 1.16,
          rotateMid: 9,
          onLand: (to) => {
            if (restoreWall) restoreWall();
            if (eff.newWallEl) r.pulseLandGlow(eff.newWallEl);
            if (!to) return;
            r.engine.spawnFlash(to.cx, to.cy, 50, "dark", 0.24);
            r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.1, "dark", 3.4, 0.38);
            r.engine.spawnBurst(to.cx, to.cy, eff.battleCard.element || "dark", 16, 0.8);
          }
        });
        r.engine.spawnHomingOrb({
          x0: bLoc.cx,
          y0: bLoc.cy,
          x1: wLoc.cx,
          y1: wLoc.cy,
          element: "dark",
          duration: T(340) / 1e3,
          size: 6.5,
          arc: 52
        });
      } else if (restoreWall) {
        restoreWall();
      }
      r.spawnFloatTag((bLoc.cx + wLoc.cx) * 0.5, (bLoc.cy + wLoc.cy) * 0.5 - 18, "WARP SWAP!", "");
    }, T(290), m.timers);
    r.schedule(() => {
      r.removeNode(sigA);
      r.removeNode(sigB);
    }, T(700), m.timers);
  }
  function playFourCardEffect(r, m, payload, eff, cx, cy, T, isCpu) {
    const castleLoc = r.toLocal(eff.castleRect || payload.enemyCastleRect);
    if (!castleLoc) return;
    const sealed = eff.sealedCards || [];
    const count = sealed.length;
    if (count === 0) return;
    sealed.forEach((card, idx) => {
      const fromRect = eff.fromRects?.[idx] || payload.enemyHandRect;
      const fromLoc = r.toLocal(fromRect);
      if (!fromLoc) return;
      r.schedule(() => {
        if (activeMagia !== m) return;
        r.engine.spawnBeam({
          x0: fromLoc.cx,
          y0: fromLoc.cy,
          x1: castleLoc.cx,
          y1: castleLoc.cy - 26,
          element: "gold",
          width: 5.5,
          life: 0.42
        });
        r.engine.spawnBeam({
          x0: fromLoc.cx,
          y0: fromLoc.cy,
          x1: castleLoc.cx,
          y1: castleLoc.cy - 26,
          element: "dark",
          width: 3,
          life: 0.44
        });
        r.engine.spawnBurst(fromLoc.cx, fromLoc.cy, "gold", 12, 0.72);
        const ghost = r.createGhost(card, false, fromLoc, "vfx-ghost-chained");
        r.trackNode(ghost, r.layer, m.nodes);
        const dropTop = castleLoc.top - 48;
        const landLeft = castleLoc.cx - fromLoc.width * 0.5 + (idx === 0 ? -8 : 8);
        const landTop = castleLoc.cy - fromLoc.height * 0.5;
        const dur = T(420);
        if (ghost.animate && !r.prefersReducedMotion()) {
          const anim = ghost.animate(
            [
              { transform: `translate3d(${fromLoc.left}px, ${fromLoc.top}px, 0) scale(1) rotate(0deg)`, opacity: 0.95 },
              { transform: `translate3d(${landLeft}px, ${dropTop}px, 0) scale(1.22) rotate(${idx === 0 ? -8 : 8}deg)`, opacity: 1, offset: 0.58 },
              { transform: `translate3d(${landLeft}px, ${landTop}px, 0) scale(0.86) rotate(0deg)`, opacity: 1, offset: 0.88 },
              { transform: `translate3d(${landLeft}px, ${landTop}px, 0) scale(0.62)`, opacity: 0 }
            ],
            { duration: dur, easing: "cubic-bezier(0.32, 0.04, 0.25, 1)", fill: "forwards" }
          );
          anim.onfinish = () => r.removeNode(ghost);
          anim.oncancel = () => r.removeNode(ghost);
        } else {
          r.removeNode(ghost);
        }
        r.schedule(() => {
          if (activeMagia !== m) return;
          r.triggerBoardShake(idx === count - 1);
          r.engine.spawnFlash(castleLoc.cx, castleLoc.cy, 76, "dark", 0.28);
          r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 10, 108, "gold", 4.2, 0.45);
          r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 18, 84, "dark", 3, 0.38);
          r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, "dark", 20, 0.95);
          r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, "gold", 12, 0.78);
          if (idx === count - 1) {
            r.spawnFloatTag(
              castleLoc.cx,
              castleLoc.cy - 24,
              `CASTLE +${count} SEALED`,
              isCpu ? "tag-destroy" : "tag-cpu"
            );
          }
        }, Math.round(dur * 0.82), m.timers);
      }, T(180 + idx * 145), m.timers);
    });
  }
  function playFiveCardEffect(r, m, payload, eff, br, elem, cx, cy, T, isCpu) {
    const rel = eff.releaseInfo;
    const targetEls = rel?.targetEls || [];
    const restoreEls = targetEls.map((el) => el ? r.hideTemp(el, T(1060), m.restoreFns) : null);
    const flash = document.createElement("div");
    flash.className = "vfx-supernova-flash";
    r.trackNode(flash, r.bannerHost, m.nodes);
    r.schedule(() => {
      if (activeMagia !== m) return;
      r.triggerBoardShake(true);
      if (flash.animate && !r.prefersReducedMotion()) {
        flash.animate(
          [
            { opacity: 0 },
            { opacity: 0.88, offset: 0.14 },
            { opacity: 0.3, offset: 0.4 },
            { opacity: 0.72, offset: 0.58 },
            { opacity: 0 }
          ],
          { duration: T(760), easing: "ease-out", fill: "forwards" }
        );
      }
      const maxR = Math.max(br.width, br.height) * 0.62;
      r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.42, "light", 0.44);
      r.engine.spawnRing(cx, cy, 16, maxR, "light", 6.5, 0.62);
      r.engine.spawnRing(cx, cy, 24, maxR * 0.82, elem, 5, 0.56);
      r.engine.spawnRing(cx, cy, 10, maxR * 0.56, "gold", 4, 0.48);
      r.engine.spawnBurst(cx, cy, "light", 36, 1.45);
      r.engine.spawnBurst(cx, cy, elem, 32, 1.35);
      r.engine.spawnPillar(cx, cy, 96, br.height, "light", 0.52);
    }, T(230), m.timers);
    r.schedule(() => {
      if (activeMagia !== m) return;
      if (r.prefersReducedMotion()) return;
      const maxR2 = Math.max(br.width, br.height) * 0.72;
      r.engine.spawnRing(cx, cy, 20, maxR2, "gold", 7, 0.7);
      r.engine.spawnRing(cx, cy, 30, maxR2 * 0.8, "light", 5, 0.6);
      r.engine.spawnBurst(cx, cy, "gold", 44, 1.5);
      r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.3, "gold", 0.32);
      r.triggerBoardShake(false);
      r.spawnFloatTag(cx, cy - 56, "BIG BANG!", "");
      for (let i = 0; i < 5; i++) {
        r.schedule(() => {
          if (activeMagia !== m) return;
          r.engine.spawnBurst(r.rand(br.width * 0.12, br.width * 0.88), r.rand(br.height * 0.1, br.height * 0.42), "gold", 9, 0.9);
        }, i * 90, m.timers);
      }
    }, T(520), m.timers);
    r.schedule(() => {
      if (activeMagia !== m) return;
      if (!rel) return;
      const castleLoc = r.toLocal(rel.castleRect || payload.selfCastleRect);
      if (!castleLoc) {
        restoreEls.forEach((fn) => fn && fn());
        return;
      }
      r.triggerBoardShake(false);
      r.engine.spawnBeam({ x0: cx, y0: cy, x1: castleLoc.cx, y1: castleLoc.cy, element: "light", width: 8, life: 0.42 });
      r.engine.spawnFlash(castleLoc.cx, castleLoc.cy, 96, "light", 0.36);
      r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 12, 130, "gold", 5, 0.55);
      r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, "light", 28, 1.15);
      const n = rel.count || rel.cards?.length || 0;
      const tagText = rel.remaining === 0 ? "CASTLE BIG BANG \u2014 CLEARED!" : `CASTLE BIG BANG -${n}`;
      r.spawnFloatTag(castleLoc.cx, castleLoc.cy - 22, tagText, isCpu ? "tag-cpu" : "");
      for (let i = 0; i < n; i++) {
        const toRect = rel.handRects?.[i] || rel.handRects?.[0];
        const to = r.toLocal(toRect);
        const restore = restoreEls[i];
        const targetEl = targetEls[i];
        if (!to) {
          if (restore) restore();
          continue;
        }
        r.schedule(() => {
          if (activeMagia !== m) {
            if (restore) restore();
            return;
          }
          r.engine.spawnHomingOrb({
            x0: castleLoc.cx + r.rand(-16, 16),
            y0: castleLoc.cy + r.rand(-16, 16),
            x1: to.cx,
            y1: to.cy,
            element: i === 1 ? elem : "light",
            duration: isCpu ? 0.28 : 0.42,
            size: 9,
            arc: 82,
            onArrive: (ax, ay) => {
              if (restore) restore();
              if (targetEl) r.pulseLandGlow(targetEl);
              r.engine.spawnFlash(ax, ay, 56, "light", 0.26);
              r.engine.spawnPillar(ax, ay, 32, 140, "gold", 0.36);
              r.engine.spawnRing(ax, ay, 8, 64, elem, 3.4, 0.4);
              r.engine.spawnBurst(ax, ay, "light", 18, 0.85);
            }
          });
        }, i * T(115), m.timers);
      }
    }, T(380), m.timers);
  }
  function handleCpuAction(payload) {
    const r = rt();
    if (!r || !payload) return;
    clearCpuPill();
    const kind = payload.kind;
    const card = payload.card;
    const elem = card?.element || "dark";
    const loc = payload.rect ? r.toLocal(payload.rect) : null;
    let badgeLabel = "CPU ACTION";
    let actionText = "";
    let variant = "";
    if (kind === "flip_battle") {
      badgeLabel = "CPU ACTION";
      actionText = "BATTLE FACE UP";
      variant = "is-flip";
    } else if (kind === "flip_wall") {
      badgeLabel = "CPU ACTION";
      actionText = "WALL FACE UP";
      variant = "is-flip";
    } else if (kind === "battle_declare") {
      badgeLabel = "\u2694 ENEMY ATTACK";
      actionText = "BATTLE DECLARED!";
      variant = "is-battle";
    } else {
      return;
    }
    if (loc && kind !== "battle_declare") {
      r.engine.spawnRing(loc.cx, loc.cy, 8, Math.max(loc.width, loc.height) * 1.15, elem, 3.2, 0.44);
    }
    const pill = document.createElement("div");
    pill.className = `vfx-cpu-action-pill ${variant}`;
    const emblemSrc = card?.element ? getElementEmblemPath(card.element) : "";
    pill.innerHTML = (emblemSrc ? `<img src="${emblemSrc}" alt="" class="vfx-cpu-pill-emblem">` : "") + `<span class="vfx-cpu-pill-kicker">${badgeLabel}</span><span class="vfx-cpu-pill-sep">\u25B8</span><span class="vfx-cpu-pill-text">${actionText}</span>`;
    r.trackNode(pill, r.bannerHost);
    activeCpuPill = pill;
    const dur = kind === "battle_declare" ? 1120 : 960;
    const cleanup = () => {
      if (activeCpuPill === pill) activeCpuPill = null;
      r.removeNode(pill);
    };
    if (pill.animate && !r.prefersReducedMotion()) {
      const anim = pill.animate(
        [
          { transform: "translate3d(-50%, -18px, 0) scale(0.84)", opacity: 0 },
          { transform: "translate3d(-50%, 0px, 0) scale(1.04)", opacity: 1, offset: 0.14 },
          { transform: "translate3d(-50%, 0px, 0) scale(1)", opacity: 1, offset: 0.82 },
          { transform: "translate3d(-50%, -10px, 0) scale(0.94)", opacity: 0 }
        ],
        { duration: dur, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
      anim.onfinish = cleanup;
      anim.oncancel = cleanup;
      r.schedule(cleanup, dur + 80);
    } else {
      r.schedule(cleanup, dur);
    }
  }
  function initMagiaVfx() {
    if (initialized2) return;
    initialized2 = true;
    onUIEvent("magia:cast", handleMagiaCast);
    onUIEvent("cpu:action", handleCpuAction);
    onUIEvent("battle:clash", () => {
      cancelActiveMagia();
      clearComboLinks();
    });
    onUIEvent("vfx:reset", clearAllMagiaVfx);
  }

  // ui/vfx-bridge.js
  var LIGHT_DARK = ["light", "dark"];
  var BASIC = ["fire", "water", "plant"];
  var BEATS = { fire: "plant", plant: "water", water: "fire" };
  var prevSnap = null;
  var pendingMagiaCast = null;
  function getMagiaDefById(id) {
    return MAGIA_DEFS.find((d) => d.id === id) || null;
  }
  function cloneCard(c) {
    if (!c) return null;
    return {
      id: c.id,
      element: c.element,
      image: c.image,
      faceUp: !!c.faceUp
    };
  }
  function snapshotSide(s) {
    return {
      castle: s.castle.map(cloneCard),
      wall: Array.from({ length: 5 }, (_, i) => cloneCard(s.wall[i] || null)),
      battle: cloneCard(s.battle),
      hand: s.hand.map(cloneCard),
      deckIds: new Set(s.deck.map((c) => c.id)),
      deckCount: s.deck.length,
      discard: s.discard.map(cloneCard),
      discardIds: new Set(s.discard.map((c) => c.id))
    };
  }
  function snapshotGameState(gs) {
    return {
      turn: gs.turn,
      phase: gs.phase,
      actionUsed: gs.actionUsed,
      pendingBattleResult: gs.pendingBattleResult,
      battleRolls: gs.battleRolls ? { ...gs.battleRolls } : null,
      player: snapshotSide(gs.player),
      cpu: snapshotSide(gs.cpu)
    };
  }
  function rectOf(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  }
  function captureDomGeometry() {
    const board = document.getElementById("game-board");
    if (!board) return null;
    const br = board.getBoundingClientRect();
    if (br.width <= 0 || br.height <= 0) return null;
    const cards = /* @__PURE__ */ new Map();
    const cardEls = /* @__PURE__ */ new Map();
    board.querySelectorAll(".card[data-id]").forEach((el) => {
      const id = Number(el.dataset.id);
      const r = rectOf(el);
      if (r) {
        cards.set(id, r);
        cardEls.set(id, el);
      }
    });
    const wallSlots = { player: [], cpu: [] };
    for (const side of ["player", "cpu"]) {
      for (let i = 0; i < 5; i++) {
        const slot = document.querySelector(`#${side}-wall .wall-slot[data-slot-index="${i}"]`);
        wallSlots[side][i] = rectOf(slot);
      }
    }
    const castleTop = { player: null, cpu: null };
    for (const side of ["player", "cpu"]) {
      const topCard = document.querySelector(`#${side}-castle .castle-row .card`);
      castleTop[side] = rectOf(topCard) || rectOf(document.getElementById(`${side}-castle`));
    }
    const battleSlot = {
      player: rectOf(document.querySelector("#player-battle .card")) || rectOf(document.getElementById("player-battle")),
      cpu: rectOf(document.querySelector("#cpu-battle .card")) || rectOf(document.getElementById("cpu-battle"))
    };
    return {
      cards,
      cardEls,
      wallSlots,
      castleTop,
      battleSlot,
      deck: {
        player: rectOf(document.querySelector("#player-deck .stack-pile")) || rectOf(document.getElementById("player-deck")),
        cpu: rectOf(document.querySelector("#cpu-deck .stack-pile")) || rectOf(document.getElementById("cpu-deck"))
      },
      discard: {
        player: rectOf(document.querySelector("#player-discard .stack-pile")) || rectOf(document.getElementById("player-discard")),
        cpu: rectOf(document.querySelector("#cpu-discard .stack-pile")) || rectOf(document.getElementById("cpu-discard"))
      },
      hand: {
        player: rectOf(document.querySelector("#player-hand .hand-row")) || rectOf(document.getElementById("player-hand")),
        cpu: rectOf(document.querySelector("#cpu-hand .hand-row")) || rectOf(document.getElementById("cpu-hand"))
      }
    };
  }
  function computeBattleMaxes(playerElem, cpuElem) {
    if (LIGHT_DARK.includes(playerElem) && BASIC.includes(cpuElem)) return { playerMax: 200, cpuMax: 100 };
    if (LIGHT_DARK.includes(cpuElem) && BASIC.includes(playerElem)) return { playerMax: 100, cpuMax: 200 };
    if (LIGHT_DARK.includes(playerElem) && LIGHT_DARK.includes(cpuElem)) return { playerMax: 200, cpuMax: 200 };
    if (BEATS[playerElem] === cpuElem) return { playerMax: 200, cpuMax: 100 };
    if (BEATS[cpuElem] === playerElem) return { playerMax: 100, cpuMax: 200 };
    return { playerMax: 100, cpuMax: 100 };
  }
  function inferWallIndicesForMagia(wall, magiaId) {
    const byElem = {};
    for (let i = 0; i < 5; i++) {
      const c = wall[i];
      if (c && c.faceUp) {
        (byElem[c.element] ??= []).push(i);
      }
    }
    const elems = Object.keys(byElem);
    if (magiaId === "five_card") {
      for (const e of elems.filter((e2) => e2 !== "light" && e2 !== "dark")) {
        if (byElem[e].length >= 5) return byElem[e].slice(0, 5);
      }
    } else if (magiaId === "four_card") {
      for (const e of elems) {
        if (byElem[e].length >= 4) return byElem[e].slice(0, 4);
      }
    } else if (magiaId === "full_house") {
      for (const e3 of elems.filter((e) => byElem[e].length >= 3)) {
        const e2 = elems.find((e) => e !== e3 && byElem[e].length >= 2);
        if (e2) return [...byElem[e3].slice(0, 3), ...byElem[e2].slice(0, 2)].sort((a, b) => a - b);
      }
      for (const e of elems) {
        if (byElem[e].length >= 5) return byElem[e].slice(0, 5);
      }
    } else if (magiaId === "straight") {
      if (elems.length === 5) return elems.map((e) => byElem[e][0]).sort((a, b) => a - b);
    } else if (magiaId === "three_card") {
      for (const e of elems) {
        if (byElem[e].length >= 3) return byElem[e].slice(0, 3);
      }
    } else if (magiaId === "two_pair") {
      const pairs = elems.filter((e) => byElem[e].length >= 2);
      if (pairs.length >= 2) return [...byElem[pairs[0]].slice(0, 2), ...byElem[pairs[1]].slice(0, 2)].sort((a, b) => a - b);
      for (const e of elems) {
        if (byElem[e].length >= 4) return byElem[e].slice(0, 4);
      }
    } else if (magiaId === "one_pair") {
      for (const e of elems) {
        if (byElem[e].length >= 2) return byElem[e].slice(0, 2);
      }
    }
    return [];
  }
  function resolvePrimaryElement(defId, selectedElements) {
    if (defId === "two_pair") return "fire";
    if (defId === "three_card") return "dark";
    if (defId === "straight") return "gold";
    if (defId === "four_card") return selectedElements[0] || "dark";
    if (defId === "five_card") return selectedElements[0] || "light";
    if (defId === "full_house") return selectedElements[0] || "fire";
    return selectedElements[0] || "gold";
  }
  function detectCpuMagiaCast(prev, cur, releases) {
    const pCpu = prev.cpu;
    const cCpu = cur.cpu;
    const pPly = prev.player;
    const cPly = cur.player;
    const cpuReshuffled = pCpu.deckCount === 0 && pCpu.discard.length > 0 && (cCpu.deckCount > 0 || cCpu.hand.length > pCpu.hand.length);
    const cpuNewDiscards = cpuReshuffled ? [...cCpu.discard] : cCpu.discard.filter((c) => !pCpu.discardIds.has(c.id));
    if (cpuNewDiscards.length === 0) return null;
    let defId = null;
    if (releases.cpu && releases.cpu.count > 0) {
      defId = "five_card";
    } else if (cPly.castle.length > pPly.castle.length) {
      defId = "four_card";
    } else if (pPly.battle && cPly.battle && pPly.battle.id !== cPly.battle.id && pPly.wall.some((w) => w && w.id === cPly.battle.id) && cPly.wall.some((w) => w && w.id === pPly.battle.id)) {
      defId = "full_house";
    } else if (cPly.hand.length === 0 && (pPly.hand.length > 0 && pPly.hand.every((c) => cPly.discardIds.has(c.id)) || cCpu.hand.length === 0 && new Set(cCpu.wall.filter((c) => c && c.faceUp).map((c) => c.element)).size === 5)) {
      defId = "straight";
    } else if (pPly.battle && cPly.battle && pPly.battle.id === cPly.battle.id && pPly.battle.faceUp && !cPly.battle.faceUp || pPly.wall.some((pw, i) => pw && cPly.wall[i] && pw.id === cPly.wall[i].id && pw.faceUp && !cPly.wall[i].faceUp)) {
      defId = "three_card";
    } else if (pPly.battle && cPly.discardIds.has(pPly.battle.id) && !pPly.discardIds.has(pPly.battle.id) || pPly.wall.some((pw) => pw && cPly.discardIds.has(pw.id) && !pPly.discardIds.has(pw.id))) {
      defId = "two_pair";
    } else if (cpuNewDiscards.length === 2) {
      defId = "one_pair";
    }
    if (!defId) return null;
    const def = getMagiaDefById(defId);
    if (!def) return null;
    const selectedWallIndices = inferWallIndicesForMagia(pCpu.wall, defId);
    const selectedCards = selectedWallIndices.map((i) => pCpu.wall[i]).filter(Boolean);
    return {
      side: "cpu",
      def,
      selectedWallIndices,
      selectedCards,
      costCards: cpuNewDiscards
    };
  }
  function buildMagiaPayload(castInfo, prev, cur, preDom, curDom, releases) {
    const { side, def, selectedWallIndices = [], selectedCards = [] } = castInfo;
    const enemySide = side === "player" ? "cpu" : "player";
    const pSelf = prev[side];
    const cSelf = cur[side];
    const pEnemy = prev[enemySide];
    const cEnemy = cur[enemySide];
    let costCards = castInfo.costCards;
    if (!costCards) {
      const selfReshuffled = pSelf.deckCount === 0 && pSelf.discard.length > 0 && cSelf.deckCount > 0;
      costCards = selfReshuffled ? [...cSelf.discard] : cSelf.discard.filter((c) => !pSelf.discardIds.has(c.id));
    }
    const costRects = costCards.map((c) => preDom.cards.get(c.id) || preDom.hand[side]);
    const selectedRects = selectedWallIndices.map((i) => {
      const c = pSelf.wall[i];
      return c && preDom.cards.get(c.id) || preDom.wallSlots[side][i];
    }).filter(Boolean);
    const selectedElements = selectedCards.map((c) => c.element).filter(Boolean);
    const primaryElement = resolvePrimaryElement(def.id, selectedElements);
    const effect = {};
    const suppressed = {
      drawSide: null,
      destroyCardIds: /* @__PURE__ */ new Set(),
      placeCardIds: /* @__PURE__ */ new Set(),
      swapSide: null,
      releaseSide: null
    };
    if (def.id === "one_pair") {
      const prevHandIds = new Set(pSelf.hand.map((c) => c.id));
      const prevCastleIds = new Set(pSelf.castle.map((c) => c.id));
      const drawnCards = cSelf.hand.filter((c) => !prevHandIds.has(c.id) && !prevCastleIds.has(c.id));
      const reshuffled = pSelf.deckCount === 0 && pSelf.discard.length > 0 && (cSelf.deckCount > 0 || drawnCards.length > 0);
      effect.drawnCards = drawnCards;
      effect.fromRect = preDom.deck[side];
      effect.toRects = drawnCards.map((c) => curDom.cards.get(c.id) || curDom.hand[side]);
      effect.targetEls = drawnCards.map((c) => curDom.cardEls.get(c.id) || null);
      effect.reshuffled = reshuffled;
      suppressed.drawSide = side;
    } else if (def.id === "two_pair") {
      let targetCard = null;
      let targetLocation = null;
      let targetWallIndex = -1;
      let targetRect = null;
      let replacementCard = null;
      let replacementToRect = null;
      let replacementEl = null;
      if (pEnemy.battle && cEnemy.discardIds.has(pEnemy.battle.id) && !pEnemy.discardIds.has(pEnemy.battle.id)) {
        targetCard = pEnemy.battle;
        targetLocation = "battle";
        targetRect = preDom.cards.get(targetCard.id) || preDom.battleSlot[enemySide];
        replacementCard = cEnemy.battle;
        replacementToRect = replacementCard ? curDom.cards.get(replacementCard.id) || curDom.battleSlot[enemySide] : curDom.battleSlot[enemySide];
        replacementEl = replacementCard ? curDom.cardEls.get(replacementCard.id) || null : null;
      } else {
        for (let i = 0; i < 5; i++) {
          const pw = pEnemy.wall[i];
          if (pw && cEnemy.discardIds.has(pw.id) && !pEnemy.discardIds.has(pw.id)) {
            targetCard = pw;
            targetLocation = "wall";
            targetWallIndex = i;
            targetRect = preDom.cards.get(pw.id) || preDom.wallSlots[enemySide][i];
            replacementCard = cEnemy.wall[i];
            replacementToRect = replacementCard ? curDom.cards.get(replacementCard.id) || curDom.wallSlots[enemySide][i] : curDom.wallSlots[enemySide][i];
            replacementEl = replacementCard ? curDom.cardEls.get(replacementCard.id) || null : null;
            break;
          }
        }
      }
      const replacementFromRect = replacementCard ? preDom.cards.get(replacementCard.id) || preDom.hand[enemySide] : null;
      if (targetCard) suppressed.destroyCardIds.add(targetCard.id);
      if (replacementCard) suppressed.placeCardIds.add(replacementCard.id);
      effect.targetCard = targetCard;
      effect.targetLocation = targetLocation;
      effect.targetWallIndex = targetWallIndex;
      effect.targetRect = targetRect;
      effect.replacementCard = replacementCard;
      effect.replacementFromRect = replacementFromRect;
      effect.replacementToRect = replacementToRect;
      effect.replacementEl = replacementEl;
    } else if (def.id === "three_card") {
      let targetCard = null;
      let targetRect = null;
      let targetEl = null;
      let targetLocation = null;
      if (pEnemy.battle && cEnemy.battle && pEnemy.battle.id === cEnemy.battle.id && pEnemy.battle.faceUp && !cEnemy.battle.faceUp) {
        targetCard = pEnemy.battle;
        targetLocation = "battle";
        targetRect = curDom.cards.get(cEnemy.battle.id) || curDom.battleSlot[enemySide];
        targetEl = curDom.cardEls.get(cEnemy.battle.id) || null;
      } else {
        for (let i = 0; i < 5; i++) {
          const pw = pEnemy.wall[i];
          const cw = cEnemy.wall[i];
          if (pw && cw && pw.id === cw.id && pw.faceUp && !cw.faceUp) {
            targetCard = pw;
            targetLocation = "wall";
            targetRect = curDom.cards.get(cw.id) || curDom.wallSlots[enemySide][i];
            targetEl = curDom.cardEls.get(cw.id) || null;
            break;
          }
        }
      }
      effect.targetCard = targetCard;
      effect.targetRect = targetRect;
      effect.targetEl = targetEl;
      effect.targetLocation = targetLocation;
    } else if (def.id === "straight") {
      effect.selfWipedCards = pSelf.hand;
      effect.selfWipedRects = pSelf.hand.map((c) => preDom.cards.get(c.id) || preDom.hand[side]);
      effect.enemyWipedCards = pEnemy.hand;
      effect.enemyWipedRects = pEnemy.hand.map((c) => preDom.cards.get(c.id) || preDom.hand[enemySide]);
    } else if (def.id === "full_house") {
      let wallIndex = -1;
      let battleCard = pEnemy.battle;
      let wallCard = null;
      if (cEnemy.battle) {
        wallIndex = pEnemy.wall.findIndex((w) => w && w.id === cEnemy.battle.id);
        if (wallIndex !== -1) {
          wallCard = pEnemy.wall[wallIndex];
        }
      } else if (pEnemy.battle) {
        wallIndex = cEnemy.wall.findIndex((w) => w && w.id === pEnemy.battle.id);
      }
      effect.wallIndex = wallIndex;
      effect.battleCard = battleCard;
      effect.wallCard = wallCard;
      effect.battleRect = battleCard && preDom.cards.get(battleCard.id) || preDom.battleSlot[enemySide];
      effect.wallRect = wallCard && preDom.cards.get(wallCard.id) || (wallIndex >= 0 ? preDom.wallSlots[enemySide][wallIndex] : null);
      effect.newBattleEl = cEnemy.battle ? curDom.cardEls.get(cEnemy.battle.id) || null : null;
      effect.newWallEl = wallIndex >= 0 && cEnemy.wall[wallIndex] ? curDom.cardEls.get(cEnemy.wall[wallIndex].id) || null : null;
      suppressed.swapSide = enemySide;
    } else if (def.id === "four_card") {
      const prevCastleIds = new Set(pEnemy.castle.map((c) => c.id));
      const sealedCards = cEnemy.castle.filter((c) => !prevCastleIds.has(c.id));
      effect.sealedCards = sealedCards;
      effect.fromRects = sealedCards.map((c) => preDom.cards.get(c.id) || preDom.hand[enemySide]);
      effect.castleRect = curDom.castleTop[enemySide] || preDom.castleTop[enemySide];
      effect.newCastleCount = cEnemy.castle.length;
    } else if (def.id === "five_card") {
      effect.releaseInfo = releases[side] || null;
      suppressed.releaseSide = side;
    }
    return {
      payload: {
        side,
        enemySide,
        def,
        selectedWallIndices,
        selectedCards,
        selectedRects,
        selectedElements,
        primaryElement,
        costCards,
        costRects,
        selfDiscardRect: curDom.discard[side],
        selfDeckRect: curDom.deck[side],
        selfCastleRect: preDom.castleTop[side] || curDom.castleTop[side],
        selfHandRect: curDom.hand[side],
        enemyDiscardRect: curDom.discard[enemySide],
        enemyCastleRect: curDom.castleTop[enemySide] || preDom.castleTop[enemySide],
        enemyHandRect: preDom.hand[enemySide] || curDom.hand[enemySide],
        enemyBattleRect: curDom.battleSlot[enemySide],
        effect
      },
      suppressed
    };
  }
  function setPendingMagiaCast(info) {
    pendingMagiaCast = info ? {
      side: info.side || "player",
      def: info.def,
      selectedWallIndices: Array.isArray(info.selectedWallIndices) ? [...info.selectedWallIndices] : [],
      selectedCards: Array.isArray(info.selectedCards) ? info.selectedCards.map(cloneCard).filter(Boolean) : []
    } : null;
  }
  function resetBoardTracker() {
    prevSnap = null;
    pendingMagiaCast = null;
    emitUIEvent("vfx:reset", {});
  }
  function capturePreRender() {
    if (!prevSnap) return null;
    return captureDomGeometry();
  }
  function emitPostRenderDiff(gs, preDom) {
    const curSnap = snapshotGameState(gs);
    const curDom = captureDomGeometry();
    if (!prevSnap || !preDom || !curDom) {
      prevSnap = curSnap;
      pendingMagiaCast = null;
      return;
    }
    const prev = prevSnap;
    prevSnap = curSnap;
    const pendingCast = pendingMagiaCast;
    pendingMagiaCast = null;
    if (prev.pendingBattleResult !== null && curSnap.pendingBattleResult === null) {
      emitUIEvent("battle:clear", {});
    }
    const releases = { player: null, cpu: null };
    for (const side of ["player", "cpu"]) {
      const pSide = prev[side];
      const cSide = curSnap[side];
      const prevCastleIds = new Set(pSide.castle.map((c) => c.id));
      const curCastleIds = new Set(cSide.castle.map((c) => c.id));
      const releasedCards = cSide.hand.filter((c) => prevCastleIds.has(c.id) && !curCastleIds.has(c.id));
      if (releasedCards.length > 0) {
        releases[side] = {
          side,
          cards: releasedCards,
          count: releasedCards.length,
          castleRect: preDom.castleTop[side],
          handRects: releasedCards.map((c) => curDom.cards.get(c.id) || curDom.hand[side]),
          targetEls: releasedCards.map((c) => curDom.cardEls.get(c.id) || null),
          remaining: cSide.castle.length
        };
      }
    }
    const isBattleClash = prev.pendingBattleResult === null && curSnap.pendingBattleResult !== null && curSnap.battleRolls !== null && prev.player.battle && prev.cpu.battle;
    let magiaBundle = null;
    if (!isBattleClash) {
      if (pendingCast && pendingCast.def) {
        magiaBundle = buildMagiaPayload(pendingCast, prev, curSnap, preDom, curDom, releases);
      } else if (curSnap.turn === "cpu") {
        const cpuCast = detectCpuMagiaCast(prev, curSnap, releases);
        if (cpuCast) {
          magiaBundle = buildMagiaPayload(cpuCast, prev, curSnap, preDom, curDom, releases);
        }
      }
    }
    const suppressed = magiaBundle ? magiaBundle.suppressed : {
      drawSide: null,
      destroyCardIds: /* @__PURE__ */ new Set(),
      placeCardIds: /* @__PURE__ */ new Set(),
      swapSide: null,
      releaseSide: null
    };
    if (magiaBundle) {
      if (suppressed.releaseSide) {
        releases[suppressed.releaseSide] = null;
      }
      emitUIEvent("magia:cast", magiaBundle.payload);
    }
    const startedPlayerFirst = prev.phase === "start" && (curSnap.phase === "action" || curSnap.phase === "fillBattle");
    const switchedToPlayer = prev.turn === "cpu" && curSnap.turn === "player";
    const switchedToCpu = prev.phase !== "cpu" && curSnap.phase === "cpu";
    if (startedPlayerFirst || switchedToPlayer) {
      emitUIEvent("turn:start", { side: "player", isFirstTurn: startedPlayerFirst });
    } else if (switchedToCpu) {
      const playerJustCastMagia = magiaBundle && magiaBundle.payload.side === "player";
      if (!playerJustCastMagia) {
        emitUIEvent("turn:start", { side: "cpu", isFirstTurn: false });
      }
    }
    if (isBattleClash) {
      const pCard = prev.player.battle;
      const cCard = prev.cpu.battle;
      const { playerMax, cpuMax } = computeBattleMaxes(pCard.element, cCard.element);
      const outcome = curSnap.pendingBattleResult;
      const winnerRelease = outcome === "player" ? releases.player : outcome === "cpu" ? releases.cpu : null;
      if (winnerRelease) {
        releases[outcome] = null;
      }
      if (curSnap.turn === "cpu") {
        emitUIEvent("cpu:action", {
          kind: "battle_declare",
          card: cCard,
          opponentCard: pCard,
          rect: preDom.cards.get(cCard.id) || preDom.battleSlot.cpu
        });
      }
      emitUIEvent("battle:clash", {
        initiator: curSnap.turn,
        playerCard: pCard,
        cpuCard: cCard,
        playerMax,
        cpuMax,
        playerRoll: curSnap.battleRolls.player,
        cpuRoll: curSnap.battleRolls.cpu,
        outcome,
        playerRect: preDom.cards.get(pCard.id) || preDom.battleSlot.player,
        cpuRect: preDom.cards.get(cCard.id) || preDom.battleSlot.cpu,
        playerDiscardRect: curDom.discard.player,
        cpuDiscardRect: curDom.discard.cpu,
        releaseInfo: winnerRelease
      });
    }
    for (const side of ["player", "cpu"]) {
      if (releases[side]) {
        emitUIEvent("castle:release", releases[side]);
      }
    }
    for (const side of ["player", "cpu"]) {
      const pSide = prev[side];
      const cSide = curSnap[side];
      if (suppressed.drawSide !== side) {
        const prevHandIds2 = new Set(pSide.hand.map((c) => c.id));
        const prevCastleIds = new Set(pSide.castle.map((c) => c.id));
        const drawnCards = cSide.hand.filter((c) => !prevHandIds2.has(c.id) && !prevCastleIds.has(c.id));
        const reshuffled = pSide.deckCount === 0 && pSide.discard.length > 0 && (cSide.deckCount > 0 || drawnCards.length > 0);
        if (drawnCards.length > 0) {
          emitUIEvent("card:draw", {
            side,
            cards: drawnCards,
            fromRect: preDom.deck[side],
            toRects: drawnCards.map((c) => curDom.cards.get(c.id) || curDom.hand[side]),
            targetEls: drawnCards.map((c) => curDom.cardEls.get(c.id) || null),
            reshuffled
          });
        }
      }
      const battleChanged = (pSide.battle?.id ?? null) !== (cSide.battle?.id ?? null);
      let swappedWallIdx = -1;
      if (battleChanged && !isBattleClash && suppressed.swapSide !== side) {
        if (cSide.battle) {
          const fromWallIdx = pSide.wall.findIndex((w) => w && w.id === cSide.battle.id);
          if (fromWallIdx !== -1) {
            swappedWallIdx = fromWallIdx;
            const prevBattle = pSide.battle;
            const isTrueSwap = !!(prevBattle && cSide.wall[fromWallIdx]?.id === prevBattle.id);
            emitUIEvent("card:swap", {
              side,
              kind: isTrueSwap ? "swap" : "fill",
              fromRect: preDom.cards.get(cSide.battle.id) || preDom.wallSlots[side][fromWallIdx],
              toRect: curDom.cards.get(cSide.battle.id) || curDom.battleSlot[side],
              cardA: cSide.battle,
              cardB: isTrueSwap ? prevBattle : null,
              showFaceA: cSide.battle.faceUp,
              showFaceB: isTrueSwap ? prevBattle.faceUp : false,
              targetElA: curDom.cardEls.get(cSide.battle.id) || null,
              targetElB: isTrueSwap ? curDom.cardEls.get(prevBattle.id) || null : null
            });
          }
        } else if (pSide.battle) {
          const toWallIdx = cSide.wall.findIndex((w) => w && w.id === pSide.battle.id);
          if (toWallIdx !== -1) {
            swappedWallIdx = toWallIdx;
            emitUIEvent("card:swap", {
              side,
              kind: "fill",
              fromRect: preDom.cards.get(pSide.battle.id) || preDom.battleSlot[side],
              toRect: curDom.cards.get(pSide.battle.id) || curDom.wallSlots[side][toWallIdx],
              cardA: pSide.battle,
              cardB: null,
              showFaceA: pSide.battle.faceUp,
              showFaceB: false,
              targetElA: curDom.cardEls.get(pSide.battle.id) || null,
              targetElB: null
            });
          }
        }
      }
      const changedWallSlots = [];
      for (let i = 0; i < 5; i++) {
        if (i === swappedWallIdx) continue;
        if ((pSide.wall[i]?.id ?? null) !== (cSide.wall[i]?.id ?? null)) {
          changedWallSlots.push(i);
        }
      }
      let handledReorder = false;
      if (changedWallSlots.length === 2 && suppressed.swapSide !== side) {
        const [i, j] = changedWallSlots;
        const pI = pSide.wall[i];
        const pJ = pSide.wall[j];
        const cI = cSide.wall[i];
        const cJ = cSide.wall[j];
        if ((pI?.id ?? null) === (cJ?.id ?? null) && (pJ?.id ?? null) === (cI?.id ?? null)) {
          handledReorder = true;
          emitUIEvent("card:swap", {
            side,
            kind: "reorder",
            fromRect: preDom.wallSlots[side][i],
            toRect: curDom.wallSlots[side][j],
            cardA: cJ,
            cardB: cI,
            showFaceA: !!(cJ && cJ.faceUp),
            showFaceB: !!(cI && cI.faceUp),
            targetElA: cJ ? curDom.cardEls.get(cJ.id) || null : null,
            targetElB: cI ? curDom.cardEls.get(cI.id) || null : null
          });
        }
      }
      const prevHandIds = new Set(pSide.hand.map((c) => c.id));
      if (!handledReorder) {
        for (const i of changedWallSlots) {
          const prevW = pSide.wall[i];
          const curW = cSide.wall[i];
          if (prevW && !suppressed.destroyCardIds.has(prevW.id) && cSide.discardIds.has(prevW.id) && !pSide.discardIds.has(prevW.id)) {
            emitUIEvent("card:destroy", {
              side,
              card: prevW,
              rect: preDom.cards.get(prevW.id) || preDom.wallSlots[side][i],
              discardRect: curDom.discard[side]
            });
          }
          if (curW && !suppressed.placeCardIds.has(curW.id) && prevHandIds.has(curW.id)) {
            emitUIEvent("card:place", {
              side,
              wallIndex: i,
              card: curW,
              faceUp: curW.faceUp,
              fromRect: preDom.cards.get(curW.id) || preDom.hand[side],
              toRect: curDom.cards.get(curW.id) || curDom.wallSlots[side][i],
              targetEl: curDom.cardEls.get(curW.id) || null
            });
          }
        }
      }
      if (!isBattleClash && pSide.battle && !suppressed.destroyCardIds.has(pSide.battle.id) && cSide.discardIds.has(pSide.battle.id) && !pSide.discardIds.has(pSide.battle.id)) {
        emitUIEvent("card:destroy", {
          side,
          card: pSide.battle,
          rect: preDom.cards.get(pSide.battle.id) || preDom.battleSlot[side],
          discardRect: curDom.discard[side]
        });
      }
      if (!isBattleClash && pSide.battle && cSide.battle && pSide.battle.id === cSide.battle.id) {
        if (!pSide.battle.faceUp && cSide.battle.faceUp) {
          const flipRect = curDom.cards.get(cSide.battle.id) || curDom.battleSlot[side];
          emitUIEvent("card:flip", {
            side,
            location: "battle",
            index: 0,
            card: cSide.battle,
            rect: flipRect,
            targetEl: curDom.cardEls.get(cSide.battle.id) || null
          });
          if (side === "cpu" && curSnap.turn === "cpu") {
            emitUIEvent("cpu:action", {
              kind: "flip_battle",
              card: cSide.battle,
              rect: flipRect
            });
          }
        }
      }
      for (let i = 0; i < 5; i++) {
        const pW = pSide.wall[i];
        const cW = cSide.wall[i];
        if (pW && cW && pW.id === cW.id && !pW.faceUp && cW.faceUp) {
          const flipRect = curDom.cards.get(cW.id) || curDom.wallSlots[side][i];
          emitUIEvent("card:flip", {
            side,
            location: "wall",
            index: i,
            card: cW,
            rect: flipRect,
            targetEl: curDom.cardEls.get(cW.id) || null
          });
          if (side === "cpu" && curSnap.turn === "cpu") {
            emitUIEvent("cpu:action", {
              kind: "flip_wall",
              index: i,
              card: cW,
              rect: flipRect
            });
          }
        }
      }
    }
  }

  // ui/sound.js
  var STORAGE_KEY = "wcw_audio_settings_v1";
  var DEFAULT_BGM_SRC = "audio/Haunted Castle Waltz.mp3";
  var BGM_SCENES = {
    title: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.72 },
    deck: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.72 },
    battle: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.92 },
    win: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.68, duckTo: 0.3, duckMs: 1700, jingle: "result_win" },
    lose: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.56, duckTo: 0.24, duckMs: 2400, jingle: "result_lose" },
    reward: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.74 },
    history: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.68 }
  };
  var SE_MANIFEST = {
    ui_hover: { src: "audio/se/ui_hover.mp3", gain: 0.22, pool: 3, cooldownMs: 80 },
    ui_click: { src: "audio/se/ui_click.mp3", gain: 0.5, pool: 4, cooldownMs: 45 },
    ui_cancel: { src: "audio/se/ui_cancel.mp3", gain: 0.54, pool: 3, cooldownMs: 50 },
    card_draw: { src: "audio/se/card_draw.mp3", gain: 0.68, pool: 5, cooldownMs: 55, pitchJitter: 0.04 },
    card_flip: { src: "audio/se/card_flip.mp3", gain: 0.72, pool: 4, cooldownMs: 50 },
    card_place: { src: "audio/se/card_place.mp3", gain: 0.78, pool: 4, cooldownMs: 50 },
    card_swap: { src: "audio/se/card_swap.mp3", gain: 0.62, pool: 4, cooldownMs: 55 },
    card_shuffle: { src: "audio/se/card_shuffle.mp3", gain: 0.64, pool: 2, cooldownMs: 200 },
    card_destroy: { src: "audio/se/card_destroy.mp3", gain: 0.74, pool: 4, cooldownMs: 65 },
    castle_release: { src: "audio/se/castle_release.mp3", gain: 0.76, pool: 4, cooldownMs: 90 },
    turn_player: { src: "audio/se/turn_player.mp3", gain: 0.64, pool: 2, cooldownMs: 240 },
    turn_cpu: { src: "audio/se/turn_cpu.mp3", gain: 0.52, pool: 2, cooldownMs: 240 },
    battle_start: { src: "audio/se/battle_start.mp3", gain: 0.78, pool: 2, cooldownMs: 120 },
    battle_roll: { src: "audio/se/battle_roll.mp3", gain: 0.6, pool: 2, cooldownMs: 120 },
    battle_win: { src: "audio/se/battle_win.mp3", gain: 0.84, pool: 2, cooldownMs: 120 },
    battle_lose: { src: "audio/se/battle_lose.mp3", gain: 0.8, pool: 2, cooldownMs: 120 },
    battle_draw: { src: "audio/se/battle_draw.mp3", gain: 0.76, pool: 2, cooldownMs: 120 },
    magia_ready: { src: "audio/se/magia_ready.mp3", gain: 0.68, pool: 2, cooldownMs: 180 },
    magia_cast: { src: "audio/se/magia_cast.mp3", gain: 0.86, pool: 2, cooldownMs: 180 },
    magia_bigbang: { src: "audio/se/magia_bigbang.mp3", gain: 0.94, pool: 2, cooldownMs: 260 },
    result_win: { src: "audio/se/result_win.mp3", gain: 0.78, pool: 2, cooldownMs: 300 },
    result_lose: { src: "audio/se/result_lose.mp3", gain: 0.78, pool: 2, cooldownMs: 300 }
  };
  function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(1, n));
  }
  function loadSettings() {
    const defaults = { bgmVolume: 0.45, seVolume: 0.75, muted: false };
    try {
      const raw = window.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        bgmVolume: parsed.bgmVolume !== void 0 ? clamp01(parsed.bgmVolume) : defaults.bgmVolume,
        seVolume: parsed.seVolume !== void 0 ? clamp01(parsed.seVolume) : defaults.seVolume,
        muted: Boolean(parsed.muted)
      };
    } catch (_) {
      return defaults;
    }
  }
  function saveSettings(state) {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify({
        bgmVolume: state.bgmVolume,
        seVolume: state.seVolume,
        muted: state.muted
      }));
    } catch (_) {
    }
  }
  var settings = loadSettings();
  var brokenSrcs = /* @__PURE__ */ new Set();
  var sePools = /* @__PURE__ */ new Map();
  var seLastPlayed = /* @__PURE__ */ new Map();
  var scheduledTimers = /* @__PURE__ */ new Set();
  var battleTimers = /* @__PURE__ */ new Set();
  var initialized3 = false;
  var unlocked = false;
  var currentScene = "title";
  var currentSceneGain = BGM_SCENES.title.gain;
  var duckMultiplier = 1;
  var duckTimer = null;
  var activeBgm = null;
  var bgmFadeRaf = null;
  var lastHoverEl = null;
  var stateListeners = /* @__PURE__ */ new Set();
  function notifyAudioUI() {
    const snapshot = getAudioState();
    for (const fn of stateListeners) {
      try {
        fn(snapshot);
      } catch (_) {
      }
    }
  }
  function scheduleSound(fn, delayMs, isBattle = false) {
    const tid = setTimeout(() => {
      scheduledTimers.delete(tid);
      battleTimers.delete(tid);
      try {
        fn();
      } catch (_) {
      }
    }, Math.max(0, delayMs));
    scheduledTimers.add(tid);
    if (isBattle) battleTimers.add(tid);
    return tid;
  }
  function clearBattleSoundTimers() {
    for (const tid of battleTimers) {
      clearTimeout(tid);
      scheduledTimers.delete(tid);
    }
    battleTimers.clear();
  }
  function clearAllSoundTimers() {
    for (const tid of scheduledTimers) {
      clearTimeout(tid);
    }
    scheduledTimers.clear();
    battleTimers.clear();
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
  }
  function createAudioElement(src, loop = false) {
    const audio = new Audio();
    audio.preload = "auto";
    audio.loop = loop;
    audio.addEventListener("error", () => {
      brokenSrcs.add(src);
    });
    audio.src = src;
    return audio;
  }
  function computeTargetBgmVolume() {
    if (settings.muted || !unlocked || document.hidden) return 0;
    return clamp01(settings.bgmVolume * currentSceneGain * duckMultiplier);
  }
  function cancelBgmFade() {
    if (bgmFadeRaf !== null) {
      cancelAnimationFrame(bgmFadeRaf);
      bgmFadeRaf = null;
    }
  }
  function rampBgmVolume(targetVol, durationMs = 450, onDone = null) {
    cancelBgmFade();
    if (!activeBgm?.audio) {
      if (onDone) onDone();
      return;
    }
    const audio = activeBgm.audio;
    const startVol = clamp01(audio.volume);
    const endVol = clamp01(targetVol);
    if (durationMs <= 16 || Math.abs(endVol - startVol) < 4e-3) {
      audio.volume = endVol;
      if (onDone) onDone();
      return;
    }
    const startTs = performance.now();
    const step = (ts) => {
      if (!activeBgm || activeBgm.audio !== audio) {
        bgmFadeRaf = null;
        return;
      }
      const t = Math.min(1, (ts - startTs) / durationMs);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      audio.volume = clamp01(startVol + (endVol - startVol) * eased);
      if (t < 1) {
        bgmFadeRaf = requestAnimationFrame(step);
      } else {
        bgmFadeRaf = null;
        audio.volume = endVol;
        if (onDone) onDone();
      }
    };
    bgmFadeRaf = requestAnimationFrame(step);
  }
  function startOrUpdateBgm(fadeMs = 500) {
    if (bossAmbientNodes) return;
    const cfg = BGM_SCENES[currentScene] || BGM_SCENES.title;
    currentSceneGain = cfg.gain ?? 0.75;
    if (!unlocked || brokenSrcs.has(cfg.src)) return;
    if (settings.muted || settings.bgmVolume <= 1e-3 || document.hidden) {
      if (activeBgm?.audio && !activeBgm.audio.paused) {
        rampBgmVolume(0, 180, () => {
          if (activeBgm?.audio && (settings.muted || settings.bgmVolume <= 1e-3 || document.hidden)) {
            try {
              activeBgm.audio.pause();
            } catch (_) {
            }
          }
        });
      }
      return;
    }
    const targetVol = computeTargetBgmVolume();
    if (activeBgm && activeBgm.src === cfg.src) {
      activeBgm.audio.loop = cfg.loop !== false;
      if (activeBgm.audio.paused) {
        activeBgm.audio.volume = 0;
        const p = activeBgm.audio.play();
        if (p && typeof p.then === "function") {
          p.then(() => rampBgmVolume(targetVol, fadeMs)).catch(() => {
          });
        } else {
          rampBgmVolume(targetVol, fadeMs);
        }
      } else {
        rampBgmVolume(targetVol, fadeMs);
      }
      return;
    }
    const oldBgm = activeBgm;
    if (oldBgm?.audio) {
      const oldAudio = oldBgm.audio;
      const oldStart = clamp01(oldAudio.volume);
      const fadeStart = performance.now();
      const fadeOutStep = (ts) => {
        const t = Math.min(1, (ts - fadeStart) / 360);
        oldAudio.volume = clamp01(oldStart * (1 - t));
        if (t < 1) requestAnimationFrame(fadeOutStep);
        else {
          try {
            oldAudio.pause();
            oldAudio.currentTime = 0;
          } catch (_) {
          }
        }
      };
      requestAnimationFrame(fadeOutStep);
    }
    const nextAudio = createAudioElement(cfg.src, cfg.loop !== false);
    nextAudio.volume = 0;
    activeBgm = { audio: nextAudio, src: cfg.src };
    const playPromise = nextAudio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise.then(() => {
        if (activeBgm?.audio === nextAudio) {
          rampBgmVolume(targetVol, fadeMs);
        }
      }).catch(() => {
      });
    } else {
      rampBgmVolume(targetVol, fadeMs);
    }
  }
  function triggerBgmDuck(duckTo, holdMs) {
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
    const baseGain = currentSceneGain || 0.7;
    duckMultiplier = clamp01(duckTo / Math.max(0.05, baseGain));
    if (unlocked && !settings.muted && activeBgm?.audio && !activeBgm.audio.paused) {
      rampBgmVolume(computeTargetBgmVolume(), 220);
    }
    duckTimer = setTimeout(() => {
      duckTimer = null;
      duckMultiplier = 1;
      if (unlocked && !settings.muted && activeBgm?.audio && !activeBgm.audio.paused) {
        rampBgmVolume(computeTargetBgmVolume(), 650);
      }
    }, holdMs);
  }
  var bossAudioCtx = null;
  var bossAmbientNodes = null;
  var bossAmbientWantOn = false;
  var bossAmbientStopTimer = null;
  var bossResumeListenerInstalled = false;
  function bossAmbientTargetGain() {
    if (settings.muted) return 0;
    return clamp01(0.45 * settings.bgmVolume);
  }
  function ensureBossContextRunning() {
    if (!bossAudioCtx) return;
    if (bossAudioCtx.state === "running") return;
    bossAudioCtx.resume().catch(() => {
    });
    if (!bossResumeListenerInstalled) {
      bossResumeListenerInstalled = true;
      const tryResume = () => {
        if (bossAudioCtx && bossAmbientWantOn && !settings.muted) {
          bossAudioCtx.resume().catch(() => {
          });
        }
      };
      window.addEventListener("pointerdown", tryResume, { passive: true });
      window.addEventListener("keydown", tryResume);
    }
  }
  function startBossAmbient() {
    if (bossAmbientNodes) return true;
    if (typeof window === "undefined") return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      if (!bossAudioCtx) bossAudioCtx = new AC();
      const ctx = bossAudioCtx;
      ensureBossContextRunning();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900;
      filter.Q.value = 0.8;
      filter.connect(master);
      const mkVoice = (type, freq, gainVal, detune = 0) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = gainVal;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        return { osc, gain: g };
      };
      const voices = [
        mkVoice("sine", 55, 0.5),
        // A1 — root drone (sub, headphones/desktop)
        mkVoice("sine", 58.27, 0.34),
        // Bb1 — semitone dissonance (sub)
        mkVoice("sine", 77.78, 0.16),
        // Eb2 — tritone darkness (sub)
        mkVoice("sawtooth", 110, 0.22, 5),
        // A2, slightly detuned — harmonics carry the pitch on small speakers
        mkVoice("triangle", 220, 0.2),
        // A3 — audible root octave
        mkVoice("triangle", 233.08, 0.14),
        // Bb3 — semitone clash, one octave up (audible dissonance)
        mkVoice("triangle", 155.56, 0.12)
        // Eb3 — tritone, one octave up (audible darkness)
      ];
      const filterLfo = ctx.createOscillator();
      filterLfo.type = "sine";
      filterLfo.frequency.value = 0.05;
      const filterLfoGain = ctx.createGain();
      filterLfoGain.gain.value = 250;
      filterLfo.connect(filterLfoGain);
      filterLfoGain.connect(filter.frequency);
      filterLfo.start();
      const target = bossAmbientTargetGain();
      const swellLfo = ctx.createOscillator();
      swellLfo.type = "sine";
      swellLfo.frequency.value = 0.07;
      const swellGain = ctx.createGain();
      swellGain.gain.value = target * 0.35;
      swellLfo.connect(swellGain);
      swellGain.connect(master.gain);
      swellLfo.start();
      const beatLfo = ctx.createOscillator();
      beatLfo.type = "sine";
      beatLfo.frequency.value = 0.11;
      const beatGain = ctx.createGain();
      beatGain.gain.value = 0.1;
      beatLfo.connect(beatGain);
      beatGain.connect(voices[1].gain.gain);
      beatLfo.start();
      bossAmbientNodes = { master, swellGain, voices, lfos: [filterLfo, swellLfo, beatLfo] };
      master.gain.setTargetAtTime(target, ctx.currentTime, 0.6);
      return true;
    } catch (_) {
      bossAmbientNodes = null;
      return false;
    }
  }
  function stopBossAmbient(fadeMs = 700) {
    if (bossAmbientStopTimer) {
      clearTimeout(bossAmbientStopTimer);
      bossAmbientStopTimer = null;
    }
    if (!bossAmbientNodes || !bossAudioCtx) return;
    const nodes = bossAmbientNodes;
    bossAmbientNodes = null;
    const ctx = bossAudioCtx;
    try {
      nodes.master.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.1, fadeMs / 1e3 / 3));
    } catch (_) {
    }
    bossAmbientStopTimer = setTimeout(() => {
      bossAmbientStopTimer = null;
      try {
        nodes.voices.forEach((v) => {
          try {
            v.osc.stop();
          } catch (_) {
          }
        });
        nodes.lfos.forEach((o) => {
          try {
            o.stop();
          } catch (_) {
          }
        });
        nodes.master.disconnect();
      } catch (_) {
      }
    }, fadeMs + 120);
  }
  function syncBossAmbientGain() {
    if (!bossAmbientNodes || !bossAudioCtx) return;
    const target = bossAmbientTargetGain();
    bossAmbientNodes.master.gain.setTargetAtTime(target, bossAudioCtx.currentTime, 0.25);
    bossAmbientNodes.swellGain.gain.setTargetAtTime(target * 0.35, bossAudioCtx.currentTime, 0.25);
  }
  function syncBossAmbient() {
    if (!bossAmbientWantOn) return;
    if (settings.muted || document.hidden) {
      if (bossAmbientNodes) stopBossAmbient(150);
      if (bossAudioCtx && bossAudioCtx.state === "running") {
        bossAudioCtx.suspend().catch(() => {
        });
      }
      return;
    }
    if (bossAmbientNodes) {
      if (bossAudioCtx.state === "suspended") bossAudioCtx.resume().catch(() => {
      });
      syncBossAmbientGain();
    } else {
      setBossAmbient(true);
    }
  }
  function setBossAmbient(on) {
    bossAmbientWantOn = !!on;
    if (bossAmbientWantOn) {
      if (settings.muted || document.hidden) return;
      if (startBossAmbient()) {
        if (activeBgm?.audio && !activeBgm.audio.paused) {
          const bgm = activeBgm.audio;
          rampBgmVolume(0, 250, () => {
            try {
              if (activeBgm?.audio === bgm) bgm.pause();
            } catch (_) {
            }
          });
        }
      }
    } else {
      stopBossAmbient(700);
    }
  }
  function playSE(key, opts = {}) {
    const def = SE_MANIFEST[key];
    if (!def) return false;
    if (settings.muted || settings.seVolume <= 1e-3) return false;
    if (brokenSrcs.has(def.src)) return false;
    const now = performance.now();
    const cooldown = opts.cooldownMs ?? def.cooldownMs ?? 45;
    const last = seLastPlayed.get(key) || 0;
    if (!opts.ignoreCooldown && now - last < cooldown) return false;
    seLastPlayed.set(key, now);
    let poolObj = sePools.get(key);
    if (!poolObj) {
      poolObj = { voices: [], cursor: 0 };
      sePools.set(key, poolObj);
    }
    let voice = poolObj.voices.find((a) => a.paused || a.ended);
    if (!voice) {
      if (poolObj.voices.length < (def.pool || 3)) {
        voice = createAudioElement(def.src, false);
        poolObj.voices.push(voice);
      } else {
        voice = poolObj.voices[poolObj.cursor % poolObj.voices.length];
        poolObj.cursor = (poolObj.cursor + 1) % poolObj.voices.length;
      }
    }
    const volumeScale = opts.volume !== void 0 ? clamp01(opts.volume) : 1;
    voice.volume = clamp01(settings.seVolume * (def.gain ?? 0.7) * volumeScale);
    if (def.pitchJitter) {
      const jitter = (Math.random() * 2 - 1) * def.pitchJitter;
      try {
        voice.playbackRate = 1 + jitter;
      } catch (_) {
      }
    } else {
      try {
        voice.playbackRate = 1;
      } catch (_) {
      }
    }
    try {
      voice.currentTime = 0;
    } catch (_) {
    }
    const p = voice.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
      });
    }
    return true;
  }
  function setBgmScene(scene) {
    if (!BGM_SCENES[scene]) return;
    const prevScene = currentScene;
    currentScene = scene;
    const cfg = BGM_SCENES[scene];
    if (cfg.jingle && scene !== prevScene) {
      if (cfg.duckTo && cfg.duckMs) {
        triggerBgmDuck(cfg.duckTo, cfg.duckMs);
      }
      playSE(cfg.jingle, { ignoreCooldown: true });
    } else {
      if (duckTimer) {
        clearTimeout(duckTimer);
        duckTimer = null;
      }
      duckMultiplier = 1;
    }
    startOrUpdateBgm(480);
    notifyAudioUI();
  }
  function setBgmVolume(value) {
    settings.bgmVolume = clamp01(value);
    if (settings.bgmVolume > 0 && settings.muted) {
      settings.muted = false;
    }
    saveSettings(settings);
    if (unlocked) {
      startOrUpdateBgm(120);
    }
    syncBossAmbientGain();
    notifyAudioUI();
  }
  function setSeVolume(value) {
    settings.seVolume = clamp01(value);
    if (settings.seVolume > 0 && settings.muted) {
      settings.muted = false;
    }
    saveSettings(settings);
    notifyAudioUI();
  }
  function toggleMute() {
    settings.muted = !settings.muted;
    saveSettings(settings);
    if (unlocked) {
      startOrUpdateBgm(180);
    }
    syncBossAmbient();
    if (!settings.muted) {
      playSE("ui_click", { ignoreCooldown: true, volume: 0.7 });
    }
    notifyAudioUI();
    return settings.muted;
  }
  function getAudioState() {
    return {
      bgmVolume: settings.bgmVolume,
      seVolume: settings.seVolume,
      muted: settings.muted,
      unlocked,
      scene: currentScene,
      bgmPlaying: Boolean(activeBgm?.audio && !activeBgm.audio.paused && !settings.muted),
      brokenCount: brokenSrcs.size
    };
  }
  function onAudioStateChange(fn) {
    if (typeof fn !== "function") return () => {
    };
    stateListeners.add(fn);
    fn(getAudioState());
    return () => stateListeners.delete(fn);
  }
  function bindGameEvents() {
    onUIEvent("turn:start", ({ side }) => {
      playSE(side === "player" ? "turn_player" : "turn_cpu");
    });
    onUIEvent("card:draw", ({ cards, reshuffled }) => {
      if (reshuffled) {
        playSE("card_shuffle");
      }
      const count = Math.min(3, cards?.length || 1);
      for (let i = 0; i < count; i++) {
        scheduleSound(() => playSE("card_draw", { ignoreCooldown: i > 0 }), i * 95);
      }
    });
    onUIEvent("card:flip", () => {
      playSE("card_flip");
    });
    onUIEvent("card:place", ({ replacedCard }) => {
      playSE("card_place");
      if (replacedCard) {
        scheduleSound(() => playSE("card_destroy"), 55);
      }
    });
    onUIEvent("card:swap", () => {
      playSE("card_swap");
    });
    onUIEvent("card:destroy", () => {
      playSE("card_destroy");
    });
    onUIEvent("castle:release", () => {
      playSE("castle_release");
    });
    onUIEvent("battle:clash", (payload) => {
      clearBattleSoundTimers();
      const isCpu = payload?.initiator === "cpu";
      const tImpact = isCpu ? 280 : 315;
      const tRollLock = isCpu ? 690 : 760;
      const tOutcome = tRollLock + 95;
      const tRelease = tRollLock + 230;
      playSE("card_swap", { volume: 0.7 });
      scheduleSound(() => playSE("battle_start"), tImpact, true);
      scheduleSound(() => playSE("battle_roll"), tRollLock, true);
      scheduleSound(() => {
        if (payload?.outcome === "player") playSE("battle_win");
        else if (payload?.outcome === "cpu") playSE("battle_lose");
        else playSE("battle_draw");
      }, tOutcome, true);
      if (payload?.releaseInfo) {
        scheduleSound(() => playSE("castle_release"), tRelease, true);
      }
    });
    onUIEvent("battle:clear", () => {
      clearBattleSoundTimers();
    });
    onUIEvent("magia:ready", () => {
      playSE("magia_ready");
    });
    onUIEvent("magia:cast", ({ def }) => {
      const id = def?.id;
      if (id === "five_card") {
        playSE("magia_bigbang");
        scheduleSound(() => playSE("castle_release"), 440);
        return;
      }
      playSE("magia_cast");
      if (id === "one_pair") {
        scheduleSound(() => playSE("card_draw"), 320);
      } else if (id === "two_pair") {
        scheduleSound(() => playSE("card_destroy"), 340);
      } else if (id === "three_card") {
        scheduleSound(() => playSE("card_flip"), 350);
      } else if (id === "straight") {
        scheduleSound(() => playSE("card_swap"), 260);
        scheduleSound(() => playSE("card_destroy"), 420);
      } else if (id === "full_house") {
        scheduleSound(() => playSE("card_swap"), 360);
      } else if (id === "four_card") {
        scheduleSound(() => playSE("card_place"), 400);
      }
    });
    onUIEvent("vfx:reset", () => {
      clearAllSoundTimers();
    });
  }
  var HOVER_SELECTOR = [
    ".title-btn",
    ".start-btn.active",
    ".center-btn:not(.btn-waiting)",
    ".deck-btn:not(:disabled)",
    ".reward-card",
    ".action-overlay button",
    ".audio-pill-btn",
    "#player-hand .card"
  ].join(", ");
  var CLICK_SELECTOR = [
    ".title-btn",
    ".start-btn.active",
    ".deck-btn:not(:disabled)",
    ".reward-card",
    ".action-overlay button",
    ".center-btn:not(.btn-waiting)",
    "#fullscreen-btn",
    ".audio-panel-btn"
  ].join(", ");
  function bindGlobalUiSounds() {
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target?.closest?.(HOVER_SELECTOR);
      if (!target) {
        lastHoverEl = null;
        return;
      }
      if (target === lastHoverEl) return;
      lastHoverEl = target;
      playSE("ui_hover");
    }, { passive: true });
    document.addEventListener("click", (e) => {
      const target = e.target?.closest?.(CLICK_SELECTOR);
      if (!target) return;
      if (target.id === "audio-mute-btn") return;
      const label = (target.textContent || "").trim().toLowerCase();
      const isCancel = label === "cancel" || label.includes("\u30AD\u30E3\u30F3\u30BB\u30EB") || target.classList.contains("btn-secondary") || target.id === "win-exit-btn" || target.id === "history-exit-btn";
      if (isCancel) {
        playSE("ui_cancel");
      } else {
        playSE("ui_click");
      }
    }, { capture: true, passive: true });
  }
  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    startOrUpdateBgm(650);
    notifyAudioUI();
  }
  function bindUnlockAndVisibility() {
    const onGesture = () => {
      unlockAudio();
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      window.removeEventListener("touchstart", onGesture, true);
    };
    window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    window.addEventListener("keydown", onGesture, { capture: true, passive: true });
    window.addEventListener("touchstart", onGesture, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (bossAudioCtx && bossAmbientNodes) {
          bossAudioCtx.suspend().catch(() => {
          });
        }
      } else if (bossAmbientWantOn && !settings.muted) {
        if (bossAmbientNodes) {
          if (bossAudioCtx) bossAudioCtx.resume().catch(() => {
          });
        } else {
          setBossAmbient(true);
        }
      }
      if (!unlocked || !activeBgm?.audio) return;
      if (document.hidden) {
        try {
          activeBgm.audio.pause();
        } catch (_) {
        }
      } else if (!settings.muted && settings.bgmVolume > 1e-3) {
        startOrUpdateBgm(350);
      }
    });
  }
  function bindAudioControlUI() {
    const root = document.getElementById("audio-control");
    const muteBtn = document.getElementById("audio-mute-btn");
    const panelBtn = document.getElementById("audio-panel-btn");
    const popover = document.getElementById("audio-popover");
    const bgmSlider = document.getElementById("audio-bgm-slider");
    const seSlider = document.getElementById("audio-se-slider");
    const bgmVal = document.getElementById("audio-bgm-val");
    const seVal = document.getElementById("audio-se-val");
    const popMuteBtn = document.getElementById("audio-pop-mute-btn");
    if (!root || !muteBtn || !panelBtn || !popover) return;
    const setOpen = (open) => {
      root.classList.toggle("is-open", open);
      panelBtn.setAttribute("aria-expanded", open ? "true" : "false");
      popover.setAttribute("aria-hidden", open ? "false" : "true");
    };
    muteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      unlockAudio();
      toggleMute();
    });
    if (popMuteBtn) {
      popMuteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        unlockAudio();
        toggleMute();
      });
    }
    panelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      unlockAudio();
      setOpen(!root.classList.contains("is-open"));
    });
    popover.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", (e) => {
      if (!root.contains(e.target) && root.classList.contains("is-open")) {
        setOpen(false);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && root.classList.contains("is-open")) {
        setOpen(false);
      }
    });
    if (bgmSlider) {
      bgmSlider.addEventListener("input", () => {
        unlockAudio();
        setBgmVolume(Number(bgmSlider.value) / 100);
      });
    }
    if (seSlider) {
      seSlider.addEventListener("input", () => {
        unlockAudio();
        setSeVolume(Number(seSlider.value) / 100);
      });
      seSlider.addEventListener("change", () => {
        playSE("ui_click", { ignoreCooldown: true });
      });
    }
    onAudioStateChange((st) => {
      const bgmPct = Math.round(st.bgmVolume * 100);
      const sePct = Math.round(st.seVolume * 100);
      root.classList.toggle("is-muted", st.muted);
      muteBtn.setAttribute("aria-pressed", st.muted ? "true" : "false");
      muteBtn.title = st.muted ? "\u30DF\u30E5\u30FC\u30C8\u89E3\u9664 (Unmute)" : "\u30DF\u30E5\u30FC\u30C8 (Mute)";
      if (bgmSlider) {
        bgmSlider.value = String(bgmPct);
        bgmSlider.style.setProperty("--slider-pct", `${bgmPct}%`);
      }
      if (seSlider) {
        seSlider.value = String(sePct);
        seSlider.style.setProperty("--slider-pct", `${sePct}%`);
      }
      if (bgmVal) bgmVal.textContent = `${bgmPct}%`;
      if (seVal) seVal.textContent = `${sePct}%`;
      if (popMuteBtn) {
        popMuteBtn.textContent = st.muted ? "MUTED" : "ACTIVE";
        popMuteBtn.classList.toggle("is-muted", st.muted);
      }
    });
  }
  function initSoundSystem() {
    if (initialized3) return;
    initialized3 = true;
    bindGameEvents();
    bindGlobalUiSounds();
    bindUnlockAndVisibility();
    bindAudioControlUI();
  }

  // main.js
  var GUIDE_STORAGE_KEY = "wcw-guide-mode";
  var guideMode = "on";
  try {
    const saved = window.localStorage && localStorage.getItem(GUIDE_STORAGE_KEY);
    if (saved === "off") guideMode = "off";
  } catch (e) {
  }
  function setGuideMode(mode) {
    guideMode = mode === "off" ? "off" : "on";
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, guideMode);
    } catch (e) {
    }
    syncGuideToggleBtn();
  }
  function syncGuideToggleBtn() {
    const btn = document.getElementById("guide-toggle-btn");
    if (!btn) return;
    btn.textContent = guideMode === "on" ? "\u30AC\u30A4\u30C9\uFF1AON" : "\u30AC\u30A4\u30C9\uFF1AOFF";
    btn.setAttribute("aria-pressed", guideMode === "on" ? "true" : "false");
  }
  var BEAST_UNLOCK_KEY = "wcw-beast-unlocked";
  var BEAST_DEFEATED_KEY = "wcw-beast-defeated";
  var beastUnlocked = false;
  try {
    beastUnlocked = window.localStorage && localStorage.getItem(BEAST_UNLOCK_KEY) === "1";
  } catch (e) {
  }
  function syncBeastButton() {
    const btn = document.querySelector('.difficulty-btn[data-difficulty="beast"]');
    if (btn) btn.hidden = !beastUnlocked;
  }
  syncBeastButton();
  var beastTapCount = 0;
  var beastTapLastAt = 0;
  function registerBeastTap() {
    if (beastUnlocked) return;
    const now = Date.now();
    if (now - beastTapLastAt > 3e3) beastTapCount = 0;
    beastTapLastAt = now;
    beastTapCount++;
    if (beastTapCount >= 5) {
      beastUnlocked = true;
      try {
        localStorage.setItem(BEAST_UNLOCK_KEY, "1");
      } catch (e) {
      }
      syncBeastButton();
      showToast("\u96A0\u3057\u30DC\u30B9\u300C\u30E1\u30BF\u30E2\u30EB\u30D3\u30FC\u30B9\u30C8\u300D\u3078\u306E\u6311\u6226\u304C\u89E3\u7981\u3055\u308C\u305F\uFF01", 4e3);
    }
  }
  document.addEventListener("keydown", (e) => {
    const title = document.getElementById("screen-title");
    if (!title || !title.classList.contains("active")) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      registerBeastTap();
    } else {
      beastTapCount = 0;
    }
  });
  var crestWrap = document.querySelector(".title-crest-wrap");
  if (crestWrap) crestWrap.addEventListener("click", registerBeastTap);
  var CPU_DIFFICULTY_KEY = "wcw-cpu-difficulty";
  var cpuDifficultyId2 = "knight";
  try {
    const saved = window.localStorage && localStorage.getItem(CPU_DIFFICULTY_KEY);
    if (saved && CPU_DIFFICULTIES[saved]) cpuDifficultyId2 = saved;
  } catch (e) {
  }
  if (cpuDifficultyId2 === "beast" && !beastUnlocked) cpuDifficultyId2 = "knight";
  function applyCpuDifficulty(id, { save = true } = {}) {
    if (!CPU_DIFFICULTIES[id]) return;
    if (id === "beast" && !beastUnlocked) return;
    cpuDifficultyId2 = id;
    setCpuDifficulty(id);
    if (save) {
      try {
        localStorage.setItem(CPU_DIFFICULTY_KEY, id);
      } catch (e) {
      }
    }
    document.querySelectorAll(".difficulty-btn").forEach((btn) => {
      const active = btn.dataset.difficulty === id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const desc = document.getElementById("difficulty-desc");
    if (desc) desc.textContent = CPU_DIFFICULTIES[id].desc;
  }
  applyCpuDifficulty(cpuDifficultyId2, { save: false });
  document.querySelectorAll(".difficulty-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyCpuDifficulty(btn.dataset.difficulty));
  });
  var howtoReturnTo = "screen-title";
  function showHowto(from) {
    howtoReturnTo = from === "game" || from === "screen-game" ? "screen-game" : "screen-title";
    showScreen("screen-howto");
  }
  function closeHowto() {
    showScreen(howtoReturnTo);
    if (howtoReturnTo === "screen-game") renderBoard();
  }
  initSoundSystem();
  setRenderCallback(() => renderBoard());
  function canFillBattle() {
    return GameState.turn === "player" && GameState.phase === "action" && GameState.actionUsed && !GameState.player.battle && !GameState.pendingBattleResult;
  }
  var dragState = null;
  var selectionState = null;
  function clearSelection() {
    selectionState = null;
    document.querySelectorAll(".tap-selected").forEach((el) => el.classList.remove("tap-selected"));
  }
  function setSelection(source, index) {
    clearSelection();
    clearOverlays();
    selectionState = { source, index };
    let el = null;
    if (source === "hand") {
      el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${index}"]`);
    } else if (source === "wall") {
      el = document.querySelector(`#player-wall .wall-slot[data-slot-index="${index}"]`);
    } else if (source === "battle") {
      el = document.querySelector('#player-battle .card[data-source="battle"]');
    }
    if (el) el.classList.add("tap-selected");
  }
  var magiaSelected = /* @__PURE__ */ new Set();
  var magiaTargetMode = null;
  var magiaCostMode = null;
  var magiaCostSelected = /* @__PURE__ */ new Set();
  var victoryBurstShown = false;
  function canSelectMagia() {
    return GameState.turn === "player" && GameState.phase === "action" && GameState.magiaUsedThisTurn === null && magiaTargetMode === null && magiaCostMode === null;
  }
  function isValidTarget(def, card, location) {
    if (def.id === "two_pair") return true;
    if (def.id === "three_card") return card.faceUp;
    if (def.id === "full_house") return location === "wall";
    return false;
  }
  function getTargetActionTag(def) {
    if (!def) return "TARGET";
    if (def.id === "two_pair") return "DESTROY";
    if (def.id === "three_card") return "SEAL";
    if (def.id === "full_house") return "SWAP";
    return "TARGET";
  }
  function buildTargetReticleMarkup(def) {
    const tag = getTargetActionTag(def);
    return `<span class="target-reticle" aria-hidden="true"><span class="target-reticle-ring-inner"></span><span class="target-bracket tb-tl"></span><span class="target-bracket tb-tr"></span><span class="target-bracket tb-bl"></span><span class="target-bracket tb-br"></span></span><span class="target-action-tag">${tag}</span>`;
  }
  function onMagiaTargetSelected(card) {
    const def = magiaTargetMode.def;
    magiaTargetMode = null;
    enterMagiaCostMode(def, card);
  }
  function enterMagiaCostMode(def, target) {
    magiaCostMode = { def, target };
    magiaCostSelected = /* @__PURE__ */ new Set();
    clearSelection();
    renderBoard();
  }
  function cancelMagiaCostMode() {
    magiaCostMode = null;
    magiaCostSelected = /* @__PURE__ */ new Set();
    magiaTargetMode = null;
    clearMagiaSelection();
    clearSelection();
    renderBoard();
  }
  function confirmMagiaCost() {
    if (!magiaCostMode) return;
    const { def, target } = magiaCostMode;
    if (magiaCostSelected.size !== def.handCost) return;
    const selectedWallIndices = [...magiaSelected].sort((a, b) => a - b);
    const selectedCards = selectedWallIndices.map((i) => GameState.player.wall[i]).filter(Boolean);
    setPendingMagiaCast({ side: "player", def, selectedWallIndices, selectedCards });
    executeMagia(def, target, "player", [...magiaCostSelected]);
    BattleLog.add(`CASTLE MAGIA\u300C${def.name}\uFF08${def.effectName}\uFF09\u300D\u3092\u767A\u52D5\uFF01`, "player");
    magiaCostMode = null;
    magiaCostSelected = /* @__PURE__ */ new Set();
    magiaTargetMode = null;
    clearMagiaSelection();
    clearSelection();
    renderBoard();
  }
  function fireMagiaImmediate(def) {
    const selectedWallIndices = [...magiaSelected].sort((a, b) => a - b);
    const selectedCards = selectedWallIndices.map((i) => GameState.player.wall[i]).filter(Boolean);
    setPendingMagiaCast({ side: "player", def, selectedWallIndices, selectedCards });
    executeMagia(def);
    BattleLog.add(`CASTLE MAGIA\u300C${def.name}\uFF08${def.effectName}\uFF09\u300D\u3092\u767A\u52D5\uFF01`, "player");
    clearMagiaSelection();
    renderBoard();
  }
  function getMagiaOptionsFromSelected() {
    if (magiaSelected.size === 0) return [];
    const cards = [...magiaSelected].map((i) => GameState.player.wall[i]).filter(Boolean);
    return checkMagiaOptions(cards);
  }
  function setupMagiaBtn(btnEl, def, compact = false) {
    const base = compact ? "center-btn center-btn-compact" : "center-btn";
    const blocked = isMagiaBlocked(def);
    const canAfford = canAffordMagia(def);
    const costStr = def.handCost === null ? `All hand (${GameState.player.hand.length})` : `${def.handCost} card${def.handCost !== 1 ? "s" : ""}`;
    const sub = (s) => `<span class="btn-sub">${s}</span>`;
    if (blocked) {
      btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub("Already used last turn");
      btnEl.className = `${base} btn-waiting`;
      btnEl.onclick = null;
    } else if (!canAfford) {
      const need = def.handCost === null ? "at least 1" : def.handCost;
      btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Not Enough Hand (need ${need})`);
      btnEl.className = `${base} btn-waiting`;
      btnEl.onclick = null;
    } else if (def.needsTarget) {
      btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Cost: discard ${costStr} \u2014 \u30AF\u30EA\u30C3\u30AF\u3067\u30BF\u30FC\u30B2\u30C3\u30C8\u9078\u629E`);
      btnEl.className = `${base} btn-magia`;
      btnEl.onclick = () => {
        magiaTargetMode = { def };
        renderBoard();
      };
    } else {
      btnEl.innerHTML = `<span class="btn-main-text">${def.btnLabel}</span>` + sub(`Cost: discard ${costStr}`);
      btnEl.className = `${base} btn-magia`;
      btnEl.onclick = () => {
        if (def.handCost === null) fireMagiaImmediate(def);
        else enterMagiaCostMode(def, null);
      };
    }
  }
  function getMagiaInvalidHint() {
    if (magiaSelected.size !== 5) return null;
    const cards = [...magiaSelected].map((i) => GameState.player.wall[i]).filter((c) => c && c.faceUp);
    if (cards.length !== 5) return null;
    const elem = cards[0].element;
    if ((elem === "light" || elem === "dark") && cards.every((c) => c.element === elem)) {
      const label = elem === "light" ? "\u5149" : "\u95C7";
      return `<span class="btn-main-text">5\u30AB\u30FC\u30C9 \u2014 ${label}\u5C5E\u6027\u306F\u4F7F\u7528\u4E0D\u53EF</span><span class="btn-sub">fire / water / plant \u306E\u307F\u6709\u52B9</span>`;
    }
    return null;
  }
  function clearMagiaSelection() {
    magiaSelected.clear();
  }
  var SCREEN_BGM_MAP = {
    "screen-title": "title",
    "screen-deck": "deck",
    "screen-game": "battle",
    "screen-win": "win",
    "screen-lose": "lose",
    "screen-reward": "reward",
    "screen-history": "history"
  };
  function showScreen(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(id).classList.add("active");
    setBossAmbient(id === "screen-game" && !!GameState.bossMode);
    const scene = SCREEN_BGM_MAP[id];
    if (scene) setBgmScene(scene);
  }
  document.getElementById("game-start-btn").addEventListener("click", () => {
    SessionState.reset();
    goToDeckBuilder();
  });
  function goToDeckBuilder() {
    GameState.deckCounts = { fire: 5, water: 5, plant: 5, light: 5, dark: 5 };
    GameState.deckLv2Counts = { fire: 0, water: 0, plant: 0 };
    showScreen("screen-deck");
    renderDeckBuilder(GameState.deckCounts, GameState.deckLv2Counts, startGame);
    enhanceDeckBuilder();
  }
  var interactionsInitialized = false;
  function startGame() {
    const cpuCounts = { fire: 6, water: 6, plant: 6, light: 6, dark: 6 };
    GameState.init(
      GameState.deckCounts,
      cpuCounts,
      GameState.deckLv2Counts,
      { bossMode: cpuDifficultyId2 === "beast" }
    );
    setCpuDifficulty(cpuDifficultyId2);
    lastGuideKey = "";
    guideSetupShown = false;
    victoryBurstShown = false;
    BattleLog.clear();
    BattleLog.add(`\u5BFE\u6226\u958B\u59CB\uFF01 CPU\u306F\u300C${getCpuDifficulty().label}\u300D`, "info");
    showScreen("screen-game");
    if (!interactionsInitialized) {
      initPlayerInteractions();
      interactionsInitialized = true;
    }
    initVfxEngine(document.getElementById("game-board"));
    initMagiaVfx();
    resetBoardTracker();
    renderBoard();
    setTimeout(startPlayerTurn, 400);
  }
  function elemColor(elem) {
    return ELEMENTS[elem]?.color || "#888";
  }
  function makeCardEl(card, visible, opts = {}) {
    const el = document.createElement("div");
    el.className = "card";
    el.dataset.id = card.id;
    if (opts.draggable) {
      el.draggable = true;
      if (opts.source !== void 0) el.dataset.source = opts.source;
      if (opts.index !== void 0) el.dataset.index = opts.index;
    }
    const img = document.createElement("img");
    const showFace = visible && card.faceUp;
    img.src = showFace ? card.image : "cards/back.png";
    img.alt = showFace ? card.element : "back";
    img.draggable = false;
    el.appendChild(img);
    if (showFace) {
      el.classList.add("card-face-up", `card-elem-${card.element}`);
      el.dataset.elem = card.element;
      el.style.outline = `3px solid ${elemColor(card.element)}`;
      el.style.outlineOffset = "-1px";
    } else {
      el.classList.add("card-face-down");
    }
    if (opts.boss) {
      el.classList.add("card-boss");
    }
    return el;
  }
  function renderCastle(zone, cards, visible, side = "player") {
    zone.innerHTML = "";
    zone.className = `castle-zone castle-${side}`;
    zone.appendChild(createCastleHeader(cards.length, side));
    const pyramid = document.createElement("div");
    pyramid.className = "castle-pyramid";
    const rows = [cards.slice(0, 3), cards.slice(3, 5), cards.slice(5, 6)];
    rows.reverse().forEach((row, tierIdx) => {
      const rowEl = document.createElement("div");
      rowEl.className = `castle-row castle-tier-${tierIdx}`;
      row.forEach((c) => rowEl.appendChild(makeCardEl(
        c,
        visible,
        { boss: side === "cpu" && GameState.bossMode }
      )));
      pyramid.appendChild(rowEl);
    });
    zone.appendChild(pyramid);
  }
  function renderWall(zone, cards, visible, isPlayer = false) {
    zone.innerHTML = "";
    zone.className = `wall-zone wall-${isPlayer ? "player" : "cpu"}`;
    if (isPlayer && GameState.turn === "player" && GameState.phase === "action" && GameState.actionUsed) {
      zone.classList.add("wall-action-used");
    }
    const lbl = document.createElement("div");
    lbl.className = "zone-label wall-label";
    lbl.textContent = "WALL";
    zone.appendChild(lbl);
    const row = document.createElement("div");
    row.className = "wall-row";
    for (let i = 0; i < 5; i++) {
      const slot = document.createElement("div");
      slot.className = cards[i] ? "wall-slot wall-slot-occupied" : "wall-slot wall-slot-empty";
      slot.dataset.slotIndex = i;
      const isMagiaSel = isPlayer && magiaSelected.has(i);
      if (isMagiaSel) slot.classList.add("magia-sel");
      if (cards[i]) {
        slot.appendChild(makeCardEl(
          cards[i],
          visible,
          isPlayer ? { draggable: true, source: "wall", index: i } : { boss: GameState.bossMode }
        ));
      }
      if (isMagiaSel) {
        const check = document.createElement("div");
        check.className = "magia-check";
        check.textContent = "\u2713";
        slot.appendChild(check);
      }
      if (!isPlayer && magiaTargetMode && cards[i] && isValidTarget(magiaTargetMode.def, cards[i], "wall")) {
        const tgt = document.createElement("div");
        tgt.className = "magia-target-overlay";
        tgt.dataset.magiaId = magiaTargetMode.def.id;
        tgt.innerHTML = buildTargetReticleMarkup(magiaTargetMode.def);
        tgt.onclick = (e) => {
          e.stopPropagation();
          onMagiaTargetSelected(cards[i]);
        };
        slot.appendChild(tgt);
      }
      row.appendChild(slot);
    }
    zone.appendChild(row);
  }
  function renderBattle(zone, card, visible, isPlayer = false) {
    zone.innerHTML = "";
    zone.className = `battle-zone battle-zone-${isPlayer ? "player" : "cpu"}`;
    const rolls = GameState.battleRolls;
    const rollValue = rolls ? isPlayer ? rolls.player : rolls.cpu : null;
    const result = GameState.pendingBattleResult;
    const rollOutcomeClass = result ? result === "draw" ? "roll-draw" : result === "player" === isPlayer ? "roll-winner" : "roll-loser" : "";
    if (card) {
      const cardEl = makeCardEl(
        card,
        visible,
        isPlayer ? { draggable: true, source: "battle", index: 0 } : { boss: GameState.bossMode }
      );
      if (rollValue !== null) {
        const rollEl = document.createElement("div");
        rollEl.className = `battle-roll ${rollOutcomeClass}`.trim();
        rollEl.textContent = rollValue;
        cardEl.appendChild(rollEl);
      }
      if (!isPlayer && magiaTargetMode && isValidTarget(magiaTargetMode.def, card, "battle")) {
        const tgt = document.createElement("div");
        tgt.className = "magia-target-overlay";
        tgt.dataset.magiaId = magiaTargetMode.def.id;
        tgt.innerHTML = buildTargetReticleMarkup(magiaTargetMode.def);
        tgt.onclick = (e) => {
          e.stopPropagation();
          onMagiaTargetSelected(card);
        };
        cardEl.appendChild(tgt);
      }
      zone.appendChild(cardEl);
    } else {
      zone.classList.add("battle-slot-empty");
      const empty = document.createElement("div");
      empty.className = rollValue !== null ? `card-empty battle-roll-empty ${rollOutcomeClass}`.trim() : "card-empty";
      empty.textContent = rollValue !== null ? rollValue : "\u2014";
      zone.appendChild(empty);
    }
  }
  function renderHand(zone, cards, visible) {
    zone.innerHTML = "";
    zone.className = `hand-zone ${visible ? "hand-player" : "hand-cpu"}`;
    const lbl = document.createElement("div");
    lbl.className = "zone-label hand-label";
    lbl.innerHTML = `<span class="hand-title">${visible ? "HAND" : "CPU HAND"}</span><span class="hand-count-pill">${cards.length}</span>`;
    zone.appendChild(lbl);
    const row = document.createElement("div");
    row.className = "hand-row";
    if (cards.length === 0) {
      row.classList.add("hand-row-empty");
    }
    cards.forEach((c, i) => {
      row.appendChild(makeCardEl(
        c,
        visible,
        visible ? { draggable: true, source: "hand", index: i } : { boss: GameState.bossMode }
      ));
    });
    zone.appendChild(row);
  }
  function renderStack(zone, label, count, kind = "deck") {
    renderStackPile(zone, label, count, kind);
  }
  var toastTimer = null;
  function showToast(msg, ms) {
    let toast = document.getElementById("toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast";
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), ms || 2600);
  }
  function shakeButton(btn) {
    if (!btn) return;
    btn.classList.remove("btn-shake");
    void btn.offsetWidth;
    btn.classList.add("btn-shake");
    setTimeout(() => btn.classList.remove("btn-shake"), 400);
  }
  function actionUsedReason() {
    return "\u3053\u306E\u30BF\u30FC\u30F3\u306F\u30A2\u30AF\u30B7\u30E7\u30F3\u6E08\u307F\u3067\u3059";
  }
  function updateActionIndicator() {
    const el = document.getElementById("action-indicator");
    if (!el) return;
    const show = GameState.turn === "player" && GameState.phase === "action" && !GameState.pendingBattleResult;
    if (!show) {
      el.style.display = "none";
      return;
    }
    el.style.display = "";
    if (GameState.actionUsed) {
      el.textContent = "\u30A2\u30AF\u30B7\u30E7\u30F3\uFF1A\u4F7F\u7528\u6E08\u307F";
      el.classList.add("is-used");
      el.classList.remove("is-ready");
    } else {
      el.textContent = "\u30A2\u30AF\u30B7\u30E7\u30F3\uFF1A\u6B8B\u308A 1 \u56DE";
      el.classList.add("is-ready");
      el.classList.remove("is-used");
    }
  }
  function logElemLabel(elem) {
    return ELEMENTS[elem]?.label || elem;
  }
  function renderBattleLog() {
    const list = document.getElementById("battle-log-list");
    if (!list) return;
    const entries = BattleLog.entries.slice(-8);
    list.innerHTML = "";
    for (const e of entries) {
      const li = document.createElement("li");
      li.className = `battle-log-entry log-${e.kind}`;
      li.textContent = e.text;
      list.appendChild(li);
    }
    list.scrollTop = list.scrollHeight;
    const cpuName = document.getElementById("battle-log-cpu");
    if (cpuName) cpuName.textContent = `CPU\uFF1A${getCpuDifficulty().label}`;
  }
  BattleLog.subscribe(renderBattleLog);
  function updateCpuThinking() {
    const thinking = (GameState.phase === "cpu" || GameState.turn === "cpu") && !GameState.isGameOver();
    const el = document.getElementById("cpu-thinking");
    if (el) el.style.display = thinking ? "" : "none";
    const logThinking = document.getElementById("battle-log-thinking");
    if (logThinking) logThinking.style.display = thinking ? "" : "none";
  }
  var clashBannerKey = null;
  function showClashBanner() {
    const rolls = GameState.battleRolls;
    const key = rolls ? `${rolls.player}-${rolls.cpu}` : "";
    if (!key || clashBannerKey === key) return;
    clashBannerKey = key;
    const host = document.getElementById("vfx-banner-host");
    if (!host) return;
    const b = document.createElement("div");
    b.className = "vfx-clash-banner";
    b.textContent = "CLASH\uFF01";
    host.appendChild(b);
    setTimeout(() => b.remove(), 1800);
  }
  function buildBattleDetailFromState() {
    const rolls = GameState.battleRolls;
    const outcome = GameState.pendingBattleResult;
    if (!rolls || !outcome) return null;
    let pCard = GameState.player.battle;
    let cCard = GameState.cpu.battle;
    if (outcome === "player") {
      cCard = GameState.cpu.discard[GameState.cpu.discard.length - 1];
    } else if (outcome === "cpu") {
      pCard = GameState.player.discard[GameState.player.discard.length - 1];
    } else {
      pCard = GameState.player.discard[GameState.player.discard.length - 1];
      cCard = GameState.cpu.discard[GameState.cpu.discard.length - 1];
    }
    if (!pCard || !cCard) return null;
    const affinity = getBattleAffinityPreview(pCard, cCard);
    const loserCard = outcome === "player" ? cCard : outcome === "cpu" ? pCard : null;
    const release = outcome === "draw" ? 0 : loserCard.element === "light" || loserCard.element === "dark" ? 2 : 1;
    return {
      pElem: pCard.element,
      cElem: cCard.element,
      pMax: affinity.player?.max ?? 100,
      cMax: affinity.cpu?.max ?? 100,
      pRoll: rolls.player,
      cRoll: rolls.cpu,
      outcome,
      release,
      pCastleAfter: GameState.player.castle.length,
      cCastleAfter: GameState.cpu.castle.length
    };
  }
  function battleDetailLines(detail) {
    if (!detail) return { calc: "", release: "" };
    const pLabel = ELEMENTS[detail.pElem]?.label || detail.pElem;
    const cLabel = ELEMENTS[detail.cElem]?.label || detail.cElem;
    const calc = `${pLabel} ${detail.pRoll}\uFF081\u301C${detail.pMax}\uFF09 vs ${cLabel} ${detail.cRoll}\uFF081\u301C${detail.cMax}\uFF09`;
    let release = "";
    if (detail.outcome === "player") {
      release = `\u52DD\u5229\uFF01CASTLE\u304B\u3089${detail.release}\u679A\u624B\u672D\u3078\uFF01\u3042\u3068${detail.pCastleAfter}\u679A\u3067\u52DD\u5229`;
    } else if (detail.outcome === "cpu") {
      release = `\u6557\u5317\u2026CPU\u306ECASTLE\u304B\u3089${detail.release}\u679A\u624B\u672D\u3078\u3002CPU\u3042\u3068${detail.cCastleAfter}\u679A\u3067\u52DD\u5229`;
    } else {
      release = "\u540C\u5024\uFF01\u4E21\u65B9\u306EBATTLE\u30AB\u30FC\u30C9\u304C\u6368\u3066\u672D\u3078\u30FB\u30EA\u30EA\u30FC\u30B9\u306A\u3057";
    }
    return { calc, release };
  }
  var lastGuideKey = "";
  var guideSetupShown = false;
  function anyMagiaAvailable() {
    if (GameState.magiaUsedThisTurn !== null) return null;
    const faceUp = GameState.player.wall.filter((c) => c && c.faceUp);
    if (faceUp.length < 2) return null;
    const n = faceUp.length;
    for (let size = 2; size <= n; size++) {
      const idx = Array.from({ length: size }, (_, i) => i);
      while (true) {
        const def = checkMagia(idx.map((i) => faceUp[i]));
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
    if (guideMode !== "on") return;
    if (GameState.turn !== "player") return;
    if (GameState.pendingBattleResult) return;
    const faceUpWall = GameState.player.wall.filter((c) => c && c.faceUp);
    const magia = GameState.phase === "action" ? anyMagiaAvailable() : null;
    const key = [
      GameState.phase,
      GameState.actionUsed ? "used" : "ready",
      faceUpWall.length,
      magia ? magia.id : "",
      GameState.player.battle ? "b" : "-",
      GameState.cpu.battle ? "c" : "-"
    ].join("|");
    if (key === lastGuideKey) return;
    lastGuideKey = key;
    let msg = null;
    if (GameState.phase === "fillBattle") {
      msg = "BATTLE \u304C\u7A7A\u3067\u3059\u3002WALL \u306E\u30AB\u30FC\u30C9\u3092\u30BF\u30C3\u30D7\u3057\u3066 BATTLE \u3078\u7F6E\u3053\u3046";
    } else if (GameState.phase !== "action") {
      msg = null;
    } else if (!guideSetupShown) {
      guideSetupShown = true;
      msg = "\u3042\u306A\u305F\u304C\u5148\u884C\u3067\u3059\u3002\u6700\u521D\u306B 1 \u679A\u5F15\u3044\u305F\u72B6\u614B\u304B\u3089\u59CB\u307E\u308A\u307E\u3059\u3002\u307E\u305A WALL \u306E\u30AB\u30FC\u30C9\u3092 1 \u679A\u8868\u306B\u3057\u3088\u3046";
    } else if (GameState.actionUsed) {
      msg = "\u30A2\u30AF\u30B7\u30E7\u30F3\u6E08\u307F\u3002TURN END \u3067\u30BF\u30FC\u30F3\u3092\u7D42\u3048\u3088\u3046";
    } else if (magia) {
      msg = "CASTLE MAGIA \u304C\u4F7F\u3048\u308B\uFF01\u8868\u306E WALL \u30AB\u30FC\u30C9\u3092\u30BF\u30C3\u30D7\u3057\u3066\u5F79\u3092\u9078\u307C\u3046";
    } else if (faceUpWall.length === 0) {
      msg = "\u307E\u305A WALL \u306E\u30AB\u30FC\u30C9\u3092 1 \u679A\u30BF\u30C3\u30D7\u3057\u3066\u8868\u306B\u3057\u3088\u3046";
    } else if (GameState.player.battle && GameState.cpu.battle) {
      msg = "GO TO BATTLE \u3067\u52DD\u8CA0\uFF01\u6709\u5229\u306A\u5C5E\u6027\u306F 1\u301C200 \u306E\u4E71\u6570\u306B\u306A\u308B\u3088";
    } else {
      msg = "WALL \u3092\u8868\u306B\u3059\u308B\u30FB\u624B\u672D\u3092 WALL \u306B\u51FA\u3059\u30FB\u30D0\u30C8\u30EB\u5BA3\u8A00 \u2014 1\u30BF\u30FC\u30F3\u306B1\u3064\u3060\u3051";
    }
    if (msg) showToast(msg, 6e3);
  }
  function updateCenterBtn() {
    const btn = document.getElementById("center-btn");
    const endBtn = document.getElementById("turn-end-btn");
    const badge = document.getElementById("player-turn-badge");
    const winner = GameState.isGameOver();
    updateActionIndicator();
    const altBtn = document.getElementById("center-btn-alt");
    endBtn.style.display = "none";
    endBtn.onclick = null;
    endBtn.textContent = "TURN END";
    endBtn.className = "center-btn btn-end";
    altBtn.style.display = "none";
    altBtn.onclick = null;
    if (winner) {
      if (winner === "player" && !victoryBurstShown) {
        victoryBurstShown = true;
        playVictoryBurst();
      }
      btn.textContent = winner === "player" ? "You Win!" : "You Lose!";
      btn.className = "center-btn " + (winner === "player" ? "btn-win" : "btn-lose");
      btn.onclick = () => winner === "player" ? showWin() : showLose();
      return;
    }
    if (GameState.pendingBattleResult) {
      const r = GameState.pendingBattleResult;
      const detail = buildBattleDetailFromState();
      const lines = battleDetailLines(detail);
      if (r === "draw") {
        showClashBanner();
        btn.innerHTML = `<span class="btn-main-text">CLASH\uFF01 \u25B6</span>` + (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : "") + (lines.release ? `<span class="btn-sub">${lines.release}</span>` : "");
        btn.className = "center-btn btn-clash";
      } else if (r === "player") {
        btn.innerHTML = `<span class="btn-main-text">You Win!  \u25B6</span>` + (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : "") + (lines.release ? `<span class="btn-sub">${lines.release}</span>` : "");
        btn.className = "center-btn btn-win";
      } else {
        btn.innerHTML = `<span class="btn-main-text">You Lose!  \u25B6</span>` + (lines.calc ? `<span class="btn-sub">${lines.calc}</span>` : "") + (lines.release ? `<span class="btn-sub">${lines.release}</span>` : "");
        btn.className = "center-btn btn-lose";
      }
      const advance = () => {
        if (!GameState.pendingBattleResult) return;
        GameState.pendingBattleResult = null;
        GameState.battleRolls = null;
        clashBannerKey = null;
        renderBoard();
      };
      btn.onclick = advance;
      return;
    }
    if (GameState.turn === "cpu" || GameState.phase === "cpu") {
      btn.textContent = "WAITING...";
      btn.className = "center-btn btn-waiting";
      btn.onclick = null;
      if (badge) badge.style.display = "none";
      const cpuBadge2 = document.getElementById("cpu-turn-badge");
      if (cpuBadge2) cpuBadge2.style.display = "";
      return;
    }
    if (badge) badge.style.display = "";
    const cpuBadge = document.getElementById("cpu-turn-badge");
    if (cpuBadge) cpuBadge.style.display = "none";
    if (GameState.phase === "fillBattle") {
      btn.innerHTML = `<span class="btn-main-text">Choose the battle card</span><span class="btn-sub">wall \u306E\u30AB\u30FC\u30C9\u3092\u30BF\u30C3\u30D7\u3057\u3066 battle \u3078\u914D\u7F6E</span>`;
      btn.className = "center-btn btn-prompt";
      btn.onclick = null;
      return;
    }
    if (magiaCostMode !== null) {
      const def = magiaCostMode.def;
      const need = def.handCost;
      const remaining = need - magiaCostSelected.size;
      const ready = remaining === 0;
      btn.innerHTML = `<span class="btn-main-text">\u6D88\u8CBB\u30AB\u30FC\u30C9\u3092 ${need} \u679A\u9078\u3093\u3067\u304F\u3060\u3055\u3044\uFF08\u3042\u3068 ${remaining} \u679A\uFF09</span><span class="btn-sub">${def.name}\uFF08${def.effectName}\uFF09\u2014 \u624B\u672D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u9078\u629E</span>`;
      btn.className = "center-btn btn-prompt" + (ready ? " btn-magia-cost-ready" : "");
      btn.onclick = () => {
        if (ready) confirmMagiaCost();
        else {
          shakeButton(btn);
          showToast("\u6D88\u8CBB\u30AB\u30FC\u30C9\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044");
        }
      };
      altBtn.style.display = "";
      altBtn.innerHTML = `<span class="btn-main-text">\u3053\u306E\u30AB\u30FC\u30C9\u3067\u652F\u6255\u3046</span>`;
      altBtn.className = "center-btn center-btn-compact" + (ready ? " btn-magia" : " btn-waiting");
      altBtn.onclick = ready ? () => confirmMagiaCost() : () => {
        shakeButton(altBtn);
        showToast("\u6D88\u8CBB\u30AB\u30FC\u30C9\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044");
      };
      endBtn.style.display = "";
      endBtn.textContent = "\u30AD\u30E3\u30F3\u30BB\u30EB";
      endBtn.className = "center-btn btn-end";
      endBtn.onclick = cancelMagiaCostMode;
      return;
    }
    if (magiaTargetMode !== null) {
      btn.innerHTML = `<span class="btn-main-text">${magiaTargetMode.def.btnLabel}</span><span class="btn-sub">\u6575\u30AB\u30FC\u30C9\u3092\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u9078\u629E \u2014 \u30DC\u30BF\u30F3\u3067\u30AD\u30E3\u30F3\u30BB\u30EB</span>`;
      btn.className = "center-btn btn-magia btn-magia-targeting";
      btn.onclick = () => {
        magiaTargetMode = null;
        renderBoard();
      };
      return;
    }
    if (magiaSelected.size > 0 && GameState.magiaUsedThisTurn === null) {
      const options = getMagiaOptionsFromSelected();
      if (options.length > 0) {
        const dual = options.length >= 2;
        setupMagiaBtn(btn, options[0], dual);
        if (dual) {
          altBtn.style.display = "";
          setupMagiaBtn(altBtn, options[1], true);
        }
        endBtn.style.display = "";
        endBtn.onclick = endPlayerTurn;
        return;
      }
      const hint = getMagiaInvalidHint();
      if (hint) {
        btn.innerHTML = hint;
        btn.className = "center-btn btn-waiting";
        btn.onclick = null;
        endBtn.style.display = "";
        endBtn.onclick = endPlayerTurn;
        return;
      }
    }
    if (GameState.actionUsed && !GameState.player.battle) {
      btn.textContent = "Put a card into Battle";
      btn.className = "center-btn btn-waiting";
      btn.onclick = () => {
        shakeButton(btn);
        showToast("BATTLE \u30AB\u30FC\u30C9\u3092 WALL \u304B\u3089\u9078\u3093\u3067\u304F\u3060\u3055\u3044");
      };
      return;
    }
    const canBattle = !!GameState.player.battle && !!GameState.cpu.battle && !GameState.actionUsed;
    btn.textContent = "GO TO BATTLE";
    btn.className = canBattle ? "center-btn btn-battle" : "center-btn btn-waiting";
    if (canBattle) {
      btn.onclick = () => {
        const pElem = GameState.player.battle?.element;
        const cElem = GameState.cpu.battle?.element;
        const res = resolveBattle();
        if (res) {
          const outcomeText = res.outcome === "player" ? "\u3042\u306A\u305F\u306E\u52DD\u5229" : res.outcome === "cpu" ? "CPU\u306E\u52DD\u5229" : "\u5F15\u304D\u5206\u3051\uFF08CLASH\uFF09";
          BattleLog.add(
            `\u30D0\u30C8\u30EB\u5BA3\u8A00\uFF01 ${logElemLabel(pElem)} ${res.playerRoll} vs ${logElemLabel(cElem)} ${res.cpuRoll} \u2014 ${outcomeText}`,
            "battle"
          );
        }
        GameState.actionUsed = true;
        renderBoard();
      };
    } else {
      const reason = GameState.actionUsed ? actionUsedReason() : !GameState.player.battle ? "BATTLE \u30AB\u30FC\u30C9\u304C\u3042\u308A\u307E\u305B\u3093\u3002WALL \u304B\u3089\u9078\u3093\u3067\u304F\u3060\u3055\u3044" : "\u76F8\u624B\u306E BATTLE \u30AB\u30FC\u30C9\u304C\u3042\u308A\u307E\u305B\u3093";
      btn.onclick = () => {
        shakeButton(btn);
        showToast(reason);
      };
    }
    endBtn.style.display = "";
    endBtn.onclick = endPlayerTurn;
  }
  function clearOverlays() {
    document.querySelectorAll(".action-overlay").forEach((o) => o.remove());
    document.querySelectorAll(".slot-selecting").forEach((s) => s.classList.remove("slot-selecting"));
  }
  function showFaceUpOverlay(containerEl, onConfirm) {
    clearOverlays();
    containerEl.classList.add("slot-selecting");
    const overlay = document.createElement("div");
    overlay.className = "action-overlay";
    const faceUpBtn = document.createElement("button");
    faceUpBtn.className = "overlay-btn overlay-confirm";
    faceUpBtn.textContent = "Face UP";
    faceUpBtn.onclick = (e) => {
      e.stopPropagation();
      onConfirm();
      renderBoard();
    };
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "overlay-btn overlay-cancel";
    cancelBtn.textContent = "Cancel";
    cancelBtn.onclick = (e) => {
      e.stopPropagation();
      clearOverlays();
    };
    overlay.append(faceUpBtn, cancelBtn);
    containerEl.appendChild(overlay);
  }
  function showFaceChoiceOverlay(handIndex, wallIndex, slotEl) {
    clearOverlays();
    slotEl.classList.add("slot-selecting");
    const destroyed = GameState.player.wall[wallIndex];
    const releaseCount = destroyed ? destroyed.element === "light" || destroyed.element === "dark" ? 2 : 1 : 0;
    const overlay = document.createElement("div");
    overlay.className = "action-overlay action-overlay-choice";
    const faceUpBtn = document.createElement("button");
    faceUpBtn.className = "overlay-btn overlay-confirm";
    const hint = releaseCount > 0 ? `<span class="overlay-hint">CPU -${releaseCount} castle</span>` : "";
    faceUpBtn.innerHTML = `\u8868\u3067\u914D\u7F6E${hint}`;
    faceUpBtn.onclick = (e) => {
      e.stopPropagation();
      const card = GameState.player.hand[handIndex];
      const res = action33(handIndex, wallIndex, true);
      if (res.success && card) {
        let line = `\u624B\u672D\u306E${logElemLabel(card.element)}\u3092WALL\u306B\u8868\u3067\u914D\u7F6E\u3057\u305F`;
        if (res.releaseCount > 0) line += `\uFF08CPU\u306ECASTLE\u304B\u3089${res.releaseCount}\u679A\u624B\u672D\u3078\uFF09`;
        BattleLog.add(line, "player");
      }
      renderBoard();
    };
    const faceDownBtn = document.createElement("button");
    faceDownBtn.className = "overlay-btn overlay-neutral";
    faceDownBtn.textContent = "\u88CF\u3067\u914D\u7F6E";
    faceDownBtn.onclick = (e) => {
      e.stopPropagation();
      const card = GameState.player.hand[handIndex];
      const res = action33(handIndex, wallIndex, false);
      if (res.success && card) {
        BattleLog.add(`\u624B\u672D\u306E${logElemLabel(card.element)}\u3092WALL\u306B\u88CF\u3067\u914D\u7F6E\u3057\u305F`, "player");
      }
      renderBoard();
    };
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "overlay-btn overlay-cancel";
    cancelBtn.textContent = "\u2715";
    cancelBtn.onclick = (e) => {
      e.stopPropagation();
      clearOverlays();
    };
    overlay.append(faceUpBtn, faceDownBtn, cancelBtn);
    slotEl.appendChild(overlay);
  }
  function initPlayerInteractions() {
    const wallZone = document.getElementById("player-wall");
    const handZone = document.getElementById("player-hand");
    const battleEl = document.getElementById("player-battle");
    const battleArea = document.querySelector(".player-panel .battle-area");
    function onDragStart(source, e) {
      if (magiaCostMode !== null) return;
      const card = e.target.closest(".card[data-source]");
      if (!card) return;
      dragState = { source: card.dataset.source, index: parseInt(card.dataset.index ?? "0") };
      e.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => card.classList.add("dragging"));
    }
    function onDragEnd() {
      document.querySelectorAll(".dragging").forEach((el) => el.classList.remove("dragging"));
      document.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      dragState = null;
    }
    handZone.addEventListener("dragstart", (e) => onDragStart("hand", e));
    handZone.addEventListener("dragend", onDragEnd);
    wallZone.addEventListener("dragstart", (e) => onDragStart("wall", e));
    wallZone.addEventListener("dragend", onDragEnd);
    battleEl.addEventListener("dragstart", (e) => {
      if (!e.target.closest(".card")) return;
      dragState = { source: "battle", index: 0 };
      e.dataTransfer.effectAllowed = "move";
    });
    battleEl.addEventListener("dragend", onDragEnd);
    wallZone.addEventListener("dragover", (e) => {
      if (!dragState) return;
      const slot = e.target.closest(".wall-slot");
      if (slot) {
        e.preventDefault();
        slot.classList.add("drag-over");
      }
    });
    wallZone.addEventListener("dragleave", (e) => {
      const slot = e.target.closest(".wall-slot");
      if (slot) slot.classList.remove("drag-over");
    });
    wallZone.addEventListener("drop", (e) => {
      e.preventDefault();
      const slot = e.target.closest(".wall-slot");
      if (!slot || !dragState) return;
      slot.classList.remove("drag-over");
      const wallIdx = parseInt(slot.dataset.slotIndex);
      handleWallDrop(dragState, wallIdx, slot);
      dragState = null;
    });
    if (battleArea) {
      battleArea.addEventListener("dragover", (e) => {
        if (dragState?.source === "wall" && (canAct() || canFillBattle() || GameState.phase === "fillBattle")) {
          e.preventDefault();
          battleArea.classList.add("drag-over");
        }
      });
      battleArea.addEventListener("dragleave", (e) => {
        if (!battleArea.contains(e.relatedTarget)) {
          battleArea.classList.remove("drag-over");
        }
      });
      battleArea.addEventListener("drop", (e) => {
        e.preventDefault();
        battleArea.classList.remove("drag-over");
        if (dragState?.source === "wall") {
          if (GameState.phase === "fillBattle") {
            completeBattleFill(dragState.index);
          } else if (canAct()) {
            const wCard = GameState.player.wall[dragState.index];
            action32(dragState.index);
            if (wCard) BattleLog.add(`BATTLE\u3068WALL\u306E${logElemLabel(wCard.element)}\u3092\u5165\u308C\u66FF\u3048\u305F`, "player");
            renderBoard();
          } else if (canFillBattle()) {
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
    handZone.addEventListener("dragover", (e) => {
      if (dragState?.source === "hand") {
        e.preventDefault();
        const target = e.target.closest(".card");
        if (target) target.classList.add("drag-over");
      }
    });
    handZone.addEventListener("dragleave", (e) => {
      const target = e.target.closest(".card");
      if (target) target.classList.remove("drag-over");
    });
    handZone.addEventListener("drop", (e) => {
      e.preventDefault();
      if (dragState?.source !== "hand") return;
      const target = e.target.closest(".card");
      if (target) {
        const toIdx = parseInt(target.dataset.index ?? "0");
        reorderHand(dragState.index, toIdx);
        renderBoard();
      }
      dragState = null;
    });
    wallZone.addEventListener("click", (e) => {
      if (e.target.closest(".action-overlay")) return;
      const slot = e.target.closest(".wall-slot");
      if (!slot) return;
      const i = parseInt(slot.dataset.slotIndex);
      const card = GameState.player.wall[i];
      if (GameState.phase === "fillBattle") {
        if (card) {
          clearSelection();
          completeBattleFill(i);
        }
        return;
      }
      if (magiaCostMode !== null) {
        showToast("\u6D88\u8CBB\u30AB\u30FC\u30C9\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044");
        return;
      }
      if (selectionState) {
        const src = selectionState;
        if (src.source === "wall" && src.index === i) {
          clearSelection();
          return;
        }
        if (src.source === "hand") {
          if (!canAct()) {
            clearSelection();
            showToast(actionUsedReason());
            return;
          }
          clearSelection();
          showFaceChoiceOverlay(src.index, i, slot);
          return;
        }
        if (src.source === "battle") {
          if (!canAct()) {
            clearSelection();
            showToast(actionUsedReason());
            return;
          }
          const wCard = GameState.player.wall[i];
          action32(i);
          if (wCard) BattleLog.add(`BATTLE\u3068WALL\u306E${logElemLabel(wCard.element)}\u3092\u5165\u308C\u66FF\u3048\u305F`, "player");
          clearSelection();
          renderBoard();
          return;
        }
        clearSelection();
      }
      if (!card) {
        if (GameState.turn === "player" && GameState.phase === "action" && GameState.actionUsed) {
          showToast(actionUsedReason());
        }
        return;
      }
      if (card.faceUp) {
        if (!canSelectMagia()) return;
        magiaSelected.has(i) ? magiaSelected.delete(i) : magiaSelected.add(i);
        renderBoard();
      } else {
        if (!canAct()) {
          showToast(actionUsedReason());
          return;
        }
        showFaceUpOverlay(slot, () => {
          const c = GameState.player.wall[i];
          if (action31(i) && c) BattleLog.add(`WALL\u306E${logElemLabel(c.element)}\u3092\u8868\u306B\u3057\u305F`, "player");
        });
      }
    });
    battleEl.addEventListener("click", (e) => {
      if (e.target.closest(".action-overlay")) return;
      if (magiaCostMode !== null) {
        showToast("\u6D88\u8CBB\u30AB\u30FC\u30C9\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044");
        return;
      }
      if (selectionState) {
        const src = selectionState;
        if (src.source === "battle") {
          clearSelection();
          return;
        }
        if (src.source === "wall") {
          if (canAct()) {
            const wCard = GameState.player.wall[src.index];
            action32(src.index);
            if (wCard) BattleLog.add(`BATTLE\u3068WALL\u306E${logElemLabel(wCard.element)}\u3092\u5165\u308C\u66FF\u3048\u305F`, "player");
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
        clearSelection();
      }
      if (!e.target.closest(".card")) return;
      const card = GameState.player.battle;
      if (!card) return;
      if (!card.faceUp) {
        if (!canAct()) {
          showToast(actionUsedReason());
          return;
        }
        showFaceUpOverlay(battleEl, () => {
          if (action31Battle()) BattleLog.add("BATTLE\u30AB\u30FC\u30C9\u3092\u8868\u306B\u3057\u305F", "player");
        });
      } else {
        if (!canAct()) {
          showToast(actionUsedReason());
          return;
        }
        setSelection("battle", 0);
      }
    });
    handZone.addEventListener("click", (e) => {
      if (e.target.closest(".action-overlay")) return;
      if (GameState.phase === "fillBattle") return;
      if (magiaCostMode !== null) {
        const costCard = e.target.closest('.card[data-source="hand"]');
        if (!costCard) return;
        const costIdx = parseInt(costCard.dataset.index ?? "0");
        if (magiaCostSelected.has(costIdx)) {
          magiaCostSelected.delete(costIdx);
        } else {
          if (magiaCostSelected.size >= magiaCostMode.def.handCost) {
            showToast(`\u6D88\u8CBB\u30AB\u30FC\u30C9\u306F ${magiaCostMode.def.handCost} \u679A\u307E\u3067\u3067\u3059`);
            return;
          }
          magiaCostSelected.add(costIdx);
        }
        renderBoard();
        return;
      }
      const card = e.target.closest('.card[data-source="hand"]');
      if (!card) {
        clearOverlays();
        if (selectionState) clearSelection();
        return;
      }
      const idx = parseInt(card.dataset.index ?? "0");
      if (!selectionState) {
        setSelection("hand", idx);
        return;
      }
      if (selectionState.source === "hand") {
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
      setSelection("hand", idx);
    });
    document.addEventListener("click", (e) => {
      const insidePlayArea = e.target.closest(".wall-slot") || e.target.closest("#player-battle") || e.target.closest("#player-hand") || e.target.closest(".action-overlay");
      if (!insidePlayArea) {
        clearOverlays();
        if (selectionState) clearSelection();
      }
    });
    const boardEl = document.getElementById("game-board");
    let lpTimer = null;
    let lpCard = null;
    let lpStart = null;
    function resolveDetailCard(target) {
      const cardEl = target.closest(".card");
      if (!cardEl) return null;
      if (target.closest("#player-hand .card")) {
        const card = GameState.player.hand[parseInt(cardEl.dataset.index ?? "0")];
        return card && card.faceUp ? card : null;
      }
      if (target.closest("#player-wall .card")) {
        const slot = cardEl.closest(".wall-slot");
        const card = GameState.player.wall[parseInt(slot?.dataset.slotIndex ?? "-1")];
        return card && card.faceUp ? card : null;
      }
      if (target.closest("#player-battle .card")) {
        const card = GameState.player.battle;
        return card && card.faceUp ? card : null;
      }
      if (target.closest("#cpu-battle .card")) {
        const card = GameState.cpu.battle;
        return card && card.faceUp ? card : null;
      }
      if (target.closest("#cpu-wall .card")) {
        const slot = cardEl.closest(".wall-slot");
        const card = GameState.cpu.wall[parseInt(slot?.dataset.slotIndex ?? "-1")];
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
    boardEl.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".action-overlay")) return;
      const card = resolveDetailCard(e.target);
      if (!card) return;
      lpCard = card;
      lpStart = { x: e.clientX, y: e.clientY };
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        openCardDetail(lpCard.image, lpCard.element);
        const swallow = (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          document.removeEventListener("click", swallow, true);
        };
        document.addEventListener("click", swallow, true);
        setTimeout(() => document.removeEventListener("click", swallow, true), 900);
        cancelLongPress();
      }, 500);
    });
    boardEl.addEventListener("pointermove", (e) => {
      if (!lpStart) return;
      const dx = e.clientX - lpStart.x;
      const dy = e.clientY - lpStart.y;
      if (dx * dx + dy * dy > 144) cancelLongPress();
    });
    boardEl.addEventListener("pointerup", cancelLongPress);
    boardEl.addEventListener("pointercancel", cancelLongPress);
    boardEl.addEventListener("dragstart", cancelLongPress);
    boardEl.addEventListener("contextmenu", (e) => {
      if (e.target.closest(".card")) e.preventDefault();
    });
    initCardHoverTilt(document.getElementById("game-board"));
  }
  function handleWallDrop(drag, wallIdx, slotEl) {
    if (drag.source === "hand") {
      if (!canAct()) {
        showToast(actionUsedReason());
        return;
      }
      showFaceChoiceOverlay(drag.index, wallIdx, slotEl);
    } else if (drag.source === "wall") {
      reorderWall(drag.index, wallIdx);
      renderBoard();
    } else if (drag.source === "battle") {
      if (!canAct()) {
        showToast(actionUsedReason());
        return;
      }
      const wCard = GameState.player.wall[wallIdx];
      action32(wallIdx);
      if (wCard) BattleLog.add(`BATTLE\u3068WALL\u306E${logElemLabel(wCard.element)}\u3092\u5165\u308C\u66FF\u3048\u305F`, "player");
      renderBoard();
    }
  }
  function showWin() {
    resetBoardTracker();
    GameState.battleRolls = null;
    GameState.pendingBattleResult = null;
    const score = GameState.cpu.castle.length;
    SessionState.addWinScore(score);
    document.getElementById("win-score").textContent = score;
    document.getElementById("win-total").textContent = SessionState.totalScore;
    const beastTitle = document.getElementById("beast-slayer-title");
    if (beastTitle) {
      const isBeastWin = !!GameState.bossMode;
      beastTitle.hidden = !isBeastWin;
      if (isBeastWin) {
        try {
          localStorage.setItem(BEAST_DEFEATED_KEY, "1");
        } catch (e) {
        }
      }
    }
    showScreen("screen-win");
  }
  function showLose() {
    resetBoardTracker();
    GameState.battleRolls = null;
    GameState.pendingBattleResult = null;
    document.getElementById("lose-total").textContent = SessionState.totalScore;
    showScreen("screen-lose");
  }
  function showReward() {
    SessionState.pickNextLv2();
    const container = document.getElementById("reward-cards");
    container.innerHTML = "";
    const rewards = [];
    if (!SessionState.isLv2AllUnlocked()) {
      const lv2 = SessionState.pendingLv2;
      const elemLabels = { fire: "\u706B", water: "\u6C34", plant: "\u8349" };
      rewards.push({
        title: "Get \u2605\u2605 Card",
        sub: `${elemLabels[lv2.element]}\u2605\u2605 \u3092\u89E3\u653E`,
        badge: "RARE \u2605\u2605",
        element: lv2.element,
        imgSrc: lv2.image,
        onClick: () => {
          SessionState.applyRewardLv2();
          goToDeckBuilder();
        }
      });
    }
    if (SessionState.lightMax < 10) {
      rewards.push({
        title: "Light +1",
        sub: `\u5149\u306E\u4E0A\u9650: ${SessionState.lightMax} \u2192 ${SessionState.lightMax + 1}`,
        badge: "LIGHT BLESSING",
        element: "light",
        imgSrc: "cards/light-02.png",
        onClick: () => {
          SessionState.applyRewardLight();
          goToDeckBuilder();
        }
      });
    }
    if (SessionState.darkMax < 10) {
      rewards.push({
        title: "Dark +1",
        sub: `\u95C7\u306E\u4E0A\u9650: ${SessionState.darkMax} \u2192 ${SessionState.darkMax + 1}`,
        badge: "DARK BLESSING",
        element: "dark",
        imgSrc: "cards/dark-01.png",
        onClick: () => {
          SessionState.applyRewardDark();
          goToDeckBuilder();
        }
      });
    }
    for (const r of rewards) {
      const card = document.createElement("div");
      card.className = "reward-card";
      if (r.element) card.dataset.elem = r.element;
      const topMeta = document.createElement("div");
      topMeta.className = "reward-card-meta";
      if (r.element) {
        const emb = document.createElement("img");
        emb.src = getElementEmblemPath(r.element);
        emb.alt = r.element;
        emb.className = "reward-emblem";
        emb.draggable = false;
        topMeta.appendChild(emb);
      }
      if (r.badge) {
        const badgeEl = document.createElement("span");
        badgeEl.className = "reward-badge";
        badgeEl.textContent = r.badge;
        topMeta.appendChild(badgeEl);
      }
      card.appendChild(topMeta);
      const titleEl = document.createElement("div");
      titleEl.className = "reward-card-title";
      titleEl.textContent = r.title;
      card.appendChild(titleEl);
      if (r.imgSrc) {
        const imgFrame = document.createElement("div");
        imgFrame.className = "reward-card-img-wrap";
        const img = document.createElement("img");
        img.src = r.imgSrc;
        img.className = "reward-card-img";
        img.draggable = false;
        imgFrame.appendChild(img);
        card.appendChild(imgFrame);
      } else if (r.icon) {
        const icon = document.createElement("div");
        icon.className = "reward-card-icon";
        icon.textContent = r.icon;
        card.appendChild(icon);
      }
      const sub = document.createElement("div");
      sub.className = "reward-card-sub";
      sub.textContent = r.sub;
      card.appendChild(sub);
      const cta = document.createElement("div");
      cta.className = "reward-card-cta";
      cta.textContent = "SELECT";
      card.appendChild(cta);
      card.addEventListener("click", r.onClick);
      container.appendChild(card);
    }
    showScreen("screen-reward");
  }
  function showHistory() {
    document.getElementById("history-total").textContent = SessionState.totalScore;
    const grid = document.getElementById("history-grid");
    grid.innerHTML = "";
    if (SessionState.roundScores.length === 0) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = "\u307E\u3060\u52DD\u5229\u306E\u8A18\u9332\u304C\u3042\u308A\u307E\u305B\u3093 \u2014 \u65B0\u305F\u306A\u6311\u6226\u3092\u59CB\u3081\u307E\u3057\u3087\u3046";
      grid.appendChild(empty);
    } else {
      for (let i = 0; i < SessionState.roundScores.length; i++) {
        const { round, score } = SessionState.roundScores[i];
        const cell = document.createElement("div");
        cell.className = "history-cell";
        cell.innerHTML = `<span class="history-round">ROUND ${round}</span><span class="history-divider"></span><span class="history-score">+${score}</span><span class="history-unit">PTS</span>`;
        grid.appendChild(cell);
      }
    }
    showScreen("screen-history");
  }
  document.getElementById("win-next-btn").addEventListener("click", () => {
    SessionState.isAllRewardsMaxed() ? goToDeckBuilder() : showReward();
  });
  document.getElementById("win-exit-btn").addEventListener("click", showHistory);
  document.getElementById("lose-exit-btn").addEventListener("click", showHistory);
  document.getElementById("history-share-btn").addEventListener("click", () => {
    const text = `\u3010Web Castle World\u3011Web\u7248\u3092\u904A\u3073\u307E\u3057\u305F\uFF01
\u6700\u7D42\u5F97\u70B9\uFF1A${SessionState.totalScore}
\u3042\u306A\u305F\u3082\u3084\u3063\u3066\u307F\u3088\u3046\uFF01#webcastleworld

\u2193 \u3053\u3053\u304B\u3089\u30D7\u30EC\u30A4
https://game.webcastleworld.com`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, "_blank");
  });
  document.getElementById("history-exit-btn").addEventListener("click", () => {
    SessionState.reset();
    showScreen("screen-title");
  });
  document.getElementById("howto-btn").addEventListener("click", () => showHowto("title"));
  document.getElementById("howto-close-btn").addEventListener("click", closeHowto);
  document.getElementById("guide-toggle-btn").addEventListener("click", () => {
    setGuideMode(guideMode === "on" ? "off" : "on");
    showToast(guideMode === "on" ? "\u30AC\u30A4\u30C9\u30E2\u30FC\u30C9\uFF1AON \u2014 \u5404\u30BF\u30FC\u30F3\u306E\u306F\u3058\u3081\u306B\u30D2\u30F3\u30C8\u304C\u51FA\u307E\u3059" : "\u30AC\u30A4\u30C9\u30E2\u30FC\u30C9\uFF1AOFF");
  });
  document.getElementById("game-howto-btn").addEventListener("click", () => showHowto("game"));
  syncGuideToggleBtn();
  document.getElementById("battle-log-btn")?.addEventListener("click", () => {
    const panel = document.getElementById("battle-log-panel");
    if (!panel) return;
    panel.classList.toggle("is-open");
    if (panel.classList.contains("is-open")) renderBattleLog();
  });
  document.getElementById("battle-log-close-btn")?.addEventListener("click", () => {
    document.getElementById("battle-log-panel")?.classList.remove("is-open");
  });
  var fullscreenBtn = document.getElementById("fullscreen-btn");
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
    fullscreenBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        isFs() ? await exit() : await enter();
      } catch (err) {
        console.warn("Fullscreen API failed:", err);
      }
    });
    const syncFlag = () => document.body.classList.toggle("is-fullscreen", isFs());
    document.addEventListener("fullscreenchange", syncFlag);
    document.addEventListener("webkitfullscreenchange", syncFlag);
  }
  function renderBoard() {
    const preVfxDom = capturePreRender();
    if (GameState.turn === "player" && GameState.phase === "action" && GameState.actionUsed && !GameState.player.battle && GameState.player.wall.some((c2) => c2) && !GameState.pendingBattleResult) {
      GameState.phase = "fillBattle";
      clearMagiaSelection();
    }
    if (GameState.turn !== "player" || GameState.magiaUsedThisTurn !== null) {
      clearMagiaSelection();
      magiaTargetMode = null;
    } else {
      for (const i of [...magiaSelected]) {
        const card = GameState.player.wall[i];
        if (!card || !card.faceUp) magiaSelected.delete(i);
      }
    }
    if (GameState.turn !== "player" || GameState.phase !== "action") {
      selectionState = null;
    }
    document.body.classList.toggle("fill-battle-active", GameState.phase === "fillBattle");
    clearOverlays();
    const p = GameState.player;
    const c = GameState.cpu;
    const boardEl = document.getElementById("game-board");
    if (boardEl) {
      boardEl.dataset.activeTurn = GameState.turn;
      boardEl.classList.toggle("is-targeting", magiaTargetMode !== null);
      boardEl.classList.toggle("boss-mode", !!GameState.bossMode);
    }
    const cpuPanelEl = document.getElementById("cpu-panel");
    const playerPanelEl = document.getElementById("player-panel");
    if (cpuPanelEl) cpuPanelEl.classList.toggle("panel-active-turn", GameState.turn === "cpu");
    if (playerPanelEl) playerPanelEl.classList.toggle("panel-active-turn", GameState.turn === "player");
    renderStack(document.getElementById("cpu-discard"), "DISCARD", c.discard.length, "discard");
    renderStack(document.getElementById("cpu-deck"), "DECK", c.deck.length, "deck");
    renderWall(document.getElementById("cpu-wall"), c.wall, true, false);
    renderBattle(document.getElementById("cpu-battle"), c.battle, c.battle?.faceUp ?? false, false);
    renderCastle(document.getElementById("cpu-castle"), c.castle, false, "cpu");
    renderHand(document.getElementById("cpu-hand"), c.hand, false);
    renderCastle(document.getElementById("player-castle"), p.castle, true, "player");
    renderBattle(document.getElementById("player-battle"), p.battle, true, true);
    renderWall(document.getElementById("player-wall"), p.wall, true, true);
    renderHand(document.getElementById("player-hand"), p.hand, true);
    renderStack(document.getElementById("player-deck"), "DECK", p.deck.length, "deck");
    renderStack(document.getElementById("player-discard"), "DISCARD", p.discard.length, "discard");
    const affinity = getBattleAffinityPreview(p.battle, c.battle);
    renderAffinityBadge(document.getElementById("cpu-affinity"), affinity.cpu, affinity.player, "CPU", "YOU");
    renderAffinityBadge(document.getElementById("player-affinity"), affinity.player, affinity.cpu, "YOU", "CPU");
    if (selectionState) {
      const { source, index } = selectionState;
      let el = null;
      if (source === "hand") {
        el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${index}"]`);
      } else if (source === "wall") {
        el = document.querySelector(`#player-wall .wall-slot[data-slot-index="${index}"]`);
      } else if (source === "battle") {
        el = document.querySelector('#player-battle .card[data-source="battle"]');
      }
      if (el) el.classList.add("tap-selected");
      else selectionState = null;
    }
    if (magiaCostMode !== null) {
      for (const idx of [...magiaCostSelected]) {
        if (idx >= GameState.player.hand.length) {
          magiaCostSelected.delete(idx);
          continue;
        }
        const el = document.querySelector(`#player-hand .card[data-source="hand"][data-index="${idx}"]`);
        if (el) el.classList.add("magia-cost-selected");
      }
    }
    updateCenterBtn();
    updateCpuThinking();
    updateGuideHint();
    emitPostRenderDiff(GameState, preVfxDom);
    const canShowCombo = GameState.turn === "player" && GameState.phase === "action" && GameState.magiaUsedThisTurn === null && magiaSelected.size >= 2;
    const activeMagiaOpts = canShowCombo ? getMagiaOptionsFromSelected() : [];
    const canAffordAny = activeMagiaOpts.some((d) => !isMagiaBlocked(d) && canAffordMagia(d));
    updateMagiaSelectionUI({
      selectedIndices: canShowCombo ? [...magiaSelected] : [],
      options: activeMagiaOpts,
      canAffordAny,
      isTargeting: magiaTargetMode !== null
    });
  }
})();
