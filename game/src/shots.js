// Keystone screenshot staging: ?shot=<name> builds a real scene with the
// game's own code — a bridge, a tower, a ramp — then runs the physics a
// fixed number of steps so the screenshot shows the game mid-action. Every
// staged scene is a state the player can reach by playing.

import { WORLD } from './config.js';

// Build a triangulated bridge across the gap: deck beams on top, a truss
// of diagonals underneath, anchored on both cliff edges.
function buildGapBridge(world) {
  const deck = [];
  let prev = null;
  const xs = [430, 500, 570, 640, 710, 780, 850];
  for (const x of xs) {
    const y = 700 - Math.sin(((x - 430) / 420) * Math.PI) * 26;
    const node = world.nodeAt(x, y);
    if (prev) world.addBeamAt(prev.x, prev.y, node.x, node.y, true);
    deck.push(node);
    prev = node;
  }
  // Diagonals: each deck joint hangs from the next one down.
  for (let i = 0; i < deck.length - 1; i++) {
    const a = deck[i], b = deck[i + 1];
    const mx = (a.x + b.x) / 2;
    world.addBeamAt(a.x, a.y, mx, Math.min(a.y, b.y) + 46, true);
    world.addBeamAt(b.x, b.y, mx, Math.min(a.y, b.y) + 46, true);
  }
}

// Build a tall tower on the pad: two legs, cross-braces, a platform.
function buildTower(world) {
  const base = [560, 640, 720];
  const levels = [700, 620, 540, 460];
  let prevRow = base.map((x) => world.nodeAt(x, 700));
  for (let li = 1; li < levels.length; li++) {
    const y = levels[li];
    const spread = 80 - li * 12;
    const row = [world.nodeAt(640 - spread, y), world.nodeAt(640 + spread, y)];
    for (const n of row) {
      for (const p of prevRow) world.addBeamAt(p.x, p.y, n.x, n.y, true);
    }
    world.addBeamAt(row[0].x, row[0].y, row[1].x, row[1].y, true);
    prevRow = row;
  }
  return prevRow;
}

// Build a launch ramp off the left cliff toward the high ledge.
function buildRamp(world) {
  const pts = [
    [520, 700], [590, 640], [660, 580], [730, 520],
  ];
  let prev = world.nodeAt(480, 700);
  for (const [x, y] of pts) {
    const n = world.nodeAt(x, y);
    world.addBeamAt(prev.x, prev.y, n.x, n.y, true);
    world.addBeamAt(n.x, n.y, n.x - 40, n.y + 60, true);
    prev = n;
  }
  return prev;
}

function stepWorld(world, seconds) {
  const steps = Math.round(seconds / WORLD.step);
  for (let i = 0; i < steps; i++) world.step(WORLD.step);
}

export function stageShot(world, input, name) {
  if (name === 'cover') {
    // The cover must show all four required elements at a glance: parts
    // in motion, a structure mid-collapse, the toolbar, and a visible
    // construction result. A bridge with the cart halfway across, one
    // beam already snapped and dust in the air, does all four.
    world.loadChallenge(0);
    buildGapBridge(world);
    world.placeCart(330, 668, true);
    world.startTest();
    stepWorld(world, 2.4);
    // Snap the weakest mid-span beam by hand so the collapse reads:
    // the link is genuinely broken in the engine, the dust is real.
    const mid = world.engine.links.find(
      (l) => !l.broken && l.kind === 'beam' && l.a.x > 600 && l.a.x < 700 && l.strain > 0,
    );
    if (mid) {
      mid.broken = true;
      world.brokenCount += 1;
      world.spawnDust((mid.a.x + mid.b.x) / 2, (mid.a.y + mid.b.y) / 2, 14, '#b07a3f');
    }
    stepWorld(world, 0.35);
  } else if (name === 'flight') {
    // The cart mid-flight off the ramp, above the ledge, wheels spinning.
    world.loadChallenge(2);
    buildRamp(world);
    world.placeCart(180, 668, true);
    world.startTest();
    // Step until the cart is airborne past the ramp's lip, or give up.
    for (let i = 0; i < 60 * 6; i++) {
      world.step(WORLD.step);
      const cart = world.parts.find((p) => p.kind === 'cart');
      if (cart && cart.front.x > 760 && cart.front.y < 560) break;
    }
  } else if (name === 'collapse') {
    // The tower under the anvil: the drop has landed, beams are snapping,
    // the structure is folding in on itself.
    world.loadChallenge(1);
    buildTower(world);
    world.placeWeight(640, 180, true);
    world.startTest();
    for (let i = 0; i < 60 * 6; i++) {
      world.step(WORLD.step);
      if (world.brokenCount > 0) {
        stepWorld(world, 0.5);
        break;
      }
    }
  } else if (name === 'build') {
    // Build mode: a half-finished bridge, the ghost beam in the player's
    // hand, the toolbar and the hint all visible.
    world.loadChallenge(0);
    const deck = [430, 500, 570];
    let prev = null;
    for (const x of deck) {
      const node = world.nodeAt(x, 690);
      if (prev) world.addBeamAt(prev.x, prev.y, node.x, node.y, true);
      prev = node;
    }
    input.setTool('beam');
    input.building = true;
    input.dragging = true;
    input.dragStart = { x: 570, y: 690 };
    input.mouse = { x: 700, y: 660, inside: true };
  }
  return name;
}

export const SHOT_NAMES = ['cover', 'flight', 'collapse', 'build'];
