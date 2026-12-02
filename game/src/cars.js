// Ember Circuit — cars. One step function drives both the player and the
// AI: arcade physics (accelerate, brake, steer, drift, grass, walls) plus a
// racing-line AI that brakes for corners, picks its own line and rubber-bands
// to keep the field close for a whole race.

import { HALF_WIDTH, RUNOFF } from './config.js';
import { clamp, wrapAngle, angleTo } from './random.js';

/** Steering authority at speed: full lock at low speed, less at the top. */
function steerAuthority(speed, topSpeed) {
  const r = clamp(Math.abs(speed) / topSpeed, 0, 1);
  return 1 - 0.5 * r;
}

export class Car {
  constructor(def, opts) {
    this.def = def;
    this.name = opts.name;
    this.isPlayer = !!opts.isPlayer;
    this.body = opts.body ?? def.body;
    this.trim = opts.trim ?? def.trim;
    this.cockpit = def.cockpit;
    this.length = def.length;
    this.width = def.width;
    this.topSpeed = def.topSpeed;
    this.accel = def.accel;
    this.brake = def.brake;
    this.grip = def.grip;
    this.turnRate = def.turn;
    // AI personality (ignored for the player).
    this.pace = opts.pace ?? 1;
    this.line = opts.line ?? 0;
    this.reset(0, 0, 0);
  }

  /** Place the car at track distance `s`, lateral `side`, facing the road. */
  reset(s, side, heading) {
    this.x = 0;
    this.y = 0;
    this.heading = heading;
    this.speed = 0;
    this.slideX = 0;
    this.slideY = 0;
    this.s = s;
    this.side = side;
    this.nearIndex = 0;
    this.lap = 0;
    this.gates = 0; // checkpoints passed in order this lap (0..7)
    this.progress = 0; // lap * length + s, for ranking
    this.finished = false;
    this.finishTime = null;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.offTrack = false;
    this.scraping = false;
    this.drifting = false;
    this.drift = 0;
    this.steerSmooth = 0;
    this.boost = 1; // rubber-band factor on the effective top speed
    this.wrongWay = false;
    this.lastS = s;
    this.stuckTimer = 0;
  }

  /** Put the car on the track at distance `s`, `side` px left of centre. */
  placeOnTrack(track, s, side) {
    const p = track.pointAt(s);
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    this.x = p.x + nx * side;
    this.y = p.y + ny * side;
    this.heading = p.heading;
    this.s = track.wrap(s);
    this.side = side;
    const near = track.nearest(this.x, this.y, 0);
    this.nearIndex = near.index;
    this.lastS = this.s;
  }

  /**
   * One physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1,
   * handbrake bool } for the player, or the AI's own decision (see driveAI).
   */
  step(dt, input, track) {
    const def = this.def;
    const prevSpeed = this.speed;
    // The effective top speed: the rubber-band boost lets a rival that is
    // behind run a touch quicker than its car could alone.
    const topSpeed = def.topSpeed * (this.boost || 1);

    // Longitudinal: throttle, brake, drag, grass drag.
    if (input.throttle > 0) {
      const eff = this.offTrack ? 0.45 : 1;
      this.speed += def.accel * eff * input.throttle * dt * (1 - Math.max(0, this.speed) / topSpeed);
    }
    if (input.brake > 0) {
      if (this.speed > 5) this.speed -= def.brake * input.brake * dt;
      else this.speed -= def.accel * 0.55 * input.brake * dt; // reverse
    }
    this.speed -= this.speed * 0.12 * dt; // rolling drag
    if (this.offTrack) this.speed -= this.speed * 0.9 * dt; // grass drag
    if (this.speed < -180) this.speed = -180;

    // Steering: less authority at speed, more slide when drifting.
    // The steering itself ramps toward the input so a tap of the key does
    // not snap the car around; holding it still reaches full lock.
    const steerTarget = clamp(input.steer, -1, 1);
    this.steerSmooth += (steerTarget - this.steerSmooth) * Math.min(1, dt * 7);
    const steer = this.steerSmooth;
    const dir = this.speed >= 0 ? 1 : -1;
    const authority = steerAuthority(this.speed, topSpeed) * def.grip;
    const hardTurn = Math.abs(steer) > 0.75 && Math.abs(this.speed) > 380;
    const wantDrift = hardTurn || input.handbrake;
    this.drifting = wantDrift && Math.abs(this.speed) > 240;
    if (this.drifting) this.drift = Math.min(1, this.drift + dt * 3);
    else this.drift = Math.max(0, this.drift - dt * 4);
    const turn = steer * this.turnRate * authority * (this.drifting ? 1.25 : 1);
    this.heading += turn * dir * dt;

    // Velocity: forward plus a sideways slide that grows while drifting.
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    const slideTarget = this.drifting ? steer * Math.abs(this.speed) * 0.32 : 0;
    const px = -fy;
    const py = fx;
    const slideNow = slideTarget * this.drift;
    // Blend the slide so the car feels planted, then loose, then planted.
    this.slideX += (px * slideNow - this.slideX) * Math.min(1, dt * 6);
    this.slideY += (py * slideNow - this.slideY) * Math.min(1, dt * 6);
    if (this.drifting) this.speed -= Math.abs(this.speed) * 0.12 * dt; // drift scrubs speed

    this.x += (fx * this.speed + this.slideX) * dt;
    this.y += (fy * this.speed + this.slideY) * dt;

    // Track limits: grass, then the wall.
    const near = track.nearest(this.x, this.y, this.nearIndex);
    this.nearIndex = near.index;
    const prevS = this.s;
    this.s = near.s;
    this.side = near.side;
    this.offTrack = near.dist > HALF_WIDTH;
    // Wrong way: s falling while moving forward at speed.
    const ds = track.wrap(this.s - prevS + track.length / 2) - track.length / 2;
    if (this.speed > 120 && ds < -2) this.wrongWay = true;
    else if (this.speed > 120 && ds > 1) this.wrongWay = false;

    this.scraping = false;
    if (near.dist > HALF_WIDTH + RUNOFF) {
      // Push the car back inside the wall, then kill the part of its
      // velocity that points into the wall: the car slides along the wall
      // and keeps its forward speed instead of getting pinned to it.
      const over = near.dist - (HALF_WIDTH + RUNOFF);
      const p = track.pointAt(this.s);
      const nx = -Math.sin(p.heading);
      const ny = Math.cos(p.heading);
      const sign = near.side >= 0 ? 1 : -1;
      this.x -= nx * sign * over;
      this.y -= ny * sign * over;
      // Outward normal (from the centreline toward the car).
      const ox = nx * sign;
      const oy = ny * sign;
      const fx = Math.cos(this.heading);
      const fy = Math.sin(this.heading);
      let vx = fx * this.speed + this.slideX;
      let vy = fy * this.speed + this.slideY;
      const vn = vx * ox + vy * oy;
      if (vn > 0) {
        vx -= ox * vn;
        vy -= oy * vn;
      }
      vx *= 0.995;
      vy *= 0.995;
      this.speed = vx * fx + vy * fy;
      this.slideX = vx - fx * this.speed;
      this.slideY = vy - fy * this.speed;
      this.scraping = true;
    }

    // Stuck detection (for the AI's recovery nudge).
    if (Math.abs(this.speed) < 20 && input.throttle > 0.5) this.stuckTimer += dt;
    else this.stuckTimer = 0;

    return { speedDelta: this.speed - prevSpeed };
  }

