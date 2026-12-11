/**
 * WebCastleWorld — Sound Engine (Phase 5)
 * ------------------------------------------------------------
 * - 100% file:// protocol compatible (HTMLAudioElement pool only; zero fetch/XHR).
 * - Multi-voice SE pool with per-sound gain, cooldown, and subtle pitch variety.
 * - Scene-aware BGM manager with seamless single-track volume transitions,
 *   two-channel crossfade support, Autoplay unlock on first gesture,
 *   Victory/Defeat ducking, and tab-visibility pause/resume.
 * - Safe fallback: missing or unplayable audio files fail silently without
 *   throwing errors or disrupting gameplay/VFX.
 */

import { onUIEvent } from './events.js';

const STORAGE_KEY = 'wcw_audio_settings_v1';

const DEFAULT_BGM_SRC = 'audio/Haunted Castle Waltz.mp3';

/**
 * Scene BGM manifest.
 * Uses user-provided "Haunted Castle Waltz.mp3" seamlessly across scenes,
 * adjusting atmospheric gain per screen and ducking for result fanfares.
 */
const BGM_SCENES = {
  title:   { src: DEFAULT_BGM_SRC, loop: true, gain: 0.72 },
  deck:    { src: DEFAULT_BGM_SRC, loop: true, gain: 0.72 },
  battle:  { src: DEFAULT_BGM_SRC, loop: true, gain: 0.92 },
  win:     { src: DEFAULT_BGM_SRC, loop: true, gain: 0.68, duckTo: 0.30, duckMs: 1700, jingle: 'result_win' },
  lose:    { src: DEFAULT_BGM_SRC, loop: true, gain: 0.56, duckTo: 0.24, duckMs: 2400, jingle: 'result_lose' },
  reward:  { src: DEFAULT_BGM_SRC, loop: true, gain: 0.74 },
  history: { src: DEFAULT_BGM_SRC, loop: true, gain: 0.68 },
};

/**
 * SE manifest (Springin' Sound Stock — stored in upload/audio/se/).
 */
const SE_MANIFEST = {
  ui_hover:       { src: 'audio/se/ui_hover.mp3',       gain: 0.22, pool: 3, cooldownMs: 80 },
  ui_click:       { src: 'audio/se/ui_click.mp3',       gain: 0.50, pool: 4, cooldownMs: 45 },
  ui_cancel:      { src: 'audio/se/ui_cancel.mp3',      gain: 0.54, pool: 3, cooldownMs: 50 },
  card_draw:      { src: 'audio/se/card_draw.mp3',      gain: 0.68, pool: 5, cooldownMs: 55, pitchJitter: 0.04 },
  card_flip:      { src: 'audio/se/card_flip.mp3',      gain: 0.72, pool: 4, cooldownMs: 50 },
  card_place:     { src: 'audio/se/card_place.mp3',     gain: 0.78, pool: 4, cooldownMs: 50 },
  card_swap:      { src: 'audio/se/card_swap.mp3',      gain: 0.62, pool: 4, cooldownMs: 55 },
  card_shuffle:   { src: 'audio/se/card_shuffle.mp3',   gain: 0.64, pool: 2, cooldownMs: 200 },
  card_destroy:   { src: 'audio/se/card_destroy.mp3',   gain: 0.74, pool: 4, cooldownMs: 65 },
  castle_release: { src: 'audio/se/castle_release.mp3', gain: 0.76, pool: 4, cooldownMs: 90 },
  turn_player:    { src: 'audio/se/turn_player.mp3',    gain: 0.64, pool: 2, cooldownMs: 240 },
  turn_cpu:       { src: 'audio/se/turn_cpu.mp3',       gain: 0.52, pool: 2, cooldownMs: 240 },
  battle_start:   { src: 'audio/se/battle_start.mp3',   gain: 0.78, pool: 2, cooldownMs: 120 },
  battle_roll:    { src: 'audio/se/battle_roll.mp3',    gain: 0.60, pool: 2, cooldownMs: 120 },
  battle_win:     { src: 'audio/se/battle_win.mp3',     gain: 0.84, pool: 2, cooldownMs: 120 },
  battle_lose:    { src: 'audio/se/battle_lose.mp3',    gain: 0.80, pool: 2, cooldownMs: 120 },
  battle_draw:    { src: 'audio/se/battle_draw.mp3',    gain: 0.76, pool: 2, cooldownMs: 120 },
  magia_ready:    { src: 'audio/se/magia_ready.mp3',    gain: 0.68, pool: 2, cooldownMs: 180 },
  magia_cast:     { src: 'audio/se/magia_cast.mp3',     gain: 0.86, pool: 2, cooldownMs: 180 },
  magia_bigbang:  { src: 'audio/se/magia_bigbang.mp3',  gain: 0.94, pool: 2, cooldownMs: 260 },
  result_win:     { src: 'audio/se/result_win.mp3',     gain: 0.78, pool: 2, cooldownMs: 300 },
  result_lose:    { src: 'audio/se/result_lose.mp3',    gain: 0.78, pool: 2, cooldownMs: 300 },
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
      bgmVolume: parsed.bgmVolume !== undefined ? clamp01(parsed.bgmVolume) : defaults.bgmVolume,
      seVolume:  parsed.seVolume  !== undefined ? clamp01(parsed.seVolume)  : defaults.seVolume,
      muted:     Boolean(parsed.muted),
    };
  } catch (_) {
    return defaults;
  }
}

