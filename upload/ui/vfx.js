import { onUIEvent } from './events.js';
import { getElementEmblemPath } from './outgame.js';

/**
 * WebCastleWorld VFX Engine (Phase 3)
 * - HTML5 Canvas 2D 60fps particle & shockwave renderer (#vfx-canvas)
 * - DOM ghost card flight, 3D Face-UP flip, turn cut-in & battle clash orchestrator (#vfx-layer)
 * - Completely decoupled from game logic via ui/events.js
 * - Safe against rapid clicks, renderBoard() DOM rebuilds, and tab backgrounding
 */

const ELEM_PALETTE = {
  fire:  { primary: '#ff3b2f', glow: '#ff8547', core: '#fff2cc', edge: '#ff6b4a' },
  water: { primary: '#2979ff', glow: '#4ce8ff', core: '#e6fcff', edge: '#58c8ff' },
  plant: { primary: '#1db954', glow: '#7dff9b', core: '#ebfff0', edge: '#5ee382' },
  light: { primary: '#ffd700', glow: '#fff5b8', core: '#ffffff', edge: '#ffe875' },
  dark:  { primary: '#9b30ff', glow: '#df70ff', core: '#fae0ff', edge: '#c668ff' },
  gold:  { primary: '#d4af37', glow: '#f5d98e', core: '#fffbe6', edge: '#f5d98e' },
  // Boss battle palette: near-black particles with a dark-violet glow.
  // Used for EVERY battle effect while fighting Metamore Beast, both
  // directions (boss attacking and boss being attacked). The VICTORY
  // burst deliberately keeps its own gold palette (playVictoryBurst).
  bossdark: { primary: '#050508', glow: '#6d28a8', core: '#c9a7ff', edge: '#2e1065' },
};

const CRACK_SVG_MARKUP =
  '<svg class="vfx-crack-svg" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="M50 8 L44 38 L58 64 L36 96 L52 132"/>' +
    '<path d="M44 38 L14 52"/>' +
    '<path d="M58 64 L88 54"/>' +
    '<path d="M58 64 L84 94"/>' +
    '<path d="M36 96 L12 108"/>' +
  '</svg>';

function pal(element) {
  return ELEM_PALETTE[element] || ELEM_PALETTE.gold;
}

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

// ── Canvas 2D Particle Engine ─────────────────────────────────────────────

