/* ============================================================================
   LUMENKEEP — The Last Lighthouse
   OpenGame Game Jam #1 · Strategy (tower defense)
   Written from scratch during the jam. Vanilla JS + Canvas 2D, zero deps,
   zero network calls, all art & audio generated procedurally at runtime.
   ============================================================================ */
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

/* ---------------- utils ---------------- */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }

/* ---------------- canvas sizing (fills any window, no letterbox trap) -------- */
let W = 0, H = 0, DPR = 1, CX = 0, CY = 0, ISLAND_R = 86, BEAM_RANGE = 460;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  CX = W / 2; CY = H / 2 + 10;
  const s = Math.min(W / 960, H / 600);
  ISLAND_R = 86 * clamp(s, 0.7, 1.4);
  BEAM_RANGE = Math.min(460, Math.hypot(W, H) * 0.62);
}
window.addEventListener('resize', resize);
resize();

/* ---------------- audio: tiny WebAudio synth, no files ---------------------- */
const AudioSys = {
  ctx: null, muted: false, master: null, humOsc: null, humGain: null,
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      // low ambient drone
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 55;
      const g = this.ctx.createGain(); g.gain.value = 0.05;
      const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 55.7;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.04;
      o.connect(g); g.connect(this.master); o2.connect(g2); g2.connect(this.master);
      o.start(); o2.start();
      // beam hum (gain follows beam state)
      this.humOsc = this.ctx.createOscillator(); this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 82;
      this.humGain = this.ctx.createGain(); this.humGain.gain.value = 0;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
      this.humOsc.connect(lp); lp.connect(this.humGain); this.humGain.connect(this.master);
      this.humOsc.start();
    } catch (e) { /* audio unavailable: game still runs */ }
  },
  setHum(on, focus) {
    if (!this.humGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.humGain.gain.setTargetAtTime(on ? (focus ? 0.05 : 0.028) : 0, t, 0.08);
    if (this.humOsc) this.humOsc.frequency.setTargetAtTime(focus ? 124 : 82, t, 0.1);
  },
  blip(freq, dur, type, vol, slide) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
      g.gain.setValueAtTime(vol || 0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  },
  kill() { this.blip(rand(620, 780), 0.16, 'triangle', 0.16, -420); },
  hit() { this.blip(70, 0.35, 'sine', 0.4, -30); this.blip(140, 0.12, 'square', 0.12, -60); },
  horn() { this.blip(196, 0.7, 'sawtooth', 0.12, 40); setTimeout(() => this.blip(262, 0.6, 'sawtooth', 0.1, 30), 180); },
  coin() { this.blip(990, 0.09, 'sine', 0.08, 220); },
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.5; return this.muted; }
};

/* ---------------- game state ---------------- */
const STATE = { TITLE: 0, PLAYING: 1, SHOP: 2, GAMEOVER: 3, VICTORY: 4, PAUSED: 5 };
let state = STATE.TITLE, prevState = STATE.TITLE;
let time = 0, shake = 0, night = 0, score = 0, kills = 0;
let salvage = 0, best = 0;
try { best = parseInt(localStorage.getItem('lumenkeep_best') || '0', 10) || 0; } catch (e) {}
let bestNight = 0;
try { bestNight = parseInt(localStorage.getItem('lumenkeep_bestnight') || '0', 10) || 0; } catch (e) {}

const keep = { hp: 100, maxHp: 100 };
const lamp = { energy: 100, maxEnergy: 100, recharge: 16, lit: true };
const upg = { dmg: 0, width: 0, tank: 0, wick: 0, reef: 0 }; // upgrade levels
const beam = { angle: -Math.PI / 2, width: 0.52, dmg: 26, focus: false };

const mouse = { x: 0, y: -100, down: false, inside: false };
let enemies = [], particles = [], floats = [], stars = [], fog = [];
let spawnQueue = [], spawnTimer = 0, nightActive = false, nightClearTimer = 0;
let shopItems = [];
let flash = 0; // white flash on lighthouse hit

/* ---------------- stars & fog (procedural backdrop) ------------------------ */
for (let i = 0; i < 160; i++) stars.push({ x: Math.random(), y: Math.random() * 0.55, r: rand(0.4, 1.6), tw: rand(0, TAU), sp: rand(0.4, 1.4) });
for (let i = 0; i < 7; i++) fog.push({ x: Math.random(), y: rand(0.55, 0.95), r: rand(120, 260), sp: rand(4, 10), a: rand(0.03, 0.07) });

