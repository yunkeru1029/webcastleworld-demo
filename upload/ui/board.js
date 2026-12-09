import { getElementEmblemPath } from './outgame.js';

const ELEM_META = {
  fire:  { key: 'fire',  en: 'FIRE',  ja: '火' },
  water: { key: 'water', en: 'WATER', ja: '水' },
  plant: { key: 'plant', en: 'PLANT', ja: '草' },
  light: { key: 'light', en: 'LIGHT', ja: '光' },
  dark:  { key: 'dark',  en: 'DARK',  ja: '闇' },
};

const LIGHT_DARK = ['light', 'dark'];
const BASIC      = ['fire', 'water', 'plant'];
const BEATS      = { fire: 'plant', plant: 'water', water: 'fire' };

/**
 * Pure read-only UI helper mirroring the elemental affinity table in game/battle.js.
 * Only inspects cards whose faceUp flag is true so hidden card info is never leaked.
 */
export function getBattleAffinityPreview(playerCard, cpuCard) {
  const pVis = !!(playerCard && playerCard.faceUp);
  const cVis = !!(cpuCard && cpuCard.faceUp);

  if (!pVis && !cVis) {
    return {
      player: playerCard ? { state: 'hidden' } : null,
      cpu:    cpuCard    ? { state: 'hidden' } : null,
    };
  }

  if (pVis && !cVis) {
    return {
      player: { state: 'element', elem: playerCard.element },
      cpu:    cpuCard ? { state: 'hidden' } : null,
    };
  }

  if (!pVis && cVis) {
    return {
      player: playerCard ? { state: 'hidden' } : null,
      cpu:    { state: 'element', elem: cpuCard.element },
    };
  }

  // Both face-up: compute exact advantage status
  const pElem = playerCard.element;
  const cElem = cpuCard.element;

  let playerMax = 100;
  let cpuMax    = 100;

  if (LIGHT_DARK.includes(pElem) && BASIC.includes(cElem)) {
    playerMax = 200; cpuMax = 100;
  } else if (LIGHT_DARK.includes(cElem) && BASIC.includes(pElem)) {
    playerMax = 100; cpuMax = 200;
  } else if (LIGHT_DARK.includes(pElem) && LIGHT_DARK.includes(cElem)) {
    playerMax = 200; cpuMax = 200;
  } else if (BEATS[pElem] === cElem) {
    playerMax = 200; cpuMax = 100;
  } else if (BEATS[cElem] === pElem) {
    playerMax = 100; cpuMax = 200;
  }

  const stateOf = (myMax, oppMax) => {
    if (myMax === 200 && oppMax === 100) return 'adv';
    if (myMax === 100 && oppMax === 200) return 'dis';
    if (myMax === 200 && oppMax === 200) return 'clash';
    return 'even';
  };

  return {
    player: { state: stateOf(playerMax, cpuMax), max: playerMax, elem: pElem },
    cpu:    { state: stateOf(cpuMax, playerMax), max: cpuMax,    elem: cElem },
  };
}

/**
 * Render the battle affinity badge next to a battle slot.
 * When both battle cards are face-up, the badge shows both sides' max
 * values on two separate rows (own row on top, opponent row below) so the
 * two multipliers never collide on a single line.
 */
export function renderAffinityBadge(container, info, otherInfo = null, selfLabel = '', otherLabel = '') {
  if (!container) return;
  container.innerHTML = '';
  container.className = 'battle-affinity';

  if (!info) {
    container.classList.add('is-empty');
    return;
  }

  if (info.state === 'hidden') {
    container.classList.add('affinity-hidden');
    container.innerHTML =
      '<span class="affinity-mystery" aria-hidden="true">?</span>' +
      '<span class="affinity-tag">HIDDEN</span>';
    return;
  }

  const meta = ELEM_META[info.elem] || { key: 'light', en: '?', ja: '?' };
  container.classList.add(`affinity-${info.state}`, `affinity-elem-${meta.key}`);

  const img = document.createElement('img');
  img.src = getElementEmblemPath(meta.key);
  img.alt = meta.en;
  img.className = 'affinity-emblem';
  img.draggable = false;
  container.appendChild(img);

  const textWrap = document.createElement('div');
  textWrap.className = 'affinity-text';

  if (info.state === 'element') {
    textWrap.innerHTML = `<span class="affinity-elem-name">${meta.en}</span>`;
  } else {
    const labelMap = {
      adv:   'ADV',
      dis:   'WEAK',
      clash: 'CLASH',
      even:  'EVEN',
    };
    const bothKnown = otherInfo
      && typeof otherInfo.max === 'number'
      && otherInfo.state !== 'hidden'
      && otherInfo.state !== 'element'
      && selfLabel && otherLabel;
    if (bothKnown) {
      // Two rows: own max on top, opponent max below.
      textWrap.classList.add('affinity-text-dual');
      textWrap.innerHTML =
        `<span class="affinity-row affinity-row-self"><span class="affinity-who">${selfLabel}</span><span class="affinity-state">${labelMap[info.state]}</span><span class="affinity-mult">×${info.max}</span></span>` +
        `<span class="affinity-row affinity-row-other"><span class="affinity-who">${otherLabel}</span><span class="affinity-state">${labelMap[otherInfo.state]}</span><span class="affinity-mult">×${otherInfo.max}</span></span>`;
    } else {
      textWrap.innerHTML =
        `<span class="affinity-state">${labelMap[info.state]}</span>` +
        `<span class="affinity-mult">×${info.max}</span>`;
    }
  }

  container.appendChild(textWrap);
}

