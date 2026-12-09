import { ELEMENTS } from './state.js';
import { SessionState, LV2_AVAILABLE } from './session.js';

const TOTAL_REQUIRED = 30;
const LV1_MIN = 5;

function getDeckTotal(counts, lv2Counts) {
  const lv1 = Object.values(counts).reduce((a, b) => a + b, 0);
  const lv2 = Object.values(lv2Counts).reduce((a, b) => a + b, 0);
  return lv1 + lv2;
}

export function renderDeckBuilder(counts, lv2Counts, onStart) {
  const container = document.getElementById('deck-builder');
  container.innerHTML = '';

  const title = document.createElement('h2');
  title.textContent = 'Build Your Deck';
  container.appendChild(title);

  const totalEl = document.createElement('div');
  totalEl.className = 'deck-total';
  container.appendChild(totalEl);

  const grid = document.createElement('div');
  grid.className = 'deck-grid';
  container.appendChild(grid);

  const refreshers = [];

  function updateTotal() {
    const total = getDeckTotal(counts, lv2Counts);
    totalEl.innerHTML = `Total : <span>${total} / ${TOTAL_REQUIRED}</span>`;
    const btn = document.getElementById('deck-start-btn');
    if (btn) {
      btn.disabled = total !== TOTAL_REQUIRED;
      btn.classList.toggle('active', total === TOTAL_REQUIRED);
    }
    refreshers.forEach(fn => fn());
  }

  // ── lv1 grid ──
  for (const [elem, info] of Object.entries(ELEMENTS)) {
    const maxForElem = elem === 'light' ? SessionState.lightMax
                     : elem === 'dark'  ? SessionState.darkMax
                     : Infinity;

    const col = document.createElement('div');
    col.className = 'deck-col';

    const label = document.createElement('div');
    label.className = 'deck-elem-label';
    label.style.color = info.color;
    label.textContent = `${info.label} ★`;

    const countDisplay = document.createElement('div');
    countDisplay.className = 'deck-count-display';
    countDisplay.textContent = counts[elem];

    const plus  = document.createElement('button');
    plus.textContent  = '＋'; plus.className  = 'deck-btn';
    const minus = document.createElement('button');
    minus.textContent = '－'; minus.className = 'deck-btn';

    refreshers.push(() => {
      plus.disabled  = getDeckTotal(counts, lv2Counts) >= TOTAL_REQUIRED || counts[elem] >= maxForElem;
      minus.disabled = counts[elem] <= LV1_MIN;
    });

    plus.addEventListener('click', () => {
      if (getDeckTotal(counts, lv2Counts) < TOTAL_REQUIRED && counts[elem] < maxForElem) {
        counts[elem]++;
        countDisplay.textContent = counts[elem];
        updateTotal();
      }
    });
    minus.addEventListener('click', () => {
      if (counts[elem] > LV1_MIN) {
        counts[elem]--;
        countDisplay.textContent = counts[elem];
        updateTotal();
      }
    });

    const btnRow = document.createElement('div');
    btnRow.className = 'deck-btn-row';
    btnRow.append(plus, minus);
    col.append(label, countDisplay, btnRow);
    grid.appendChild(col);
  }

  // ── lv2 section ──
  const anyLv2Unlocked = Object.values(SessionState.lv2Unlocked).some(v => v > 0);
  const lv2title = document.createElement('div');
  lv2title.style.cssText = 'font-size:.75rem;text-align:center;margin-top:4px;';
  lv2title.style.color = anyLv2Unlocked ? '#ccc' : '#888';
  lv2title.textContent = anyLv2Unlocked ? '★★ カード' : '★★ カード（初回プレイ使用不可）';
  container.appendChild(lv2title);

  const lv2grid = document.createElement('div');
  lv2grid.className = 'deck-lv2-row';
  container.appendChild(lv2grid);

  for (const [elem, maxAvail] of Object.entries(LV2_AVAILABLE)) {
    const info     = ELEMENTS[elem];
    const unlocked = SessionState.lv2Unlocked[elem];
    const isActive = unlocked > 0;

    const col = document.createElement('div');
    col.className = isActive ? 'deck-col' : 'deck-col deck-col-disabled';

    const label = document.createElement('div');
    label.className = 'deck-elem-label';
    label.style.color = info.color;
    label.textContent = `${info.label} ★★`;

    const plus  = document.createElement('button');
    plus.textContent  = '＋'; plus.className  = 'deck-btn';
    const minus = document.createElement('button');
    minus.textContent = '－'; minus.className = 'deck-btn';
    const btnRow = document.createElement('div');
    btnRow.className = 'deck-btn-row';
    btnRow.append(plus, minus);

    if (isActive) {
      const countDisplay = document.createElement('div');
      countDisplay.className = 'deck-count-display';
      countDisplay.textContent = lv2Counts[elem];

      refreshers.push(() => {
        plus.disabled  = getDeckTotal(counts, lv2Counts) >= TOTAL_REQUIRED || lv2Counts[elem] >= unlocked;
        minus.disabled = lv2Counts[elem] <= 0;
        countDisplay.textContent = lv2Counts[elem];
      });

      plus.addEventListener('click', () => {
        if (getDeckTotal(counts, lv2Counts) < TOTAL_REQUIRED && lv2Counts[elem] < unlocked) {
          lv2Counts[elem]++;
          countDisplay.textContent = lv2Counts[elem];
          updateTotal();
        }
      });
      minus.addEventListener('click', () => {
        if (lv2Counts[elem] > 0) {
          lv2Counts[elem]--;
          countDisplay.textContent = lv2Counts[elem];
          updateTotal();
        }
      });

      col.append(label, countDisplay, btnRow);
    } else {
      plus.disabled = true; minus.disabled = true;
      const note = document.createElement('div');
      note.className = 'deck-disabled-note';
      note.textContent = `0 / ${maxAvail}`;
      col.append(label, note, btnRow);
    }

    lv2grid.appendChild(col);
  }

  const startBtn = document.createElement('button');
  startBtn.id = 'deck-start-btn';
  startBtn.textContent = 'START';
  startBtn.disabled = true;
  startBtn.className = 'start-btn';
  startBtn.addEventListener('click', () => {
    if (getDeckTotal(counts, lv2Counts) === TOTAL_REQUIRED) onStart();
  });
  container.appendChild(startBtn);

  updateTotal();
}
