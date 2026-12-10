import { onUIEvent, emitUIEvent } from './events.js';
import { getVfxRuntime } from './vfx.js';
import { getElementEmblemPath } from './outgame.js';

/**
 * WebCastleWorld — CASTLE MAGIA 7-Type Signature VFX, Combo Links & CPU Action UI (Phase 4)
 * Shares the single #vfx-canvas / #vfx-layer / #vfx-banner-host managed by ui/vfx.js.
 * Completely read-only & pointer-events: none so gameplay timing is never blocked.
 */

const MAGIA_META = {
  one_pair: {
    enRole: '1 PAIR',
    enName: 'ELEMENTAL BOOST',
    jpSub: '1ペア ── エレメンタルブースト',
    theme: 'theme-boost',
    vignetteColor: 'rgba(42, 168, 255, 0.22)',
  },
  two_pair: {
    enRole: '2 PAIR',
    enName: 'INFERNO DESTROY',
    jpSub: '2ペア ── インフェルノデストロイ',
    theme: 'theme-inferno',
    vignetteColor: 'rgba(255, 58, 28, 0.28)',
  },
  three_card: {
    enRole: '3 CARD',
    enName: 'SHADOW CONTROL',
    jpSub: '3カード ── シャドウコントロール',
    theme: 'theme-shadow',
    vignetteColor: 'rgba(138, 36, 255, 0.30)',
  },
  straight: {
    enRole: 'STRAIGHT',
    enName: 'JAIRO',
    jpSub: 'ストレート ── ジャイーロ',
    theme: 'theme-jairo',
    vignetteColor: 'rgba(245, 198, 68, 0.24)',
  },
  full_house: {
    enRole: 'FULL HOUSE',
    enName: 'MICHEL BURN',
    jpSub: 'フルハウス ── ミシェルバーン',
    theme: 'theme-michel',
    vignetteColor: 'rgba(224, 92, 255, 0.26)',
  },
  four_card: {
    enRole: '4 CARD',
    enName: 'FOR YOU',
    jpSub: '4カード ── フォーユー',
    theme: 'theme-foryou',
    vignetteColor: 'rgba(162, 68, 255, 0.28)',
  },
  five_card: {
    enRole: '5 CARD',
    enName: 'CASTLE BIG BANG',
    jpSub: '5カード ── キャッスルビックバン',
    theme: 'theme-bigbang',
    vignetteColor: 'rgba(255, 208, 72, 0.34)',
  },
};

const ALL_FIVE_ELEMENTS = ['fire', 'water', 'plant', 'light', 'dark'];

let initialized = false;
let activeMagia = null; // { timers:[], nodes:[], restoreFns:[] }
let comboSvgEl = null;
let lastReadySignature = '';
let activeCpuPill = null;

function rt() {
  return getVfxRuntime();
}

function cancelActiveMagia() {
  if (!activeMagia) return;
  const m = activeMagia;
  activeMagia = null;
  const r = rt();
  m.timers.forEach(id => clearTimeout(id));
  m.nodes.forEach(node => {
    if (r) r.removeNode(node);
    else if (node && node.parentNode) node.parentNode.removeChild(node);
  });
  m.restoreFns.forEach(fn => { try { fn(); } catch (_) { /* ignore */ } });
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
  lastReadySignature = '';
}

// ── Combo Link SVG Overlay & magia:ready Emission ──────────────────────────

/**
 * Updates the luminous combo-link overlay connecting selected player wall cards
 * whenever a valid CASTLE MAGIA combination is formed.
 */
export function updateMagiaSelectionUI({
  selectedIndices = [],
  options = [],
  canAffordAny = false,
  isTargeting = false,
} = {}) {
  const r = rt();
  if (!r) return;

  if (!options.length || selectedIndices.length < 2) {
    clearComboLinks();
    lastReadySignature = '';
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
    const cardEl = slot.querySelector('.card');
    points.push({ x: loc.cx, y: loc.cy, w: loc.width, h: loc.height });
    elems.push(cardEl?.dataset?.elem || 'gold');
  }

  if (points.length < 2) {
    clearComboLinks();
    return;
  }

  const primaryDef = options[0];
  const isDual = options.length >= 2;
  const sig = `${sorted.join(',')}|${options.map(o => o.id).join('+')}`;
  const newlyFormed = sig !== lastReadySignature;
  lastReadySignature = sig;

  // Color palette for the combo link
  const linkElem =
    primaryDef.id === 'straight' ? 'gold' :
    primaryDef.id === 'two_pair' ? 'fire' :
    primaryDef.id === 'three_card' ? 'dark' :
    (elems[0] || 'gold');
  const c = r.pal(linkElem);
  const secondaryColor = isDual ? '#df70ff' : c.glow;

  // Rebuild crisp SVG link inside #vfx-layer
  clearComboLinks();
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', `vfx-combo-link-svg ${isDual ? 'is-dual' : ''} ${canAffordAny ? 'is-affordable' : 'is-unaffordable'} ${isTargeting ? 'is-targeting' : ''}`.trim());
  svg.setAttribute('viewBox', `0 0 ${br.width} ${br.height}`);
  svg.setAttribute('width', String(br.width));
  svg.setAttribute('height', String(br.height));
  svg.setAttribute('aria-hidden', 'true');

  const pathD = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');

  // Soft outer aura stroke
  const auraPath = document.createElementNS(svgNS, 'path');
  auraPath.setAttribute('d', pathD);
  auraPath.setAttribute('class', 'vfx-combo-path-aura');
  auraPath.style.stroke = c.primary;
  svg.appendChild(auraPath);

  // Flowing rune energy dash stroke
  const energyPath = document.createElementNS(svgNS, 'path');
  energyPath.setAttribute('d', pathD);
  energyPath.setAttribute('class', 'vfx-combo-path-energy');
  energyPath.style.stroke = secondaryColor;
  svg.appendChild(energyPath);

  // Core bright filament
  const corePath = document.createElementNS(svgNS, 'path');
  corePath.setAttribute('d', pathD);
  corePath.setAttribute('class', 'vfx-combo-path-core');
  corePath.style.stroke = c.core;
  svg.appendChild(corePath);

  // Energy nodes at each linked slot
  points.forEach((pt, i) => {
    const nodePal = r.pal(elems[i] || linkElem);
    const outer = document.createElementNS(svgNS, 'circle');
    outer.setAttribute('cx', pt.x.toFixed(1));
    outer.setAttribute('cy', pt.y.toFixed(1));
    outer.setAttribute('r', '9');
    outer.setAttribute('class', 'vfx-combo-node-ring');
    outer.style.stroke = nodePal.glow;
    svg.appendChild(outer);

    const core = document.createElementNS(svgNS, 'circle');
    core.setAttribute('cx', pt.x.toFixed(1));
    core.setAttribute('cy', pt.y.toFixed(1));
    core.setAttribute('r', '3.5');
    core.setAttribute('class', 'vfx-combo-node-core');
    core.style.fill = nodePal.core;
    svg.appendChild(core);
  });

  r.layer.appendChild(svg);
  comboSvgEl = svg;

  // Emit magia:ready + celebratory spark burst when a combo newly locks in
  if (newlyFormed && canAffordAny) {
    emitUIEvent('magia:ready', {
      options,
      selectedIndices: sorted,
      dual: isDual,
      primaryElement: linkElem,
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
          element: isDual ? 'light' : ptElem,
          width: 4.5,
          life: 0.36,
        });
      }
    }
  }
}