function saveSettings(state) {
  try {
    window.localStorage?.setItem(STORAGE_KEY, JSON.stringify({
      bgmVolume: state.bgmVolume,
      seVolume:  state.seVolume,
      muted:     state.muted,
    }));
  } catch (_) {
    // Ignore storage errors (e.g., restricted file:// origins or private mode)
  }
}

// ── Engine internal state ────────────────────────────────────────────────

const settings = loadSettings();
const brokenSrcs = new Set();
const sePools = new Map();       // key -> { voices: HTMLAudioElement[], cursor: number }
const seLastPlayed = new Map();  // key -> timestamp ms
const scheduledTimers = new Set();
const battleTimers = new Set();

let initialized = false;
let unlocked = false;
let currentScene = 'title';
let currentSceneGain = BGM_SCENES.title.gain;
let duckMultiplier = 1.0;
let duckTimer = null;

// Two BGM channels for clean crossfade if tracks differ
let activeBgm = null;      // { audio, src, gainScale }
let bgmFadeRaf = null;
let lastHoverEl = null;

const stateListeners = new Set();

function notifyAudioUI() {
  const snapshot = getAudioState();
  for (const fn of stateListeners) {
    try { fn(snapshot); } catch (_) { /* ignore */ }
  }
}

function scheduleSound(fn, delayMs, isBattle = false) {
  const tid = setTimeout(() => {
    scheduledTimers.delete(tid);
    battleTimers.delete(tid);
    try { fn(); } catch (_) { /* ignore */ }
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
  audio.preload = 'auto';
  audio.loop = loop;
  audio.addEventListener('error', () => {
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

  if (durationMs <= 16 || Math.abs(endVol - startVol) < 0.004) {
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
    // Smooth ease-in-out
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
  // Boss dark ambient replaces the normal BGM during a boss battle.
  if (bossAmbientNodes) return;
  const cfg = BGM_SCENES[currentScene] || BGM_SCENES.title;
  currentSceneGain = cfg.gain ?? 0.75;

  if (!unlocked || brokenSrcs.has(cfg.src)) return;

  if (settings.muted || settings.bgmVolume <= 0.001 || document.hidden) {
    if (activeBgm?.audio && !activeBgm.audio.paused) {
      rampBgmVolume(0, 180, () => {
        if (activeBgm?.audio && (settings.muted || settings.bgmVolume <= 0.001 || document.hidden)) {
          try { activeBgm.audio.pause(); } catch (_) { /* ignore */ }
        }
      });
    }
    return;
  }

  const targetVol = computeTargetBgmVolume();

  // Same track already loaded → smoothly adjust volume without restarting
  if (activeBgm && activeBgm.src === cfg.src) {
    activeBgm.audio.loop = cfg.loop !== false;
    if (activeBgm.audio.paused) {
      activeBgm.audio.volume = 0;
      const p = activeBgm.audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => rampBgmVolume(targetVol, fadeMs)).catch(() => {});
      } else {
        rampBgmVolume(targetVol, fadeMs);
      }
    } else {
      rampBgmVolume(targetVol, fadeMs);
    }
    return;
  }

  // Switching to a different track → fade out old, fade in new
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
        try { oldAudio.pause(); oldAudio.currentTime = 0; } catch (_) { /* ignore */ }
      }
    };
    requestAnimationFrame(fadeOutStep);
  }

  const nextAudio = createAudioElement(cfg.src, cfg.loop !== false);
  nextAudio.volume = 0;
  activeBgm = { audio: nextAudio, src: cfg.src };

  const playPromise = nextAudio.play();
  if (playPromise && typeof playPromise.then === 'function') {
    playPromise.then(() => {
      if (activeBgm?.audio === nextAudio) {
        rampBgmVolume(targetVol, fadeMs);
      }
    }).catch(() => {
      // Autoplay blocked or file unavailable; will retry on next user gesture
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
    duckMultiplier = 1.0;
    if (unlocked && !settings.muted && activeBgm?.audio && !activeBgm.audio.paused) {
      rampBgmVolume(computeTargetBgmVolume(), 650);
    }
  }, holdMs);
}

// ── Boss dark ambient (Web Audio API, synthesized — no audio files) ─────
// Metamore Beast battles only: a low, dissonant drone (A1 + Bb1 semitone
// clash + a tritone Eb2 + a slightly detuned A2) through a slowly sweeping
// lowpass filter, with slow gain swells. It REPLACES the normal battle BGM
// while active, follows the same mute/volume rules, and stops when leaving
// the boss battle (see setBossAmbient + showScreen).
//
// Audibility note (2026-12-11 fix): the first version lived almost entirely
// below 150 Hz (sines at 55/58/78 Hz, master ~0.08), which phone speakers
// cannot reproduce — it measured ~99% of its energy under 150 Hz and an
// audible-band (150 Hz–1 kHz) RMS of only ~0.006, so on a phone it sounded
// silent even though the context was running. The drone now ALSO carries
// the same dissonance one octave up (A3/Bb3 semitone clash, Eb3 tritone)
// plus a fatter sawtooth A2, through a higher lowpass, at a higher master
// gain, so the pitch and the unease survive on small speakers. The low
// sub voices stay for headphones / desktop.
let bossAudioCtx = null;
let bossAmbientNodes = null; // { master, swellGain, voices, lfos } while sounding
let bossAmbientWantOn = false;
let bossAmbientStopTimer = null;
let bossResumeListenerInstalled = false;

function bossAmbientTargetGain() {
  if (settings.muted) return 0;
  return clamp01(0.45 * settings.bgmVolume);
}

function ensureBossContextRunning() {
  if (!bossAudioCtx) return;
  if (bossAudioCtx.state === 'running') return;
  bossAudioCtx.resume().catch(() => {});
  // Autoplay policy may keep it suspended until the next gesture.
  if (!bossResumeListenerInstalled) {
    bossResumeListenerInstalled = true;
    const tryResume = () => {
      if (bossAudioCtx && bossAmbientWantOn && !settings.muted) {
        bossAudioCtx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', tryResume, { passive: true });
    window.addEventListener('keydown', tryResume);
  }
}

function startBossAmbient() {
  if (bossAmbientNodes) return true; // already sounding
  if (typeof window === 'undefined') return false;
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
    filter.type = 'lowpass';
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
      mkVoice('sine', 55.00, 0.50),          // A1 — root drone (sub, headphones/desktop)
      mkVoice('sine', 58.27, 0.34),          // Bb1 — semitone dissonance (sub)
      mkVoice('sine', 77.78, 0.16),          // Eb2 — tritone darkness (sub)
      mkVoice('sawtooth', 110.00, 0.22, 5),  // A2, slightly detuned — harmonics carry the pitch on small speakers
      mkVoice('triangle', 220.00, 0.20),     // A3 — audible root octave
      mkVoice('triangle', 233.08, 0.14),     // Bb3 — semitone clash, one octave up (audible dissonance)
      mkVoice('triangle', 155.56, 0.12),     // Eb3 — tritone, one octave up (audible darkness)
    ];

    // Slow filter sweep: 0.05 Hz LFO, ±250 Hz around 900 Hz.
    const filterLfo = ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.value = 0.05;
    const filterLfoGain = ctx.createGain();
    filterLfoGain.gain.value = 250;
    filterLfo.connect(filterLfoGain);
    filterLfoGain.connect(filter.frequency);
    filterLfo.start();

    // Slow master swell: 0.07 Hz LFO, scaled to ~35% of the target gain.
    const target = bossAmbientTargetGain();
    const swellLfo = ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 0.07;
    const swellGain = ctx.createGain();
    swellGain.gain.value = target * 0.35;
    swellLfo.connect(swellGain);
    swellGain.connect(master.gain);
    swellLfo.start();

    // Beating on the dissonant voice: 0.11 Hz wobble on the Bb gain.
    const beatLfo = ctx.createOscillator();
    beatLfo.type = 'sine';
    beatLfo.frequency.value = 0.11;
    const beatGain = ctx.createGain();
    beatGain.gain.value = 0.10;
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
    nodes.master.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.1, fadeMs / 1000 / 3));
  } catch (_) { /* ignore */ }
  bossAmbientStopTimer = setTimeout(() => {
    bossAmbientStopTimer = null;
    try {
      nodes.voices.forEach(v => { try { v.osc.stop(); } catch (_) {} });
      nodes.lfos.forEach(o => { try { o.stop(); } catch (_) {} });
      nodes.master.disconnect();
    } catch (_) { /* ignore */ }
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
    // Mute/hidden: stop the drone AND suspend the context, so the boss
    // battle is guaranteed silent (and cheap) until unmuted/visible.
    if (bossAmbientNodes) stopBossAmbient(150);
    if (bossAudioCtx && bossAudioCtx.state === 'running') {
      bossAudioCtx.suspend().catch(() => {});
    }
    return;
  }
  if (bossAmbientNodes) {
    if (bossAudioCtx.state === 'suspended') bossAudioCtx.resume().catch(() => {});
    syncBossAmbientGain();
  } else {
    setBossAmbient(true);
  }
}

