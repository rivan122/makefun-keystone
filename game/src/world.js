// Keystone world: the scene the player builds in — terrain, anchors, the
// parts they place, the challenge in play and whether it is won. The engine
// owns motion; this file owns meaning.

import { WORLD, CHALLENGES, COSTS, BUDGET } from './config.js';
import { Engine, makeParticle, makeLink, buildCart, buildWeight, buildWheel } from './engine.js';

export class World {
  constructor() {
    this.engine = new Engine();
    this.challengeIndex = 0;
    this.mode = 'build';        // 'build' | 'test'
    this.parts = [];            // placed things: {kind, ...} with engine refs
    this.nodes = [];            // free build nodes (non-anchor particles)
    this.anchors = [];          // pinned cliff nodes
    this.dust = [];             // {x, y, vx, vy, life} cosmetic debris
    this.brokenCount = 0;
    this.testTime = 0;
    this.won = false;
    this.winTime = 0;
    this.spent = 0;             // budget spent on parts
    this.loadChallenge(0);
  }

  get challenge() { return CHALLENGES[this.challengeIndex]; }

  loadChallenge(index) {
    this.challengeIndex = index;
    const c = this.challenge;
    this.engine = new Engine();
    this.parts = [];
    this.nodes = [];
    this.anchors = [];
    this.dust = [];
    this.brokenCount = 0;
    this.testTime = 0;
    this.won = false;
    this.winTime = 0;
    this.spent = 0;
    this.mode = 'build';

    // Terrain: the cliff tops are solid segments; the ground between them
    // is a pit the player must span, not a floor.
    const terrain = [];
    for (const cl of c.cliffs) {
      terrain.push({ x0: cl.x0, y0: cl.y, x1: cl.x1, y1: cl.y });
      // Cliff faces down into the pit so dropped parts land in the chasm.
      if (cl.x0 > 0) terrain.push({ x0: cl.x0, y0: cl.y, x1: cl.x0, y1: WORLD.height });
      if (cl.x1 < WORLD.width) terrain.push({ x0: cl.x1, y0: cl.y, x1: cl.x1, y1: WORLD.height });
    }
    // The pit floor: fallen parts land here instead of falling forever.
    terrain.push({ x0: 0, y0: 792, x1: WORLD.width, y1: 792 });
    this.engine.setTerrain(terrain);

    for (const a of c.anchors) {
      const p = this.engine.addParticle(makeParticle(a.x, a.y, { pinned: true, radius: 7, kind: 'anchor' }));
      this.anchors.push(p);
    }
    // The starter scaffold is real structure, not decoration: the player
    // can extend it, reinforce it, or erase it and start over.
    for (const s of c.starter) this.addBeamAt(s.x0, s.y0, s.x1, s.y1, true);
    if (c.cartStart) this.placeCart(c.cartStart.x, c.cartStart.y, true);
    if (c.anvil) this.placeWeight(c.anvil.x, c.anvil.y, true);
  }

  // ---- building ----------------------------------------------------------