// ── Shared Helper: 3D Reverse Flip (Face-Up → Face-Down) for Shadow Control ──

function playReverseShadowFlip(r, m, { card, rect, targetEl, duration = 420 }) {
  const loc = r.toLocal(rect);
  if (!loc || !card) return;

  const restoreHidden = targetEl ? r.hideTemp(targetEl, duration + 140, m.restoreFns) : null;
  const c = r.pal(card.element || 'dark');

  const scene = document.createElement('div');
  scene.className = 'vfx-flip-scene vfx-shadow-flip';
  scene.style.width = `${loc.width}px`;
  scene.style.height = `${loc.height}px`;
  scene.style.transform = `translate3d(${loc.left}px, ${loc.top}px, 0)`;

  const inner = document.createElement('div');
  inner.className = 'vfx-flip-inner';

  // Starts facing front (0deg), flips to back (180deg)
  const frontFace = document.createElement('div');
  frontFace.className = 'vfx-flip-face';
  frontFace.style.outline = `2.5px solid ${c.primary}`;
  frontFace.style.outlineOffset = '-1px';
  const fImg = document.createElement('img');
  fImg.src = card.image;
  fImg.alt = '';
  frontFace.appendChild(fImg);

  const backFace = document.createElement('div');
  backFace.className = 'vfx-flip-face vfx-flip-front vfx-shadow-sealed-back';
  const bImg = document.createElement('img');
  bImg.src = 'cards/back.png';
  bImg.alt = '';
  backFace.appendChild(bImg);

  inner.append(frontFace, backFace);
  scene.appendChild(inner);
  r.trackNode(scene, r.layer, m.nodes);

  // Mid-flip shadow sealing pulse
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, loc.height) * 1.1, 'dark', 0.28);
    r.engine.spawnPillar(loc.cx, loc.cy, loc.width * 0.56, loc.height * 2.2, 'dark', 0.44);
    r.engine.spawnRing(loc.cx, loc.cy, 8, Math.max(loc.width, loc.height) * 1.15, 'dark', 3.6, 0.42);
    r.engine.spawnBurst(loc.cx, loc.cy, 'dark', 22, 0.9);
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
        { transform: 'rotateY(0deg) scale(1)', filter: 'brightness(1)' },
        { transform: 'rotateY(90deg) scale(1.18) translateY(-5px)', filter: 'brightness(0.55) hue-rotate(35deg)', offset: 0.48 },
        { transform: 'rotateY(180deg) scale(1.04)', filter: 'brightness(1.2)', offset: 0.85 },
        { transform: 'rotateY(180deg) scale(1)', filter: 'brightness(1)' },
      ],
      { duration, easing: 'cubic-bezier(0.25, 0.85, 0.32, 1)', fill: 'forwards' }
    );
    anim.onfinish = finish;
    anim.oncancel = finish;
    r.schedule(finish, duration + 80, m.timers);
  } else {
    finish();
  }
}

// ── Main CASTLE MAGIA 7-Type Orchestrator ──────────────────────────────────

