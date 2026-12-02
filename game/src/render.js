// Ember Circuit — everything on screen: the track, the cars, the particles
// and every menu. One canvas, one logical 1280x720 space; the camera follows
// the player while racing and pulls back to show the whole circuit on the
// title screen. Buttons are hit-tested in logical coordinates by main.js.

import { VIEW, HALF_WIDTH, LAPS, TRACKS, CARS, PALETTE, FONT, BEST_KEY } from './config.js';
import { PHASES } from './race.js';
import { makeRng, clamp, range } from './random.js';

const TAU = Math.PI * 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buttons = []; // {id, x, y, w, h} in logical coords, rebuilt each frame
    this.particles = [];
    this.skids = [];
    this.camX = 0;
    this.camY = 0;
    this.zoom = 1;
    this.decorCache = new Map(); // track id -> decorations
    this.mouseX = -1;
    this.mouseY = -1;
  }

  /** Decorations for a track, placed off the asphalt by a coarse distance check. */
  decorFor(track) {
    if (this.decorCache.has(track.id)) return this.decorCache.get(track.id);
    const rng = makeRng(1234 + track.id.length * 77 + track.def.points.length);
    const b = track.bounds();
    const items = [];
    const coarse = [];
    for (let i = 0; i < track.count; i += 6) coarse.push(track.pts[i]);
    const farFromRoad = (x, y, min) => {
      for (const p of coarse) {
        const dx = p.x - x;
        const dy = p.y - y;
        if (dx * dx + dy * dy < min * min) return false;
      }
      return true;
    };
    for (let i = 0; i < 420 && items.length < 130; i++) {
      const x = range(rng, b.minX - 120, b.maxX + 120);
      const y = range(rng, b.minY - 120, b.maxY + 120);
      if (!farFromRoad(x, y, 150)) continue;
      // Keep decorations from piling onto each other (stands are wide).
      let crowded = false;
      for (const it of items) {
        const dx = it.x - x;
        const dy = it.y - y;
        if (dx * dx + dy * dy < 150 * 150) { crowded = true; break; }
      }
      if (crowded) continue;
      const r = rng();
      items.push({
        kind: r < 0.55 ? 'tree' : r < 0.8 ? 'tyres' : r < 0.92 ? 'bush' : 'stand',
        x, y, s: range(rng, 0.8, 1.4), rot: rng() * TAU,
      });
    }
    this.decorCache.set(track.id, items);
    return items;
  }

  spawnSmoke(x, y) {
    if (this.particles.length > 220) return;
    this.particles.push({ kind: 'smoke', x, y, vx: range(Math.random, -14, 14), vy: range(Math.random, -14, 14), life: 0.7, max: 0.7, size: 7 });
  }

  spawnSparks(x, y, heading) {
    if (this.particles.length > 220) return;
    for (let i = 0; i < 3; i++) {
      const a = heading + (Math.random() - 0.5) * 1.8 + Math.PI;
      const sp = 120 + Math.random() * 160;
      this.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35, max: 0.35, size: 2 });
    }
  }

  addSkid(x, y, heading) {
    this.skids.push({ x, y, heading, alpha: 0.5 });
    if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
  }

  stepParticles(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') p.size += 26 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.skids) s.alpha -= dt * 0.08;
    this.skids = this.skids.filter((s) => s.alpha > 0.03);
  }

  /** Frame entry: clear, set camera, draw world, then HUD and menus. */
  render(race, input, ui) {
    const ctx = this.ctx;
    const { width: W, height: H } = VIEW;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.buttons = [];
    this.mouseX = input.mouseX * (W / this.canvas.getBoundingClientRect().width);
    this.mouseY = input.mouseY * (H / this.canvas.getBoundingClientRect().height);

    const player = race.player;
    const track = race.track;
    if (race.phase === PHASES.TITLE) {
      this.zoomToTrack(track);
    } else {
      // Follow the player, easing the camera so it never snaps.
      const targetZoom = race.phase === PHASES.COUNTDOWN ? 0.92 : 1.0;
      this.zoom += (targetZoom - this.zoom) * 0.08;
      this.camX += (player.x - this.camX) * 0.14;
      this.camY += (player.y - this.camY) * 0.14;
    }
    ctx.save();
    const zx = W / 2 - this.camX * this.zoom;
    const zy = H / 2 - this.camY * this.zoom;
    ctx.setTransform(this.zoom, 0, 0, this.zoom, zx, zy);
    this.drawWorld(race);
    ctx.restore();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (race.phase === PHASES.TITLE) this.drawTitle(race, ui);
    else this.drawHud(race, ui);
    if (race.phase === PHASES.COUNTDOWN) this.drawCountdown(race);
    if (race.phase === PHASES.FINISHED) this.drawResults(race, ui);
    if (ui.paused) this.drawPaused(race);
  }

  zoomToTrack(track) {
    const b = track.bounds();
    const pad = 190;
    const w = b.maxX - b.minX + pad * 2;
    const h = b.maxY - b.minY + pad * 2;
    this.zoom = Math.min(VIEW.width / w, VIEW.height / h);
    this.camX = (b.minX + b.maxX) / 2;
    this.camY = (b.minY + b.maxY) / 2;
  }

  drawWorld(race) {
    const ctx = this.ctx;
    const track = race.track;
    const b = track.bounds();
    const pad = 320;

    // Grass everywhere the camera can see, then two-tone patches.
    ctx.fillStyle = PALETTE.grassA;
    ctx.fillRect(b.minX - 2200, b.minY - 2200, b.maxX - b.minX + 4400, b.maxY - b.minY + 4400);
    ctx.fillStyle = PALETTE.grassB;
    const rng = makeRng(99);
    for (let i = 0; i < 60; i++) {
      const x = range(rng, b.minX - pad, b.maxX + pad);
      const y = range(rng, b.minY - pad, b.maxY + pad);
      ctx.beginPath();
      ctx.ellipse(x, y, 90 + rng() * 160, 50 + rng() * 90, rng() * TAU, 0, TAU);
      ctx.fill();
    }
    for (const d of this.decorFor(track)) this.drawDecor(d);

    // Asphalt: one thick stroke along the centreline, then its edges.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    track.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = HALF_WIDTH * 2;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = HALF_WIDTH * 2 + 10;
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Curbs: red/white dashes hugging both edges.
    this.drawCurb(track, HALF_WIDTH + 4);
    this.drawCurb(track, -(HALF_WIDTH + 4));

    // Centre dashes.
    ctx.beginPath();
    track.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = PALETTE.centreDash;
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Start/finish: a checkered band across the road at s = 0.
    this.drawStartLine(track);

    // Skid marks, then cars (player last, on top).
    for (const s of this.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.heading);
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = '#14151a';
      ctx.fillRect(-14, -9, 28, 5);
      ctx.fillRect(-14, 4, 28, 5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    const order = [...race.cars].sort((a, c) => (a.isPlayer ? 1 : -1));
    for (const car of order) this.drawCar(car);

    // Particles.
    for (const p of this.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'smoke') {
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = '#e8e8e8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#ffb03a';
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawCurb(track, offset) {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < track.count; i++) {
      const p = track.pts[i];
      const q = track.pts[(i + 1) % track.count];
      const h = Math.atan2(q.y - p.y, q.x - p.x);
      const nx = -Math.sin(h) * offset;
      const ny = Math.cos(h) * offset;
      const x = p.x + nx;
      const y = p.y + ny;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = PALETTE.curbRed;
    ctx.lineWidth = 9;
    ctx.setLineDash([22, 22]);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.curbWhite;
    ctx.setLineDash([22, 22]);
    ctx.lineDashOffset = 22;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  drawStartLine(track) {
    const ctx = this.ctx;
    const p = track.pointAt(0);
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    const cols = 8;
    const rows = 2;
    const w = (HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const along = (r - 0.5) * 10;
        const lat = -HALF_WIDTH + c * w;
        const x = p.x + Math.cos(p.heading) * along + nx * lat;
        const y = p.y + Math.sin(p.heading) * along + ny * lat;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f2f2f2' : '#141414';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.heading);
        ctx.fillRect(0, 0, 10, w + 1);
        ctx.restore();
      }
    }
  }

  drawDecor(d) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.scale(d.s, d.s);
    if (d.kind === 'tree') {
      ctx.fillStyle = '#5d4326';
      ctx.beginPath();
      ctx.arc(4, 8, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2f5d27';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3f7a33';
      ctx.beginPath();
      ctx.arc(-6, -6, 14, 0, TAU);
      ctx.fill();
    } else if (d.kind === 'tyres') {
      ctx.fillStyle = PALETTE.tyre;
      for (const [dx, dy] of [[-14, 0], [14, 0], [0, -12], [0, 12]]) {
        ctx.beginPath();
        ctx.arc(dx, dy, 11, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#3a3d46';
        ctx.beginPath();
        ctx.arc(dx, dy, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = PALETTE.tyre;
      }
    } else if (d.kind === 'bush') {
      ctx.fillStyle = '#3a6b2f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 16, 0, 0, TAU);
      ctx.fill();
    } else {
      // Grandstand: a striped block facing the road.
      ctx.fillStyle = '#5b606e';
      ctx.fillRect(-52, -26, 104, 52);
      ctx.fillStyle = '#d8d2c0';
      for (let i = -2; i <= 2; i++) ctx.fillRect(-48 + i * 20, -20, 12, 40);
      ctx.fillStyle = '#2c2e36';
      ctx.fillRect(-52, -26, 104, 8);
    }
    ctx.restore();
  }

  drawCar(car) {
    const ctx = this.ctx;
    const def = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 4, def.length / 2, def.width / 2 + 2, car.heading, 0, TAU);
    ctx.fill();
    ctx.rotate(car.heading);
    // Wheels.
    ctx.fillStyle = '#101116';
    const wl = def.length * 0.28;
    const ww = def.width / 2 - 2;
    for (const [wx, wy] of [[-wl, -ww], [wl, -ww], [-wl, ww], [wl, ww]]) {
      roundRect(ctx, wx - 8, wy - 4, 16, 8, 2);
      ctx.fill();
    }
    // Body: nose tapers, tail carries the wing. Silhouettes differ by car.
    const L = def.length;
    const Wd = def.width;
    ctx.beginPath();
    ctx.moveTo(-L / 2, -Wd / 2 + 3);
    ctx.lineTo(L * 0.18, -Wd / 2);
    ctx.quadraticCurveTo(L / 2 - 2, -Wd * 0.32, L / 2, 0);
    ctx.quadraticCurveTo(L / 2 - 2, Wd * 0.32, L * 0.18, Wd / 2);
    ctx.lineTo(-L / 2, Wd / 2 - 3);
    ctx.quadraticCurveTo(-L / 2 - 4, 0, -L / 2, -Wd / 2 + 3);
    ctx.closePath();
    ctx.fillStyle = car.body;
    ctx.fill();
    ctx.strokeStyle = car.trim;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Cockpit + stripe.
    ctx.fillStyle = car.cockpit;
    roundRect(ctx, -2, -Wd / 2 + 5, L * 0.26, Wd - 10, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(L * 0.1, -2, L * 0.22, 4);
    // Rear wing.
    ctx.fillStyle = car.trim;
    roundRect(ctx, -L / 2 - 2, -Wd / 2 - 1, 7, Wd + 2, 2);
    ctx.fill();
    // Number roundel on the roof.
    ctx.fillStyle = '#f4f1e6';
    ctx.beginPath();
    ctx.arc(-L * 0.16, 0, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#141414';
    ctx.font = 'bold 9px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.carNumber(car)), -L * 0.16, 0.5);
    ctx.restore();
  }

  carNumber(car) {
    // Grid slot + 1, so the numbers on the cars match the standings.
    return (car.slot ?? 0) + 1;
  }

  // ---------- HUD ----------

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  text(str, x, y, size, color, align = 'left', weight = '600') {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  drawHud(race, ui) {
    const ctx = this.ctx;
    const p = race.player;
    const pos = race.playerPosition();
    const lap = Math.min(p.lap + 1, LAPS);

    // Top-left: lap + position.
    this.panel(16, 14, 208, 78);
    this.text(`LAP ${lap}/${LAPS}`, 30, 44, 24, PALETTE.text, 'left', '800');
    this.text(`P${pos}`, 150, 48, 34, pos === 1 ? PALETTE.accent : PALETTE.text, 'left', '800');
    this.text('/ 4', 188, 46, 16, PALETTE.muted, 'left', '600');
    this.text(p.finished ? 'FINISHED' : `RACE ${race.raceNumber}/3`, 30, 76, 13, PALETTE.muted);

    // Top-centre: race time + best lap.
    this.panel(500, 14, 280, 78);
    this.text(fmtTime(race.time), 640, 46, 26, PALETTE.text, 'center', '800');
    const best = bestLapText(p);
    this.text(`BEST ${best}`, 640, 74, 13, PALETTE.muted, 'center', '600');

    // Top-right: championship points — yours big, the leader small.
    const leaderSlot = race.standings.indexOf(Math.max(...race.standings));
    const leaderCar = race.cars[leaderSlot];
    this.panel(1056, 14, 208, 78);
    this.text('YOUR POINTS', 1070, 36, 12, PALETTE.muted, 'left', '700');
    this.text(String(race.standings[0]), 1070, 68, 26, PALETTE.accent, 'left', '800');
    this.text(`LEADER ${leaderCar.isPlayer ? 'YOU' : leaderCar.name.toUpperCase()} ${race.standings[leaderSlot]}`, 1130, 62, 12, PALETTE.muted, 'left', '600');

    // Bottom-right: speed.
    const kmh = Math.round(Math.abs(p.speed) * 0.36);
    this.panel(1064, 596, 200, 108);
    this.text(String(kmh), 1164, 668, 52, p.offTrack ? PALETTE.bad : PALETTE.text, 'center', '800');
    this.text('km/h', 1164, 692, 14, PALETTE.muted, 'center', '600');

    // Bottom-left: minimap.
    this.drawMinimap(race);

    // Centre message (GO!, FINAL LAP, WRONG WAY).
    if (race.message) {
      ctx.font = `800 44px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = race.message === 'WRONG WAY!' ? PALETTE.bad : PALETTE.accent;
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 12;
      ctx.fillText(race.message, 640, 200);
      ctx.shadowBlur = 0;
    }

    // Bottom-centre hints.
    this.text('Arrows / WASD drive · Space handbrake · P pause · M sound', 640, 706, 12, 'rgba(244,241,230,0.6)', 'center', '500');

    // Off-track warning.
    if (p.offTrack && race.phase === 'racing') {
      this.text('OFF TRACK — back on the asphalt!', 640, 120, 18, PALETTE.bad, 'center', '700');
    }
    void ui;
  }

  drawMinimap(race) {
    const ctx = this.ctx;
    const track = race.track;
    const b = track.bounds();
    const x0 = 16;
    const y0 = 560;
    const w = 210;
    const h = 144;
    this.panel(x0, y0, w, h);
    const sx = (w - 24) / (b.maxX - b.minX);
    const sy = (h - 24) / (b.maxY - b.minY);
    const s = Math.min(sx, sy);
    const ox = x0 + 12 + ((w - 24) - (b.maxX - b.minX) * s) / 2 - b.minX * s;
    const oy = y0 + 12 + ((h - 24) - (b.maxY - b.minY) * s) / 2 - b.minY * s;
    ctx.beginPath();
    track.pts.forEach((p, i) => {
      const x = ox + p.x * s;
      const y = oy + p.y * s;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#9aa0ad';
    ctx.lineWidth = 5;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffffff' : car.body;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 4, 0, TAU);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  drawCountdown(race) {
    const ctx = this.ctx;
    // Lights come on one per second: 3, then 2, then 1, then GO.
    const lights = [0, 1, 2].map((i) => race.countdown <= 3.2 - i * 1.0);
    const cx = 640;
    const cy = 168; // high up, clear of the cars on the grid
    ctx.fillStyle = 'rgba(10,10,14,0.55)';
    roundRect(ctx, cx - 150, cy - 46, 300, 92, 14);
    ctx.fill();
    lights.forEach((on, i) => {
      ctx.beginPath();
      ctx.arc(cx - 90 + i * 90, cy, 30, 0, TAU);
      ctx.fillStyle = on ? '#ff3b30' : '#3a1512';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (on) {
        ctx.beginPath();
        ctx.arc(cx - 90 + i * 90, cy, 18, 0, TAU);
        ctx.fillStyle = '#ff6b61';
        ctx.fill();
      }
    });
    this.text(TRACKS[race.trackIndex].name, cx, cy + 84, 22, PALETTE.text, 'center', '800');
    this.text('Lights out in a moment — hold the throttle', cx, cy + 110, 13, PALETTE.muted, 'center', '500');
  }

  // ---------- Menus ----------

  button(id, x, y, w, h, label, opts = {}) {
    const ctx = this.ctx;
    const hover = this.mouseX >= x && this.mouseX <= x + w && this.mouseY >= y && this.mouseY <= y + h;
    const active = !!opts.active;
    ctx.fillStyle = active ? PALETTE.accent : hover ? 'rgba(255,176,58,0.28)' : 'rgba(255,255,255,0.08)';
    roundRect(ctx, x, y, w, h, 9);
    ctx.fill();
    ctx.strokeStyle = active ? PALETTE.accent : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    this.text(label, x + w / 2, y + h / 2 + (opts.size ? opts.size * 0.36 : 6), opts.size ?? 17, active ? '#1a1206' : PALETTE.text, 'center', '700');
    this.buttons.push({ id, x, y, w, h });
    return hover;
  }

  drawTitle(race, ui) {
    const ctx = this.ctx;
    // Dim the track a touch so the menu reads.
    ctx.fillStyle = 'rgba(12,8,12,0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    this.text('EMBER CIRCUIT', 640, 92, 64, PALETTE.text, 'center', '800');
    this.text('a sunset grand prix · three tracks · four cars · three laps', 640, 124, 17, PALETTE.accent, 'center', '600');

    // Track select (left) and car select (right).
    this.panel(120, 160, 440, 300);
    this.text('CHOOSE A TRACK', 140, 192, 15, PALETTE.muted, 'left', '700');
    TRACKS.forEach((t, i) => {
      const y = 206 + i * 82;
      const active = ui.trackIndex === i;
      this.button(`track-${i}`, 136, y, 408, 68, '', { active });
      ctx.fillStyle = '#ff9a5c';
      ctx.beginPath();
      ctx.arc(160, y + 34, 12, 0, TAU);
      ctx.fill();
      const nameColor = active ? '#1a1206' : PALETTE.text;
      const blurbColor = active ? 'rgba(26,18,6,0.7)' : PALETTE.muted;
      this.text(t.name, 184, y + 30, 19, nameColor, 'left', '700');
      this.text(t.blurb, 184, y + 54, 12.5, blurbColor, 'left', '500');
    });

    this.panel(720, 160, 440, 300);
    this.text('CHOOSE YOUR CAR', 740, 192, 15, PALETTE.muted, 'left', '700');
    CARS.forEach((c, i) => {
      const y = 206 + i * 62;
      const active = ui.carIndex === i;
      this.button(`car-${i}`, 736, y, 408, 52, '', { active });
      ctx.fillStyle = c.body;
      roundRect(ctx, 752, y + 16, 34, 20, 5);
      ctx.fill();
      const nameColor = active ? '#1a1206' : PALETTE.text;
      const blurbColor = active ? 'rgba(26,18,6,0.7)' : PALETTE.muted;
      this.text(c.name, 800, y + 26, 17, nameColor, 'left', '700');
      this.text(c.blurb, 800, y + 44, 11.5, blurbColor, 'left', '500');
    });

    this.button('start', 490, 486, 300, 64, 'START RACE  ▶', { size: 22 });
    this.text('Arrows / WASD — steer & throttle · S / ↓ — brake & reverse · Space — handbrake', 640, 586, 14, PALETTE.muted, 'center', '500');
    this.text('1 / 2 / 3 — pick a track · P — pause · M — sound · R — restart race', 640, 610, 14, PALETTE.muted, 'center', '500');
    const best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (best > 0) this.text(`Best lap here: ${fmtTime(best / 1000)}`, 640, 640, 14, PALETTE.good, 'center', '600');
    void race;
  }

  drawResults(race, ui) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(12,8,12,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const res = race.results;
    const champ = race.champion !== null;
    this.panel(390, 90, 500, 470);
    this.text(champ ? 'CHAMPION!' : 'RACE OVER', 640, 140, 40, PALETTE.accent, 'center', '800');
    this.text(TRACKS[race.trackIndex].name, 640, 170, 17, PALETTE.muted, 'center', '600');

    if (champ) {
      const name = race.cars[race.champion].isPlayer ? 'YOU' : race.cars[race.champion].name;
      this.text(`${name} win${race.cars[race.champion].isPlayer ? '' : 's'} the Ember Circuit!`, 640, 206, 20, PALETTE.text, 'center', '700');
    }

    // Standings rows.
    res.order.forEach((slot, i) => {
      const car = race.cars[slot];
      const y = 226 + i * 52;
      const isPlayer = car.isPlayer;
      ctx.fillStyle = isPlayer ? 'rgba(255,176,58,0.16)' : 'rgba(255,255,255,0.04)';
      roundRect(ctx, 410, y, 460, 44, 8);
      ctx.fill();
      this.text(`${i + 1}`, 430, y + 29, 20, i === 0 ? PALETTE.accent : PALETTE.text, 'left', '800');
      ctx.fillStyle = car.body;
      roundRect(ctx, 462, y + 12, 30, 18, 4);
      ctx.fill();
      this.text(car.isPlayer ? 'You' : car.name, 506, y + 29, 18, PALETTE.text, 'left', '700');
      this.text(fmtTime(res.times[i]), 636, y + 29, 16, PALETTE.muted, 'left', '600');
      this.text(`${res.points[slot]} pts`, 852, y + 29, 16, PALETTE.text, 'right', '700');
    });

    const p = race.player;
    if (p.bestLap !== null) {
      this.text(`Your best lap: ${fmtTime(p.bestLap)}`, 640, 452, 15, PALETTE.good, 'center', '600');
    }
    const y = 486;
    if (champ) {
      this.button('again', 430, y, 200, 48, 'RACE AGAIN');
      this.button('title', 650, y, 200, 48, 'TITLE SCREEN');
    } else {
      this.button('next', 430, y, 200, 48, 'NEXT TRACK  ▶');
      this.button('title', 650, y, 200, 48, 'TITLE SCREEN');
    }
    void ui;
  }

  drawPaused(race) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(12,8,12,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    this.text('PAUSED', 640, 330, 56, PALETTE.text, 'center', '800');
    this.text('P — resume · R — restart race · T — title screen', 640, 372, 16, PALETTE.muted, 'center', '500');
    void race;
  }
}

/** Format seconds as M:SS.mmm. */
export function fmtTime(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function bestLapText(p) {
  if (p.bestLap !== null) return fmtTime(p.bestLap);
  const best = Number(localStorage.getItem(BEST_KEY) || 0);
  if (best > 0) return fmtTime(best / 1000);
  return '--:--.---';
}