class ParticleEngine {
  constructor(canvas, boardEl) {
    this.canvas = canvas;
    this.boardEl = boardEl;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.rafId = null;
    this.lastTs = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.maxParticles = 240;

    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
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
      // Drop oldest expendable spark/shard first
      const dropIdx = this.particles.findIndex(item => item.kind === 'spark' || item.kind === 'shard');
      this.particles.splice(dropIdx !== -1 ? dropIdx : 0, 1);
    }
    this.particles.push(p);
    this._startLoop();
  }

  _startLoop() {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (ts) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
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

  spawnFlash(x, y, radius, element = 'gold', life = 0.24) {
    const c = pal(element);
    this._push({
      kind: 'flash',
      x, y,
      radius,
      color: c.glow,
      core: c.core,
      age: 0,
      life,
    });
  }

  spawnRing(x, y, startR, endR, element = 'gold', lineWidth = 4, life = 0.42) {
    const c = pal(element);
    this._push({
      kind: 'ring',
      x, y,
      startR, endR,
      color: c.glow,
      edge: c.core,
      lineWidth,
      age: 0,
      life,
    });
  }

  spawnPillar(x, y, width, height, element = 'gold', life = 0.48) {
    const c = pal(element);
    this._push({
      kind: 'pillar',
      x, y,
      width,
      height,
      color: c.glow,
      core: c.core,
      age: 0,
      life,
    });
  }

  spawnBurst(x, y, element = 'gold', count = 18, speedScale = 1) {
    const c = pal(element);
    const mobile = this.maxParticles < 160;
    const n = mobile ? Math.max(8, Math.round(count * 0.65)) : count;

    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / n + rand(-0.28, 0.28);
      const speed = rand(65, 250) * speedScale;
      const isStar = element === 'light' || (i % 5 === 0);
      let gy = 140;
      if (element === 'fire') gy = -160;      // rising embers
      else if (element === 'water') gy = 260; // splashing droplets
      else if (element === 'plant') gy = 60;  // floating leaves
      else if (element === 'dark') gy = -40;  // eerie wisps
      else if (element === 'bossdark') gy = -40; // black wisps, same drift as dark
      else if (element === 'light') gy = -50; // radiant motes

      this._push({
        kind: isStar ? 'star' : 'spark',
        x: x + rand(-6, 6),
        y: y + rand(-6, 6),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gy,
        drag: element === 'plant' ? 0.92 : 0.94,
        size: isStar ? rand(4.5, 9) : rand(2.2, 5.2),
        color: i % 3 === 0 ? c.core : (i % 2 === 0 ? c.glow : c.primary),
        age: 0,
        life: rand(0.32, 0.68),
        swirl: (element === 'dark' || element === 'bossdark') ? rand(-2.8, 2.8) : 0,
      });
    }
  }

  spawnShatterShards(x, y, w, h, element = 'gold', count = 16) {
    const c = pal(element);
    const mobile = this.maxParticles < 160;
    const n = mobile ? Math.max(9, Math.round(count * 0.6)) : count;
    for (let i = 0; i < n; i++) {
      const ox = rand(-w * 0.42, w * 0.42);
      const oy = rand(-h * 0.42, h * 0.42);
      const angle = Math.atan2(oy, ox) + rand(-0.45, 0.45);
      const speed = rand(90, 270);
      this._push({
        kind: 'shard',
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
        color: i % 3 === 0 ? c.glow : (i % 3 === 1 ? c.primary : '#1e2438'),
        edge: c.core,
        age: 0,
        life: rand(0.42, 0.78),
      });
    }
  }

  spawnHomingOrb({ x0, y0, x1, y1, element = 'gold', duration = 0.5, size = 7, arc = 55, onArrive = null }) {
    const c = pal(element);
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular offset for graceful curve
    const nx = -dy / len;
    const ny = dx / len;
    const bend = rand(-arc, arc);
    const cx = mx + nx * bend;
    const cy = my + ny * bend - Math.abs(arc) * 0.35;

    this._push({
      kind: 'orb',
      x0, y0, cx, cy, x1, y1,
      x: x0, y: y0,
      size,
      color: c.glow,
      core: c.core,
      primary: c.primary,
      age: 0,
      life: duration,
      trailTimer: 0,
      onArrive,
    });
  }

  spawnTurnSweep(side) {
    this._ensureSize();
    if (this.width <= 0) return;
    const yCenter = this.height * 0.5;
    const elem = side === 'player' ? 'gold' : 'dark';
    const c = pal(elem);
    const n = this.maxParticles < 160 ? 16 : 28;
    const dir = side === 'player' ? 1 : -1;
    for (let i = 0; i < n; i++) {
      this._push({
        kind: i % 3 === 0 ? 'star' : 'spark',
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
        swirl: 0,
      });
    }
  }

  // ── Phase 4 MAGIA Particle Primitives ──

  spawnBeam({ x0, y0, x1, y1, element = 'gold', width = 5, life = 0.44 }) {
    const c = pal(element);
    this._push({
      kind: 'beam',
      x0, y0, x1, y1,
      width,
      color: c.glow,
      core: c.core,
      primary: c.primary,
      age: 0,
      life,
    });
  }

  spawnMist(x, y, element = 'dark', count = 16, spread = 42) {
    const c = pal(element);
    const mobile = this.maxParticles < 160;
    const n = mobile ? Math.max(7, Math.round(count * 0.6)) : count;
    for (let i = 0; i < n; i++) {
      const ang = rand(0, Math.PI * 2);
      const dist = rand(4, spread);
      this._push({
        kind: 'mist',
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        vx: Math.cos(ang) * rand(14, 52),
        vy: Math.sin(ang) * rand(14, 52) - rand(10, 32),
        radius: rand(14, 34),
        color: i % 2 === 0 ? c.primary : c.glow,
        age: 0,
        life: rand(0.42, 0.76),
      });
    }
  }

  spawnVortexRibbon({ x0, x1, yCenter, ampY, element = 'fire', count = 14, duration = 0.78, phaseOffset = 0 }) {
    const c = pal(element);
    const mobile = this.maxParticles < 160;
    const n = mobile ? Math.max(6, Math.round(count * 0.6)) : count;
    for (let i = 0; i < n; i++) {
      const delayRatio = (i / n) * 0.28;
      this._push({
        kind: 'vortex',
        x0, x1,
        yCenter: yCenter + rand(-18, 18),
        ampY: ampY * rand(0.7, 1.15),
        freq: rand(3.2, 4.6),
        phase: phaseOffset + (i / n) * Math.PI * 2,
        size: rand(3.5, 7.5),
        color: i % 3 === 0 ? c.core : (i % 2 === 0 ? c.glow : c.primary),
        age: -delayRatio * duration,
        life: duration,
        prevX: x0,
        prevY: yCenter,
        started: false,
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
        if (p.kind === 'orb' && typeof p.onArrive === 'function') {
          arrivedCallbacks.push({ fn: p.onArrive, x: p.x1, y: p.y1 });
        }
        continue;
      }

      const t = p.age / p.life;
      const inv = 1 - t;

      if (p.kind === 'spark' || p.kind === 'star') {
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
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, Math.min(1, inv * 1.15));

        if (p.kind === 'spark') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * inv);
          ctx.lineCap = 'round';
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
      } else if (p.kind === 'shard') {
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
      } else if (p.kind === 'ring') {
        const ease = 1 - Math.pow(1 - t, 3);
        const r = p.startR + (p.endR - p.startR) * ease;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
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
      } else if (p.kind === 'flash') {
        const r = p.radius * (0.45 + 0.75 * t);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, p.core);
        grad.addColorStop(0.35, p.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.pow(inv, 1.4);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'pillar') {
        const w = p.width * (0.35 + 0.65 * inv);
        const h = p.height * (0.55 + 0.65 * t);
        const top = p.y - h * 0.72;
        const grad = ctx.createLinearGradient(p.x - w, 0, p.x + w, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.3, p.color);
        grad.addColorStop(0.5, p.core);
        grad.addColorStop(0.7, p.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');

        const vGrad = ctx.createLinearGradient(0, top, 0, top + h);
        vGrad.addColorStop(0, 'rgba(255,255,255,0)');
        vGrad.addColorStop(0.25, 'rgba(255,255,255,1)');
        vGrad.addColorStop(0.82, 'rgba(255,255,255,1)');
        vGrad.addColorStop(1, 'rgba(255,255,255,0)');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = inv * 0.82;
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - w, top, w * 2, h);
        // Subtle vertical mask approximation via core gleam
        ctx.globalAlpha = inv * 0.55;
        ctx.fillStyle = vGrad;
        ctx.fillRect(p.x - w * 0.24, top + h * 0.1, w * 0.48, h * 0.8);
        ctx.restore();
      } else if (p.kind === 'orb') {
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const u = 1 - ease;
        p.x = u * u * p.x0 + 2 * u * ease * p.cx + ease * ease * p.x1;
        p.y = u * u * p.y0 + 2 * u * ease * p.cy + ease * ease * p.y1;

        p.trailTimer += dt;
        if (p.trailTimer >= 0.022) {
          p.trailTimer = 0;
          alive.push({
            kind: 'spark',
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
            swirl: 0,
          });
        }

        const r = p.size * (0.9 + 0.25 * Math.sin(t * Math.PI));
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
        grad.addColorStop(0, p.core);
        grad.addColorStop(0.35, p.color);
        grad.addColorStop(0.7, p.primary);
        grad.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'beam') {
        const w = Math.max(1, p.width * (0.4 + 0.6 * Math.sin(t * Math.PI)));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        // Outer glow
        ctx.globalAlpha = inv * 0.55;
        ctx.strokeStyle = p.primary;
        ctx.lineWidth = w * 2.8;
        ctx.beginPath();
        ctx.moveTo(p.x0, p.y0);
        ctx.lineTo(p.x1, p.y1);
        ctx.stroke();
        // Mid glow
        ctx.globalAlpha = inv * 0.88;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = w * 1.45;
        ctx.beginPath();
        ctx.moveTo(p.x0, p.y0);
        ctx.lineTo(p.x1, p.y1);
        ctx.stroke();
        // White-hot core
        ctx.globalAlpha = inv;
        ctx.strokeStyle = p.core;
        ctx.lineWidth = Math.max(1.2, w * 0.55);
        ctx.beginPath();
        ctx.moveTo(p.x0, p.y0);
        ctx.lineTo(p.x1, p.y1);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'mist') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const r = p.radius * (0.65 + 0.8 * t);
        const alpha = Math.sin(t * Math.PI) * 0.42;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, p.color);
        grad.addColorStop(0.55, p.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'vortex') {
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
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, Math.min(1, envelope * 1.25 * depth));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, p.size * depth);
        ctx.lineCap = 'round';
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
      try { cb.fn(cb.x, cb.y); } catch (_) { /* ignore */ }
    }
  }
}