/* ---------------- enemy types ---------------- */
const ETYPES = {
  shambler: { hp: 42, speed: 26, r: 15, dmg: 8,  salvage: 6,  resist: 0,    color: '#5a6b8a', eyes: '#cfe6ff', score: 50 },
  skitter:  { hp: 16, speed: 62, r: 10, dmg: 4,  salvage: 4,  resist: 0,    color: '#4d5a78', eyes: '#ffe9a8', score: 40 },
  brute:    { hp: 150, speed: 17, r: 24, dmg: 18, salvage: 14, resist: 0.5, color: '#6b4a3a', eyes: '#ff9a5c', score: 150 },
  wisp:     { hp: 24, speed: 88, r: 11, dmg: 6,  salvage: 10, resist: 1,    color: '#7a5aa8', eyes: '#e8d5ff', score: 120, focusOnly: true, weave: true },
};
function spawnEnemy(type) {
  const t = ETYPES[type];
  const a = rand(0, TAU);
  const d = Math.hypot(W, H) * 0.62 + rand(0, 60);
  const hpScale = 1 + (night - 1) * 0.16;
  enemies.push({
    type, x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d,
    hp: t.hp * hpScale, maxHp: t.hp * hpScale, speed: t.speed * rand(0.92, 1.1),
    r: t.r, dmg: t.dmg, salvage: t.salvage, resist: t.resist, score: t.score,
    focusOnly: !!t.focusOnly, weave: !!t.weave, phase: rand(0, TAU),
    slow: 0, burn: 0, hitFlash: 0, wob: rand(0, TAU),
  });
}

/* ---------------- nights: hand-tuned spawn compositions -------------------- */
function nightComp(n) {
  const c = [];
  const add = (type, k) => { for (let i = 0; i < k; i++) c.push(type); };
  add('shambler', 6 + n * 2);
  if (n >= 3) add('skitter', 3 + n);
  if (n >= 5) add('brute', Math.floor((n - 3) / 2) + 1);
  if (n >= 7) add('wisp', n - 4);
  if (n >= 9) add('brute', 2);
  // shuffle
  for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
  return c;
}
function spawnInterval() { return Math.max(0.55, 1.7 - night * 0.1); }

function startNight(n) {
  night = n; spawnQueue = nightComp(n); spawnTimer = 1.2;
  enemies = []; nightActive = true; nightClearTimer = 0;
  state = STATE.PLAYING;
  AudioSys.horn();
  addFloat(CX, CY - ISLAND_R - 46, 'NIGHT ' + n + ' / 10', '#ffe9a8', 26);
  if (n === 3) addFloat(CX, CY + ISLAND_R + 60, 'New creature: Skitters — fast, fragile', '#cfe6ff', 15);
  if (n === 5) addFloat(CX, CY + ISLAND_R + 60, 'New creature: Brutes — armored, resist light', '#ffb08a', 15);
  if (n === 7) addFloat(CX, CY + ISLAND_R + 60, 'New creature: Wisps — only the Focus beam harms them', '#d9c2ff', 15);
}

/* ---------------- shop ---------------- */
const SHOP = [
  { key: 'dmg',   name: 'Brighter Lamp',  desc: '+25% beam damage',          max: 5, cost: l => 40 + l * 35 },
  { key: 'width', name: 'Wider Lens',     desc: '+12% beam width',           max: 4, cost: l => 45 + l * 40 },
  { key: 'tank',  name: 'Deep Oil Tank',  desc: '+30 max energy',            max: 4, cost: l => 40 + l * 35 },
  { key: 'wick',  name: 'Quick Wick',     desc: '+25% recharge rate',        max: 4, cost: l => 40 + l * 35 },
  { key: 'reef',  name: 'Thorn Reef',     desc: 'sea spikes wound the shore', max: 3, cost: l => 60 + l * 55 },
  { key: 'repair',name: 'Repair the Keep',desc: 'restore 30 lighthouse HP',  max: 99, cost: l => 25 + l * 15 },
];
function shopCost(item) { const l = item.key === 'repair' ? (100 - keep.hp) / 30 | 0 : upg[item.key]; return item.cost(l); }
function buyShop(i) {
  const item = SHOP[i]; if (!item) return;
  const lvl = item.key === 'repair' ? 0 : upg[item.key];
  if (item.key !== 'repair' && lvl >= item.max) return;
  if (item.key === 'repair' && keep.hp >= keep.maxHp) return;
  const c = shopCost(item);
  if (salvage < c) { AudioSys.blip(160, 0.15, 'square', 0.1, -40); return; }
  salvage -= c;
  if (item.key === 'repair') keep.hp = Math.min(keep.maxHp, keep.hp + 30);
  else upg[item.key]++;
  applyUpgrades();
  AudioSys.coin();
}
function applyUpgrades() {
  beam.dmg = 26 * (1 + 0.25 * upg.dmg);
  beam.width = 0.52 * (1 + 0.12 * upg.width);
  lamp.maxEnergy = 100 + 30 * upg.tank;
  lamp.recharge = 16 * (1 + 0.25 * upg.wick);
  lamp.energy = Math.min(lamp.energy, lamp.maxEnergy);
}

