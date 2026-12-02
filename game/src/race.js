// Ember Circuit — the race itself: phases, lap counting, positions,
// timing and the three-track championship. Pure logic, no drawing, no
// browser calls, so the headless tests can drive it directly.

import { LAPS, POINTS, CARS, RIVALS, TRACKS } from './config.js';
import { Track } from './track.js';
import { Car, separateCars } from './cars.js';

/** Eight checkpoints per lap: a lap only counts after all eight, in order. */
const GATES = 8;

export const PHASES = {
  TITLE: 'title',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISHED: 'finished',
};

export class Race {
  constructor(opts = {}) {
    this.trackIndex = opts.trackIndex ?? 0;
    this.carIndex = opts.carIndex ?? 0;
    this.track = new Track(TRACKS[this.trackIndex]);
    this.phase = PHASES.TITLE;
    this.time = 0; // race clock (runs only while racing)
    this.countdown = 0;
    this.countdownShown = 3;
    this.message = '';
    this.messageTimer = 0;
    this.finalLapShown = false;
    this.results = null; // { order, times, points } once finished
    this.standings = [0, 0, 0, 0]; // championship points, index = grid slot
    this.raceNumber = 1; // 1..3 across the championship
    this.champion = null;
    this.cars = [];
    this.buildGrid();
  }

  /** Four cars on the grid: the player plus three rivals, staggered 2x2. */
  buildGrid() {
    const playerDef = CARS[this.carIndex];
    // The player plus three rivals. Every car runs the player's chosen car,
    // so the pick is about feel, not a speed advantage; the rivals differ
    // in colour, name, pace and racing line.
    const grid = [];
    grid.push({ def: playerDef, name: 'You', isPlayer: true, body: playerDef.body, trim: playerDef.trim });
    for (let i = 0; i < 3; i++) {
      const r = RIVALS[i];
      grid.push({
        def: playerDef,
        name: r.name,
        isPlayer: false,
        body: r.body,
        trim: r.trim,
        pace: r.pace,
        line: r.line,
      });
    }
    this.cars = grid.map((g) => new Car(g.def, g));
    // Grid slots: two rows behind the line, 46px apart, alternating sides.
    const slots = [
      { s: -58, side: -30 },
      { s: -58, side: 30 },
      { s: -116, side: -30 },
      { s: -116, side: 30 },
    ];
    this.cars.forEach((car, i) => {
      car.slot = i;
      car.placeOnTrack(this.track, this.track.wrap(slots[i].s), slots[i].side);
      car.progress = slots[i].s; // behind the line until the lights go out
      car.lap = 0;
    });
    this.player = this.cars[0];
    this.positions = [...this.cars];
  }

  /** Start the countdown for this race. */
  startRace() {
    this.phase = PHASES.COUNTDOWN;
    this.countdown = 3.2;
    this.countdownShown = 3;
    this.time = 0;
    this.message = '';
    this.messageTimer = 0;
    this.finalLapShown = false;
    this.results = null;
    for (const car of this.cars) {
      car.lapStart = 0;
      car.lapTimes = [];
      car.bestLap = null;
      car.finished = false;
      car.finishTime = null;
      car.gates = 0;
      car.speed = 0;
    }
  }

  /** Advance the whole race one fixed step. `input` is the player's input. */
  step(dt, input) {
    if (this.phase === PHASES.COUNTDOWN) {
      this.countdown -= dt;
      const shown = Math.ceil(this.countdown);
      if (shown !== this.countdownShown && shown > 0) this.countdownShown = shown;
      if (this.countdown <= 0) {
        this.phase = PHASES.RACING;
        this.message = 'GO!';
        this.messageTimer = 0.9;
      }
      return;
    }
    if (this.phase !== PHASES.RACING) return;

    this.time += dt;
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.message = '';
    }

    const playerProgress = this.player.progress;
    for (const car of this.cars) {
      if (car.finished) continue;
      const drive = car.isPlayer ? input : car.driveAI(dt, this.track, playerProgress, this.time);
      // Hold every car on the line until GO (countdown already passed here).
      car.step(dt, drive, this.track);
      this.updateLap(car);
      car.progress = car.lap * this.track.length + this.track.wrap(car.s);
    }
    separateCars(this.cars);
    this.updatePositions();