function handleMagiaCast(payload) {
  const r = rt();
  if (!r || !payload || !payload.def) return;

  cancelActiveMagia();
  clearComboLinks();

  const br = r.boardMetrics();
  if (!br) return;

  const isCpu = payload.side === 'cpu';
  const def = payload.def;
  const meta = MAGIA_META[def.id] || MAGIA_META.one_pair;
  const elem = payload.primaryElement || 'gold';
  const palColor = r.pal(elem);
  const cx = br.width * 0.5;
  const cy = br.height * 0.5;

  // Player gets full 1100ms showcase (inside 1200ms endPlayerTurn delay);
  // CPU gets snappy 760ms showcase (fits cleanly before 800ms CPU battle step).
  // Big Bang runs longer than the other MAGIAs (player 1320ms / CPU 900ms)
  // for its grander banner and second shockwave.
  const T = (ms) => Math.round(ms * (isCpu ? 0.68 : 1.0));
  const totalLife = def.id === 'five_card' ? (isCpu ? 900 : 1320) : (isCpu ? 770 : 1060);

  const m = { timers: [], nodes: [], restoreFns: [] };
  activeMagia = m;

  // ── A. Common Frame: Board Darkening Vignette ──
  const vignette = document.createElement('div');
  vignette.className = `vfx-magia-vignette ${meta.theme} ${isCpu ? 'is-cpu' : 'is-player'}`;
  vignette.style.setProperty('--magia-tint', meta.vignetteColor);
  r.trackNode(vignette, r.bannerHost, m.nodes);

  if (vignette.animate && !r.prefersReducedMotion()) {
    vignette.animate(
      [
        { opacity: 0 },
        { opacity: 1, offset: 0.14 },
        { opacity: 1, offset: 0.78 },
        { opacity: 0 },
      ],
      { duration: totalLife, easing: 'ease-out', fill: 'forwards' }
    );
  }

  // ── B. Common Frame: Expanding Center Magic Circle ──
  const circle = document.createElement('div');
  circle.className = `vfx-magia-circle ${meta.theme} ${def.id === 'five_card' ? 'is-supernova' : ''}`;
  circle.style.setProperty('--magia-glow', palColor.glow);
  circle.innerHTML =
    '<div class="vfx-magia-ring-outer"></div>' +
    '<div class="vfx-magia-ring-inner"></div>' +
    '<img src="metadeta/arena-crest.png" alt="" class="vfx-magia-crest-img" draggable="false">';
  r.trackNode(circle, r.bannerHost, m.nodes);

  if (circle.animate && !r.prefersReducedMotion()) {
    circle.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.22) rotate(-40deg)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1.06) rotate(22deg)', opacity: 0.92, offset: 0.24 },
        { transform: 'translate(-50%, -50%) scale(1.0) rotate(58deg)', opacity: 0.85, offset: 0.74 },
        { transform: 'translate(-50%, -50%) scale(1.22) rotate(95deg)', opacity: 0 },
      ],
      { duration: totalLife, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );
  }

  // ── C. Common Frame: Grand Cut-In Banner ──
  const banner = document.createElement('div');
  banner.className = `vfx-magia-banner ${meta.theme} ${isCpu ? 'is-cpu' : 'is-player'}`;
  banner.style.setProperty('--magia-accent', palColor.primary);
  banner.style.setProperty('--magia-glow', palColor.glow);

  const emblemHtml = def.id === 'straight'
    ? ALL_FIVE_ELEMENTS.map(e => `<img src="${getElementEmblemPath(e)}" alt="" class="vfx-magia-mini-emblem">`).join('')
    : `<img src="${getElementEmblemPath(elem === 'gold' ? 'light' : elem)}" alt="" class="vfx-magia-emblem">`;

  banner.innerHTML =
    `<div class="vfx-magia-eyebrow">${isCpu ? '✦ ENEMY CASTLE MAGIA ✦' : '✦ CASTLE MAGIA ✦'}</div>` +
    `<div class="vfx-magia-headline">` +
      `<span class="vfx-magia-emblem-row">${emblemHtml}</span>` +
      `<span class="vfx-magia-role">${meta.enRole}</span>` +
      `<span class="vfx-magia-dash">—</span>` +
      `<span class="vfx-magia-title">${meta.enName}</span>` +
    `</div>` +
    `<div class="vfx-magia-jp">${meta.jpSub}</div>`;

  r.trackNode(banner, r.bannerHost, m.nodes);

  // Big Bang gets a longer, grander banner with a scale pop;
  // other MAGIAs keep the standard cut-in.
  const isBigBang = def.id === 'five_card';
  const bannerDur = isBigBang ? (isCpu ? 900 : 1320) : (isCpu ? 700 : 960);
  if (banner.animate && !r.prefersReducedMotion()) {
    const enterX = isCpu ? '24%' : '-24%';
    const exitX = isCpu ? '-16%' : '16%';
    const keyframes = isBigBang
      ? [
          { transform: `translate3d(${enterX}, -50%, 0) scale(0.6, 0.35)`, opacity: 0 },
          { transform: 'translate3d(0%, -50%, 0) scale(1.14, 1.12)', opacity: 1, offset: 0.2 },
          { transform: 'translate3d(0%, -50%, 0) scale(1, 1)', opacity: 1, offset: 0.32 },
          { transform: 'translate3d(0%, -50%, 0) scale(1, 1)', opacity: 1, offset: 0.8 },
          { transform: `translate3d(${exitX}, -50%, 0) scale(0.94, 0.85)`, opacity: 0 },
        ]
      : [
          { transform: `translate3d(${enterX}, -50%, 0) scaleY(0.35)`, opacity: 0 },
          { transform: 'translate3d(0%, -50%, 0) scaleY(1.04)', opacity: 1, offset: 0.16 },
          { transform: 'translate3d(0%, -50%, 0) scaleY(1)', opacity: 1, offset: 0.78 },
          { transform: `translate3d(${exitX}, -50%, 0) scaleY(0.85)`, opacity: 0 },
        ];
    banner.animate(keyframes, { duration: bannerDur, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
  }

  // ── D. Common Frame: Source Wall Resonance & Hand Cost Mana Absorption ──
  const selLocs = (payload.selectedRects || []).map(rc => r.toLocal(rc)).filter(Boolean);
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
        life: 0.44,
      });
    }
  }

  // Hand cost cards shatter into mana orbs absorbed into the center magic circle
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
        },
      });
    }, i * T(35), m.timers);
  }

  // Center pulse right as cost mana converges
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.2, elem, 0.28);
    r.engine.spawnRing(cx, cy, 16, Math.min(br.width, br.height) * 0.28, elem, 4, 0.44);
  }, T(180), m.timers);

  // ── E. Signature Effect per MAGIA Type (7 Unique Implementations) ──
  const eff = payload.effect || {};

  switch (def.id) {
    case 'one_pair':
      playOnePairEffect(r, m, payload, eff, selLocs, elem, cx, cy, T, isCpu);
      break;
    case 'two_pair':
      playTwoPairEffect(r, m, payload, eff, cx, cy, T, isCpu);
      break;
    case 'three_card':
      playThreeCardEffect(r, m, payload, eff, cx, cy, T, isCpu);
      break;
    case 'straight':
      playStraightEffect(r, m, payload, eff, br, cx, cy, T, isCpu);
      break;
    case 'full_house':
      playFullHouseEffect(r, m, payload, eff, cx, cy, T, isCpu);
      break;
    case 'four_card':
      playFourCardEffect(r, m, payload, eff, cx, cy, T, isCpu);
      break;
    case 'five_card':
      playFiveCardEffect(r, m, payload, eff, br, elem, cx, cy, T, isCpu);
      break;
  }

  // Final guaranteed cleanup
  r.schedule(() => {
    if (activeMagia === m) cancelActiveMagia();
  }, totalLife + 80, m.timers);
}

