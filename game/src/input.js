// Keystone input: mouse drags to lay beams and ropes, clicks to place
// parts, keys to switch tools. The ghost preview is the precision control:
// it shows exactly where a beam will land before the player commits.

import { WORLD } from './config.js';

export const TOOLS = ['beam', 'rope', 'wheel', 'weight', 'cart', 'erase'];

export class Input {
  constructor(canvas, world, onToolChange) {
    this.canvas = canvas;
    this.world = world;
    this.onToolChange = onToolChange;
    this.tool = 'beam';
    this.dragging = false;
    this.dragStart = null;   // {x, y} in world coordinates
    this.mouse = { x: 0, y: 0, inside: false };
    this.snap = null;        // node the ghost would snap onto
    this.building = false;   // true while a drag is laying a beam/rope

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => { this.mouse.inside = false; this.dragging = false; });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  // The canvas fills the window; the world is 1280x800, letterboxed into it.
  toWorld(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const scale = Math.min(r.width / WORLD.width, r.height / WORLD.height);
    const ox = (r.width - WORLD.width * scale) / 2;
    const oy = (r.height - WORLD.height * scale) / 2;
    return {
      x: (clientX - r.left - ox) / scale,
      y: (clientY - r.top - oy) / scale,
      scale,
    };
  }

  setTool(tool) {
    if (!TOOLS.includes(tool)) return;
    this.tool = tool;
    this.dragging = false;
    this.building = false;
    if (this.onToolChange) this.onToolChange(tool);
  }

  onDown(e) {
    if (this.world.mode === 'test') return;   // no building mid-test
    const p = this.toWorld(e.clientX, e.clientY);
    this.canvas.setPointerCapture(e.pointerId);
    if (this.tool === 'beam' || this.tool === 'rope') {
      this.dragging = true;
      this.building = true;
      this.dragStart = { x: p.x, y: p.y };
    } else if (this.tool === 'wheel') {
      this.world.placeWheel(p.x, p.y);
    } else if (this.tool === 'weight') {
      this.world.placeWeight(p.x, p.y);
    } else if (this.tool === 'cart') {
      this.world.placeCart(p.x, p.y);
    } else if (this.tool === 'erase') {
      this.world.eraseAt(p.x, p.y);
    }
  }

  onMove(e) {
    const p = this.toWorld(e.clientX, e.clientY);
    this.mouse = { x: p.x, y: p.y, inside: true };
    this.snap = this.world.nodeNear(p.x, p.y);
    if (this.dragging && this.dragStart) {
      // Live preview only; the beam is committed on pointerup.
    }
  }

  onUp(e) {
    if (!this.dragging || !this.dragStart) return;
    const p = this.toWorld(e.clientX, e.clientY);
    if (this.tool === 'beam') {
      this.world.addBeamAt(this.dragStart.x, this.dragStart.y, p.x, p.y);
    } else if (this.tool === 'rope') {
      this.world.addRopeAt(this.dragStart.x, this.dragStart.y, p.x, p.y);
    }
    this.dragging = false;
    this.building = false;
    this.dragStart = null;
  }

  onKey(e) {
    const k = e.key.toLowerCase();
    if (k === '1') this.setTool('beam');
    else if (k === '2') this.setTool('rope');
    else if (k === '3') this.setTool('wheel');
    else if (k === '4') this.setTool('weight');
    else if (k === '5') this.setTool('cart');
    else if (k === 'e') this.setTool('erase');
    else if (k === ' ') { e.preventDefault(); this.toggleTest(); }
    else if (k === 'r') this.reset();
    else if (k === 'n') this.nextChallenge();
  }

  toggleTest() {
    if (this.world.mode === 'build') this.world.startTest();
    else this.world.stopTest();
  }

  reset() { this.world.loadChallenge(this.world.challengeIndex); }

  nextChallenge() {
    const next = (this.world.challengeIndex + 1) % 3;
    this.world.loadChallenge(next);
  }

  // What the renderer draws as the ghost: the beam or rope in progress,
  // snapped onto its endpoints, green when legal, red when too long.
  ghost() {
    if (!this.building || !this.dragStart) return null;
    const a = this.world.nodeNear(this.dragStart.x, this.dragStart.y) ?? this.dragStart;
    const b = this.world.nodeNear(this.mouse.x, this.mouse.y) ?? this.mouse;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const limit = this.tool === 'rope' ? WORLD.maxBeamLength * 1.6 : WORLD.maxBeamLength;
    return { a, b, len, legal: len >= 18 && len <= limit, kind: this.tool };
  }
}
