// Keystone tuning and challenge definitions: every number the engine, the
// world and the renderer share lives here, so a balance change is one edit.

// World and simulation
export const WORLD = {
  width: 1280,
  height: 800,
  gravity: 1500,          // px / s^2, chunky and readable at this scale
  step: 1 / 120,          // fixed physics step, seconds
  iterations: 9,          // constraint solver passes per step
  airDrag: 0.9992,        // per-step velocity damping
  groundY: 700,           // flat valley floor
  maxBeamLength: 260,     // a single beam cannot span further than this
  snapRadius: 26,         // px: snap a new beam end onto a nearby node
  beamBreakStrain: 0.16,  // fractional stretch that snaps a beam
  ropeBreakStrain: 0.45,  // ropes stretch far before they snap
};

// Palette: warm timber, iron and slate against a dusk sky.
export const PALETTE = {
  skyTop: '#2e3a5c',
  skyMid: '#7a6a8a',
  skyLow: '#e8a56b',
  sun: '#ffd166',
  hillFar: '#4a4a6e',
  hillNear: '#3a3f55',
  ground: '#5d4a33',
  groundTop: '#7a6242',
  cliff: '#6b5a44',
  cliffEdge: '#8a7557',
  beamWood: '#b07a3f',
  beamWoodDark: '#7d5527',
  beamIron: '#8d99ae',
  beamIronDark: '#5c677d',
  rope: '#d9c9a3',
  node: '#ffd166',
  anchor: '#ef8354',
  wheel: '#2b2d42',
  wheelHub: '#ffd166',
  weight: '#3d405b',
  cart: '#ef476f',
  flag: '#06d6a0',
  flagPole: '#e8e2d2',
  stress: '#ff3b30',
  dust: '#c9b18c',
};

// Challenges: each one is a scene plus a win test. The player builds in the
// same sandbox in all three; only the terrain, the anchors and the goal move.
export const CHALLENGES = [
  {
    id: 'gap',
    name: 'Span the Gap',
    short: 'Challenge 1 of 3 — Span the Gap',
    goal: 'Goal: get the cart to the green flag',
    hint: 'Bridge the chasm. Anchor beams on the cliff edges, then TEST and watch the cart roll across.',
    // Two cliffs with a chasm between them; the cart starts on the left.
    cliffs: [
      { x0: 0, x1: 470, y: 700 },
      { x0: 810, x1: 1280, y: 700 },
    ],
    anchors: [
      { x: 470, y: 700 }, { x: 430, y: 700 }, { x: 810, y: 700 }, { x: 850, y: 700 },
    ],
    cartStart: { x: 330, y: 668 },
    flag: { x: 1060, y: 700 },
    // A starter scaffold the player can keep, extend or erase.
    starter: [
      { x0: 430, y0: 700, x1: 470, y1: 700 },
      { x0: 470, y0: 700, x1: 520, y1: 660 },
      { x0: 430, y0: 700, x1: 520, y1: 660 },
    ],
  },
  {
    id: 'tower',
    name: 'Hold the Weight',
    short: 'Challenge 2 of 3 — Hold the Weight',
    goal: 'Goal: keep the tower standing under the anvil',
    hint: 'Build a tower on the pad. The anvil drops when you TEST — triangulate, or it folds.',
    cliffs: [{ x0: 0, x1: 1280, y: 700 }],
    anchors: [
      { x: 560, y: 700 }, { x: 640, y: 700 }, { x: 720, y: 700 },
    ],
    anvil: { x: 640, y: 180 },
    flag: null,
    starter: [
      { x0: 560, y0: 700, x1: 640, y1: 700 },
      { x0: 640, y0: 700, x1: 720, y1: 700 },
      { x0: 560, y0: 700, x1: 600, y1: 640 },
      { x0: 720, y0: 700, x1: 680, y1: 640 },
      { x0: 600, y0: 640, x1: 680, y1: 640 },
    ],
  },
  {
    id: 'launch',
    name: 'Launch the Cart',
    short: 'Challenge 3 of 3 — Launch the Cart',
    goal: 'Goal: land the cart on the high ledge flag',
    hint: 'Build a ramp off the cliff and launch the cart up to the ledge. Speed is everything.',
    cliffs: [
      { x0: 0, x1: 520, y: 700 },
      { x0: 760, x1: 1280, y: 560 },
    ],
    anchors: [
      { x: 520, y: 700 }, { x: 480, y: 700 }, { x: 760, y: 560 }, { x: 800, y: 560 },
    ],
    cartStart: { x: 180, y: 668 },
    flag: { x: 1080, y: 560 },
    starter: [
      { x0: 480, y0: 700, x1: 520, y1: 700 },
      { x0: 520, y0: 700, x1: 560, y1: 660 },
      { x0: 480, y0: 700, x1: 560, y1: 660 },
    ],
  },
];

// Costs: a soft budget that keeps builds honest without ever blocking play.
export const COSTS = { beam: 1, rope: 1, wheel: 2, weight: 2, cart: 3 };
export const BUDGET = 40;

// The DOM chrome around the canvas: the topbar above, the toolbar below.
// The world is letterboxed into the space between them, never behind them,
// so the ground and the action stay visible in screenshots.
export const VIEW = { top: 48, bottom: 118 };