// ── 1. 1 Pair: Elemental Boost (属性波動 + DECK 黄金光柱ドロー) ──────────────
function playOnePairEffect(r, m, payload, eff, selLocs, elem, cx, cy, T, isCpu) {
  const deckLoc = r.toLocal(eff.fromRect || payload.selfDeckRect);

  // Expanding elemental wave rings from the selected pair
  for (let w = 0; w < 3; w++) {
    r.schedule(() => {
      if (activeMagia !== m) return;
      selLocs.forEach(sl => {
        r.engine.spawnRing(sl.cx, sl.cy, 12, 130 + w * 45, elem, 3.8 - w * 0.7, 0.48);
      });
    }, T(140 + w * 95), m.timers);
  }

  // Channel elemental beam into DECK & raise golden + elemental pillar
  r.schedule(() => {
    if (activeMagia !== m) return;
    if (deckLoc) {
      r.engine.spawnBeam({ x0: cx, y0: cy, x1: deckLoc.cx, y1: deckLoc.cy, element: elem, width: 6, life: 0.4 });
      r.engine.spawnPillar(deckLoc.cx, deckLoc.cy, Math.max(deckLoc.width, 46) * 0.9, 260, 'gold', 0.56);
      r.engine.spawnPillar(deckLoc.cx, deckLoc.cy, Math.max(deckLoc.width, 46) * 0.55, 220, elem, 0.52);
      r.engine.spawnFlash(deckLoc.cx, deckLoc.cy, 78, 'light', 0.3);
      r.engine.spawnRing(deckLoc.cx, deckLoc.cy, 10, 96, 'gold', 4, 0.46);
      r.engine.spawnBurst(deckLoc.cx, deckLoc.cy, elem, 22, 0.95);
      r.spawnFloatTag(deckLoc.cx, deckLoc.cy - 26, 'BOOST DRAW +1', isCpu ? 'tag-cpu' : '');
    }

    const drawn = eff.drawnCards || [];
    drawn.forEach((card, idx) => {
      const toRect = eff.toRects?.[idx];
      const targetEl = eff.targetEls?.[idx] || null;
      r.flyCard({
        card,
        showFace: payload.side === 'player',
        fromRect: eff.fromRect || payload.selfDeckRect,
        toRect,
        duration: T(360),
        arcY: payload.side === 'player' ? -64 : 52,
        scalePeak: 1.24,
        rotateMid: payload.side === 'player' ? -10 : 10,
        targetEl,
        delay: idx * 70,
        onLand: (to) => {
          if (!to) return;
          r.engine.spawnFlash(to.cx, to.cy, 54, 'gold', 0.26);
          r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.15, elem, 3.4, 0.4);
          r.engine.spawnBurst(to.cx, to.cy, elem, 18, 0.82);
        },
      });
    });
  }, T(280), m.timers);
}

// ── 2. 2 Pair: Inferno Destroy (紅蓮魔法陣 + 業火柱粉砕 + 暗炎召喚) ──────────
function playTwoPairEffect(r, m, payload, eff, cx, cy, T, isCpu) {
  const tLoc = r.toLocal(eff.targetRect);
  if (!tLoc) return;

  // Hide replacement card in real DOM until dark-flame summon lands
  const restoreRep = eff.replacementEl
    ? r.hideTemp(eff.replacementEl, T(820), m.restoreFns)
    : null;

  // Keep a temporary ghost of the doomed enemy card so we can crack & incinerate it
  const victimGhost = eff.targetCard
    ? r.createGhost(eff.targetCard, !!eff.targetCard.faceUp, tLoc, 'vfx-ghost-inferno-victim')
    : null;
  if (victimGhost) r.trackNode(victimGhost, r.layer, m.nodes);

  // Crimson sigil locks onto target
  const sigil = document.createElement('div');
  sigil.className = 'vfx-inferno-sigil';
  sigil.style.left = `${tLoc.cx}px`;
  sigil.style.top = `${tLoc.cy}px`;
  const sigSize = Math.max(tLoc.width, tLoc.height) * 1.55;
  sigil.style.width = `${sigSize}px`;
  sigil.style.height = `${sigSize}px`;
  r.trackNode(sigil, r.layer, m.nodes);

  // Fire beam from center circle to target
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.engine.spawnBeam({ x0: cx, y0: cy, x1: tLoc.cx, y1: tLoc.cy, element: 'fire', width: 7, life: 0.36 });
    r.engine.spawnRing(tLoc.cx, tLoc.cy, 8, sigSize * 0.72, 'fire', 4.2, 0.42);
    if (victimGhost) victimGhost.insertAdjacentHTML('beforeend', r.CRACK_SVG_MARKUP);
  }, T(180), m.timers);

  // Hellfire pillar eruption & shatter!
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.triggerBoardShake(true);
    r.removeNode(victimGhost);
    r.removeNode(sigil);
    r.engine.spawnPillar(tLoc.cx, tLoc.cy, tLoc.width * 1.15, Math.max(tLoc.height * 3.4, 280), 'fire', 0.54);
    r.engine.spawnPillar(tLoc.cx, tLoc.cy, tLoc.width * 0.5, Math.max(tLoc.height * 3.0, 240), 'light', 0.4);
    r.playShatterEffect({
      rect: eff.targetRect,
      discardRect: payload.enemyDiscardRect,
      element: 'fire',
      showTag: false,
    });
    r.engine.spawnBurst(tLoc.cx, tLoc.cy, 'fire', 30, 1.25);
    r.spawnFloatTag(tLoc.cx, tLoc.cy - tLoc.height * 0.38, 'INFERNO DESTROY', 'tag-destroy');
  }, T(340), m.timers);

  // Dark-flame summon from enemy hand into vacated slot
  if (eff.replacementCard && eff.replacementFromRect && eff.replacementToRect) {
    r.schedule(() => {
      if (activeMagia !== m) return;
      const fromL = r.toLocal(eff.replacementFromRect);
      if (fromL) {
        r.engine.spawnMist(fromL.cx, fromL.cy, 'dark', 10, 28);
        r.engine.spawnBurst(fromL.cx, fromL.cy, 'fire', 10, 0.65);
      }
      r.flyCard({
        card: eff.replacementCard,
        showFace: payload.enemySide === 'player' ? !!eff.replacementCard.faceUp : !!eff.replacementCard.faceUp,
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
          r.engine.spawnRing(to.cx, to.cy, 6, to.width * 1.1, 'dark', 3.4, 0.38);
          r.engine.spawnRing(to.cx, to.cy, 10, to.width * 0.85, 'fire', 2.4, 0.34);
          r.engine.spawnMist(to.cx, to.cy, 'dark', 12, 34);
          r.engine.spawnBurst(to.cx, to.cy, 'fire', 14, 0.78);
        },
      });
    }, T(480), m.timers);
  } else if (restoreRep) {
    r.schedule(restoreRep, T(500), m.timers);
  }
}