/* ---------------- particles & floating text ---------------- */
function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.8), max: 0.8, r: rand(1.5, 3.5), color });
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420);
}
function addFloat(x, y, text, color, size) { floats.push({ x, y, text, color, size: size || 14, life: 1.6 }); }

/* ---------------- game flow ---------------- */
function resetGame() {
  night = 0; score = 0; kills = 0; salvage = 0;
  keep.hp = keep.maxHp = 100;
  upg.dmg = upg.width = upg.tank = upg.wick = upg.reef = 0;
  lamp.energy = lamp.maxEnergy = 100; lamp.lit = true;
  enemies = []; particles = []; floats = [];
  applyUpgrades();
  startNight(1);
}
function gameOver() {
  state = STATE.GAMEOVER;
  AudioSys.setHum(false, false);
  saveBest();
  burst(CX, CY - 40, '#ffb08a', 60, 220);
}
function victory() {
  state = STATE.VICTORY;
  AudioSys.setHum(false, false);
  score += keep.hp * 10;
  saveBest();
}
function saveBest() {
  if (score > best) { best = score; try { localStorage.setItem('lumenkeep_best', String(best)); } catch (e) {} }
  if (night > bestNight) { bestNight = night; try { localStorage.setItem('lumenkeep_bestnight', String(bestNight)); } catch (e) {} }
}

/* ---------------- input ---------------- */
function updateAim(e) {
  const r = canvas.getBoundingClientRect();
  mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.inside = true;
}
canvas.addEventListener('mousemove', updateAim);
canvas.addEventListener('mousedown', e => { updateAim(e); mouse.down = true; AudioSys.init(); });
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('mouseleave', () => { mouse.inside = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  if (e.code === 'Space') { mouse.down = true; e.preventDefault(); }
  if (e.code === 'KeyM') { AudioSys.init(); const m = AudioSys.toggleMute(); addFloat(CX, H - 60, m ? 'Muted' : 'Sound on', '#cfe6ff', 14); }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === STATE.PLAYING) { prevState = state; state = STATE.PAUSED; AudioSys.setHum(false, false); }
    else if (state === STATE.PAUSED) { state = prevState; }
  }
  if (e.code === 'Enter') {
    AudioSys.init();
    if (state === STATE.TITLE) resetGame();
    else if (state === STATE.SHOP) startNight(night + 1);
    else if (state === STATE.GAMEOVER || state === STATE.VICTORY) state = STATE.TITLE;
  }
  if (state === STATE.SHOP && /^Digit[1-6]$/.test(e.code)) buyShop(parseInt(e.code.slice(5), 10) - 1);
});
window.addEventListener('keyup', e => { if (e.code === 'Space') mouse.down = false; });
canvas.addEventListener('click', e => {
  AudioSys.init();
  if (state === STATE.TITLE) { resetGame(); return; }
  if (state === STATE.GAMEOVER || state === STATE.VICTORY) { state = STATE.TITLE; return; }
  if (state === STATE.SHOP) {
    // shop card clicks
    const bw = Math.min(560, W - 40), bx = CX - bw / 2, by = H * 0.5 - 130;
    for (let i = 0; i < SHOP.length; i++) {
      const y = by + i * 52;
      if (mouse.x > bx && mouse.x < bx + bw && mouse.y > y && mouse.y < y + 44) { buyShop(i); return; }
    }
    // continue button
    if (mouse.x > CX - 260 && mouse.x < CX + 260 && mouse.y > H * 0.5 + 198 && mouse.y < H * 0.5 + 238) startNight(night + 1);
  }
});

/* ---------------- beam helpers ---------------- */
function beamOn() { return lamp.lit && lamp.energy > 0; }
function inBeam(e) {
  if (!beamOn()) return 0;
  const dx = e.x - CX, dy = e.y - CY, d = Math.hypot(dx, dy);
  if (d > BEAM_RANGE + e.r) return 0;
  const half = (beam.focus ? beam.width * 0.42 : beam.width) / 2;
  const diff = Math.abs(angDiff(Math.atan2(dy, dx), beam.angle));
  if (diff > half + Math.atan2(e.r, Math.max(d, 1))) return 0;
  return 1 - clamp((diff - half * 0.55) / (half * 0.45), 0, 0.85); // soft edge
}

