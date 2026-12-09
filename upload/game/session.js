const LV2_CARDS = {
  fire:  ['cards/fire-lv2-01.png'],
  water: ['cards/water-lv2-01.png', 'cards/water-lv2-02.png'],
  plant: ['cards/plant-lv2-01.png', 'cards/plant-lv2-02.png', 'cards/plant-lv2-03.png', 'cards/plant-lv2-04.png'],
};

export const LV2_AVAILABLE = Object.fromEntries(
  Object.entries(LV2_CARDS).map(([e, arr]) => [e, arr.length])
);

export const SessionState = {
  totalScore:   0,
  roundScores:  [],
  currentRound: 1,
  lv2Unlocked:  { fire: 0, water: 0, plant: 0 },
  lightMax:     5,
  darkMax:      5,
  pendingLv2:   null,

  reset() {
    this.totalScore   = 0;
    this.roundScores  = [];
    this.currentRound = 1;
    this.lv2Unlocked  = { fire: 0, water: 0, plant: 0 };
    this.lightMax     = 5;
    this.darkMax      = 5;
    this.pendingLv2   = null;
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

  applyRewardLight() { if (this.lightMax < 10) this.lightMax++; },
  applyRewardDark()  { if (this.darkMax  < 10) this.darkMax++;  },
};