/**
 * Turn the boss dark ambient on/off. Idempotent. When on, the normal
 * battle BGM is paused so the drone is the music; when off, the caller
 * (showScreen) starts the scene BGM right after, so this does not
 * restore BGM itself.
 */
export function setBossAmbient(on) {
  bossAmbientWantOn = !!on;
  if (bossAmbientWantOn) {
    if (settings.muted || document.hidden) return; // starts via sync on unmute/visible
    if (startBossAmbient()) {
      if (activeBgm?.audio && !activeBgm.audio.paused) {
        const bgm = activeBgm.audio;
        rampBgmVolume(0, 250, () => {
          try { if (activeBgm?.audio === bgm) bgm.pause(); } catch (_) {}
        });
      }
    }
  } else {
    stopBossAmbient(700);
  }
}

// ── Public SE / BGM API ──────────────────────────────────────────────────

/**
 * Play a named sound effect from SE_MANIFEST.
 * Never throws; safely skips if muted, cooled down, or missing.
 */
export function playSE(key, opts = {}) {
  const def = SE_MANIFEST[key];
  if (!def) return false;
  if (settings.muted || settings.seVolume <= 0.001) return false;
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

  // Pick a free voice, grow pool up to def.pool, or round-robin steal oldest
  let voice = poolObj.voices.find(a => a.paused || a.ended);
  if (!voice) {
    if (poolObj.voices.length < (def.pool || 3)) {
      voice = createAudioElement(def.src, false);
      poolObj.voices.push(voice);
    } else {
      voice = poolObj.voices[poolObj.cursor % poolObj.voices.length];
      poolObj.cursor = (poolObj.cursor + 1) % poolObj.voices.length;
    }
  }

  const volumeScale = opts.volume !== undefined ? clamp01(opts.volume) : 1;
  voice.volume = clamp01(settings.seVolume * (def.gain ?? 0.7) * volumeScale);

  if (def.pitchJitter) {
    const jitter = (Math.random() * 2 - 1) * def.pitchJitter;
    try { voice.playbackRate = 1 + jitter; } catch (_) { /* ignore */ }
  } else {
    try { voice.playbackRate = 1; } catch (_) { /* ignore */ }
  }

  try {
    voice.currentTime = 0;
  } catch (_) {
    // Ignore if metadata not loaded yet
  }

  const p = voice.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      // Autoplay restriction or decode issue — fail silently
    });
  }
  return true;
}

