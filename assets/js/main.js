/** Connects scroll, pointer and page elements with the point scene. */
import { PointScene } from './scene.js';
import { SHAPES } from './shapes.js';
import { activeStep, clamp, letterWidths, scenePosition, smoothstep } from './timeline.js';

const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const calm = calmQuery.matches;
const smallScreen = window.matchMedia('(max-width: 760px)').matches;
// Same condition as in the stylesheet: text below the scene, name on two lines.
const stackedLayout = window.matchMedia('(max-width: 760px), (max-aspect-ratio: 85/100)');
const root = document.documentElement;

calmQuery.addEventListener('change', () => window.location.reload());

/** Moves a value towards its target, independent of the frame rate. */
const approach = (value, target, speed, delta) => value + (target - value) * (1 - Math.exp(-speed * delta));

function createScene() {
  const canvas = document.querySelector('.scene');
  // The canvas has to be visible before the scene can measure it.
  root.classList.add('has-scene');
  try {
    const scene = new PointScene(canvas, { pointCount: smallScreen ? 42000 : 90000, calm });
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      root.classList.remove('has-scene');
      state.scene = null;
    });
    return scene;
  } catch (error) {
    root.classList.remove('has-scene');
    console.info('Page is shown without 3D scene:', error.message);
    return null;
  }
}

/** Splits a text element into spans, one per letter, grouped by word. */
function splitLetters(element) {
  const letters = [];
  const words = element.textContent.trim().split(/\s+/);
  element.setAttribute('aria-label', words.join(' '));
  element.textContent = '';
  words.forEach((word, index) => {
    if (index > 0) element.append(' ');
    const wordSpan = document.createElement('span');
    wordSpan.className = 'word';
    for (const letter of word) {
      const span = document.createElement('span');
      span.textContent = letter;
      wordSpan.append(span);
      letters.push(span);
    }
    element.append(wordSpan);
  });
  return letters;
}

/** Wraps each word in a span and keeps nested markup such as microdata. */
function splitWords(element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  const words = [];
  for (const node of textNodes) {
    const fragment = document.createDocumentFragment();
    for (const part of node.textContent.split(/(\s+)/)) {
      if (!part.trim()) {
        fragment.append(part);
        continue;
      }
      const span = document.createElement('span');
      span.className = 'lit';
      span.textContent = part;
      words.push(span);
      fragment.append(span);
    }
    node.replaceWith(fragment);
  }
  return words;
}

const sections = [...document.querySelectorAll('[data-scene]')];
const intro = document.querySelector('.intro');
const hero = document.querySelector('.hero');
const nameElement = document.querySelector('.name');
const stackSection = document.querySelector('.stack');
const techItems = [...document.querySelectorAll('.tech-list li')];
const finale = document.querySelector('.finale');
const statements = [...document.querySelectorAll('.statement')].map((element) => ({ element, words: calm ? [] : splitWords(element) }));
const letters = calm ? [] : splitLetters(nameElement);

const state = {
  scene: null,
  time: 0,
  position: null,
  layer: 0,
  hoveredLayer: null,
  pointer: [0, 0],
  pointerTarget: [0, 0],
  pointerSeen: false,
  push: 0,
  sweep: 0,
  focus: 0.5,
  intro: calm ? 1 : 0,
};

function updateStatements(viewport) {
  for (const { element, words } of statements) {
    const box = element.getBoundingClientRect();
    if (box.bottom < 0 || box.top > viewport) continue;
    const progress = clamp((viewport * 0.85 - box.top) / (viewport * 0.45 + box.height * 0.6));
    const lit = progress * words.length;
    words.forEach((word, index) => word.classList.toggle('is-lit', index < lit));
  }
}

function updateTech(viewport) {
  const box = stackSection.getBoundingClientRect();
  const progress = -box.top / Math.max(1, box.height - viewport);
  const active = state.hoveredLayer ?? activeStep(progress, techItems.length);
  techItems.forEach((item, index) => item.classList.toggle('is-active', index === active));
  return active;
}

/** The letters of the name lean towards the pointer, or breathe on their own. */
function updateName(delta) {
  if (!letters.length || hero.getBoundingClientRect().bottom < 0) return;
  const target = state.pointerSeen ? (state.pointerTarget[0] + 1) / 2 : 0.5 + 0.5 * Math.sin(state.time * 0.7);
  state.focus = approach(state.focus, target, 5, delta);
  const lines = stackedLayout.matches ? [...nameElement.querySelectorAll('.word')].map((word) => [...word.children]) : [letters];
  for (const line of lines) {
    const centers = line.map((_, index) => (index + 0.5) / line.length);
    const widths = letterWidths(centers, state.focus, { base: 92, amplitude: 62, radius: 0.2, min: 62, max: 125 });
    line.forEach((letter, index) => {
      letter.style.fontStretch = `${widths[index].toFixed(1)}%`;
    });
  }
}

function update(delta) {
  const viewport = window.innerHeight;
  const tops = sections.map((section) => section.getBoundingClientRect().top / viewport);
  const target = scenePosition(tops);
  state.position = state.position === null || calm ? (calm ? Math.round(target) : target) : approach(state.position, target, 7, delta);
  const active = updateTech(viewport);
  state.layer = calm ? active : approach(state.layer, active, 7, delta);
  state.intro = calm ? 1 : approach(state.intro, 1, 1.6, delta);
  for (const axis of [0, 1]) state.pointer[axis] = approach(state.pointer[axis], state.pointerTarget[axis], 5, delta);
  state.push = approach(state.push, state.pointerSeen ? 1 : 0, 3, delta);
  const introBox = intro.getBoundingClientRect();
  state.sweep = approach(state.sweep, clamp((viewport * 0.3 - introBox.top) / (introBox.height - viewport * 0.4)), 7, delta);
  updateStatements(viewport);
  updateName(delta);

  const dawn = smoothstep(0.75, 0.15, finale.getBoundingClientRect().top / viewport);
  state.scene?.render({ ...state, dawn });
}

/** Watches the frame rate and lowers the resolution when it stays poor. */
function createQualityGuard() {
  let frames = 0;
  let total = 0;
  return (delta) => {
    if (delta > 0.2) return;
    frames += 1;
    total += delta;
    if (frames < 60) return;
    if (total / frames > 1 / 40) state.scene?.reduceQuality();
    frames = 0;
    total = 0;
  };
}

function startLoop() {
  const guardQuality = createQualityGuard();
  let previous = performance.now();
  const frame = (now) => {
    const delta = Math.min(0.1, (now - previous) / 1000);
    guardQuality((now - previous) / 1000);
    previous = now;
    state.time += delta;
    update(delta);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Without motion the page only draws when something has changed. */
function startCalm() {
  let queued = false;
  const request = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update(0);
    });
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
  stackSection.addEventListener('pointerover', request);
  stackSection.addEventListener('pointerout', request);
  request();
}

function prepareRemainingShapes() {
  const whenIdle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 120));
  let index = 0;
  const next = () => {
    if (index >= SHAPES.length) return;
    state.scene?.prepare(index++);
    whenIdle(next);
  };
  whenIdle(next);
}

root.classList.add('js');
state.scene = createScene();

window.addEventListener('resize', () => state.scene?.resize());
if (!calm) {
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    state.pointerSeen = true;
    state.pointerTarget = [(event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2];
  }, { passive: true });
}
techItems.forEach((item, index) => {
  item.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') state.hoveredLayer = index;
  });
  item.addEventListener('pointerleave', () => {
    state.hoveredLayer = null;
  });
});

prepareRemainingShapes();
if (calm) startCalm();
else startLoop();
