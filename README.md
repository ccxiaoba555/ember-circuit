# Ember Circuit

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/ccxiaoba555/ember-circuit/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/ccxiaoba555/ember-circuit/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A sunset grand prix in your browser. Ember Circuit is a complete original top-down circuit racer: three tracks, four cars that drive differently, three AI rivals, three laps a race, and a three-race championship with points. Brake early for the hairpins, drift the sweepers, and mind the grass — it eats speed.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 and race. No build step, no network request: every file the game loads sits under `game/`, and the engine hum, skid and fanfare are synthesised live with WebAudio.

## How to race

- **↑ / W** throttle, **↓ / S** brake and reverse, **← → / A D** steer, **Space** handbrake for drifting.
- **1 / 2 / 3** pick a track on the title screen, **Enter** starts the race; **P** pauses, **R** restarts, **T** returns to the title, **M** toggles sound. Mouse and touch work too.
- Corners reward braking early: the racing line is faster than the wall. Grass slows you down, walls scrape speed off, and the AI rubber-bands to keep the field close all race.

## The cars

1. **Falcon GT** — balanced, quick off the line and steady in the corners.
2. **Comet S** — fastest on the straights, loose in the hairpins.
3. **Vortex R** — sticks to the road, brakes latest, slower flat out.
4. **Ember X** — strong everywhere, punishes sloppy steering.

## The championship

Race all three tracks in order — Sunset Oval, Harbour Hairpins, Ember Ridge — and score 10 / 6 / 4 / 2 points per race. Most points after the third race takes the Ember Circuit title. Lap times, best lap and positions are on the HUD; the minimap shows the whole field.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ccxiaoba555&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