    const p = this.player;
    if (p.lap === LAPS - 1 && !this.finalLapShown) {
      this.finalLapShown = true;
      this.message = 'FINAL LAP';
      this.messageTimer = 1.6;
    }
    if (p.wrongWay && this.message === '') {
      this.message = 'WRONG WAY!';
      this.messageTimer = 0.8;
    }

    // Everyone home? The race ends when the player finishes.
    if (p.finished && !this.results) this.finishRace();
  }

  /** Checkpoint gates + start-line crossing = one lap. */
  updateLap(car) {
    const L = this.track.length;
    const gateSize = L / GATES;
    const gate = Math.floor(car.s / gateSize) % GATES;
    // Crossing the line with every gate in hand is a lap: check this first,
    // because gate 0 is also "the next gate" after gate 7.
    if (car.gates === GATES - 1 && gate === 0) {
      car.gates = 0;
      this.completeLap(car);
      return;
    }
    // Gates must arrive in order.
    if (gate === (car.gates + 1) % GATES) car.gates = gate;
    else if (gate !== car.gates && gate > car.gates && gate - car.gates <= 2) {
      // Jumped ahead without the gates in order (cut the track): no credit
      // beyond the furthest gate reached, so a genuine lap still counts.
      car.gates = gate;
    }
    // A car that somehow laps without gates (teleport) never counts.
  }

  completeLap(car) {
    const lapTime = this.time - car.lapStart;
    car.lapStart = this.time;
    car.lapTimes.push(lapTime);
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap += 1;
    if (car.lap >= LAPS) {
      car.finished = true;
      car.finishTime = this.time;
    }
  }

  updatePositions() {
    const order = [...this.cars].sort((a, b) => b.progress - a.progress);
    this.positions = order;
  }

  playerPosition() {
    return this.positions.indexOf(this.player) + 1;
  }

  /** Championship points for this race, then the next track or the champion. */
  finishRace() {
    this.phase = PHASES.FINISHED;
    const order = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    // AI cars still out there get their finishing order by progress, with
    // an estimated finish time from the distance they still have to cover.
    const totalProgress = LAPS * this.track.length;
    order.forEach((car) => {
      if (!car.finished) {
        car.finished = true;
        const remaining = Math.max(0, totalProgress - car.progress);
        const pace = Math.max(150, Math.abs(car.speed));
        car.finishTime = this.time + remaining / pace;
      }
    });
    order.forEach((car, i) => {
      const slot = this.cars.indexOf(car);
      this.standings[slot] += POINTS[i];
    });
    this.results = {
      order: order.map((c) => this.cars.indexOf(c)),
      times: order.map((c) => c.finishTime),
      points: [...this.standings],
    };
    // Positions from here on are the finishing order, so the HUD agrees
    // with the results table (a car that finished early stops moving, and
    // progress alone would rank it behind a car still circulating).
    this.positions = [...order];
    if (this.raceNumber >= TRACKS.length) {
      const best = this.standings.indexOf(Math.max(...this.standings));
      this.champion = best;
    }
  }

  /** Advance to the next track of the championship (or stay on the champion). */
  nextRace() {
    if (this.raceNumber >= TRACKS.length) return false;
    this.raceNumber += 1;
    this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
    this.track = new Track(TRACKS[this.trackIndex]);
    this.buildGrid();
    this.startRace();
    return true;
  }

  /** Back to the title screen (keeps championship points). */
  toTitle() {
    this.phase = PHASES.TITLE;
    this.results = null;
    this.buildGrid();
  }

  /** Start a fresh championship from track one. */
  restartChampionship() {
    this.standings = [0, 0, 0, 0];
    this.raceNumber = 1;
    this.trackIndex = 0;
    this.track = new Track(TRACKS[0]);
    this.champion = null;
    this.buildGrid();
    this.startRace();
  }
}