// ── 3. 3 Card: Shadow Control (紫黒の影鎖・霧 + 3D強制裏返し) ─────────────────
function playThreeCardEffect(r, m, payload, eff, cx, cy, T) {
  const tLoc = r.toLocal(eff.targetRect);
  if (!tLoc) return;

  // Hide real face-down card until the reverse flip completes
  const restoreEl = eff.targetEl ? r.hideTemp(eff.targetEl, T(760), m.restoreFns) : null;

  // Shadow mist swirls around the target card
  r.engine.spawnMist(tLoc.cx, tLoc.cy, 'dark', 22, Math.max(tLoc.width, tLoc.height) * 0.75);
  r.engine.spawnBeam({ x0: cx, y0: cy, x1: tLoc.cx, y1: tLoc.cy, element: 'dark', width: 6, life: 0.4 });

  // Criss-crossing arcane shadow chains tightening over the target card
  const chains = document.createElement('div');
  chains.className = 'vfx-shadow-chains';
  chains.style.left = `${tLoc.cx}px`;
  chains.style.top = `${tLoc.cy}px`;
  const chSize = Math.max(tLoc.width, tLoc.height) * 1.65;
  chains.style.width = `${chSize}px`;
  chains.style.height = `${chSize}px`;
  chains.innerHTML =
    '<svg viewBox="0 0 120 120" aria-hidden="true">' +
      '<line class="vfx-chain-line" x1="8" y1="8" x2="112" y2="112"/>' +
      '<line class="vfx-chain-line" x1="112" y1="8" x2="8" y2="112"/>' +
      '<circle class="vfx-chain-seal" cx="60" cy="60" r="34"/>' +
    '</svg>';
  r.trackNode(chains, r.layer, m.nodes);

  // Trigger 3D face-up → face-down reverse flip right as chains constrict
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.triggerBoardShake(false);
    if (restoreEl) restoreEl(); // playReverseShadowFlip re-hides cleanly
    playReverseShadowFlip(r, m, {
      card: eff.targetCard,
      rect: eff.targetRect,
      targetEl: eff.targetEl,
      duration: T(420),
    });
    r.engine.spawnMist(tLoc.cx, tLoc.cy, 'dark', 16, 46);
  }, T(210), m.timers);

  r.schedule(() => {
    if (activeMagia !== m) return;
    r.removeNode(chains);
    r.spawnFloatTag(tLoc.cx, tLoc.cy - tLoc.height * 0.35, 'SHADOW SEALED', 'tag-cpu');
  }, T(540), m.timers);
}

