// Ember Circuit — deterministic screenshot states. The screenshots the
// entry ships are real renders of the game's own code: ?shot=start shows
// the grid at the lights, ?shot=play a mid-race corner on lap 2, ?shot=end
// the results table. Each runs the same simulation the player gets, with a
// fixed seed and the player driven by the AI, so the shot is reproducible.

import { STEP } from './config.js';
import { PHASES } from './race.js';

/**
 * Set the race up for a screenshot and step the simulation forward.
 * `race` is a fresh Race on track 0; `seed` is fixed by the caller.
 * Returns the number of seconds simulated.
 */
export function applyShot(race, shot) {
  race.trackIndex = 0;
  race.carIndex = 0;
  race.restartChampionship();
  // Restart puts the race straight into the countdown; drive from there.
  const stepAll = (dt) => {
    // The player is AI-driven in shots: same driver as the rivals.
    const p = race.player;
    const drive = p.driveAI(dt, race.track, p.progress, race.time);
    race.step(dt, drive);
  };

  if (shot === 'start') {
    // Lights: hold the countdown at its first second, cars on the grid.
    race.phase = PHASES.COUNTDOWN;
    race.countdown = 3.05;
    race.countdownShown = 3;
    return 0;
  }

  if (shot === 'play') {
    // Race into lap 2 and hold the frame where a rival is right beside the
    // player (a battle, not a lonely lead); stop well before the finish.
    let sim = 0;
    while (sim < 30 && race.phase !== PHASES.FINISHED) {
      stepAll(STEP);
      sim += STEP;
      const p = race.player;
      if (p.lap === 1 && sim > 12) {
        let closest = Infinity;
        for (const c of race.cars) {
          if (c === p) continue;
          const d = Math.hypot(c.x - p.x, c.y - p.y);
          if (d < closest) closest = d;
        }
        if (closest < 170) break;
      }
    }
    return sim;
  }

  if (shot === 'end') {
    // Race to the finish (autopilot, ~3 laps) and hold the results screen.
    let sim = 0;
    while (race.phase !== PHASES.FINISHED && sim < 240) {
      stepAll(STEP);
      sim += STEP;
    }
    return sim;
  }

  return 0;
}
