// Keystone renderer: everything the player sees is drawn here on one
// canvas — dusk sky, cliffs, timber beams with grain, stress that glows
// red before a beam snaps, and the dust of a collapse.

import { WORLD, PALETTE, VIEW } from './config.js';

// Where the 1280x800 world sits inside a window of w by h CSS pixels:
// scaled to fit between the topbar and the toolbar, centred horizontally.
export function computeView(w, h) {
  const availH = Math.max(200, h - VIEW.top - VIEW.bottom);
  const scale = Math.min(w / WORLD.width, availH / WORLD.height);
  return { scale, ox: (w - WORLD.width * scale) / 2, oy: VIEW.top };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const v = computeView(w, h);
    this.scale = v.scale * dpr;
    this.ox = v.ox * dpr;
    this.oy = v.oy * dpr;
  }

  draw(world, input, time) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The world is letterboxed between the topbar and the toolbar; fill
    // the whole canvas with the dusk sky first so the side strips read as
    // sunset haze, not black bars.
    const bg = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    bg.addColorStop(0, PALETTE.skyTop);
    bg.addColorStop(0.55, PALETTE.skyMid);
    bg.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.ox, this.oy);
    this.drawSky(ctx, time);
    this.drawHills(ctx);
    this.drawTerrain(ctx, world);
    this.drawFlag(ctx, world);
    this.drawLinks(ctx, world);
    this.drawParts(ctx, world, time);
    this.drawNodes(ctx, world);
    this.drawDust(ctx, world);
    if (input) this.drawGhost(ctx, world, input);
    this.drawHud(ctx, world);
  }

  drawSky(ctx, time) {
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    // Low sun, slowly pulsing, over the valley.
    const pulse = 1 + Math.sin(time * 0.8) * 0.02;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(1020, 210, 46 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(1020, 210, 80 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // A few drifting clouds.
    ctx.fillStyle = 'rgba(232, 226, 210, 0.16)';
    for (let i = 0; i < 4; i++) {
      const cx = ((time * 6 + i * 340) % 1500) - 120;
      const cy = 90 + i * 46;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 90, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHills(ctx) {
    ctx.fillStyle = PALETTE.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, 620);
    for (let x = 0; x <= WORLD.width; x += 80) {
      ctx.lineTo(x, 600 - Math.sin(x * 0.006) * 55 - Math.sin(x * 0.017) * 18);
    }
    ctx.lineTo(WORLD.width, WORLD.height);
    ctx.lineTo(0, WORLD.height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, 680);
    for (let x = 0; x <= WORLD.width; x += 80) {
      ctx.lineTo(x, 668 - Math.sin(x * 0.009 + 2) * 26);
    }
    ctx.lineTo(WORLD.width, WORLD.height);
    ctx.lineTo(0, WORLD.height);
    ctx.closePath();
    ctx.fill();
  }

  drawTerrain(ctx, world) {
    const c = world.challenge;
    for (const cl of c.cliffs) {
      // Cliff body down to the bottom of the world.
      ctx.fillStyle = PALETTE.cliff;
      ctx.fillRect(cl.x0, cl.y, cl.x1 - cl.x0, WORLD.height - cl.y);
      // Grassy top edge.
      ctx.fillStyle = PALETTE.groundTop;
      ctx.fillRect(cl.x0, cl.y, cl.x1 - cl.x0, 10);
      ctx.fillStyle = PALETTE.cliffEdge;
      ctx.fillRect(cl.x0, cl.y + 10, cl.x1 - cl.x0, 4);
      // Rock texture: a row of darker seams.
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let x = cl.x0 + 26; x < cl.x1; x += 64) {
        ctx.fillRect(x, cl.y + 22, 5, 52);
      }
      // A hazard stripe at a chasm edge so the drop reads as a drop.
      if (cl.x1 < WORLD.width) {
        ctx.fillStyle = '#ffd166';
        for (let i = 0; i < 4; i++) ctx.fillRect(cl.x1 - 8, cl.y + 16 + i * 18, 8, 9);
      }
      if (cl.x0 > 0) {
        ctx.fillStyle = '#ffd166';
        for (let i = 0; i < 4; i++) ctx.fillRect(cl.x0, cl.y + 16 + i * 18, 8, 9);
      }
    }
    // The pit floor, far below, where fallen parts land out of the way.
    ctx.fillStyle = '#241f18';
    ctx.fillRect(0, WORLD.height - 24, WORLD.width, 24);
  }

  drawFlag(ctx, world) {
    const c = world.challenge;
    if (!c.flag) return;
    const fx = c.flag.x, fy = c.flag.y;
    // A striped pole and a waving green flag: the goal the eye finds first.
    ctx.strokeStyle = PALETTE.flagPole;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 92);
    ctx.stroke();
    ctx.fillStyle = PALETTE.flag;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 92);
    ctx.quadraticCurveTo(fx + 34, fy - 84, fx + 58, fy - 74);
    ctx.lineTo(fx, fy - 58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 15px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('GOAL', fx - 24, fy - 100);
    // A soft glow ring on the ground under the flag.
    ctx.strokeStyle = 'rgba(6, 214, 160, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(fx, fy + 4, 46, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawLinks(ctx, world) {
    for (const l of world.engine.links) {
      if (l.broken) continue;
      const a = l.a, b = l.b;
      if (l.kind === 'rope') {
        ctx.strokeStyle = PALETTE.rope;
        ctx.lineWidth = 3;
        ctx.beginPath();
        // A rope sags: draw a shallow curve between its ends.
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + Math.hypot(b.x - a.x, b.y - a.y) * 0.08;
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.stroke();
        continue;
      }
      // Beams: timber with a grain line, iron for struts. Strain pushes
      // the colour toward red long before the snap, so the player can see
      // a failure coming and reinforce in time.
      const strain = Math.max(0, l.strain);
      const danger = Math.min(1, strain / 0.09);
      const w = l.kind === 'strut' ? 5 : 11;
      ctx.lineCap = 'round';
      ctx.strokeStyle = l.kind === 'strut' ? PALETTE.beamIron : PALETTE.beamWood;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (l.kind !== 'strut') {
        ctx.strokeStyle = PALETTE.beamWoodDark;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      if (danger > 0.15) {
        ctx.strokeStyle = `rgba(255, 59, 48, ${0.25 + danger * 0.65})`;
        ctx.lineWidth = w + 3;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (danger > 0.7) {
          ctx.fillStyle = '#ff3b30';
          ctx.font = 'bold 16px "Trebuchet MS", Verdana, sans-serif';
          ctx.fillText('!', (a.x + b.x) / 2 - 4, (a.y + b.y) / 2 - 10);
        }
      }
      // Bolt heads at each end.
      ctx.fillStyle = '#2b2d42';
      ctx.beginPath(); ctx.arc(a.x, a.y, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, b.y, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawParts(ctx, world, time) {
    for (const part of world.parts) {
      if (part.kind === 'weight') this.drawWeight(ctx, part.particle);
      else if (part.kind === 'wheel') this.drawWheel(ctx, part.particle, time);
      else if (part.kind === 'cart') this.drawCart(ctx, part, time);
    }
  }

  drawWeight(ctx, p) {
    // An anvil: a heavy trapezoid with a horn, shaded to read as iron.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath();
    ctx.moveTo(-17, -8); ctx.lineTo(17, -8); ctx.lineTo(11, 8); ctx.lineTo(-11, 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.weight;
    ctx.fillRect(-19, -14, 38, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-19, -14, 38, 3);
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath();
    ctx.moveTo(-17, 8); ctx.lineTo(-17, 15); ctx.lineTo(-8, 15); ctx.lineTo(-8, 8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(17, 8); ctx.lineTo(17, 15); ctx.lineTo(8, 15); ctx.lineTo(8, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawWheel(ctx, p, time) {
    const spin = time * 2 + p.x * 0.01;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#14161d';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.wheelHub;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (p.radius - 2), Math.sin(a) * (p.radius - 2));
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.wheelHub;
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawCart(ctx, cart, time) {
    // Chassis: a plank bed with a driver, riding on its two wheels.
    const r = cart.rear, f = cart.front, b = cart.body;
    this.drawWheel(ctx, r, time);
    this.drawWheel(ctx, f, time);
    ctx.strokeStyle = PALETTE.beamWood;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r.x, r.y - 4);
    ctx.lineTo(f.x, f.y - 4);
    ctx.stroke();
    ctx.fillStyle = PALETTE.cart;
    ctx.beginPath();
    ctx.moveTo(b.x - 22, b.y - 6);
    ctx.lineTo(b.x + 22, b.y - 6);
    ctx.lineTo(b.x + 16, b.y + 12);
    ctx.lineTo(b.x - 16, b.y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(b.x, b.y - 12, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath();
    ctx.arc(b.x + 2, b.y - 13, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  drawNodes(ctx, world) {
    for (const p of world.anchors) {
      ctx.fillStyle = PALETTE.anchor;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 10);
      ctx.lineTo(p.x + 9, p.y + 7);
      ctx.lineTo(p.x - 9, p.y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#14161d';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const p of world.nodes) {
      ctx.fillStyle = PALETTE.node;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#14161d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  drawDust(ctx, world) {
    for (const d of world.dust) {
      ctx.globalAlpha = Math.max(0, d.life / d.max);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawGhost(ctx, world, input) {
    const g = input.ghost();
    if (!g) return;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = g.legal ? 'rgba(6, 214, 160, 0.95)' : 'rgba(255, 59, 48, 0.95)';
    ctx.lineWidth = g.kind === 'rope' ? 3 : 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.a.x, g.a.y);
    ctx.lineTo(g.b.x, g.b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Length readout at the midpoint, so placement is precise, not guessed.
    ctx.fillStyle = '#f2e9d8';
    ctx.font = 'bold 14px "Trebuchet MS", Verdana, sans-serif';
    const label = `${Math.round(g.len)} px`;
    ctx.fillText(label, (g.a.x + g.b.x) / 2 + 10, (g.a.y + g.b.y) / 2 - 10);
    ctx.restore();
    // Snap ring on the node the ghost will attach to.
    if (input.snap) {
      ctx.strokeStyle = '#06d6a0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(input.snap.x, input.snap.y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawHud(ctx, world) {
    // Top-left status chip: mode, budget, breakage — the numbers a player
    // watches while building, drawn on the canvas so screenshots carry them.
    ctx.save();
    ctx.fillStyle = 'rgba(20, 22, 29, 0.82)';
    ctx.beginPath();
    ctx.roundRect(14, 56, 300, 66, 8);
    ctx.fill();
    ctx.fillStyle = '#f2e9d8';
    ctx.font = 'bold 15px "Trebuchet MS", Verdana, sans-serif';
    const mode = world.mode === 'test' ? 'TESTING — physics live' : 'BUILD — drag to lay beams';
    ctx.fillText(mode, 26, 78);
    ctx.font = '14px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = '#bcd6ff';
    const beams = world.engine.links.filter((l) => !l.broken && l.kind === 'beam').length;
    const ropes = world.engine.links.filter((l) => !l.broken && l.kind === 'rope').length;
    ctx.fillText(`Parts: ${beams} beams · ${ropes} ropes · budget ${world.budgetLeft} left`, 26, 100);
    const stressed = world.stressedBeams();
    ctx.fillStyle = stressed > 0 ? '#ff9d9d' : '#9fe8c0';
    ctx.fillText(
      world.mode === 'test'
        ? `Broken: ${world.brokenCount} · strained beams: ${stressed} · ${world.testTime.toFixed(1)}s`
        : 'Press SPACE to test your build',
      26, 114,
    );
    ctx.restore();
    if (world.won) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 214, 160, 0.92)';
      ctx.beginPath();
      ctx.roundRect(440, 300, 400, 92, 12);
      ctx.fill();
      ctx.fillStyle = '#123b2e';
      ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHALLENGE CLEAR!', 640, 340);
      ctx.font = '16px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`Cleared in ${world.winTime.toFixed(1)}s — press N for the next challenge`, 640, 368);
      ctx.restore();
    }
  }
}