/**
 * Switch current BGM scene ('title' | 'deck' | 'battle' | 'win' | 'lose' | 'reward' | 'history').
 */
export function setBgmScene(scene) {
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
    duckMultiplier = 1.0;
  }

  startOrUpdateBgm(480);
  notifyAudioUI();
}

export function setBgmVolume(value) {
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

export function setSeVolume(value) {
  settings.seVolume = clamp01(value);
  if (settings.seVolume > 0 && settings.muted) {
    settings.muted = false;
  }
  saveSettings(settings);
  notifyAudioUI();
}

export function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings(settings);
  if (unlocked) {
    startOrUpdateBgm(180);
  }
  syncBossAmbient();
  if (!settings.muted) {
    playSE('ui_click', { ignoreCooldown: true, volume: 0.7 });
  }
  notifyAudioUI();
  return settings.muted;
}

export function getAudioState() {
  return {
    bgmVolume: settings.bgmVolume,
    seVolume:  settings.seVolume,
    muted:     settings.muted,
    unlocked,
    scene:     currentScene,
    bgmPlaying: Boolean(activeBgm?.audio && !activeBgm.audio.paused && !settings.muted),
    brokenCount: brokenSrcs.size,
  };
}

export function onAudioStateChange(fn) {
  if (typeof fn !== 'function') return () => {};
  stateListeners.add(fn);
  fn(getAudioState());
  return () => stateListeners.delete(fn);
}

