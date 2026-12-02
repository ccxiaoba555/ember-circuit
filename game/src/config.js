// Ember Circuit — every tuning number and colour in one place.
// The world is drawn in world pixels; the camera scales it to the window,
// so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** Fixed simulation step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Laps in one race; points for 1st..4th in the championship. */
export const LAPS = 3;
export const POINTS = [10, 6, 4, 2];

/** Track half-width of asphalt, in world pixels. */
export const HALF_WIDTH = 64;
/** How far past the asphalt edge a car may run before the wall stops it. */
export const RUNOFF = 26;

/** The four cars on the grid: the player picks one, the rest are AI. */
export const CARS = [
  {
    id: 'falcon',
    name: 'Falcon GT',
    blurb: 'Balanced — quick off the line, steady in the corners.',
    body: '#e8b23a', trim: '#7a4d00', cockpit: '#22242e',
    topSpeed: 600, accel: 430, brake: 760, grip: 1.0, turn: 1.9,
    length: 46, width: 24,
  },
  {
    id: 'comet',
    name: 'Comet S',
    blurb: 'Top speed — fastest on the straights, loose in the hairpins.',
    body: '#e5534b', trim: '#5e1410', cockpit: '#22242e',
    topSpeed: 660, accel: 390, brake: 700, grip: 0.86, turn: 1.8,
    length: 48, width: 23,
  },
  {
    id: 'vortex',
    name: 'Vortex R',
    blurb: 'Grip — sticks to the road, slower flat out, brakes late.',
    body: '#4fc3f7', trim: '#0d3a52', cockpit: '#22242e',
    topSpeed: 570, accel: 470, brake: 820, grip: 1.14, turn: 2.0,
    length: 44, width: 25,
  },
  {
    id: 'ember',
    name: 'Ember X',
    blurb: 'Wild card — strong everywhere, punishes sloppy steering.',
    body: '#9d6bf2', trim: '#2e1452', cockpit: '#22242e',
    topSpeed: 625, accel: 445, brake: 740, grip: 0.94, turn: 1.85,
    length: 46, width: 24,
  },
];

/**
 * The three championship tracks. Each is a closed loop of control points
 * (world pixels); track.js samples them into a smooth centreline.
 * Start/finish sits on the first edge, heading toward the second point.
 */
export const TRACKS = [
  {
    id: 'sunset-oval',
    name: 'Sunset Oval',
    blurb: 'Fast and wide — flat out, then brake late for the hairpin.',
    sky: '#ff9a5c',
    // Start/finish sits on the long east straight, so the launch is clean
    // and the first corner arrives with room to brake for it.
    points: [
      [1150, 480], [1580, 520], [1900, 620],
      [2050, 850], [1980, 1120], [1750, 1280], [1400, 1330], [1000, 1300],
      [650, 1240], [380, 1080], [240, 850], [230, 650], [300, 500], [700, 470],
    ],
  },
  {
    id: 'harbour-hairpins',
    name: 'Harbour Hairpins',
    blurb: 'Tight and twisty — rhythm beats horsepower here.',
    sky: '#7fb3e8',
    points: [
      [1150, 480], [1450, 520], [1700, 700], [1850, 950], [1650, 1150],
      [1350, 1050], [1150, 1250], [850, 1180], [700, 950], [450, 1050],
      [280, 900], [350, 700], [650, 560], [950, 640],
    ],
  },
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    blurb: 'Up, down and around — the long sweeper decides the race.',
    sky: '#e88bb0',
    points: [
      [800, 600], [1250, 620], [1600, 480], [1950, 650],
      [2100, 950], [1900, 1200], [1500, 1350], [1100, 1250], [900, 1000],
      [550, 1150], [300, 1000], [400, 800],
    ],
  },
];

/** AI rivals: names, colours and a little personality (pace + line offset). */
export const RIVALS = [
  { name: 'Mara', body: '#37c978', trim: '#0d4d2a', pace: 0.99, line: -22 },
  { name: 'Juno', body: '#f27bb1', trim: '#57183a', pace: 0.96, line: 20 },
  { name: 'Kip', body: '#8b93a3', trim: '#2c2f38', pace: 0.93, line: 0 },
];

export const PALETTE = {
  grassA: '#4a7c3a',
  grassB: '#437136',
  asphalt: '#3a3d46',
  asphaltEdge: '#2c2e36',
  curbRed: '#d84a3a',
  curbWhite: '#f2ede2',
  centreDash: '#e8e2c8',
  wall: '#8a8f9c',
  tyre: '#1c1e24',
  sand: '#c9a86a',
  water: '#3f7fae',
  panel: 'rgba(16, 18, 26, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.14)',
  text: '#f4f1e6',
  muted: '#b9b3a4',
  accent: '#ffb03a',
  good: '#7ee787',
  bad: '#ff7b72',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit.best-lap';
