// Keystone physics engine: a small verlet integrator with distance
// constraints. No library, no black box — every force the player sees is
// computed here, so a beam that looks strained really is strained.

import { WORLD } from './config.js';

// A point mass. `pinned` nodes never move (cliff anchors, tower feet).
export function makeParticle(x, y, opts = {}) {
  return {
    x, y,
    px: x, py: y,           // previous position: velocity lives in the gap
    pinned: !!opts.pinned,
    radius: opts.radius ?? 4,
    mass: opts.mass ?? 1,
    kind: opts.kind ?? 'node',
    wheel: !!opts.wheel,    // wheels roll: they keep tangential velocity
  };
}

// A beam or rope between two particles. `rest` is its built length; `strain`
// is how far it is stretched right now, 0 at rest. Past `breakStrain` it snaps.
export function makeLink(a, b, opts = {}) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return {
    a, b,
    rest: Math.hypot(dx, dy),
    kind: opts.kind ?? 'beam',   // 'beam' | 'rope' | 'strut'
    breakStrain: opts.breakStrain ?? WORLD.beamBreakStrain,
    strain: 0,
    broken: false,
    // Ropes only pull, never push: slack ropes carry no load.
    slackOnly: opts.kind === 'rope',
  };
}

export class Engine {
  constructor() {
    this.particles = [];
    this.links = [];
    this.terrain = [];   // {x0, y0, x1, y1} solid segments the player builds on
    this.time = 0;
    this.events = [];    // {type: 'break'|'land'|'thud', x, y, strength}
  }

  addParticle(p) { this.particles.push(p); return p; }
  addLink(l) { this.links.push(l); return l; }
  setTerrain(segments) { this.terrain = segments; }

  // One fixed step: integrate, collide, then relax every constraint.
  step(dt) {
    this.time += dt;
    const g = WORLD.gravity * dt * dt;
    for (const p of this.particles) {
      if (p.pinned) { p.px = p.x; p.py = p.y; continue; }
      const vx = (p.x - p.px) * WORLD.airDrag;
      const vy = (p.y - p.py) * WORLD.airDrag;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + g * p.mass;
    }
    this.collideTerrain();
    this.collideLinks();
    for (let i = 0; i < WORLD.iterations; i++) this.relax();
    this.measureStrain();
  }