// ── 4. Straight: Jairo (5属性螺旋竜巻が盤面横断 + 両者手札一掃) ──────────────
function playStraightEffect(r, m, payload, eff, br, cx, cy, T, isCpu) {
  const fromLeft = !isCpu;
  const xStart = fromLeft ? -40 : br.width + 40;
  const xEnd = fromLeft ? br.width + 40 : -40;

  // Horizontal prismatic cyclone ribbon overlay
  const cyclone = document.createElement('div');
  cyclone.className = `vfx-jairo-cyclone ${fromLeft ? 'dir-ltr' : 'dir-rtl'}`;
  r.trackNode(cyclone, r.layer, m.nodes);
  if (cyclone.animate && !r.prefersReducedMotion()) {
    cyclone.animate(
      [
        { transform: `translate3d(${fromLeft ? '-110%' : '110%'}, -50%, 0) scaleY(0.6)`, opacity: 0 },
        { transform: 'translate3d(0%, -50%, 0) scaleY(1.15)', opacity: 0.95, offset: 0.45 },
        { transform: `translate3d(${fromLeft ? '110%' : '-110%'}, -50%, 0) scaleY(0.7)`, opacity: 0 },
      ],
      { duration: T(760), easing: 'cubic-bezier(0.2, 0.85, 0.3, 1)', fill: 'forwards' }
    );
  }

  // Launch 5 elemental helix ribbons across the board!
  ALL_FIVE_ELEMENTS.forEach((el, idx) => {
    r.engine.spawnVortexRibbon({
      x0: xStart,
      x1: xEnd,
      yCenter: cy + (idx - 2) * (br.height * 0.085),
      ampY: Math.min(br.height * 0.22, 130),
      element: el,
      count: 14,
      duration: isCpu ? 0.56 : 0.78,
      phaseOffset: (idx * Math.PI * 2) / 5,
    });
  });

  r.schedule(() => {
    if (activeMagia !== m) return;
    r.triggerBoardShake(true);
    ALL_FIVE_ELEMENTS.forEach((el, idx) => {
      r.engine.spawnRing(cx, cy, 18 + idx * 14, Math.min(br.width, br.height) * (0.28 + idx * 0.06), el, 3.2, 0.48);
    });
    r.spawnFloatTag(cx, cy - 34, 'ALL HANDS WIPED!', '');
  }, T(220), m.timers);

  // Spin & sweep every wiped hand card from both sides into the tornado
  const sweepHand = (cards, rects, showFace, discardRect, sideIndex) => {
    const discLoc = r.toLocal(discardRect);
    const limit = Math.min((cards || []).length, 7);
    for (let i = 0; i < limit; i++) {
      const card = cards[i];
      const loc = r.toLocal(rects?.[i]);
      if (!card || !loc) continue;
      r.schedule(() => {
        if (activeMagia !== m) return;
        const ghost = r.createGhost(card, showFace, loc, 'vfx-ghost-jairo');
        r.trackNode(ghost, r.layer, m.nodes);
        const elem = showFace ? (card.element || 'gold') : ALL_FIVE_ELEMENTS[i % 5];
        r.engine.spawnBurst(loc.cx, loc.cy, elem, 9, 0.75);

        const destX = discLoc ? discLoc.left : (fromLeft ? br.width + 60 : -80);
        const destY = discLoc ? discLoc.top : cy;
        const spinDeg = (fromLeft ? 1 : -1) * (360 + i * 75);

        if (ghost.animate && !r.prefersReducedMotion()) {
          const anim = ghost.animate(
            [
              { transform: `translate3d(${loc.left}px, ${loc.top}px, 0) scale(1) rotate(0deg)`, opacity: 1 },
              {
                transform: `translate3d(${(loc.left + cx) * 0.5}px, ${cy + (sideIndex === 0 ? -36 : 36)}px, 0) scale(0.88) rotate(${spinDeg * 0.5}deg)`,
                opacity: 0.92,
                offset: 0.48,
              },
              { transform: `translate3d(${destX}px, ${destY}px, 0) scale(0.25) rotate(${spinDeg}deg)`, opacity: 0 },
            ],
            { duration: T(460), easing: 'cubic-bezier(0.35, 0, 0.25, 1)', fill: 'forwards' }
          );
          anim.onfinish = () => r.removeNode(ghost);
          anim.oncancel = () => r.removeNode(ghost);
        } else {
          r.removeNode(ghost);
        }
      }, T(120 + i * 42), m.timers);
    }
  };

  sweepHand(eff.selfWipedCards, eff.selfWipedRects, payload.side === 'player', payload.selfDiscardRect, 0);
  sweepHand(eff.enemyWipedCards, eff.enemyWipedRects, payload.enemySide === 'player', payload.enemyDiscardRect, 1);
}

// ── 5. Full House: Michel Burn (魔法陣ワープリンク + 軌跡付き強制入替) ───────
function playFullHouseEffect(r, m, payload, eff, cx, cy, T) {
  const bLoc = r.toLocal(eff.battleRect);
  const wLoc = r.toLocal(eff.wallRect);
  if (!bLoc || !wLoc) return;

  const restoreBattle = eff.newBattleEl ? r.hideTemp(eff.newBattleEl, T(760), m.restoreFns) : null;
  const restoreWall = eff.newWallEl ? r.hideTemp(eff.newWallEl, T(760), m.restoreFns) : null;

  // Dual warp sigils on enemy battle and enemy wall slot
  const makeSigil = (loc) => {
    const s = document.createElement('div');
    s.className = 'vfx-warp-sigil';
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

  // Ignite warp link beam connecting both enemy positions
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.engine.spawnBeam({ x0: bLoc.cx, y0: bLoc.cy, x1: wLoc.cx, y1: wLoc.cy, element: 'dark', width: 8, life: 0.46 });
    r.engine.spawnBeam({ x0: bLoc.cx, y0: bLoc.cy, x1: wLoc.cx, y1: wLoc.cy, element: 'gold', width: 4, life: 0.42 });
    r.engine.spawnRing(bLoc.cx, bLoc.cy, 8, Math.max(bLoc.width, 54) * 1.15, 'dark', 3.5, 0.4);
    r.engine.spawnRing(wLoc.cx, wLoc.cy, 8, Math.max(wLoc.width, 54) * 1.15, 'gold', 3.5, 0.4);
    r.engine.spawnBurst(bLoc.cx, bLoc.cy, 'dark', 14, 0.78);
    r.engine.spawnBurst(wLoc.cx, wLoc.cy, 'gold', 14, 0.78);
  }, T(170), m.timers);

  // Simultaneous forced warp swap with luminous orb trails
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
          r.engine.spawnFlash(to.cx, to.cy, 54, 'gold', 0.24);
          r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.15, 'gold', 3.5, 0.38);
          r.engine.spawnBurst(to.cx, to.cy, eff.wallCard.element || 'gold', 16, 0.8);
        },
      });
      r.engine.spawnHomingOrb({
        x0: wLoc.cx, y0: wLoc.cy, x1: bLoc.cx, y1: bLoc.cy,
        element: 'gold', duration: isFinite(T(340)) ? T(340) / 1000 : 0.34, size: 6.5, arc: 52,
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
          r.engine.spawnFlash(to.cx, to.cy, 50, 'dark', 0.24);
          r.engine.spawnRing(to.cx, to.cy, 8, to.width * 1.1, 'dark', 3.4, 0.38);
          r.engine.spawnBurst(to.cx, to.cy, eff.battleCard.element || 'dark', 16, 0.8);
        },
      });
      r.engine.spawnHomingOrb({
        x0: bLoc.cx, y0: bLoc.cy, x1: wLoc.cx, y1: wLoc.cy,
        element: 'dark', duration: T(340) / 1000, size: 6.5, arc: 52,
      });
    } else if (restoreWall) {
      restoreWall();
    }

    r.spawnFloatTag((bLoc.cx + wLoc.cx) * 0.5, (bLoc.cy + wLoc.cy) * 0.5 - 18, 'WARP SWAP!', '');
  }, T(290), m.timers);

  r.schedule(() => {
    r.removeNode(sigA);
    r.removeNode(sigB);
  }, T(700), m.timers);
}