// ── UI Event Bus Subscriptions (Game Actions / Battle / MAGIA) ──────────

function bindGameEvents() {
  onUIEvent('turn:start', ({ side }) => {
    playSE(side === 'player' ? 'turn_player' : 'turn_cpu');
  });

  onUIEvent('card:draw', ({ cards, reshuffled }) => {
    if (reshuffled) {
      playSE('card_shuffle');
    }
    const count = Math.min(3, cards?.length || 1);
    for (let i = 0; i < count; i++) {
      scheduleSound(() => playSE('card_draw', { ignoreCooldown: i > 0 }), i * 95);
    }
  });

  onUIEvent('card:flip', () => {
    playSE('card_flip');
  });

  onUIEvent('card:place', ({ replacedCard }) => {
    playSE('card_place');
    if (replacedCard) {
      scheduleSound(() => playSE('card_destroy'), 55);
    }
  });

  onUIEvent('card:swap', () => {
    playSE('card_swap');
  });

  onUIEvent('card:destroy', () => {
    playSE('card_destroy');
  });

  onUIEvent('castle:release', () => {
    playSE('castle_release');
  });

  onUIEvent('battle:clash', (payload) => {
    clearBattleSoundTimers();
    const isCpu = payload?.initiator === 'cpu';
    const tImpact   = isCpu ? 280 : 315;
    const tRollLock = isCpu ? 690 : 760;
    const tOutcome  = tRollLock + 95;
    const tRelease  = tRollLock + 230;

    // Lunge swoosh at start
    playSE('card_swap', { volume: 0.7 });

    // Clash impact
    scheduleSound(() => playSE('battle_start'), tImpact, true);

    // Slot roll lock chime
    scheduleSound(() => playSE('battle_roll'), tRollLock, true);

    // Win / Lose / Draw impact
    scheduleSound(() => {
      if (payload?.outcome === 'player') playSE('battle_win');
      else if (payload?.outcome === 'cpu') playSE('battle_lose');
      else playSE('battle_draw');
    }, tOutcome, true);

    // Victory castle release sparkle
    if (payload?.releaseInfo) {
      scheduleSound(() => playSE('castle_release'), tRelease, true);
    }
  });

  onUIEvent('battle:clear', () => {
    clearBattleSoundTimers();
  });

  onUIEvent('magia:ready', () => {
    playSE('magia_ready');
  });

  onUIEvent('magia:cast', ({ def }) => {
    const id = def?.id;
    if (id === 'five_card') {
      playSE('magia_bigbang');
      scheduleSound(() => playSE('castle_release'), 440);
      return;
    }

    playSE('magia_cast');
    if (id === 'one_pair') {
      scheduleSound(() => playSE('card_draw'), 320);
    } else if (id === 'two_pair') {
      scheduleSound(() => playSE('card_destroy'), 340);
    } else if (id === 'three_card') {
      scheduleSound(() => playSE('card_flip'), 350);
    } else if (id === 'straight') {
      scheduleSound(() => playSE('card_swap'), 260);
      scheduleSound(() => playSE('card_destroy'), 420);
    } else if (id === 'full_house') {
      scheduleSound(() => playSE('card_swap'), 360);
    } else if (id === 'four_card') {
      scheduleSound(() => playSE('card_place'), 400);
    }
  });

  onUIEvent('vfx:reset', () => {
    clearAllSoundTimers();
  });
}