  // Relax every link toward its rest length, splitting the correction by
  // inverse mass so heavy weights pull beams harder than beams pull them.
  relax() {
    for (const l of this.links) {
      if (l.broken) continue;
      const a = l.a, b = l.b;
      let dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - l.rest) / dist;
      // A slack rope under no tension does nothing.
      if (l.slackOnly && diff < 0) continue;
      const wa = a.pinned ? 0 : 1 / a.mass;
      const wb = b.pinned ? 0 : 1 / b.mass;
      const wsum = wa + wb;
      if (wsum === 0) continue;
      const corr = diff / wsum;
      dx *= corr; dy *= corr;
      a.x += dx * wa; a.y += dy * wa;
      b.x -= dx * wb; b.y -= dy * wb;
    }
  }

  // Strain is the honest number: the renderer colours beams by it, and the
  // world snaps a beam whose strain passes its break limit.
  measureStrain() {
    for (const l of this.links) {
      if (l.broken) { l.strain = 0; continue; }
      const dist = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
      l.strain = l.rest > 0 ? (dist - l.rest) / l.rest : 0;
    }
  }

  // Break every link stretched past its limit. Returns the snaps, so the
  // world can spawn dust and the audio can crack.
  breakOverstressed() {
    const snapped = [];
    for (const l of this.links) {
      if (!l.broken && l.strain > l.breakStrain) {
        l.broken = true;
        snapped.push(l);
        this.events.push({
          type: 'break',
          x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2,
          strength: Math.min(1, l.strain / l.breakStrain),
        });
      }
    }
    return snapped;
  }

  // Wheels, weights and cart bodies also rest on beams: a wheel rolls up
  // a ramp the player built, an anvil lands on a tower roof. The push-out
  // is shared with the beam's own endpoints, so a cart crossing a bridge
  // visibly loads it — the deck sags under weight instead of staying flat.
  collideLinks() {
    for (const p of this.particles) {
      if (p.pinned) continue;
      if (p.kind !== 'wheel' && p.kind !== 'weight' && p.kind !== 'cart') continue;
      for (const l of this.links) {
        if (l.broken || l.kind === 'rope') continue;
        if (l.a === p || l.b === p) continue;   // never collide with your own struts
        const hit = this.segmentHit(p, { x0: l.a.x, y0: l.a.y, x1: l.b.x, y1: l.b.y });
        if (!hit) continue;
        const ox = hit.x - p.x, oy = hit.y - p.y;
        p.x = hit.x; p.y = hit.y;
        // The beam takes a quarter of the push: enough to sag, never
        // enough to destabilise the solver.
        const share = 0.25;
        if (!l.a.pinned) { l.a.x -= ox * share * 0.5; l.a.y -= oy * share * 0.5; }
        if (!l.b.pinned) { l.b.x -= ox * share * 0.5; l.b.y -= oy * share * 0.5; }
        const slide = p.wheel ? 0.995 : 0.86;
        const vx = (p.x - p.px) * slide;
        const vy = (p.y - p.py) * slide;
        p.px = p.x - vx; p.py = p.y - vy;
        if (hit.impact > 260) {
          this.events.push({ type: 'thud', x: p.x, y: p.y, strength: Math.min(1, hit.impact / 700) });
        }
      }
    }
  }

  // Keep particles out of the terrain: project each one out along the
  // segment normal and kill the velocity into the surface. Wheels roll
  // along it instead of sticking, which is what makes the cart drive.
  collideTerrain() {
    for (const p of this.particles) {
      if (p.pinned) continue;
      for (const s of this.terrain) {
        const hit = this.segmentHit(p, s);
        if (!hit) continue;
        p.x = hit.x; p.y = hit.y;
        // Friction: bleed the tangential slide a little, more for wheels.
        const slide = p.wheel ? 0.995 : 0.86;
        const vx = (p.x - p.px) * slide;
        const vy = (p.y - p.py) * slide;
        p.px = p.x - vx; p.py = p.y - vy;
        if (hit.impact > 260) {
          this.events.push({ type: 'thud', x: p.x, y: p.y, strength: Math.min(1, hit.impact / 700) });
        }
      }
    }
  }

  // Closest point on a segment; returns the push-out position when the
  // particle is inside its radius, else null.
  segmentHit(p, s) {
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((p.x - s.x0) * dx + (p.y - s.y0) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = s.x0 + dx * t, cy = s.y0 + dy * t;
    let ox = p.x - cx, oy = p.y - cy;
    const dist = Math.hypot(ox, oy);
    if (dist >= p.radius) return null;
    const impact = Math.hypot(p.x - p.px, p.y - p.py);
    if (dist < 0.0001) { ox = 0; oy = -1; }
    else { ox /= dist; oy /= dist; }
    return { x: cx + ox * p.radius, y: cy + oy * p.radius, impact };
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
}

// A rolling cart: two wheel particles, a chassis bar between their hubs and
// a body particle above it, all linked. The rear wheel is driven while the
// test runs, so the cart genuinely drives itself across the player's bridge.
export function buildCart(engine, x, y) {
  const wheelR = 16;
  const rear = engine.addParticle(makeParticle(x - 26, y, { radius: wheelR, mass: 1.4, kind: 'wheel', wheel: true }));
  const front = engine.addParticle(makeParticle(x + 26, y, { radius: wheelR, mass: 1.4, kind: 'wheel', wheel: true }));
  const body = engine.addParticle(makeParticle(x, y - 26, { radius: 10, mass: 1.2, kind: 'cart' }));
  const links = [
    engine.addLink(makeLink(rear, front, { kind: 'strut', breakStrain: 0.5 })),
    engine.addLink(makeLink(rear, body, { kind: 'strut', breakStrain: 0.5 })),
    engine.addLink(makeLink(front, body, { kind: 'strut', breakStrain: 0.5 })),
  ];
  return { kind: 'cart', rear, front, body, links, drive: 0 };
}

// Drive the cart: push the rear wheel forward along the ground. Called once
// per step while a test runs.
export function driveCart(cart, power) {
  const w = cart.rear;
  if (w.pinned) return;
  // A small forward shove each step, capped so the cart tops out at a
  // believable speed instead of accelerating forever.
  const vx = w.x - w.px;
  if (vx < 6.5) {
    w.px -= power;
  }
}

// A heavy weight: one dense particle that falls straight down and lands hard.
export function buildWeight(engine, x, y) {
  const p = engine.addParticle(makeParticle(x, y, { radius: 17, mass: 6, kind: 'weight' }));
  return { kind: 'weight', particle: p, links: [] };
}

// A free wheel the player pins to a beam end: rolls and carries load.
export function buildWheel(engine, x, y) {
  const p = engine.addParticle(makeParticle(x, y, { radius: 15, mass: 1.2, kind: 'wheel', wheel: true }));
  return { kind: 'wheel', particle: p, links: [] };
}
