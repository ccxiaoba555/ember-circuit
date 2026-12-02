// Ember Circuit — entry point: the loop, the UI wiring and the screen
// reader line. The game runs on a fixed 60 Hz simulation step; rendering
// follows the display. Nothing here fetches over the network.

import { VIEW, STEP, TRACKS, CARS, BEST_KEY } from './config.js';
import { Track } from './track.js';
import { Race, PHASES } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot'); // start | play | end (screenshots only)
const seed = Number(params.get('seed') || 1);

const race = new Race({ trackIndex: 0, carIndex: 0 });
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const audio = new AudioEngine();

// Read-only handle for automated play-tests (live CDP checks drive the
// game through real key events and read the state back through this).
window.__ember = { race };

// UI state: what the title screen has selected (the race itself keeps its
// own copies once it starts).
const ui = {
  trackIndex: 0,
  carIndex: 0,
  paused: false,
};

// Deterministic screenshots: fix the seed, run the sim, render one frame.
let shotDone = false;
if (shot) {
  Math.random = (() => {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  applyShot(race, shot);
  ui.trackIndex = race.trackIndex;
  ui.carIndex = race.carIndex;
  renderer.camX = race.player.x;
  renderer.camY = race.player.y;
  renderer.render(race, input, ui);
  shotDone = true;
  document.title = `Ember Circuit — shot ${shot} ready`;
}

let last = performance.now();
let acc = 0;
let lastPhase = race.phase;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function announcePhase() {
  if (race.phase === PHASES.TITLE) {
    setStatus('Ember Circuit title screen. Choose a track and a car, then start the race.');
  } else if (race.phase === PHASES.COUNTDOWN) {
    setStatus('Race starting. Lights out in a moment.');
  } else if (race.phase === PHASES.RACING) {
    setStatus(`Racing. Lap ${Math.min(race.player.lap + 1, 3)} of 3, position ${race.playerPosition()} of 4.`);
  } else if (race.phase === PHASES.FINISHED) {
    const pos = race.results ? race.results.order.indexOf(0) + 1 : 4;
    setStatus(`Race over. You finished position ${pos} of 4.`);
  }
}

/** Clicks on menu buttons, in logical coordinates. */
function handleClick(click) {
  if (!click) return;
  const rect = canvas.getBoundingClientRect();
  const x = click.x * (VIEW.width / rect.width);
  const y = click.y * (VIEW.height / rect.height);
  for (const b of renderer.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      clickButton(b.id);
      break;
    }
  }
}

function clickButton(id) {
  audio.ensure();
  if (id.startsWith('track-')) {
    ui.trackIndex = Number(id.slice(6));
    race.trackIndex = ui.trackIndex;
    race.track = new Track(TRACKS[ui.trackIndex]);
    race.buildGrid();
    return;
  }
  if (id.startsWith('car-')) {
    ui.carIndex = Number(id.slice(4));
    race.carIndex = ui.carIndex;
    race.buildGrid();
    return;
  }
  if (id === 'start') {
    race.trackIndex = ui.trackIndex;
    race.carIndex = ui.carIndex;
    race.raceNumber = 1;
    race.standings = [0, 0, 0, 0];
    race.champion = null;
    race.track = new Track(TRACKS[ui.trackIndex]);
    race.buildGrid();
    race.startRace();
    announcePhase();
    return;
  }
  if (id === 'next') {
    if (race.nextRace()) announcePhase();
    return;
  }
  if (id === 'again') {
    race.restartChampionship();
    announcePhase();
    return;
  }
  if (id === 'title') {
    race.toTitle();
    ui.trackIndex = race.trackIndex;
    ui.carIndex = race.carIndex;
    announcePhase();
  }
}

function frame(now) {
  const dtMs = Math.min(100, now - last);
  last = now;
  acc += dtMs / 1000;

  // Global keys.
  if (input.hit('m')) {
    audio.setMuted(!audio.muted);
  }
  if (input.hit('p') && (race.phase === PHASES.RACING || race.phase === PHASES.COUNTDOWN)) {
    ui.paused = !ui.paused;
  }
  if (input.hit('r') && race.phase !== PHASES.TITLE) {
    ui.paused = false;
    race.buildGrid();
    race.startRace();
    announcePhase();
  }
  if (input.hit('t') && race.phase !== PHASES.TITLE) {
    ui.paused = false;
    race.toTitle();
    announcePhase();
  }
  if (race.phase === PHASES.TITLE) {
    for (let i = 0; i < TRACKS.length; i++) {
      if (input.hit(String(i + 1))) {
        ui.trackIndex = i;
        race.trackIndex = i;
        race.track = new Track(TRACKS[i]);
        race.buildGrid();
      }
    }
    if (input.hit('Enter') || input.hit(' ')) {
      clickButton('start');
    }
  }
  if (race.phase === PHASES.FINISHED && input.hit('Enter')) {
    clickButton(race.champion !== null ? 'again' : 'next');
  }

  handleClick(input.consumeClick());

  // Fixed-step simulation (paused: the world holds still).
  if (!ui.paused) {
    while (acc >= STEP) {
      const drive = input.drive();
      const prevPhase = race.phase;
      const before = race.countdownShown;
      race.step(STEP, drive);
      if (race.phase === PHASES.COUNTDOWN && race.countdownShown !== before) {
        audio.ensure();
        audio.countdownTick(false);
      }
      if (prevPhase === PHASES.COUNTDOWN && race.phase === PHASES.RACING) {
        audio.ensure();
        audio.countdownTick(true); // the GO beep
      }
      // Particles + skid marks from what the cars just did.
      for (const car of race.cars) {
        if (car.drifting) {
          renderer.spawnSmoke(car.x - Math.cos(car.heading) * 18, car.y - Math.sin(car.heading) * 18);
          renderer.addSkid(car.x, car.y, car.heading);
        }
        if (car.scraping) {
          renderer.spawnSparks(car.x, car.y, car.heading);
        }
      }
      renderer.stepParticles(STEP);
      acc -= STEP;
    }
  } else {
    acc = 0;
  }

  // Best lap: keep the fastest lap of the session in this browser.
  const p = race.player;
  if (p.bestLap !== null) {
    const stored = Number(localStorage.getItem(BEST_KEY) || 0);
    if (stored === 0 || p.bestLap * 1000 < stored) {
      localStorage.setItem(BEST_KEY, String(Math.round(p.bestLap * 1000)));
    }
  }

  // Sound follows the player.
  if (race.phase === PHASES.RACING || race.phase === PHASES.COUNTDOWN) {
    audio.ensure();
    audio.update(Math.abs(p.speed) / p.def.topSpeed, p.drifting, p.scraping, race.phase === PHASES.RACING);
  } else {
    audio.update(0, false, false, false);
  }

  // Fanfare once, when the results land.
  if (race.phase === PHASES.FINISHED && lastPhase !== PHASES.FINISHED) {
    audio.ensure();
    audio.fanfare();
    announcePhase();
  }
  if (race.phase !== lastPhase) {
    lastPhase = race.phase;
    if (race.phase !== PHASES.FINISHED) announcePhase();
  }

  renderer.render(race, input, ui);
  input.endFrame();
  requestAnimationFrame(frame);
}

announcePhase();
if (!shotDone) requestAnimationFrame(frame);