  /**
   * AI driver: returns an input for this step. Follows a point ahead on the
   * centreline with a personal lateral offset, brakes for corners by their
   * curvature, and rubber-bands: a rival behind the player runs a touch
   * quicker, one ahead eases off, so the field stays close.
   */
  driveAI(dt, track, playerProgress, raceTime) {
    const look = 130 + Math.abs(this.speed) * 0.42;
    // Wobble the racing line slowly so rivals don't all take one groove.
    const wobble = Math.sin(raceTime * 0.45 + this.line) * 10;
    const target = track.pointAt(this.s + look);
    const nx = -Math.sin(target.heading);
    const ny = Math.cos(target.heading);
    const tx = target.x + nx * (this.line + wobble);
    const ty = target.y + ny * (this.line + wobble);
    const desired = Math.atan2(ty - this.y, tx - this.x);
    const steer = clamp(angleTo(this.heading, desired) * 2.2, -1, 1);

    // Corner speed: the sharper the bend ahead, the slower the target.
    const curve = track.curvatureAt(this.s, 90);
    let targetSpeed = this.topSpeed * this.pace;
    if (curve > 0.0016) targetSpeed = Math.min(targetSpeed, 430 - (curve - 0.0016) * 90000);
    if (curve > 0.0032) targetSpeed = Math.min(targetSpeed, 300);
    targetSpeed = Math.max(240, targetSpeed);

    // Rubber-band: the further behind the player a rival is, the quicker
    // it runs (up to +12%), and one ahead eases off (down to -8%), so the
    // field stays close for a whole race. The factor is stored on the car
    // so it lifts the effective top speed too, not just the target.
    let boost = 1;
    if (playerProgress !== null) {
      const gap = this.progress - playerProgress;
      if (gap < -260) boost = 1 + Math.min(0.12, 0.05 + (-gap - 260) / 8000);
      else if (gap > 260) boost = 1 - Math.min(0.08, 0.03 + (gap - 260) / 12000);
    }
    this.boost = boost;
    targetSpeed *= boost;
    // Lap-by-lap ramp: rivals get a little quicker as the race goes on.
    targetSpeed *= 1 + Math.min(0.06, this.lap * 0.02);

    let throttle = 0;
    let brake = 0;
    if (this.speed < targetSpeed) throttle = 1;
    else if (this.speed > targetSpeed + 40) brake = 0.8;
    else throttle = 0.25;

    // Recovery: if wedged against a wall, reverse out briefly.
    if (this.stuckTimer > 0.7) {
      throttle = 0;
      brake = 1;
    }
    return { throttle, brake, steer, handbrake: false };
  }
}

/** Simple car-vs-car push-apart, run after every step. Positions only: the
 * cars nudge each other out of the way, but no speed is taken — averaging
 * speeds on every overlapping step used to grind a bunched pack to a
 * crawl, since the penalty compounded 60 times a second. */
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = (a.length + b.length) / 2 - 6;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
  }
}