// ── Main VFX Controller ───────────────────────────────────────────────────

let initialized = false;
let controller = null;
let sharedRuntime = null;

export function getVfxRuntime() {
  return sharedRuntime;
}

export function initVfxEngine(boardEl) {
  if (initialized) {
    controller?.resize();
    return controller;
  }
  if (!boardEl) return null;
  const canvas = document.getElementById('vfx-canvas');
  const layer = document.getElementById('vfx-layer');
  const bannerHost = document.getElementById('vfx-banner-host');
  if (!canvas || !layer || !bannerHost) return null;

  initialized = true;
  const engine = new ParticleEngine(canvas, boardEl);

  // Track active animations/timers for clean cancellation
  const activeTimers = new Set();
  const activeDomNodes = new Set();
  let activeBattle = null; // { timers:[], rafs:[], nodes:[], restoreFns:[] }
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
      cy: top + rect.height * 0.5,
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
    if (!el) return () => {};
    el.classList.add('vfx-temp-hidden');
    let done = false;
    const restore = () => {
      if (done) return;
      done = true;
      el.classList.remove('vfx-temp-hidden');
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
    el.classList.remove('vfx-land-glow');
    void el.offsetWidth;
    el.classList.add('vfx-land-glow');
    schedule(() => {
      if (el && el.isConnected) el.classList.remove('vfx-land-glow');
    }, 390);
  }

  function triggerBoardShake(heavy = true) {
    if (prefersReducedMotion()) return;
    const cls = heavy ? 'vfx-board-shake' : 'vfx-board-shake-light';
    boardEl.classList.remove('vfx-board-shake', 'vfx-board-shake-light');
    void boardEl.offsetWidth;
    boardEl.classList.add(cls);
    schedule(() => boardEl.classList.remove(cls), heavy ? 280 : 190);
  }

  function createGhost(card, showFace, localRect, extraClass = '') {
    const el = document.createElement('div');
    el.className = `vfx-ghost-card ${extraClass}`.trim();
    el.style.width = `${localRect.width}px`;
    el.style.height = `${localRect.height}px`;
    el.style.transform = `translate3d(${localRect.left}px, ${localRect.top}px, 0)`;

    const elem = showFace && card?.element ? card.element : 'gold';
    const c = pal(elem);
    el.style.setProperty('--vfx-glow', c.glow);
    el.style.setProperty('--vfx-edge', c.edge);

    if (showFace && card?.element) {
      el.style.outline = `2.5px solid ${c.primary}`;
      el.style.outlineOffset = '-1px';
    }

    const img = document.createElement('img');
    img.src = showFace && card?.image ? card.image : 'cards/back.png';
    img.alt = '';
    img.draggable = false;
    el.appendChild(img);
    return el;
  }

  function spawnFloatTag(x, y, text, variant = '') {
    const tag = document.createElement('div');
    tag.className = `vfx-float-tag ${variant}`.trim();
    tag.textContent = text;
    tag.style.left = `${x}px`;
    tag.style.top = `${y}px`;
    trackNode(tag);

    if (tag.animate) {
      const anim = tag.animate(
        [
          { transform: 'translate(-50%, -20%) scale(0.75)', opacity: 0 },
          { transform: 'translate(-50%, -75%) scale(1.06)', opacity: 1, offset: 0.22 },
          { transform: 'translate(-50%, -115%) scale(1)',   opacity: 1, offset: 0.72 },
          { transform: 'translate(-50%, -165%) scale(0.92)', opacity: 0 },
        ],
        { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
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
    delay = 0,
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
              opacity: 0.92,
            },
            {
              transform: `translate3d(${to.left + mx}px, ${to.top + my}px, 0) scale(${scalePeak}) rotate(${rotateMid}deg)`,
              opacity: 1,
              offset: 0.52,
            },
            {
              transform: `translate3d(${to.left}px, ${to.top}px, 0) scale(1) rotate(0deg)`,
              opacity: 1,
            },
          ],
          { duration, easing: 'cubic-bezier(0.22, 0.9, 0.28, 1)', fill: 'forwards' }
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

  // ── 1. Draw VFX ────────────────────────────────────────────────────────

  function handleDraw({ side, cards, fromRect, toRects, targetEls, reshuffled }) {
    const from = toLocal(fromRect);
    if (reshuffled && from) {
      engine.spawnRing(from.cx, from.cy, 8, Math.max(from.width, 42) * 1.4, 'gold', 3, 0.45);
      engine.spawnBurst(from.cx, from.cy, 'gold', 14, 0.8);
      spawnFloatTag(from.cx, from.cy - 18, 'RESHUFFLE', side === 'cpu' ? 'tag-cpu' : '');
    }

    if (!cards || !cards.length) return;
    const isPlayer = side === 'player';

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
          const elem = isPlayer ? (card?.element || 'gold') : 'dark';
          engine.spawnRing(to.cx, to.cy, 6, Math.max(to.width, 38) * 0.9, elem, 2.4, 0.3);
          engine.spawnBurst(to.cx, to.cy, elem, 10, 0.6);
        },
      });
    });
  }

  // ── 2. 3-1 Face UP Flip VFX ────────────────────────────────────────────

  function handleFlip({ side, card, rect, targetEl }) {
    const loc = toLocal(rect);
    if (!loc || !card) return;

    const elem = card.element || 'gold';
    const c = pal(elem);
    const restoreHidden = targetEl ? hideTemp(targetEl, 460) : null;

    const scene = document.createElement('div');
    scene.className = 'vfx-flip-scene';
    scene.style.width = `${loc.width}px`;
    scene.style.height = `${loc.height}px`;
    scene.style.transform = `translate3d(${loc.left}px, ${loc.top}px, 0)`;

    const inner = document.createElement('div');
    inner.className = 'vfx-flip-inner';

    const backFace = document.createElement('div');
    backFace.className = 'vfx-flip-face vfx-flip-back';
    const backImg = document.createElement('img');
    backImg.src = 'cards/back.png';
    backImg.alt = '';
    backFace.appendChild(backImg);

    const frontFace = document.createElement('div');
    frontFace.className = 'vfx-flip-face vfx-flip-front';
    frontFace.style.setProperty('--vfx-glow', c.glow);
    frontFace.style.setProperty('--vfx-edge', c.edge);
    frontFace.style.outline = `2.5px solid ${c.primary}`;
    frontFace.style.outlineOffset = '-1px';
    const frontImg = document.createElement('img');
    frontImg.src = card.image;
    frontImg.alt = '';
    frontFace.appendChild(frontImg);

    inner.append(backFace, frontFace);
    scene.appendChild(inner);
    trackNode(scene);

    // Mid-flip elemental pillar + burst right as the face reveals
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
          { transform: 'rotateY(0deg) scale(1)' },
          { transform: 'rotateY(90deg) scale(1.18) translateY(-6px)', offset: 0.45 },
          { transform: 'rotateY(180deg) scale(1.06) translateY(-2px)', offset: 0.82 },
          { transform: 'rotateY(180deg) scale(1) translateY(0)' },
        ],
        { duration: 380, easing: 'cubic-bezier(0.25, 0.85, 0.32, 1)', fill: 'forwards' }
      );
      anim.onfinish = finish;
      anim.oncancel = finish;
      schedule(finish, 440);
    } else {
      finish();
    }
  }

  // ── 3. 3-2 Swap / Fill / Reorder VFX ───────────────────────────────────

  function handleSwap({ fromRect, toRect, cardA, cardB, showFaceA, showFaceB, targetElA, targetElB, kind = 'swap' }) {
    const dur = kind === 'reorder' ? 210 : 300;
    const arc = kind === 'reorder' ? 24 : 44;

    // cardA moved from fromRect -> toRect
    if (cardA && fromRect && toRect) {
      flyCard({
        card: cardA,
        showFace: !!showFaceA,
        fromRect,
        toRect,
        duration: dur,
        arcX: kind === 'swap' ? -30 : 0,
        arcY: -arc,
        scalePeak: kind === 'reorder' ? 1.07 : 1.15,
        rotateMid: kind === 'swap' ? -7 : 0,
        targetEl: targetElA,
        onLand: (to) => {
          if (!to) return;
          const elem = showFaceA && cardA.element ? cardA.element : 'gold';
          engine.spawnRing(to.cx, to.cy, 6, to.width * 0.9, elem, 2.6, 0.3);
          engine.spawnBurst(to.cx, to.cy, elem, kind === 'reorder' ? 7 : 13, 0.65);
        },
      });
    }

    // cardB moved from toRect -> fromRect (true 2-card swap)
    if (cardB && fromRect && toRect) {
      flyCard({
        card: cardB,
        showFace: !!showFaceB,
        fromRect: toRect,
        toRect: fromRect,
        duration: dur,
        arcX: kind === 'swap' ? 30 : 0,
        arcY: arc * 0.7,
        scalePeak: kind === 'reorder' ? 1.05 : 1.12,
        rotateMid: kind === 'swap' ? 7 : 0,
        targetEl: targetElB,
        onLand: (to) => {
          if (!to) return;
          const elem = showFaceB && cardB.element ? cardB.element : 'gold';
          engine.spawnBurst(to.cx, to.cy, elem, kind === 'reorder' ? 6 : 11, 0.58);
        },
      });

      // Crossing spark at midpoint
      const f = toLocal(fromRect);
      const t = toLocal(toRect);
      if (f && t && kind === 'swap') {
        schedule(() => {
          const mx = (f.cx + t.cx) * 0.5;
          const my = (f.cy + t.cy) * 0.5;
          engine.spawnFlash(mx, my, 36, 'gold', 0.18);
          engine.spawnBurst(mx, my, 'gold', 10, 0.6);
        }, Math.round(dur * 0.45));
      }
    }
  }

  // ── 4. 3-3 Place & Destroy VFX ─────────────────────────────────────────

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
        const elem = faceUp && card?.element ? card.element : 'gold';
        triggerBoardShake(false);
        engine.spawnFlash(to.cx, to.cy, Math.max(to.width, to.height) * 0.9, elem, 0.22);
        engine.spawnRing(to.cx, to.cy, 8, Math.max(to.width, to.height) * 1.15, elem, 3.8, 0.38);
        engine.spawnBurst(to.cx, to.cy, elem, 18, 0.88);
      },
    });
  }

  function playShatterEffect({ rect, discardRect, element = 'gold', showTag = false }) {
    const loc = toLocal(rect);
    if (!loc) return;
    const disc = toLocal(discardRect);

    engine.spawnFlash(loc.cx, loc.cy, Math.max(loc.width, loc.height) * 1.05, element, 0.26);
    engine.spawnRing(loc.cx, loc.cy, 6, Math.max(loc.width, loc.height) * 1.15, element, 3.6, 0.38);
    engine.spawnShatterShards(loc.cx, loc.cy, loc.width, loc.height, element, 18);
    engine.spawnBurst(loc.cx, loc.cy, element, 16, 0.85);

    if (showTag) {
      spawnFloatTag(loc.cx, loc.cy - loc.height * 0.35, 'SHATTERED', 'tag-destroy');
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
            },
          });
        }, i * 32);
      }
    }
  }

  function handleDestroy({ card, rect, discardRect }) {
    playShatterEffect({
      rect,
      discardRect,
      element: card?.element || 'gold',
      showTag: false,
    });
  }

  // ── 5. CASTLE Release VFX ──────────────────────────────────────────────

  function handleCastleRelease({ side, cards, count, castleRect, handRects, targetEls, remaining }) {
    const from = toLocal(castleRect);
    if (!from) return;

    const n = count || cards?.length || 1;
    const isPlayer = side === 'player';
    const orbElem = isPlayer ? 'gold' : 'dark';

    // Castle release burst + floating callout
    engine.spawnFlash(from.cx, from.cy, 64, orbElem, 0.3);
    engine.spawnRing(from.cx, from.cy, 10, 88, orbElem, 3.5, 0.46);
    engine.spawnBurst(from.cx, from.cy, orbElem, 20, 0.9);

    const label = remaining === 0 ? 'CASTLE CLEARED!' : `CASTLE -${n}`;
    spawnFloatTag(from.cx, from.cy - 18, label, isPlayer ? '' : 'tag-cpu');

    // Final victory castle burst
    if (remaining === 0) {
      engine.spawnRing(from.cx, from.cy, 16, 150, 'light', 5, 0.62);
      engine.spawnBurst(from.cx, from.cy, 'light', 34, 1.25);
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
          element: isPlayer ? (cards?.[i]?.element || 'light') : 'dark',
          duration: 0.46,
          size: 7.5,
          arc: 68,
          onArrive: (ax, ay) => {
            if (restore) restore();
            if (targetEl) pulseLandGlow(targetEl);
            const landElem = isPlayer ? (cards?.[i]?.element || 'gold') : 'dark';
            engine.spawnFlash(ax, ay, 42, landElem, 0.24);
            engine.spawnRing(ax, ay, 6, 48, landElem, 2.8, 0.36);
            engine.spawnBurst(ax, ay, landElem, 15, 0.72);
          },
        });
      }, i * 110);
    }
  }

  // ── 6. Turn Start Cut-In Banner ────────────────────────────────────────

  function handleTurnStart({ side }) {
    if (activeTurnBanner) {
      removeNode(activeTurnBanner);
      activeTurnBanner = null;
    }

    const isPlayer = side === 'player';
    const banner = document.createElement('div');
    banner.className = `vfx-turn-banner ${isPlayer ? 'turn-player' : 'turn-cpu'}`;
    banner.innerHTML =
      `<div class="vfx-turn-eyebrow">${isPlayer ? '✦ COMMAND PHASE ✦' : '✦ OPPONENT PHASE ✦'}</div>` +
      `<div class="vfx-turn-title">${isPlayer ? 'YOUR TURN' : 'ENEMY TURN'}</div>`;

    trackNode(banner, bannerHost);
    activeTurnBanner = banner;
    engine.spawnTurnSweep(side);

    const cleanup = () => {
      if (activeTurnBanner === banner) activeTurnBanner = null;
      removeNode(banner);
    };

    if (banner.animate && !prefersReducedMotion()) {
      const startX = isPlayer ? '-26%' : '26%';
      const endX = isPlayer ? '18%' : '-18%';
      const anim = banner.animate(
        [
          { transform: `translate3d(${startX}, -50%, 0) scaleY(0.4)`, opacity: 0 },
          { transform: 'translate3d(0%, -50%, 0) scaleY(1)', opacity: 1, offset: 0.18 },
          { transform: 'translate3d(0%, -50%, 0) scaleY(1)', opacity: 1, offset: 0.76 },
          { transform: `translate3d(${endX}, -50%, 0) scaleY(0.85)`, opacity: 0 },
        ],
        { duration: 840, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
      anim.onfinish = cleanup;
      anim.oncancel = cleanup;
      schedule(cleanup, 900);
    } else {
      schedule(cleanup, 650);
    }
  }

  // ── 7. Battle Clash Sequence ───────────────────────────────────────────

  function cancelBattleClash() {
    if (!activeBattle) return;
    const b = activeBattle;
    activeBattle = null;
    b.timers.forEach(id => { clearTimeout(id); activeTimers.delete(id); });
    b.rafs.forEach(id => cancelAnimationFrame(id));
    b.nodes.forEach(node => removeNode(node));
    b.restoreFns.forEach(fn => { try { fn(); } catch (_) { /* ignore */ } });
  }

  function handleBattleClash(payload) {
    cancelBattleClash();

    const pLoc = toLocal(payload.playerRect);
    const cLoc = toLocal(payload.cpuRect);
    const br = boardMetrics();
    if (!pLoc || !cLoc || !br) {
      // Fallback: still fire castle release if layout wasn't measurable
      if (payload.releaseInfo) handleCastleRelease(payload.releaseInfo);
      return;
    }

    const isCpu = payload.initiator === 'cpu';
    const b = { timers: [], rafs: [], nodes: [], restoreFns: [] };
    activeBattle = b;

    const pCard = payload.playerCard;
    const cCard = payload.cpuCard;
    const pElem = pCard?.element || 'gold';
    const cElem = cCard?.element || 'gold';
    const pMax = payload.playerMax || 100;
    const cMax = payload.cpuMax || 100;
    const pAdv = pMax > cMax;
    const cAdv = cMax > pMax;
    const bothAdv = pMax === 200 && cMax === 200;

    // Boss battle: every clash effect is black/dark-violet, both
    // directions (boss attacking and boss being attacked). The board
    // carries the 'boss-mode' class (set by renderBoard), so the VFX
    // layer can read it without touching game logic. Affinity banner
    // text/emblems and roll boxes stay as-is (readable info); only the
    // flashes, rings, pillars, bursts and shatter particles switch to
    // the bossdark palette. The VICTORY burst (playVictoryBurst) is
    // separate and keeps its gold.
    const bossBattle = boardEl.classList.contains('boss-mode');
    const pFx = bossBattle ? 'bossdark' : pElem;
    const cFx = bossBattle ? 'bossdark' : cElem;
    const flashFx = bossBattle ? 'bossdark' : 'light';
    const goldFx = bossBattle ? 'bossdark' : 'gold';
    const darkFx = bossBattle ? 'bossdark' : 'dark';
    const waterFx = bossBattle ? 'bossdark' : 'water';

    // Timing profile (fits comfortably inside 2000ms player auto-advance & 1500ms CPU turn)
    const tChargeEnd = isCpu ? 170 : 195;
    const tImpact    = isCpu ? 300 : 335;
    const tReturnEnd = isCpu ? 420 : 460;
    const tRollStart = isCpu ? 330 : 365;
    const tRollLock  = isCpu ? 690 : 760;
    const tShatter   = tRollLock + 95;
    const tRelease   = tRollLock + 70;
    const tCleanup   = isCpu ? 990 : 1120;

    // Temporarily hide real DOM battle zone contents during clash animation
    const pZone = document.getElementById('player-battle');
    const cZone = document.getElementById('cpu-battle');
    if (pZone) hideTemp(pZone, tCleanup + 140, b.restoreFns);
    if (cZone) hideTemp(cZone, tCleanup + 140, b.restoreFns);

    // 1. Create clash ghost cards (face-up, because resolveBattle reveals both)
    const pGhost = createGhost(pCard, true, pLoc, `vfx-ghost-clash ${pAdv || bothAdv ? 'vfx-ghost-adv' : ''}`);
    const cGhost = createGhost(cCard, true, cLoc, `vfx-ghost-clash ${cAdv || bothAdv ? 'vfx-ghost-adv' : ''}`);
    trackNode(pGhost, layer, b.nodes);
    trackNode(cGhost, layer, b.nodes);

    // 2. Affinity Callout Banner
    const affBanner = document.createElement('div');
    affBanner.className = 'vfx-affinity-banner';
    const pTag = pAdv ? 'ADVANTAGE' : (bothAdv ? 'DIVINE' : (cAdv ? 'WEAK' : 'EVEN'));
    const cTag = cAdv ? 'ADVANTAGE' : (bothAdv ? 'DIVINE' : (pAdv ? 'WEAK' : 'EVEN'));
    affBanner.innerHTML =
      `<span class="vfx-aff-side ${pAdv || bothAdv ? 'is-adv' : ''}">` +
        `<img src="${getElementEmblemPath(pElem)}" alt="">` +
        `<span class="vfx-aff-tag">${pTag}</span>` +
        `<span class="vfx-aff-mult">×${pMax}</span>` +
      '</span>' +
      '<span class="vfx-aff-vs">VS</span>' +
      `<span class="vfx-aff-side ${cAdv || bothAdv ? 'is-adv' : ''}">` +
        `<span class="vfx-aff-mult">×${cMax}</span>` +
        `<span class="vfx-aff-tag">${cTag}</span>` +
        `<img src="${getElementEmblemPath(cElem)}" alt="">` +
      '</span>';
    trackNode(affBanner, bannerHost, b.nodes);

    if (affBanner.animate && !prefersReducedMotion()) {
      affBanner.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.72)', opacity: 0 },
          { transform: 'translate(-50%, -50%) scale(1.04)', opacity: 1, offset: 0.16 },
          { transform: 'translate(-50%, -50%) scale(1)',    opacity: 1, offset: 0.78 },
          { transform: 'translate(-50%, -50%) scale(0.92)', opacity: 0 },
        ],
        { duration: tRollLock - 40, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
    }

    // Advantage aura burst on charge start
    if (pAdv || bothAdv) {
      engine.spawnRing(pLoc.cx, pLoc.cy, 8, Math.max(pLoc.width, pLoc.height) * 1.05, pFx, 3.6, 0.36);
      engine.spawnBurst(pLoc.cx, pLoc.cy, pFx, 14, 0.72);
    }
    if (cAdv || bothAdv) {
      engine.spawnRing(cLoc.cx, cLoc.cy, 8, Math.max(cLoc.width, cLoc.height) * 1.05, cFx, 3.6, 0.36);
      engine.spawnBurst(cLoc.cx, cLoc.cy, cFx, 14, 0.72);
    }

    // 3. Charge → Lunge → Clash → Recoil animation for both ghosts
    const clashX = (pLoc.cx + cLoc.cx) * 0.5;
    const clashY = (pLoc.cy + cLoc.cy) * 0.5;
    const pClashLeft = clashX - pLoc.width * 0.5;
    const pClashTop  = clashY - pLoc.height * 0.22;
    const cClashLeft = clashX - cLoc.width * 0.5;
    const cClashTop  = clashY - cLoc.height * 0.78;

    const tChargeRatio = tChargeEnd / tReturnEnd;
    const tImpactRatio = tImpact / tReturnEnd;

    if (!prefersReducedMotion() && pGhost.animate && cGhost.animate) {
      pGhost.animate(
        [
          { transform: `translate3d(${pLoc.left}px, ${pLoc.top}px, 0) scale(1) rotate(0deg)` },
          { transform: `translate3d(${pLoc.left}px, ${pLoc.top + 14}px, 0) scale(1.06) rotate(-4deg)`, offset: tChargeRatio },
          { transform: `translate3d(${pClashLeft}px, ${pClashTop}px, 0) scale(1.2) rotate(3deg)`, offset: tImpactRatio },
          { transform: `translate3d(${pLoc.left}px, ${pLoc.top}px, 0) scale(1) rotate(0deg)` },
        ],
        { duration: tReturnEnd, easing: 'cubic-bezier(0.22, 0.9, 0.25, 1)', fill: 'forwards' }
      );

      cGhost.animate(
        [
          { transform: `translate3d(${cLoc.left}px, ${cLoc.top}px, 0) scale(1) rotate(0deg)` },
          { transform: `translate3d(${cLoc.left}px, ${cLoc.top - 14}px, 0) scale(1.06) rotate(4deg)`, offset: tChargeRatio },
          { transform: `translate3d(${cClashLeft}px, ${cClashTop}px, 0) scale(1.2) rotate(-3deg)`, offset: tImpactRatio },
          { transform: `translate3d(${cLoc.left}px, ${cLoc.top}px, 0) scale(1) rotate(0deg)` },
        ],
        { duration: tReturnEnd, easing: 'cubic-bezier(0.22, 0.9, 0.25, 1)', fill: 'forwards' }
      );
    }

    // 4. CLASH IMPACT burst at center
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

    // 5. Slot-machine Battle Roll Count-Up (360ms → 760ms)
    const makeRollBox = (loc, maxVal) => {
      const box = document.createElement('div');
      box.className = 'vfx-roll-box is-rolling';
      box.style.left = `${loc.left}px`;
      box.style.top = `${loc.top}px`;
      box.style.width = `${loc.width}px`;
      box.style.height = `${loc.height}px`;
      const numEl = document.createElement('div');
      numEl.className = 'vfx-roll-num';
      numEl.textContent = '0';
      const capEl = document.createElement('div');
      capEl.className = 'vfx-roll-cap';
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
          // Fast spin at first (24ms), decelerating near lock (75ms) for tension
          const stepMs = 24 + progress * progress * 55;
          if (ts - lastSwap >= stepMs) {
            lastSwap = ts;
            pRollUI.numEl.textContent = String(Math.floor(Math.random() * pMax) + 1);
            cRollUI.numEl.textContent = String(Math.floor(Math.random() * cMax) + 1);
          }
          const rid = requestAnimationFrame(rollTick);
          b.rafs.push(rid);
        } else {
          // 6. RESULT LOCK! Exact game-logic values
          pRollUI.box.classList.remove('is-rolling');
          cRollUI.box.classList.remove('is-rolling');
          pRollUI.numEl.textContent = String(payload.playerRoll);
          cRollUI.numEl.textContent = String(payload.cpuRoll);
          pRollUI.capEl.textContent = '';
          cRollUI.capEl.textContent = '';

          const outcome = payload.outcome;
          if (outcome === 'player') {
            pRollUI.box.classList.add('is-winner');
            cRollUI.box.classList.add('is-loser');
            engine.spawnFlash(pLoc.cx, pLoc.cy, Math.max(pLoc.width, pLoc.height) * 1.1, flashFx, 0.32);
            engine.spawnPillar(pLoc.cx, pLoc.cy, pLoc.width * 0.65, pLoc.height * 2.2, goldFx, 0.52);
            engine.spawnRing(pLoc.cx, pLoc.cy, 8, pLoc.width * 1.35, goldFx, 4, 0.44);
            engine.spawnBurst(pLoc.cx, pLoc.cy, flashFx, 22, 1.0);
            cGhost.insertAdjacentHTML('beforeend', CRACK_SVG_MARKUP);
          } else if (outcome === 'cpu') {
            cRollUI.box.classList.add('is-winner');
            pRollUI.box.classList.add('is-loser');
            engine.spawnFlash(cLoc.cx, cLoc.cy, Math.max(cLoc.width, cLoc.height) * 1.1, darkFx, 0.32);
            engine.spawnPillar(cLoc.cx, cLoc.cy, cLoc.width * 0.65, cLoc.height * 2.2, darkFx, 0.52);
            engine.spawnRing(cLoc.cx, cLoc.cy, 8, cLoc.width * 1.35, darkFx, 4, 0.44);
            engine.spawnBurst(cLoc.cx, cLoc.cy, darkFx, 22, 1.0);
            pGhost.insertAdjacentHTML('beforeend', CRACK_SVG_MARKUP);
          } else {
            pRollUI.box.classList.add('is-draw');
            cRollUI.box.classList.add('is-draw');
            engine.spawnRing(clashX, clashY, 12, Math.min(br.width, br.height) * 0.32, waterFx, 4.5, 0.48);
            engine.spawnRing(clashX, clashY, 24, Math.min(br.width, br.height) * 0.24, flashFx, 3, 0.38);
            engine.spawnBurst(clashX, clashY, waterFx, 20, 0.95);
            pGhost.insertAdjacentHTML('beforeend', CRACK_SVG_MARKUP);
            cGhost.insertAdjacentHTML('beforeend', CRACK_SVG_MARKUP);
          }
        }
      };

      const rid = requestAnimationFrame(rollTick);
      b.rafs.push(rid);
    }, tRollStart, b.timers);

    // 7. Shatter loser card(s) & absorb soul orbs to discard
    schedule(() => {
      if (activeBattle !== b) return;
      const outcome = payload.outcome;
      if (outcome === 'player' || outcome === 'draw') {
        removeNode(cGhost);
        playShatterEffect({
          rect: payload.cpuRect,
          discardRect: payload.cpuDiscardRect,
          element: cFx,
          showTag: false,
        });
      }
      if (outcome === 'cpu' || outcome === 'draw') {
        removeNode(pGhost);
        playShatterEffect({
          rect: payload.playerRect,
          discardRect: payload.playerDiscardRect,
          element: pFx,
          showTag: false,
        });
      }
    }, tShatter, b.timers);

    // 8. Trigger winner's Castle Release orb flight right after result lock
    if (payload.releaseInfo) {
      schedule(() => {
        if (activeBattle !== b) return;
        handleCastleRelease(payload.releaseInfo);
      }, tRelease, b.timers);
    }

    // 9. Clean handoff back to real DOM battle-roll state
    schedule(() => {
      if (activeBattle !== b) return;
      cancelBattleClash();
    }, tCleanup, b.timers);
  }

  // ── Full Reset ─────────────────────────────────────────────────────────

  function clearAll() {
    cancelBattleClash();
    activeTimers.forEach(id => clearTimeout(id));
    activeTimers.clear();
    activeDomNodes.forEach(node => {
      if (node && node.parentNode) node.parentNode.removeChild(node);
    });
    activeDomNodes.clear();
    activeTurnBanner = null;
    boardEl.querySelectorAll('.vfx-temp-hidden').forEach(el => el.classList.remove('vfx-temp-hidden'));
    boardEl.classList.remove('vfx-board-shake', 'vfx-board-shake-light');
    engine.clear();
  }

  // ── Subscribe to UI Event Bus ──────────────────────────────────────────

  onUIEvent('turn:start',     handleTurnStart);
  onUIEvent('card:draw',      handleDraw);
  onUIEvent('card:flip',      handleFlip);
  onUIEvent('card:swap',      handleSwap);
  onUIEvent('card:place',     handlePlace);
  onUIEvent('card:destroy',   handleDestroy);
  onUIEvent('castle:release', handleCastleRelease);
  onUIEvent('battle:clash',   handleBattleClash);
  onUIEvent('battle:clear',   cancelBattleClash);
  onUIEvent('vfx:reset',      clearAll);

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
    playShatterEffect,
  };

  controller = {
    clearAll,
    cancelBattleClash,
    resize: () => engine.resize(),
    getActiveParticleCount: () => engine.particles.length,
    runtime: sharedRuntime,
  };

  return controller;
}