// ── 6. 4 Card: For You (敵手札から2枚の光鎖が敵 CASTLE へ封印落下) ─────────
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
      // Luminous chain beam linking enemy hand to above enemy castle
      r.engine.spawnBeam({
        x0: fromLoc.cx,
        y0: fromLoc.cy,
        x1: castleLoc.cx,
        y1: castleLoc.cy - 26,
        element: 'gold',
        width: 5.5,
        life: 0.42,
      });
      r.engine.spawnBeam({
        x0: fromLoc.cx,
        y0: fromLoc.cy,
        x1: castleLoc.cx,
        y1: castleLoc.cy - 26,
        element: 'dark',
        width: 3,
        life: 0.44,
      });
      r.engine.spawnBurst(fromLoc.cx, fromLoc.cy, 'gold', 12, 0.72);

      // Card rises on golden chains and slams down onto enemy castle
      const ghost = r.createGhost(card, false, fromLoc, 'vfx-ghost-chained');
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
            { transform: `translate3d(${landLeft}px, ${landTop}px, 0) scale(0.62)`, opacity: 0 },
          ],
          { duration: dur, easing: 'cubic-bezier(0.32, 0.04, 0.25, 1)', fill: 'forwards' }
        );
        anim.onfinish = () => r.removeNode(ghost);
        anim.oncancel = () => r.removeNode(ghost);
      } else {
        r.removeNode(ghost);
      }

      // Slam impact on enemy castle
      r.schedule(() => {
        if (activeMagia !== m) return;
        r.triggerBoardShake(idx === count - 1);
        r.engine.spawnFlash(castleLoc.cx, castleLoc.cy, 76, 'dark', 0.28);
        r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 10, 108, 'gold', 4.2, 0.45);
        r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 18, 84, 'dark', 3, 0.38);
        r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, 'dark', 20, 0.95);
        r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, 'gold', 12, 0.78);

        if (idx === count - 1) {
          r.spawnFloatTag(
            castleLoc.cx,
            castleLoc.cy - 24,
            `CASTLE +${count} SEALED`,
            isCpu ? 'tag-destroy' : 'tag-cpu'
          );
        }
      }, Math.round(dur * 0.82), m.timers);
    }, T(180 + idx * 145), m.timers);
  });
}

// ── 7. 5 Card: Castle Big Bang (全域フラッシュ + 超新星爆発 + 3連光球リリース) ─
function playFiveCardEffect(r, m, payload, eff, br, elem, cx, cy, T, isCpu) {
  const rel = eff.releaseInfo;
  const targetEls = rel?.targetEls || [];
  const restoreEls = targetEls.map(el => el ? r.hideTemp(el, T(1060), m.restoreFns) : null);

  // Full-board supernova white-gold flash
  const flash = document.createElement('div');
  flash.className = 'vfx-supernova-flash';
  r.trackNode(flash, r.bannerHost, m.nodes);

  // Supernova detonation at center!
  r.schedule(() => {
    if (activeMagia !== m) return;
    r.triggerBoardShake(true);

    if (flash.animate && !r.prefersReducedMotion()) {
      // Double-pulse white-gold flash (second peak rides the second shockwave).
      flash.animate(
        [
          { opacity: 0 },
          { opacity: 0.88, offset: 0.14 },
          { opacity: 0.3, offset: 0.4 },
          { opacity: 0.72, offset: 0.58 },
          { opacity: 0 },
        ],
        { duration: T(760), easing: 'ease-out', fill: 'forwards' }
      );
    }

    const maxR = Math.max(br.width, br.height) * 0.62;
    r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.42, 'light', 0.44);
    r.engine.spawnRing(cx, cy, 16, maxR, 'light', 6.5, 0.62);
    r.engine.spawnRing(cx, cy, 24, maxR * 0.82, elem, 5, 0.56);
    r.engine.spawnRing(cx, cy, 10, maxR * 0.56, 'gold', 4, 0.48);
    r.engine.spawnBurst(cx, cy, 'light', 36, 1.45);
    r.engine.spawnBurst(cx, cy, elem, 32, 1.35);
    r.engine.spawnPillar(cx, cy, 96, br.height, 'light', 0.52);
  }, T(230), m.timers);

  // Second shockwave (Big Bang only): delayed gold rings + particle rain + BIG BANG tag.
  r.schedule(() => {
    if (activeMagia !== m) return;
    if (r.prefersReducedMotion()) return;
    const maxR2 = Math.max(br.width, br.height) * 0.72;
    r.engine.spawnRing(cx, cy, 20, maxR2, 'gold', 7, 0.7);
    r.engine.spawnRing(cx, cy, 30, maxR2 * 0.8, 'light', 5, 0.6);
    r.engine.spawnBurst(cx, cy, 'gold', 44, 1.5);
    r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.3, 'gold', 0.32);
    r.triggerBoardShake(false);
    r.spawnFloatTag(cx, cy - 56, 'BIG BANG!', '');
    for (let i = 0; i < 5; i++) {
      r.schedule(() => {
        if (activeMagia !== m) return;
        r.engine.spawnBurst(r.rand(br.width * 0.12, br.width * 0.88), r.rand(br.height * 0.1, br.height * 0.42), 'gold', 9, 0.9);
      }, i * 90, m.timers);
    }
  }, T(520), m.timers);

  // Triple radiant orb release from caster's CASTLE → HAND
  r.schedule(() => {
    if (activeMagia !== m) return;
    if (!rel) return;

    const castleLoc = r.toLocal(rel.castleRect || payload.selfCastleRect);
    if (!castleLoc) {
      restoreEls.forEach(fn => fn && fn());
      return;
    }

    r.triggerBoardShake(false);
    r.engine.spawnBeam({ x0: cx, y0: cy, x1: castleLoc.cx, y1: castleLoc.cy, element: 'light', width: 8, life: 0.42 });
    r.engine.spawnFlash(castleLoc.cx, castleLoc.cy, 96, 'light', 0.36);
    r.engine.spawnRing(castleLoc.cx, castleLoc.cy, 12, 130, 'gold', 5, 0.55);
    r.engine.spawnBurst(castleLoc.cx, castleLoc.cy, 'light', 28, 1.15);

    const n = rel.count || rel.cards?.length || 0;
    const tagText = rel.remaining === 0 ? 'CASTLE BIG BANG — CLEARED!' : `CASTLE BIG BANG -${n}`;
    r.spawnFloatTag(castleLoc.cx, castleLoc.cy - 22, tagText, isCpu ? 'tag-cpu' : '');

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
          element: i === 1 ? elem : 'light',
          duration: isCpu ? 0.28 : 0.42,
          size: 9,
          arc: 82,
          onArrive: (ax, ay) => {
            if (restore) restore();
            if (targetEl) r.pulseLandGlow(targetEl);
            r.engine.spawnFlash(ax, ay, 56, 'light', 0.26);
            r.engine.spawnPillar(ax, ay, 32, 140, 'gold', 0.36);
            r.engine.spawnRing(ax, ay, 8, 64, elem, 3.4, 0.4);
            r.engine.spawnBurst(ax, ay, 'light', 18, 0.85);
          },
        });
      }, i * T(115), m.timers);
    }
  }, T(380), m.timers);
}