/* ---------------- update ---------------- */
function update(dt) {
  time += dt;
  if (shake > 0) shake = Math.max(0, shake - dt * 26);
  if (flash > 0) flash = Math.max(0, flash - dt * 2.2);

  // stars twinkle, fog drifts
  for (const s of stars) s.tw += dt * s.sp;
  for (const f of fog) { f.x += (f.sp * dt) / W; if (f.x > 1.15) f.x = -0.15; }

  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.life -= dt; f.y -= 22 * dt;
    if (f.life <= 0) floats.splice(i, 1);
  }

  if (state !== STATE.PLAYING) { AudioSys.setHum(false, false); return; }

  // aim
  if (mouse.inside) beam.angle = Math.atan2(mouse.y - CY, mouse.x - CX);
  beam.focus = mouse.down;

  // energy
  const drain = beam.focus ? 30 : 13;
  if (lamp.lit) {
    lamp.energy -= drain * dt;
    if (lamp.energy <= 0) { lamp.energy = 0; lamp.lit = false; addFloat(CX, CY - ISLAND_R - 20, 'THE LAMP GUTTERS OUT…', '#ff9a5c', 16); }
  } else {
    lamp.energy += lamp.recharge * dt;
    if (lamp.energy >= lamp.maxEnergy * 0.25) { lamp.lit = true; }
  }
  AudioSys.setHum(beamOn(), beam.focus);

  // spawning
  if (spawnQueue.length > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) { spawnEnemy(spawnQueue.shift()); spawnTimer = spawnInterval() * rand(0.75, 1.25); }
  } else if (enemies.length === 0 && nightActive) {
    nightClearTimer += dt;
    if (nightClearTimer > 0.8) {
      nightActive = false;
      score += 100 + night * 50;
      if (night >= 10) { victory(); return; }
      state = STATE.SHOP;
      AudioSys.setHum(false, false);
      AudioSys.blip(523, 0.4, 'triangle', 0.15, 260);
    }
  }

  // thorn reef: damage near shore
  const reefDps = upg.reef > 0 ? 6 + upg.reef * 6 : 0;

  // enemies
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    const dx = CX - e.x, dy = CY - e.y, d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;

    // beam damage / slow
    const b = inBeam(e);
    let slowMul = 1;
    if (b > 0 && !(e.focusOnly && !beam.focus)) {
      const dps = beam.dmg * (beam.focus ? 2.5 : 1) * (1 - e.resist) * b;
      e.hp -= dps * dt; e.hitFlash = 1;
      slowMul = beam.focus ? 0.12 : 0.38;
      if (Math.random() < dt * 14) {
        particles.push({ x: e.x + rand(-e.r, e.r), y: e.y + rand(-e.r, e.r), vx: rand(-20, 20), vy: rand(-40, -10), life: rand(0.2, 0.5), max: 0.5, r: rand(1, 2.5), color: '#ffe9a8' });
      }
    } else if (e.focusOnly && b > 0) {
      slowMul = 0.85; // wisp shimmers in unfocused light but takes no damage
    }

    // reef damage near shore
    if (reefDps > 0 && d < ISLAND_R + 120) e.hp -= reefDps * dt;

    // movement (wisps weave)
    let mx = nx, my = ny;
    if (e.weave) {
      e.phase += dt * 2.4;
      const px = -ny, py = nx;
      const w = Math.sin(e.phase) * 0.7;
      mx = nx + px * w; my = ny + py * w;
      const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    }
    const sp = e.speed * slowMul * (1 + (night - 1) * 0.02);
    e.x += mx * sp * dt; e.y += my * sp * dt;
    e.wob += dt * 6;

    // reached the keep
    if (d <= ISLAND_R + e.r * 0.4) {
      keep.hp -= e.dmg; flash = 1; shake = 12;
      AudioSys.hit();
      burst(e.x, e.y, '#ff9a5c', 18, 160);
      addFloat(e.x, e.y - 20, '-' + e.dmg + ' HP', '#ff9a5c', 15);
      enemies.splice(i, 1);
      if (keep.hp <= 0) { keep.hp = 0; gameOver(); return; }
      continue;
    }
    // died
    if (e.hp <= 0) {
      kills++; score += e.score; salvage += e.salvage;
      burst(e.x, e.y, '#ffe9a8', 16, 150);
      burst(e.x, e.y, ETYPES[e.type].color, 10, 90);
      addFloat(e.x, e.y - 14, '+' + e.salvage + ' salvage', '#ffe9a8', 13);
      AudioSys.kill();
      enemies.splice(i, 1);
    }
  }
}