// ── Global UI Interaction Sound Delegation (Hover / Click / Cancel) ─────

const HOVER_SELECTOR = [
  '.title-btn',
  '.start-btn.active',
  '.center-btn:not(.btn-waiting)',
  '.deck-btn:not(:disabled)',
  '.reward-card',
  '.action-overlay button',
  '.audio-pill-btn',
  '#player-hand .card',
].join(', ');

const CLICK_SELECTOR = [
  '.title-btn',
  '.start-btn.active',
  '.deck-btn:not(:disabled)',
  '.reward-card',
  '.action-overlay button',
  '.center-btn:not(.btn-waiting)',
  '#fullscreen-btn',
  '.audio-panel-btn',
].join(', ');

function bindGlobalUiSounds() {
  // Subtle desktop hover tick (mouse only, never fires on touch)
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const target = e.target?.closest?.(HOVER_SELECTOR);
    if (!target) {
      lastHoverEl = null;
      return;
    }
    if (target === lastHoverEl) return;
    lastHoverEl = target;
    playSE('ui_hover');
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.(CLICK_SELECTOR);
    if (!target) return;
    // Mute button manages its own sound feedback
    if (target.id === 'audio-mute-btn') return;

    const label = (target.textContent || '').trim().toLowerCase();
    const isCancel =
      label === 'cancel' ||
      label.includes('キャンセル') ||
      target.classList.contains('btn-secondary') ||
      target.id === 'win-exit-btn' ||
      target.id === 'history-exit-btn';

    if (isCancel) {
      playSE('ui_cancel');
    } else {
      playSE('ui_click');
    }
  }, { capture: true, passive: true });
}

// ── Autoplay Unlock & Tab Visibility ─────────────────────────────────────

function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  startOrUpdateBgm(650);
  notifyAudioUI();
}

