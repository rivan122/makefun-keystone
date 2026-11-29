// Keystone entry point: wires the world, the input, the renderer and the
// sounds together, runs the loop, and stages screenshots on ?shot=.

import { WORLD } from './config.js';
import { World } from './world.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const toastEl = document.getElementById('toast');
const challengeEl = document.getElementById('challenge');
const goalEl = document.getElementById('goal');
const hintEl = document.getElementById('hint');

const world = new World();
const sounds = new SoundBank();
const renderer = new Renderer(canvas);
const input = new Input(canvas, world, (tool) => syncToolbar(tool), () => {
  syncToolbar(input.tool);
  syncChallengeLabels();
});

let lastTime = performance.now();
let accumulator = 0;
let toastTimer = 0;
let announcedWin = false;
let announcedBreaks = 0;

function showToast(text, ms = 2600) {
  toastEl.textContent = text;
  toastEl.style.display = 'block';
  toastTimer = ms;
}

function syncToolbar(tool) {
  for (const btn of document.querySelectorAll('#toolbar .tool[data-tool]')) {
    btn.classList.toggle('on', btn.dataset.tool === tool);
  }
  const testBtn = document.getElementById('testBtn');
  testBtn.querySelector('b').innerHTML = world.mode === 'test' ? '&#x25A0; STOP' : '&#x25B6; TEST';
}

function syncChallengeLabels() {
  const c = world.challenge;
  challengeEl.textContent = c.short;
  goalEl.textContent = c.goal;
  hintEl.innerHTML = `<b>${c.name}:</b> ${c.hint} <b>Keys:</b> 1 beam &middot; 2 rope &middot; 3 wheel &middot; 4 weight &middot; 5 cart &middot; E erase &middot; R reset &middot; N next challenge`;
}

for (const btn of document.querySelectorAll('#toolbar .tool[data-tool]')) {
  btn.addEventListener('click', () => {
    input.setTool(btn.dataset.tool);
    sounds.ensure();
  });
}
document.getElementById('testBtn').addEventListener('click', () => {
  sounds.ensure();
  input.toggleTest();
  syncToolbar(input.tool);
  if (world.mode === 'test') showToast('Testing… watch the beams — red means strain!');
});
document.getElementById('resetBtn').addEventListener('click', () => {
  input.reset();
  syncChallengeLabels();
  syncToolbar(input.tool);
  showToast('Build reset to the starter scaffold.');
});
document.getElementById('nextBtn').addEventListener('click', () => {
  input.nextChallenge();
  syncChallengeLabels();
  syncToolbar(input.tool);
  showToast(world.challenge.name);
});

// A screenshot hook: ?shot=cover|flight|collapse|build stages a real scene
// with the game's own code and freezes it, so the capture is reproducible.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const frozen = !!shot;
if (shot) {
  stageShot(world, input, shot);
  document.body.dataset.shot = shot;
  // Hide the hint box in captures so the toolbar stays the focus.
  if (shot !== 'build') hintEl.style.display = 'none';
} else {
  syncChallengeLabels();
}

// Announce state changes for screen readers, quietly.
function announce(text) {
  statusEl.textContent = text;
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  // A staged screenshot stays exactly as staged: no live stepping after it.
  if (!frozen) {
    accumulator += dt;
    const wasWon = world.won;
    const breaksBefore = world.brokenCount;
    while (accumulator >= WORLD.step) {
      world.step(WORLD.step);
      accumulator -= WORLD.step;
    }
    if (toastTimer > 0) {
      toastTimer -= dt * 1000;
      if (toastTimer <= 0) toastEl.style.display = 'none';
    }
    // Sound the events the physics produced this frame.
    if (world.brokenCount > breaksBefore) {
      sounds.crack();
      announce(`A beam snapped. ${world.brokenCount} broken.`);
    }
    if (world.won && !wasWon) {
      sounds.win();
      announcedWin = true;
      showToast('Challenge clear! Press N for the next one.', 4000);
      announce(`${world.challenge.name} cleared in ${world.winTime.toFixed(1)} seconds.`);
    }
    if (world.mode === 'test' && world.brokenCount > announcedBreaks) {
      announcedBreaks = world.brokenCount;
    }
  }
  renderer.draw(world, input, now / 1000);
  requestAnimationFrame(frame);
}

function onResize() {
  renderer.resize();
  syncChallengeLabels();
}
window.addEventListener('resize', onResize);
onResize();
syncToolbar(input.tool);
requestAnimationFrame(frame);