/* ---------------- rendering ---------------- */
function drawBackground() {
  // sky gradient
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#060a1e'); g.addColorStop(0.55, '#0a1230'); g.addColorStop(1, '#04060f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars
  for (const s of stars) {
    ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(s.tw));
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // moon
  const mx = W * 0.84, my = H * 0.13, mr = Math.min(34, W * 0.03);
  const mg = ctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 3);
  mg.addColorStop(0, 'rgba(235,240,255,0.5)'); mg.addColorStop(1, 'rgba(235,240,255,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr * 3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e8edff'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(180,190,220,0.5)';
  ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.18, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.12, 0, TAU); ctx.fill();
  // sea
  const sg = ctx.createLinearGradient(0, H * 0.45, 0, H);
  sg.addColorStop(0, '#0b1c3a'); sg.addColorStop(1, '#050914');
  ctx.fillStyle = sg; ctx.fillRect(0, H * 0.45, W, H * 0.55);
  // wave lines
  ctx.strokeStyle = 'rgba(120,160,220,0.10)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const y = H * (0.52 + i * 0.075);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const yy = y + Math.sin(x * 0.012 + time * (0.7 + i * 0.13) + i * 2) * 4;
      x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // fog
  for (const f of fog) {
    const fg = ctx.createRadialGradient(f.x * W, f.y * H, 0, f.x * W, f.y * H, f.r);
    fg.addColorStop(0, 'rgba(160,180,220,' + f.a + ')'); fg.addColorStop(1, 'rgba(160,180,220,0)');
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(f.x * W, f.y * H, f.r, 0, TAU); ctx.fill();
  }
}