function bindUnlockAndVisibility() {
  const onGesture = () => {
    unlockAudio();
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
    window.removeEventListener('touchstart', onGesture, true);
  };
  window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', onGesture, { capture: true, passive: true });

  document.addEventListener('visibilitychange', () => {
    // Boss drone: suspend while hidden, resume when visible again.
    if (document.hidden) {
      if (bossAudioCtx && bossAmbientNodes) {
        bossAudioCtx.suspend().catch(() => {});
      }
    } else if (bossAmbientWantOn && !settings.muted) {
      if (bossAmbientNodes) {
        if (bossAudioCtx) bossAudioCtx.resume().catch(() => {});
      } else {
        setBossAmbient(true);
      }
    }
    if (!unlocked || !activeBgm?.audio) return;
    if (document.hidden) {
      try { activeBgm.audio.pause(); } catch (_) { /* ignore */ }
    } else if (!settings.muted && settings.bgmVolume > 0.001) {
      startOrUpdateBgm(350);
    }
  });
}

// ── Floating Audio Control UI Wiring ────────────────────────────────────

function bindAudioControlUI() {
  const root = document.getElementById('audio-control');
  const muteBtn = document.getElementById('audio-mute-btn');
  const panelBtn = document.getElementById('audio-panel-btn');
  const popover = document.getElementById('audio-popover');
  const bgmSlider = document.getElementById('audio-bgm-slider');
  const seSlider = document.getElementById('audio-se-slider');
  const bgmVal = document.getElementById('audio-bgm-val');
  const seVal = document.getElementById('audio-se-val');
  const popMuteBtn = document.getElementById('audio-pop-mute-btn');

  if (!root || !muteBtn || !panelBtn || !popover) return;

  const setOpen = (open) => {
    root.classList.toggle('is-open', open);
    panelBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    popover.setAttribute('aria-hidden', open ? 'false' : 'true');
  };

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockAudio();
    toggleMute();
  });

  if (popMuteBtn) {
    popMuteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudio();
      toggleMute();
    });
  }

  panelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockAudio();
    setOpen(!root.classList.contains('is-open'));
  });

  popover.addEventListener('click', (e) => e.stopPropagation());

  document.addEventListener('click', (e) => {
    if (!root.contains(e.target) && root.classList.contains('is-open')) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('is-open')) {
      setOpen(false);
    }
  });

  if (bgmSlider) {
    bgmSlider.addEventListener('input', () => {
      unlockAudio();
      setBgmVolume(Number(bgmSlider.value) / 100);
    });
  }

  if (seSlider) {
    seSlider.addEventListener('input', () => {
      unlockAudio();
      setSeVolume(Number(seSlider.value) / 100);
    });
    seSlider.addEventListener('change', () => {
      playSE('ui_click', { ignoreCooldown: true });
    });
  }

  onAudioStateChange((st) => {
    const bgmPct = Math.round(st.bgmVolume * 100);
    const sePct  = Math.round(st.seVolume * 100);
    root.classList.toggle('is-muted', st.muted);
    muteBtn.setAttribute('aria-pressed', st.muted ? 'true' : 'false');
    muteBtn.title = st.muted ? 'ミュート解除 (Unmute)' : 'ミュート (Mute)';

    if (bgmSlider) {
      bgmSlider.value = String(bgmPct);
      bgmSlider.style.setProperty('--slider-pct', `${bgmPct}%`);
    }
    if (seSlider) {
      seSlider.value = String(sePct);
      seSlider.style.setProperty('--slider-pct', `${sePct}%`);
    }
    if (bgmVal) bgmVal.textContent = `${bgmPct}%`;
    if (seVal)  seVal.textContent  = `${sePct}%`;
    if (popMuteBtn) {
      popMuteBtn.textContent = st.muted ? 'MUTED' : 'ACTIVE';
      popMuteBtn.classList.toggle('is-muted', st.muted);
    }
  });
}

// ── Public Init ──────────────────────────────────────────────────────────

export function initSoundSystem() {
  if (initialized) return;
  initialized = true;
  bindGameEvents();
  bindGlobalUiSounds();
  bindUnlockAndVisibility();
  bindAudioControlUI();
}
