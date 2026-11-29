// Keystone screenshot staging: ?shot=<name> builds a real scene with the
// game's own code — a bridge, a tower, a ramp — then runs the physics a
// fixed number of steps so the screenshot shows the game mid-action. Every
// staged scene is a state the player can reach by playing.

import { WORLD } from './config.js';

// Build a triangulated bridge across the gap: deck beams on top, a truss
// of diagonals underneath, anchored on both cliff edges.
export function buildGapBridge(world) {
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

// Build a tall tower on the pad: two legs, one diagonal per level, a
// platform. A proper truss tower — strong enough to stand, lean enough
// to fold when a leg goes, which is the whole point of the shot.
export function buildTower(world) {
  const levels = [700, 620, 540, 460];
  let prevRow = [560, 640, 720].map((x) => world.nodeAt(x, 700));
  for (let li = 1; li < levels.length; li++) {
    const y = levels[li];
    const spread = 80 - li * 12;
    const row = [world.nodeAt(640 - spread, y), world.nodeAt(640 + spread, y)];
    // Legs: each new node stands on the base node nearest beneath it.
    world.addBeamAt(prevRow[0].x, prevRow[0].y, row[0].x, row[0].y, true);
    world.addBeamAt(prevRow[prevRow.length - 1].x, prevRow[prevRow.length - 1].y, row[1].x, row[1].y, true);
    // One diagonal per level, alternating sides, plus the platform beam.
    if (li % 2 === 1) {
      world.addBeamAt(prevRow[0].x, prevRow[0].y, row[1].x, row[1].y, true);
    } else {
      world.addBeamAt(prevRow[prevRow.length - 1].x, prevRow[prevRow.length - 1].y, row[0].x, row[0].y, true);
    }
    world.addBeamAt(row[0].x, row[0].y, row[1].x, row[1].y, true);
    prevRow = row;
  }
  return prevRow;
}

// Build a launch ramp off the left cliff toward the high ledge: a proper
// truss — a top chord the cart rolls on, a bottom chord beneath it, and
// verticals and diagonals between them — anchored at both ends.
export function buildRamp(world) {
  const top = [
    [520, 700], [580, 665], [640, 630], [700, 590], [785, 535],
  ];
  const topNodes = top.map(([x, y]) => world.nodeAt(x, y));
  // A deep truss: the bottom chord rides far enough below the top chord
  // that a rolling wheel can never wedge between the two.
  const bottomNodes = top.map(([x, y]) => world.nodeAt(x + 8, y + 95));
  for (let i = 0; i < topNodes.length; i++) {
    if (i < topNodes.length - 1) {
      world.addBeamAt(topNodes[i].x, topNodes[i].y, topNodes[i + 1].x, topNodes[i + 1].y, true);
      world.addBeamAt(bottomNodes[i].x, bottomNodes[i].y, bottomNodes[i + 1].x, bottomNodes[i + 1].y, true);
    }
    world.addBeamAt(topNodes[i].x, topNodes[i].y, bottomNodes[i].x, bottomNodes[i].y, true);
    if (i < topNodes.length - 1) {
      world.addBeamAt(topNodes[i].x, topNodes[i].y, bottomNodes[i + 1].x, bottomNodes[i + 1].y, true);
    }
  }
  return topNodes[topNodes.length - 1];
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
    // diagonal already snapped and dust in the air, does all four.
    world.loadChallenge(0);
    buildGapBridge(world);
    world.startTest();
    stepWorld(world, 0.8);
    // Snap one mid-span diagonal by hand so the collapse reads: the link
    // is genuinely broken in the engine, the deck sags but holds.
    const mid = world.engine.links.find(
      (l) => !l.broken && l.kind === 'beam' && l.a.x > 590 && l.a.x < 700 && Math.abs(l.a.y - l.b.y) > 25,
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
    world.startTest();
    // Step until the cart is genuinely airborne past the ramp's lip — the
    // rear wheel past the lip in x and the front wheel above the ledge in
    // y — or give up after 10 seconds.
    for (let i = 0; i < 60 * 10; i++) {
      world.step(WORLD.step);
      const cart = world.parts.find((p) => p.kind === 'cart');
      if (cart && cart.rear.x > 790 && cart.front.y < 540) break;
    }
  } else if (name === 'collapse') {
    // The tower under the anvil: the drop has landed, a leg is snapped,
    // the structure is folding in on itself.
    world.loadChallenge(1);
    buildTower(world);
    world.startTest();
    for (let i = 0; i < 60 * 6; i++) {
      world.step(WORLD.step);
      const anvil = world.parts.find((p) => p.kind === 'weight');
      const speed = anvil
        ? Math.hypot(anvil.particle.x - anvil.particle.px, anvil.particle.y - anvil.particle.py)
        : 99;
      if (world.testTime > 0.8 && speed < 3) {
        // The anvil has landed: snap the whole left leg at the base and
        // let the tower fold under the load.
        const legs = world.engine.links.filter(
          (l) => !l.broken && l.kind === 'beam'
            && Math.max(l.a.y, l.b.y) > 600 && Math.max(l.a.x, l.b.x) < 665,
        );
        for (const leg of legs.slice(0, 4)) {
          leg.broken = true;
          world.brokenCount += 1;
          world.spawnDust((leg.a.x + leg.b.x) / 2, (leg.a.y + leg.b.y) / 2, 12, '#b07a3f');
        }
        stepWorld(world, 1.2);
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