/**
 * Build the Castle zone header with an armored shield crest badge.
 */
export function createCastleHeader(count, side) {
  const header = document.createElement('div');
  header.className = `zone-header castle-header castle-header-${side}`;
  if (count <= 2 && count > 0) header.classList.add('castle-critical');
  if (count === 0) header.classList.add('castle-cleared');

  header.innerHTML =
    '<span class="zone-label castle-title">CASTLE</span>' +
    `<span class="castle-shield-badge" title="Remaining Castle Cards">` +
      '<svg class="castle-shield-svg" viewBox="0 0 28 32" aria-hidden="true">' +
        '<path d="M14 1.5L25.5 6V15.2C25.5 22.3 20.6 27.9 14 30.5C7.4 27.9 2.5 22.3 2.5 15.2V6L14 1.5Z"/>' +
      '</svg>' +
      `<span class="castle-shield-num">${count}</span>` +
    '</span>';

  // Batch 2, item 6: always show how many castle cards are left to win,
  // so the "winner's own castle decreases" rule is visible at a glance.
  if (count > 0) {
    const hint = document.createElement('span');
    hint.className = 'castle-win-hint';
    hint.textContent = side === 'player' ? `あと ${count} 枚で勝利` : `CPU あと ${count} 枚`;
    header.appendChild(hint);
  }

  return header;
}

/**
 * Build a 3D physical card-pile visualization for DECK / DISCARD stack zones.
 */
export function renderStackPile(zone, label, count, kind) {
  zone.innerHTML = '';
  zone.className = `zone stack-zone stack-${kind}`;
  if (count === 0) zone.classList.add('stack-empty');

  // Determine visual thickness layer count (0 to 5 stepped slices)
  let layers = 0;
  if (count >= 19)      layers = 5;
  else if (count >= 13) layers = 4;
  else if (count >= 7)  layers = 3;
  else if (count >= 2)  layers = 2;
  else if (count >= 1)  layers = 1;

  const pile = document.createElement('div');
  pile.className = `stack-pile stack-layers-${layers}`;
  pile.setAttribute('aria-hidden', 'true');

  if (layers > 0) {
    for (let i = 0; i < layers; i++) {
      const slice = document.createElement('span');
      slice.className = 'stack-slice';
      slice.style.setProperty('--layer-i', i);
      pile.appendChild(slice);
    }
    const topFace = document.createElement('div');
    topFace.className = 'stack-top';
    topFace.style.setProperty('--top-offset', layers);
    if (kind === 'deck') {
      const img = document.createElement('img');
      img.src = 'cards/back.png';
      img.alt = '';
      img.draggable = false;
      topFace.appendChild(img);
    } else {
      topFace.innerHTML = '<span class="stack-discard-sigil">✦</span>';
    }
    pile.appendChild(topFace);
  } else {
    const tray = document.createElement('div');
    tray.className = 'stack-tray-empty';
    tray.textContent = kind === 'deck' ? '0' : '∅';
    pile.appendChild(tray);
  }

  const meta = document.createElement('div');
  meta.className = 'stack-meta';

  const countBadge = document.createElement('div');
  countBadge.className = 'stack-count';
  countBadge.textContent = count;

  const lbl = document.createElement('div');
  lbl.className = 'stack-label';
  lbl.textContent = label;

  meta.append(countBadge, lbl);
  zone.append(pile, meta);
}

/**
 * Delegated 3D hover tilt & specular glare for desktop fine-pointer devices only.
 * Safe across full DOM rebuilds of renderBoard().
 */
export function initCardHoverTilt(boardEl) {
  if (!boardEl || !window.matchMedia) return;
  const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');

  let activeCard = null;

  const resetCard = (card) => {
    if (!card) return;
    card.classList.remove('is-tilting');
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
    card.style.removeProperty('--glare-x');
    card.style.removeProperty('--glare-y');
  };

  boardEl.addEventListener('pointermove', (e) => {
    if (!fineHover.matches) return;
    const card = e.target.closest('#player-hand .card, #player-wall .card, #player-battle .card');

    if (card !== activeCard) {
      resetCard(activeCard);
      activeCard = card;
    }
    if (!card || card.classList.contains('dragging')) return;

    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const tiltY = ((nx - 0.5) * 14).toFixed(2);   // rotateY: -7deg .. +7deg
    const tiltX = ((0.5 - ny) * 14).toFixed(2);   // rotateX: -7deg .. +7deg

    card.classList.add('is-tilting');
    card.style.setProperty('--tilt-x', `${tiltX}deg`);
    card.style.setProperty('--tilt-y', `${tiltY}deg`);
    card.style.setProperty('--glare-x', `${(nx * 100).toFixed(1)}%`);
    card.style.setProperty('--glare-y', `${(ny * 100).toFixed(1)}%`);
  });

  boardEl.addEventListener('pointerleave', () => {
    resetCard(activeCard);
    activeCard = null;
  });

  boardEl.addEventListener('dragstart', () => {
    resetCard(activeCard);
    activeCard = null;
  });
}