  // Find a node near a point (anchor first, then a free node), or null.
  nodeNear(x, y, radius = WORLD.snapRadius) {
    let best = null, bestD = radius;
    for (const p of [...this.anchors, ...this.nodes]) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  // Make a free node, reusing one already at the point.
  nodeAt(x, y) {
    const near = this.nodeNear(x, y, 10);
    if (near) return near;
    const p = this.engine.addParticle(makeParticle(x, y, { radius: 5, kind: 'node' }));
    this.nodes.push(p);
    return p;
  }

  // Lay a beam between two points, snapping each end onto a nearby node.
  // Returns the beam part, or null when the span is too long or too short.
  addBeamAt(x0, y0, x1, y1, starter = false) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 18 || len > WORLD.maxBeamLength) return null;
    if (!starter && this.spent + COSTS.beam > BUDGET) return null;
    const a = this.nodeAt(x0, y0);
    const b = this.nodeAt(x1, y1);
    if (a === b) return null;
    for (const l of this.engine.links) {
      if (!l.broken && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) return null;
    }
    const link = this.engine.addLink(makeLink(a, b, { kind: 'beam' }));
    const part = { kind: 'beam', link, a, b, starter };
    this.parts.push(part);
    if (!starter) this.spent += COSTS.beam;
    return part;
  }

  addRopeAt(x0, y0, x1, y1) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 18 || len > WORLD.maxBeamLength * 1.6) return null;
    if (this.spent + COSTS.rope > BUDGET) return null;
    const a = this.nodeAt(x0, y0);
    const b = this.nodeAt(x1, y1);
    if (a === b) return null;
    const link = this.engine.addLink(makeLink(a, b, { kind: 'rope', breakStrain: WORLD.ropeBreakStrain }));
    const part = { kind: 'rope', link, a, b };
    this.parts.push(part);
    this.spent += COSTS.rope;
    return part;
  }

  placeWheel(x, y) {
    if (this.spent + COSTS.wheel > BUDGET) return null;
    // Same overlap rule as weights: a wheel on top of a wheel explodes.
    for (const part of this.parts) {
      if (part.kind === 'wheel' && Math.hypot(part.particle.x - x, part.particle.y - y) < 26) return null;
    }
    const w = buildWheel(this.engine, x, y);
    // Pin the wheel to the nearest node with a short strut, so it hangs
    // from the structure instead of rolling away free.
    const near = this.nodeNear(x, y, 60);
    if (near) {
      w.links.push(this.engine.addLink(makeLink(near, w.particle, { kind: 'strut', breakStrain: 0.5 })));
    }
    this.parts.push(w);
    this.spent += COSTS.wheel;
    return w;
  }

  placeWeight(x, y, starter = false) {
    if (!starter && this.spent + COSTS.weight > BUDGET) return null;
    // Two weights on the same spot interpenetrate and explode apart: refuse
    // a placement that lands on an existing weight.
    for (const part of this.parts) {
      if (part.kind === 'weight' && Math.hypot(part.particle.x - x, part.particle.y - y) < 30) return null;
    }
    const w = buildWeight(this.engine, x, y);
    w.starter = starter;
    this.parts.push(w);
    if (!starter) this.spent += COSTS.weight;
    return w;
  }

  placeCart(x, y, starter = false) {
    if (!starter && this.spent + COSTS.cart > BUDGET) return null;
    // One cart at a time: the old one is removed from the engine entirely,
    // particles and links included, so its ghost can never collide with
    // the new one and fling it across the scene.
    const old = this.parts.find((p) => p.kind === 'cart');
    if (old) this.removePart(old);
    const cart = buildCart(this.engine, x, y);
    this.parts.push(cart);
    if (!starter) this.spent += COSTS.cart;
    return cart;
  }

  // Erase the part nearest a point: a beam, a rope, a weight, a wheel or a
  // cart. Free nodes left with no links are swept up with it.
  eraseAt(x, y) {
    let best = null, bestD = 34;
    for (const part of this.parts) {
      let d = Infinity;
      if (part.kind === 'beam' || part.kind === 'rope') {
        d = this.pointSegmentDistance(x, y, part.a, part.b);
      } else if (part.particle) {
        d = Math.hypot(part.particle.x - x, part.particle.y - y);
      } else if (part.body) {
        d = Math.hypot(part.body.x - x, part.body.y - y);
      }
      if (d < bestD) { best = part; bestD = d; }
    }
    if (!best) return false;
    this.removePart(best);
    return true;
  }

  removePart(part) {
    const links = part.kind === 'cart' || part.kind === 'wheel' || part.kind === 'weight'
      ? part.links : [part.link];
    for (const l of links) l.broken = true;
    this.engine.links = this.engine.links.filter((l) => !l.broken);
    // Drop the cart's / weight's particles too, so nothing invisible lingers.
    const doomed = [];
    if (part.kind === 'cart') doomed.push(part.rear, part.front, part.body);
    if (part.kind === 'wheel' || part.kind === 'weight') doomed.push(part.particle);
    this.engine.particles = this.engine.particles.filter((p) => !doomed.includes(p));
    this.parts = this.parts.filter((p) => p !== part);
    this.sweepOrphanNodes();
  }

  sweepOrphanNodes() {
    const used = new Set();
    for (const l of this.engine.links) {
      if (l.broken) continue;
      used.add(l.a); used.add(l.b);
    }
    this.nodes = this.nodes.filter((n) => {
      if (used.has(n)) return true;
      this.engine.particles = this.engine.particles.filter((p) => p !== n);
      return false;
    });
  }

  pointSegmentDistance(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
  }

  // ---- running -----------------------------------------------------------

  // Freeze the build in place and let the physics run: weights drop, the
  // cart drives, beams take load. Called when the player presses TEST.
  // The build is snapshotted first, so STOP restores it exactly — a test
  // never edits the build, and a broken bridge can be improved, not lost.
  startTest() {
    if (this.mode === 'test') return;
    this.mode = 'test';
    this.testTime = 0;
    this.won = false;
    this.buildSnapshot = this.serializeBuild();
    // Any weight placed during build hangs in the air until now; give it
    // a nudge of downward velocity so the drop reads as a drop.
    for (const part of this.parts) {
      if (part.kind === 'weight' && !part.starterDropped) {
        part.particle.py = part.particle.y - 2;
      }
    }
  }

  stopTest() {
    if (this.mode === 'build') return;
    this.mode = 'build';
    const snapshot = this.buildSnapshot;
    const keep = this.challengeIndex;
    this.loadChallenge(keep);
    if (snapshot) this.restoreBuild(snapshot);
  }

  // The player's build as plain data: beams and ropes by their endpoints,
  // wheels and weights by position, the cart by its body. Starter scaffold
  // beams ride along and are de-duplicated on restore.
  serializeBuild() {
    const out = { beams: [], ropes: [], wheels: [], weights: [], cart: null };
    for (const part of this.parts) {
      if (part.kind === 'beam') {
        out.beams.push({ x0: part.a.x, y0: part.a.y, x1: part.b.x, y1: part.b.y, starter: !!part.starter });
      } else if (part.kind === 'rope') {
        out.ropes.push({ x0: part.a.x, y0: part.a.y, x1: part.b.x, y1: part.b.y });
      } else if (part.kind === 'wheel') {
        out.wheels.push({ x: part.particle.x, y: part.particle.y });
      } else if (part.kind === 'weight' && !part.starter) {
        out.weights.push({ x: part.particle.x, y: part.particle.y });
      } else if (part.kind === 'cart') {
        out.cart = { x: part.body.x, y: part.body.y + 26 };
      }
    }
    return out;
  }

  restoreBuild(snapshot) {
    for (const b of snapshot.beams) this.addBeamAt(b.x0, b.y0, b.x1, b.y1, b.starter);
    for (const r of snapshot.ropes) this.addRopeAt(r.x0, r.y0, r.x1, r.y1);
    for (const w of snapshot.wheels) this.placeWheel(w.x, w.y);
    for (const w of snapshot.weights) this.placeWeight(w.x, w.y);
    if (snapshot.cart) this.placeCart(snapshot.cart.x, snapshot.cart.y);
  }

  step(dt) {
    if (this.mode !== 'test') return;
    this.testTime += dt;
    const cart = this.parts.find((p) => p.kind === 'cart');
    this.engine.step(dt);
    // Drive after integration so the push lands on fresh positions. Once
    // the challenge is won the cart coasts to a stop at the flag.
    if (cart && this.testTime < 6 && !this.won) this.driveCartStep(cart);
    const snapped = this.engine.breakOverstressed();
    this.brokenCount += snapped.length;
    for (const l of snapped) this.spawnDust((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, 10, '#b07a3f');
    for (const e of this.engine.drainEvents()) {
      if (e.type === 'thud' && e.strength > 0.35) this.spawnDust(e.x, e.y, 6, '#c9b18c');
    }
    this.updateDust(dt);
    this.checkWin();
  }

  driveCartStep(cart) {
    // Gentle drive: a cart that rockets across reads as a bug, not a
    // vehicle. It tops out near a brisk cycling pace and can stop at a flag.
    const w = cart.rear;
    const vx = w.x - w.px;
    if (vx < 3.4) w.px -= 0.35;
  }

  spawnDust(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 20 + Math.random() * 90;
      this.dust.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + Math.random() * 0.5, max: 1, color });
    }
  }

  updateDust(dt) {
    for (const d of this.dust) {
      d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 300 * dt; d.life -= dt;
    }
    this.dust = this.dust.filter((d) => d.life > 0);
  }

  // ---- winning -----------------------------------------------------------

  checkWin() {
    if (this.won) return;
    const c = this.challenge;
    if (c.id === 'gap' || c.id === 'launch') {
      const cart = this.parts.find((p) => p.kind === 'cart');
      if (!cart) return;
      const cx = (cart.rear.x + cart.front.x) / 2;
      const cy = (cart.rear.y + cart.front.y) / 2;
      if (Math.hypot(cx - c.flag.x, cy - c.flag.y) < 90 && this.testTime > 0.5) {
        this.won = true; this.winTime = this.testTime;
      }
    } else if (c.id === 'tower') {
      // The tower wins when the anvil has landed and, three seconds later,
      // the structure still holds: no beam snapped since the drop.
      const anvil = this.parts.find((p) => p.kind === 'weight');
      if (!anvil) return;
      const speed = Math.hypot(anvil.particle.x - anvil.particle.px, anvil.particle.y - anvil.particle.py);
      if (this.testTime > 3 && speed < 2 && this.brokenCount === 0) {
        this.won = true; this.winTime = this.testTime;
      }
    }
  }

  // How many beams are carrying a dangerous load right now.
  stressedBeams() {
    return this.engine.links.filter((l) => !l.broken && l.kind === 'beam' && l.strain > 0.06).length;
  }

  get budgetLeft() { return BUDGET - this.spent; }
}