// ── Victory Burst ──────────────────────────────────────────────────────────
// Fired once when the player wins (game over first appears). Visual only:
// gold flash + big VICTORY banner + canvas gold burst + light board shake.
// Never blocks input or the result-screen transition; nodes self-remove.
// Respects prefers-reduced-motion (gentle banner fade only).
export function playVictoryBurst() {
  const r = sharedRuntime;
  if (!r) return;
  const br = r.boardMetrics();
  if (!br) return;
  const cx = br.width * 0.5;
  const cy = br.height * 0.5;
  const reduced = r.prefersReducedMotion();

  const flash = document.createElement('div');
  flash.className = 'vfx-victory-flash';
  r.trackNode(flash, r.bannerHost);

  const banner = document.createElement('div');
  banner.className = 'vfx-victory-banner';
  banner.innerHTML =
    '<div class="vfx-victory-kicker">✦ CASTLE CLEARED ✦</div>' +
    '<div class="vfx-victory-title">VICTORY</div>' +
    '<div class="vfx-victory-sub">城をすべて解放！</div>';
  r.trackNode(banner, r.bannerHost);

  if (!reduced) {
    if (flash.animate) {
      flash.animate(
        [
          { opacity: 0 },
          { opacity: 0.85, offset: 0.12 },
          { opacity: 0.25, offset: 0.38 },
          { opacity: 0.6, offset: 0.55 },
          { opacity: 0 },
        ],
        { duration: 900, easing: 'ease-out', fill: 'forwards' }
      );
    }
    if (banner.animate) {
      // Banner stays 3s (was 1.5s): the win moment should be unmissable.
      // At 1.5s it vanished before the eye (and screenshots) caught it.
      banner.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.55)', opacity: 0 },
          { transform: 'translate(-50%, -50%) scale(1.16)', opacity: 1, offset: 0.18 },
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.3 },
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.72 },
          { transform: 'translate(-50%, -50%) scale(1.05)', opacity: 0 },
        ],
        { duration: 3000, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
    }
    r.engine.spawnFlash(cx, cy, Math.min(br.width, br.height) * 0.4, 'gold', 0.4);
    r.engine.spawnRing(cx, cy, 16, Math.max(br.width, br.height) * 0.6, 'gold', 6, 0.6);
    r.engine.spawnRing(cx, cy, 24, Math.max(br.width, br.height) * 0.45, 'light', 4.5, 0.5);
    r.engine.spawnBurst(cx, cy, 'gold', 56, 1.35);
    r.engine.spawnBurst(cx, cy, 'light', 28, 1.1);
    for (let i = 0; i < 6; i++) {
      r.schedule(() => {
        r.engine.spawnBurst(r.rand(br.width * 0.1, br.width * 0.9), r.rand(br.height * 0.12, br.height * 0.5), 'gold', 10, 0.9);
      }, 120 + i * 90);
    }
    r.triggerBoardShake(false);
  } else if (banner.animate) {
    banner.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }],
      { duration: 1200, easing: 'ease-out', fill: 'forwards' }
    );
  }

  r.schedule(() => { r.removeNode(flash); r.removeNode(banner); }, 3200);
}