// ── CPU Action Visibility Indicator (Flip Battle / Flip Wall / Battle Declare) ──

function handleCpuAction(payload) {
  const r = rt();
  if (!r || !payload) return;

  clearCpuPill();

  const kind = payload.kind;
  const card = payload.card;
  const elem = card?.element || 'dark';
  const loc = payload.rect ? r.toLocal(payload.rect) : null;

  let badgeLabel = 'CPU ACTION';
  let actionText = '';
  let variant = '';

  if (kind === 'flip_battle') {
    badgeLabel = 'CPU ACTION';
    actionText = 'BATTLE FACE UP';
    variant = 'is-flip';
  } else if (kind === 'flip_wall') {
    badgeLabel = 'CPU ACTION';
    actionText = 'WALL FACE UP';
    variant = 'is-flip';
  } else if (kind === 'battle_declare') {
    badgeLabel = '⚔ ENEMY ATTACK';
    actionText = 'BATTLE DECLARED!';
    variant = 'is-battle';
  } else {
    return;
  }

  // Highlight ring around CPU's acted card
  if (loc && kind !== 'battle_declare') {
    r.engine.spawnRing(loc.cx, loc.cy, 8, Math.max(loc.width, loc.height) * 1.15, elem, 3.2, 0.44);
  }

  const pill = document.createElement('div');
  pill.className = `vfx-cpu-action-pill ${variant}`;
  const emblemSrc = card?.element ? getElementEmblemPath(card.element) : '';
  pill.innerHTML =
    (emblemSrc ? `<img src="${emblemSrc}" alt="" class="vfx-cpu-pill-emblem">` : '') +
    `<span class="vfx-cpu-pill-kicker">${badgeLabel}</span>` +
    `<span class="vfx-cpu-pill-sep">▸</span>` +
    `<span class="vfx-cpu-pill-text">${actionText}</span>`;

  r.trackNode(pill, r.bannerHost);
  activeCpuPill = pill;

  const dur = kind === 'battle_declare' ? 1120 : 960;
  const cleanup = () => {
    if (activeCpuPill === pill) activeCpuPill = null;
    r.removeNode(pill);
  };

  if (pill.animate && !r.prefersReducedMotion()) {
    const anim = pill.animate(
      [
        { transform: 'translate3d(-50%, -18px, 0) scale(0.84)', opacity: 0 },
        { transform: 'translate3d(-50%, 0px, 0) scale(1.04)', opacity: 1, offset: 0.14 },
        { transform: 'translate3d(-50%, 0px, 0) scale(1)', opacity: 1, offset: 0.82 },
        { transform: 'translate3d(-50%, -10px, 0) scale(0.94)', opacity: 0 },
      ],
      { duration: dur, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
    r.schedule(cleanup, dur + 80);
  } else {
    r.schedule(cleanup, dur);
  }
}

// ── Init & Subscriptions ───────────────────────────────────────────────────

export function initMagiaVfx() {
  if (initialized) return;
  initialized = true;

  onUIEvent('magia:cast', handleMagiaCast);
  onUIEvent('cpu:action', handleCpuAction);
  // If a CPU battle starts right after CPU MAGIA, hand off cleanly without leftover dimming
  onUIEvent('battle:clash', () => { cancelActiveMagia(); clearComboLinks(); });
  onUIEvent('vfx:reset', clearAllMagiaVfx);
}