function drawIsland() {
  // sand ring + grass
  const g = ctx.createRadialGradient(CX, CY, ISLAND_R * 0.2, CX, CY, ISLAND_R * 1.25);
  g.addColorStop(0, '#3d5a3a'); g.addColorStop(0.75, '#2c4630'); g.addColorStop(0.95, '#8a7a52'); g.addColorStop(1, 'rgba(60,50,30,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, ISLAND_R * 1.25, 0, TAU); ctx.fill();
  // rocks
  ctx.fillStyle = '#232a3d';
  for (let i = 0; i < 5; i++) {
    const a = i * 1.256 + 0.4, rr = ISLAND_R * 0.92;
    ctx.beginPath(); ctx.arc(CX + Math.cos(a) * rr, CY + Math.sin(a) * rr, 7 + (i % 3) * 2, 0, TAU); ctx.fill();
  }
  // thorn reef spikes
  if (upg.reef > 0) {
    ctx.strokeStyle = '#9fb8d8'; ctx.lineWidth = 2;
    for (let i = 0; i < 10 + upg.reef * 4; i++) {
      const a = (i / (10 + upg.reef * 4)) * TAU + 0.2;
      const rr = ISLAND_R + 46;
      const x = CX + Math.cos(a) * rr, y = CY + Math.sin(a) * rr;
      ctx.beginPath(); ctx.moveTo(x, y + 8); ctx.lineTo(x + 3, y - 8); ctx.lineTo(x + 6, y + 8); ctx.stroke();
    }
  }
}

function drawLighthouse() {
  const lx = CX, ly = CY - 34, lw = 22, lh = 68;
  // base
  ctx.fillStyle = '#2c2f3a'; ctx.fillRect(lx - 26, CY + 6, 52, 10);
  // tower (striped)
  ctx.save();
  ctx.beginPath(); ctx.moveTo(lx - lw, CY + 6); ctx.lineTo(lx - lw * 0.72, ly); ctx.lineTo(lx + lw * 0.72, ly); ctx.lineTo(lx + lw, CY + 6); ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#e8e4da'; ctx.fillRect(lx - lw, ly, lw * 2, lh + 8);
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(lx - lw, ly + 14, lw * 2, 12);
  ctx.fillRect(lx - lw, ly + 38, lw * 2, 12);
  ctx.restore();
  // lamp room
  const glow = beamOn() ? 0.9 : 0.25;
  ctx.fillStyle = '#1c2030'; ctx.fillRect(lx - 14, ly - 14, 28, 14);
  const lg = ctx.createRadialGradient(lx, ly - 7, 1, lx, ly - 7, 26);
  lg.addColorStop(0, 'rgba(255,240,180,' + glow + ')'); lg.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly - 7, 26, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(lx, ly - 7, 6, 0, TAU); ctx.fill();
  // roof
  ctx.fillStyle = '#8e2f23';
  ctx.beginPath(); ctx.moveTo(lx - 17, ly - 14); ctx.lineTo(lx, ly - 26); ctx.lineTo(lx + 17, ly - 14); ctx.closePath(); ctx.fill();
  // HP bar above keep
  const bw = 64;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(lx - bw / 2, ly - 38, bw, 6);
  ctx.fillStyle = keep.hp > 30 ? '#7fd08a' : '#ff7a5c';
  ctx.fillRect(lx - bw / 2, ly - 38, bw * (keep.hp / keep.maxHp), 6);
}

function drawBeam() {
  if (!beamOn()) return;
  const half = (beam.focus ? beam.width * 0.42 : beam.width) / 2;
  const lx = CX, ly = CY - 41;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createRadialGradient(lx, ly, 10, lx, ly, BEAM_RANGE);
  grad.addColorStop(0, beam.focus ? 'rgba(255,244,190,0.55)' : 'rgba(255,240,170,0.34)');
  grad.addColorStop(0.6, beam.focus ? 'rgba(255,230,140,0.20)' : 'rgba(255,225,130,0.12)');
  grad.addColorStop(1, 'rgba(255,225,130,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.arc(lx, ly, BEAM_RANGE, beam.angle - half, beam.angle + half);
  ctx.closePath(); ctx.fill();
  // core line
  ctx.strokeStyle = 'rgba(255,248,210,0.5)'; ctx.lineWidth = beam.focus ? 3 : 1.5;
  ctx.beginPath(); ctx.moveTo(lx, ly);
  ctx.lineTo(lx + Math.cos(beam.angle) * BEAM_RANGE, ly + Math.sin(beam.angle) * BEAM_RANGE);
  ctx.stroke();
  ctx.restore();
}

function drawEnemies() {
  for (const e of enemies) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const t = ETYPES[e.type];
    // shadow body
    ctx.fillStyle = t.color;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    if (e.type === 'skitter') {
      ctx.ellipse(0, 0, e.r * 1.25, e.r * 0.8, Math.sin(e.wob) * 0.15, 0, TAU);
    } else if (e.type === 'wisp') {
      ctx.arc(0, Math.sin(time * 3 + e.phase) * 3, e.r, 0, TAU);
    } else {
      ctx.arc(0, 0, e.r, 0, TAU);
    }
    ctx.fill();
    // brute horns / ember cracks
    if (e.type === 'brute') {
      ctx.strokeStyle = '#ffb08a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-e.r * 0.7, -e.r * 0.7); ctx.lineTo(-e.r * 1.15, -e.r * 1.25); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e.r * 0.7, -e.r * 0.7); ctx.lineTo(e.r * 1.15, -e.r * 1.25); ctx.stroke();
    }
    // eyes (glow)
    ctx.globalAlpha = 1;
    ctx.fillStyle = t.eyes;
    const look = Math.atan2(CY - e.y, CX - e.x);
    const ex = Math.cos(look), ey = Math.sin(look);
    const spread = e.type === 'skitter' ? 0.5 : 0.38;
    for (const s of [-1, 1]) {
      const px = ex * e.r * 0.4 + -ey * s * e.r * spread;
      const py = ey * e.r * 0.4 + ex * s * e.r * spread;
      ctx.beginPath(); ctx.arc(px, py, e.type === 'skitter' ? 1.8 : 2.6, 0, TAU); ctx.fill();
    }
    if (e.type === 'wisp') {
      ctx.globalCompositeOperation = 'lighter';
      const wg = ctx.createRadialGradient(0, 0, 1, 0, 0, e.r * 2.4);
      wg.addColorStop(0, 'rgba(190,150,255,0.4)'); wg.addColorStop(1, 'rgba(190,150,255,0)');
      ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(0, 0, e.r * 2.4, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    // hit flash
    if (e.hitFlash > 0) {
      ctx.globalAlpha = e.hitFlash * 0.7; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.restore();
    // hp bar
    if (e.hp < e.maxHp) {
      const bw = e.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - bw / 2, e.y - e.r - 10, bw, 4);
      ctx.fillStyle = '#ff5c5c'; ctx.fillRect(e.x - bw / 2, e.y - e.r - 10, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
  }
}

function drawParticles() {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}

function drawFloats() {
  ctx.textAlign = 'center';
  for (const f of floats) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.font = 'bold ' + f.size + 'px system-ui, sans-serif';
    ctx.fillStyle = f.color;
    ctx.shadowColor = '#000'; ctx.shadowBlur = 6;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
}

function drawHUD() {
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(4,8,18,0.55)';
  roundRect(12, 12, 250, 96, 10); ctx.fill();
  ctx.fillStyle = '#e8edff';
  ctx.fillText('NIGHT ' + Math.max(night, 1) + ' / 10', 24, 34);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Salvage: ' + fmt(salvage), 24, 56);
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText('Score: ' + fmt(score), 24, 78);
  ctx.fillStyle = '#8fa8d8';
  ctx.font = '13px system-ui, sans-serif';
  const left = spawnQueue.length + enemies.length;
  ctx.fillText(nightActive ? ('Creatures left: ' + left) : 'Between nights', 24, 98);

  // energy bar (bottom centre)
  const bw = Math.min(420, W * 0.4), bx = CX - bw / 2, by = H - 44;
  ctx.fillStyle = 'rgba(4,8,18,0.6)'; roundRect(bx - 6, by - 6, bw + 12, 26, 8); ctx.fill();
  ctx.fillStyle = '#1c2c4a'; roundRect(bx, by, bw, 14, 7); ctx.fill();
  const eg = ctx.createLinearGradient(bx, by, bx + bw, by);
  eg.addColorStop(0, '#ffd76a'); eg.addColorStop(1, '#fff3c4');
  ctx.fillStyle = lamp.lit ? eg : '#ff7a5c';
  if (lamp.energy > 0) { roundRect(bx, by, bw * (lamp.energy / lamp.maxEnergy), 14, 7); ctx.fill(); }
  ctx.fillStyle = '#e8edff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(lamp.lit ? (beam.focus ? 'FOCUS — lamp burning fast' : 'LAMP') : 'LAMP OUT — recharging…', CX, by - 12);
  ctx.textAlign = 'left';

  // keep HP (top right)
  ctx.fillStyle = 'rgba(4,8,18,0.55)'; roundRect(W - 222, 12, 210, 44, 10); ctx.fill();
  ctx.fillStyle = '#e8edff'; ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('LIGHTHOUSE  ' + Math.ceil(keep.hp) + ' / ' + keep.maxHp, W - 210, 30);
  ctx.fillStyle = '#1c2c4a'; roundRect(W - 210, 36, 186, 8, 4); ctx.fill();
  ctx.fillStyle = keep.hp > 30 ? '#7fd08a' : '#ff7a5c';
  roundRect(W - 210, 36, 186 * (keep.hp / keep.maxHp), 8, 4); ctx.fill();

  if (best > 0) {
    ctx.fillStyle = 'rgba(160,180,220,0.75)'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Best: ' + fmt(best) + '  ·  Best night: ' + bestNight, 24, H - 56);
  }
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.closePath();
}

function drawTitle() {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold ' + Math.min(64, W * 0.07) + 'px Georgia, serif';
  ctx.shadowColor = 'rgba(255,220,130,0.6)'; ctx.shadowBlur = 30;
  ctx.fillText('LUMENKEEP', CX, H * 0.3);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#cfe6ff';
  ctx.font = 'italic ' + Math.min(22, W * 0.025) + 'px Georgia, serif';
  ctx.fillText('— The Last Lighthouse —', CX, H * 0.3 + 38);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#aebfe0';
  const lines = [
    'The dark has swallowed the coast. Only your lighthouse still burns.',
    'Aim the beam with your mouse. Creatures freeze and burn in the light —',
    'but the lamp drinks oil, and the night is long.',
    '',
    'Hold mouse / Space to FOCUS: a narrow, searing beam.',
    'Survive 10 nights. Spend salvage between nights. Do not let the light die.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, CX, H * 0.44 + i * 24));
  const pulse = 0.6 + 0.4 * Math.sin(time * 3);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO BEGIN', CX, H * 0.72);
  ctx.globalAlpha = 1;
  if (best > 0) {
    ctx.fillStyle = '#8fa8d8'; ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Best score: ' + fmt(best) + '  ·  Best night: ' + bestNight, CX, H * 0.78);
  }
}

function drawShop() {
  ctx.fillStyle = 'rgba(3,5,12,0.72)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('NIGHT ' + night + ' SURVIVED — DAWN IS COMING', CX, H * 0.5 - 178);
  ctx.fillStyle = '#cfe6ff'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Spend your salvage before the next night.  Salvage: ' + fmt(salvage) + '   ·   Lighthouse HP: ' + Math.ceil(keep.hp) + '/' + keep.maxHp, CX, H * 0.5 - 150);
  const bw = Math.min(560, W - 40), bx = CX - bw / 2, by = H * 0.5 - 130;
  SHOP.forEach((item, i) => {
    const y = by + i * 52;
    const lvl = item.key === 'repair' ? 0 : upg[item.key];
    const maxed = item.key !== 'repair' && lvl >= item.max;
    const cost = shopCost(item);
    const afford = salvage >= cost && !maxed && !(item.key === 'repair' && keep.hp >= keep.maxHp);
    const hover = mouse.x > bx && mouse.x < bx + bw && mouse.y > y && mouse.y < y + 44;
    ctx.fillStyle = hover && afford ? 'rgba(70,90,140,0.55)' : 'rgba(20,30,55,0.75)';
    roundRect(bx, y, bw, 44, 8); ctx.fill();
    ctx.strokeStyle = afford ? 'rgba(255,233,168,0.5)' : 'rgba(120,140,180,0.25)';
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8edff'; ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText((i + 1) + '. ' + item.name, bx + 14, y + 19);
    ctx.fillStyle = '#9fb4d8'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(item.desc, bx + 14, y + 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = maxed ? '#7fae8a' : afford ? '#ffe9a8' : '#7788aa';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(maxed ? 'MAXED' : (item.key === 'repair' && keep.hp >= keep.maxHp ? 'FULL HP' : cost + ' salvage'), bx + bw - 14, y + 27);
    if (item.key !== 'repair') {
      ctx.fillStyle = '#ffd76a'; ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Lv ' + lvl + '/' + item.max, bx + bw - 110, y + 27);
    }
  });
  ctx.textAlign = 'center';
  const pulse = 0.65 + 0.35 * Math.sin(time * 3);
  ctx.fillStyle = 'rgba(70,90,140,0.5)';
  roundRect(CX - 260, H * 0.5 + 198, 520, 40, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,168,0.6)'; ctx.stroke();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('—  CLICK A CARD OR PRESS 1–6 TO BUY  ·  ENTER FOR NIGHT ' + (night + 1) + '  —', CX, H * 0.5 + 222);
  ctx.globalAlpha = 1;
}

function drawEnd(win) {
  ctx.fillStyle = 'rgba(3,5,12,0.78)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#ffe9a8' : '#ff9a8a';
  ctx.font = 'bold ' + Math.min(52, W * 0.06) + 'px Georgia, serif';
  ctx.fillText(win ? 'DAWN BREAKS' : 'THE LIGHT GOES OUT', CX, H * 0.36);
  ctx.fillStyle = '#cfe6ff'; ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(win
    ? 'Ten nights held. The sun rises over a quiet sea — and the lighthouse still stands.'
    : 'The creatures overran the keep on night ' + night + '. The coast is dark again… for now.',
    CX, H * 0.36 + 36);
  ctx.fillStyle = '#e8edff'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('Score: ' + fmt(score) + '    ·    Kills: ' + kills + '    ·    Nights: ' + night + ' / 10', CX, H * 0.5);
  if (score >= best && score > 0) {
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('★ NEW BEST SCORE ★', CX, H * 0.5 + 34);
  }
  const pulse = 0.6 + 0.4 * Math.sin(time * 3);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO RETURN TO TITLE', CX, H * 0.66);
  ctx.globalAlpha = 1;
}

function drawPaused() {
  ctx.fillStyle = 'rgba(3,5,12,0.6)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8edff'; ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText('PAUSED', CX, H * 0.46);
  ctx.fillStyle = '#9fb4d8'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Press P or Esc to resume', CX, H * 0.46 + 32);
}

/* ---------------- main loop ---------------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
  drawBackground();
  drawIsland();
  if (state !== STATE.TITLE) {
    drawBeam();
    drawEnemies();
    drawLighthouse();
    drawParticles();
    drawFloats();
    if (state === STATE.PLAYING || state === STATE.PAUSED) drawHUD();
  } else {
    // title: idle lighthouse + slow sweeping beam for atmosphere
    beam.angle += dt * 0.25;
    lamp.lit = true; lamp.energy = 100;
    drawBeam();
    drawLighthouse();
    drawParticles();
  }
  if (flash > 0) { ctx.fillStyle = 'rgba(255,120,80,' + (flash * 0.25) + ')'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
  if (state === STATE.TITLE) drawTitle();
  else if (state === STATE.SHOP) drawShop();
  else if (state === STATE.GAMEOVER) drawEnd(false);
  else if (state === STATE.VICTORY) drawEnd(true);
  else if (state === STATE.PAUSED) drawPaused();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
