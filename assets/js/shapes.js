/**
 * Procedural point shapes. Every shape is a Float32Array with four values per
 * point: x, y, z and a code. The integer part of the code is the KIND (how the
 * shader animates the point), the fraction is its brightness.
 */
import { GERMANY_RINGS } from './germany.js';

export const KIND = {
  STATIC: 0, // resting, ash coloured
  FLOW: 1, // travels to the position of the following point, glowing
  GLOW: 2, // resting, glowing
  RIPPLE: 3, // resting, lit by waves running outwards from the origin
  TUNNEL: 4, // rushes along the z axis
  LAYER: 10, // LAYER + n belongs to stack layer n
};

export const LAYER_COUNT = 6;
export const RING_COUNT = 30;
export const TUNNEL_LENGTH = 12;

const TAU = Math.PI * 2;

/** Deterministic random numbers, so that the page looks the same on each visit. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects primitives and spreads a fixed number of points over them by weight. */
class ShapeBuilder {
  constructor(seed) {
    this.random = createRandom(seed);
    this.parts = [];
  }

  add(weight, kind, brightness, sample) {
    this.parts.push({ weight, kind, brightness, sample });
    return this;
  }

  line(a, b, { kind = KIND.STATIC, brightness = 0.6, density = 1 } = {}) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return this.add(length * density, kind, brightness, (u) => a.map((v, i) => v + (b[i] - v) * u));
  }

  path(points, options) {
    for (let i = 1; i < points.length; i++) this.line(points[i - 1], points[i], options);
    return this;
  }

  /** Ellipse in the plane spanned by the two axis vectors. */
  ellipse(center, axisU, axisV, { kind = KIND.STATIC, brightness = 0.6, density = 1 } = {}) {
    const radius = (Math.hypot(...axisU) + Math.hypot(...axisV)) / 2;
    return this.add(TAU * radius * density, kind, brightness, (u) => {
      const c = Math.cos(u * TAU);
      const s = Math.sin(u * TAU);
      return center.map((v, i) => v + axisU[i] * c + axisV[i] * s);
    });
  }

  /** Filled parallelogram. */
  fill(origin, edgeU, edgeV, { kind = KIND.STATIC, brightness = 0.3, density = 10 } = {}) {
    const area = Math.hypot(...edgeU) * Math.hypot(...edgeV);
    return this.add(area * density, kind, brightness, () => {
      const u = this.random();
      const v = this.random();
      return origin.map((o, i) => o + edgeU[i] * u + edgeV[i] * v);
    });
  }

  sphere(center, radius, { kind = KIND.STATIC, brightness = 0.6, density = 1 } = {}) {
    return this.add(radius * radius * 12 * density, kind, brightness, () => {
      const y = this.random() * 2 - 1;
      const phi = this.random() * TAU;
      const r = Math.sqrt(1 - y * y);
      return [
        center[0] + Math.cos(phi) * r * radius,
        center[1] + y * radius,
        center[2] + Math.sin(phi) * r * radius,
      ];
    });
  }

  build(count) {
    const total = this.parts.reduce((sum, part) => sum + part.weight, 0);
    const data = new Float32Array(count * 4);
    let index = 0;
    let accumulated = 0;
    for (const part of this.parts) {
      accumulated += part.weight;
      const end = Math.round((accumulated / total) * count);
      const amount = end - index;
      for (let k = 0; k < amount; k++, index++) {
        const [x, y, z] = part.sample((k + 0.5) / amount);
        // The last point of a flowing part must not travel into the next part.
        const isFlowEnd = part.kind === KIND.FLOW && k === amount - 1;
        const kind = isFlowEnd ? KIND.GLOW : part.kind;
        data.set([x, y, z, kind + Math.min(0.99, Math.max(0, part.brightness))], index * 4);
      }
    }
    return data;
  }
}

/** The idea: one single trajectory of the Aizawa attractor. */
export function createIdea(count) {
  const data = new Float32Array(count * 4);
  const [a, b, c, d, e, f] = [0.95, 0.7, 0.6, 3.5, 0.25, 0.1];
  const dt = 0.012;
  let [x, y, z] = [0.1, 0, 0];
  for (let i = -500; i < count; i++) {
    const dx = (z - b) * x - d * y;
    const dy = d * x + (z - b) * y;
    const dz = c + a * z - (z * z * z) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x;
    x += dx * dt;
    y += dy * dt;
    z += dz * dt;
    if (i < 0) continue;
    const core = Math.exp(-(x * x + y * y) * 2.2);
    data.set([x, z - 0.65, y, KIND.FLOW + Math.min(0.99, 0.3 + core * 0.65)], i * 4);
  }
  data[(count - 1) * 4 + 3] = KIND.GLOW + 0.3;
  return data;
}

/** The product: an application window with floating panels, plus a phone. */
export function createProduct(count) {
  const s = new ShapeBuilder(11);
  const rect = (x, y, w, h, z, options) =>
    s.path([[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [x, y, z]], options);
  const bar = (x, y, w, h, z, options) => s.fill([x, y, z], [w, 0, 0], [0, h, 0], options);

  // Window frame with depth
  rect(-1.7, -1.05, 3.4, 2.1, 0, { brightness: 0.9, density: 2.4 });
  rect(-1.7, -1.05, 3.4, 2.1, -0.12, { brightness: 0.4 });
  s.line([-1.7, 0.85, 0], [1.7, 0.85, 0], { brightness: 0.7, density: 1.6 });
  for (let i = 0; i < 3; i++) {
    s.ellipse([-1.58 + i * 0.1, 0.95, 0], [0.028, 0, 0], [0, 0.028, 0], { kind: KIND.GLOW, brightness: 0.7, density: 3 });
  }
  rect(-0.9, 0.9, 1.8, 0.1, 0, { brightness: 0.4 });

  // Sidebar
  s.line([-1.15, -1.05, 0], [-1.15, 0.85, 0], { brightness: 0.5 });
  for (let i = 0; i < 7; i++) {
    const active = i === 1;
    bar(-1.6, 0.62 - i * 0.18, 0.2 + ((i * 7) % 4) * 0.045, 0.045, 0.02, {
      kind: active ? KIND.GLOW : KIND.STATIC, brightness: active ? 0.8 : 0.45, density: 26,
    });
  }

  // Three figures
  for (let i = 0; i < 3; i++) {
    const x = -1 + i * 0.88;
    rect(x, 0.33, 0.76, 0.38, 0.22, { brightness: 0.75, density: 1.4 });
    bar(x + 0.07, 0.56, 0.3, 0.04, 0.22, { brightness: 0.4, density: 22 });
    bar(x + 0.07, 0.4, 0.42, 0.1, 0.22, { kind: KIND.GLOW, brightness: 0.55 + i * 0.1, density: 26 });
  }

  // Chart
  rect(-1, -0.92, 1.64, 1.12, 0.36, { brightness: 0.75, density: 1.4 });
  const curve = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return [-0.92 + t * 1.48, -0.72 + 0.72 * t * t + 0.09 * Math.sin(t * 13), 0.4];
  });
  s.path(curve, { kind: KIND.GLOW, brightness: 0.85, density: 6 });
  for (let i = 0; i < 12; i++) {
    const height = 0.12 + 0.4 * ((i + 1) / 12) ** 1.4 + 0.05 * Math.sin(i * 2.1);
    bar(-0.9 + i * 0.124, -0.84, 0.07, height, 0.34, { brightness: 0.35, density: 16 });
  }

  // List
  rect(0.76, -0.92, 0.76, 1.12, 0.22, { brightness: 0.75, density: 1.4 });
  for (let i = 0; i < 6; i++) {
    const y = 0.05 - i * 0.16;
    s.ellipse([0.87, y, 0.22], [0.04, 0, 0], [0, 0.04, 0], { kind: KIND.GLOW, brightness: 0.55, density: 2.4 });
    bar(0.96, y - 0.02, 0.28 + ((i * 5) % 3) * 0.08, 0.04, 0.22, { brightness: 0.45, density: 22 });
  }

  // Phone in front
  rect(1.42, -1.3, 0.56, 1.12, 0.75, { brightness: 0.95, density: 2.4 });
  bar(1.6, -0.25, 0.2, 0.025, 0.75, { brightness: 0.6, density: 30 });
  for (let i = 0; i < 4; i++) {
    bar(1.49, -0.5 - i * 0.17, 0.42, 0.11, 0.75, {
      kind: i === 0 ? KIND.GLOW : KIND.STATIC, brightness: i === 0 ? 0.7 : 0.35, density: 18,
    });
  }
  return s.build(count);
}

/** The stack: six plates, each with its own relief, layer 0 on top. */
export function createStack(count) {
  const s = new ShapeBuilder(23);
  const half = 1.15;
  for (let layer = 0; layer < LAYER_COUNT; layer++) {
    const y = (LAYER_COUNT - 1) / 2 * 0.46 - layer * 0.46;
    const kind = KIND.LAYER + layer;
    const plate = (h, brightness, density) =>
      s.path([[-half, h, -half], [half, h, -half], [half, h, half], [-half, h, half], [-half, h, -half]], { kind, brightness, density });
    plate(y, 0.95, 2);
    plate(y - 0.08, 0.6, 1.2);
    s.fill([-half, y, -half], [half * 2, 0, 0], [0, 0, half * 2], { kind, brightness: 0.16, density: 4 });
    addRelief(s, layer, y + 0.02, kind);
  }
  return s.build(count);
}

function addRelief(s, layer, y, kind) {
  const flat = (x, z, w, d, brightness = 0.7) =>
    s.fill([x, y, z], [w, 0, 0], [0, 0, d], { kind, brightness, density: 16 });
  const box = (x, z, w, d, h) => {
    for (const level of [y, y + h]) {
      s.path([[x, level, z], [x + w, level, z], [x + w, level, z + d], [x, level, z + d], [x, level, z]], { kind, brightness: 0.8 });
    }
    for (const [cx, cz] of [[x, z], [x + w, z], [x + w, z + d], [x, z + d]]) {
      s.line([cx, y, cz], [cx, y + h, cz], { kind, brightness: 0.8 });
    }
  };
  const reliefs = [
    // TypeScript: indented lines of code
    () => {
      const lines = [[0, 1.2], [1, 0.9], [2, 1.1], [2, 0.6], [1, 1.3], [1, 0.5], [0, 0.4], [0, 1.4], [1, 0.8]];
      lines.forEach(([indent, width], i) => flat(-0.95 + indent * 0.2, -0.95 + i * 0.22, width, 0.07));
    },
    // Node.js: hexagon cells
    () => {
      for (let q = -2; q <= 2; q++) {
        for (let r = -2; r <= 2; r++) {
          if (Math.abs(q + r) > 2) continue;
          const [cx, cz] = [(q + r / 2) * 0.42, r * 0.364];
          const corners = Array.from({ length: 7 }, (_, i) => {
            const angle = (i / 6) * TAU + TAU / 12;
            return [cx + Math.cos(angle) * 0.2, y, cz + Math.sin(angle) * 0.2];
          });
          s.path(corners, { kind, brightness: 0.8 });
        }
      }
    },
    // Angular: components of a user interface
    () => {
      flat(-0.95, -0.95, 1.9, 0.18, 0.5);
      box(-0.95, -0.65, 0.5, 1.6, 0.05);
      box(-0.3, -0.65, 0.58, 0.7, 0.12);
      box(0.4, -0.65, 0.55, 0.7, 0.12);
      box(-0.3, 0.2, 1.25, 0.75, 0.05);
    },
    // AWS: server blocks of different height
    () => {
      for (let i = 0; i < 4; i++) {
        for (let k = 0; k < 4; k++) box(-0.92 + i * 0.5, -0.92 + k * 0.5, 0.34, 0.34, 0.06 + ((i * 3 + k * 5) % 4) * 0.055);
      }
    },
    // DevOps: the endless loop
    () => {
      for (const width of [0.92, 0.86, 0.8]) {
        s.add(9, kind, 0.85, (u) => {
          const t = u * TAU;
          const scale = width / (1 + Math.sin(t) ** 2);
          return [scale * Math.cos(t), y, scale * Math.sin(t) * Math.cos(t) * 1.5];
        });
      }
    },
    // Java: classes and their inheritance
    () => {
      box(-0.3, -0.95, 0.6, 0.36, 0.08);
      for (const x of [-0.95, -0.3, 0.35]) {
        box(x, 0.45, 0.6, 0.4, 0.08);
        s.path([[x + 0.3, y, 0.45], [x + 0.3, y, 0], [0, y, 0], [0, y, -0.59]], { kind, brightness: 0.7 });
      }
    },
  ];
  reliefs[layer]();
}

/** Thirty growth rings, one for each year. */
export function createRings(count) {
  const s = new ShapeBuilder(30);
  for (let ring = 1; ring <= RING_COUNT; ring++) {
    const radius = 0.08 + (ring / RING_COUNT) ** 0.92 * 1.5;
    s.add(radius + 0.15, KIND.FLOW, 0.25 + 0.6 * (ring / RING_COUNT) ** 2, (u) => {
      const angle = u * TAU;
      const wobble = 1 + 0.045 * Math.sin(angle * 3 + ring * 0.09) + 0.025 * Math.sin(angle * 5 - ring * 0.16);
      const height = 0.16 * Math.sin(angle * 2 + ring * 0.22) * (radius / 1.5);
      return [Math.cos(angle) * radius * wobble, height + (s.random() - 0.5) * 0.012, Math.sin(angle) * radius * wobble];
    });
  }
  return s.build(count);
}

export function isInsideRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Germany as a glowing relief lying in the x/z plane, north is -z. */
export function createGermany(count) {
  const [centerLon, centerLat] = [10.4, 51.2];
  const scale = 0.42;
  const squeeze = Math.cos((centerLat * Math.PI) / 180);
  const project = ([lon, lat]) => [(lon - centerLon) * squeeze * scale, -(lat - centerLat) * scale];
  const rings = GERMANY_RINGS.map((ring) => ring.map(project));
  const s = new ShapeBuilder(49);
  for (const ring of rings) {
    s.path(ring.map(([x, z]) => [x, 0, z]), { kind: KIND.GLOW, brightness: 0.75, density: 1.6 });
    s.path(ring.map(([x, z]) => [x, -0.12, z]), { kind: KIND.STATIC, brightness: 0.35, density: 0.6 });
  }
  // A regular grid of points inside the main outline
  const mainland = rings[0];
  const cells = [];
  const step = 0.034;
  for (let x = -1.3; x < 1.3; x += step) {
    for (let z = -1.9; z < 1.9; z += step) if (isInsideRing(x, z, mainland)) cells.push([x, z]);
  }
  s.add(24, KIND.RIPPLE, 0.5, () => {
    const [x, z] = cells[Math.floor(s.random() * cells.length)];
    return [x, 0, z];
  });
  return s.build(count);
}

/** The team: one lead, five teams, their members. */
export function createTeam(count) {
  const s = new ShapeBuilder(5);
  const lead = [0, 0.95, 0];
  s.sphere(lead, 0.3, { kind: KIND.GLOW, brightness: 0.85, density: 4 });
  s.ellipse(lead, [0.46, 0, 0], [0, 0.1, 0.44], { kind: KIND.FLOW, brightness: 0.6, density: 1.6 });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * TAU + 0.3;
    const node = [Math.cos(angle) * 1, 0.05, Math.sin(angle) * 1];
    s.sphere(node, 0.15, { brightness: 0.85, density: 5 });
    s.line(lead, node, { kind: KIND.FLOW, brightness: 0.55, density: 1.4 });
    for (let k = 0; k < 4; k++) {
      const spread = angle + (k - 1.5) * 0.31;
      const leaf = [Math.cos(spread) * 1.75, -0.85 + (k % 2) * 0.18, Math.sin(spread) * 1.75];
      s.sphere(leaf, 0.075, { brightness: 0.7, density: 9 });
      s.line(node, leaf, { brightness: 0.4, density: 0.7 });
    }
  }
  return s.build(count);
}

/** The way into the portfolio: a tunnel that leaves the centre free. */
export function createTunnel(count) {
  const random = createRandom(77);
  const data = new Float32Array(count * 4);
  const strands = 72;
  for (let i = 0; i < count; i++) {
    const angle = (Math.floor(random() * strands) / strands) * TAU + (random() - 0.5) * 0.02;
    const radius = 1.5 + random() ** 3 * 0.9;
    data.set([
      Math.cos(angle) * radius, Math.sin(angle) * radius,
      -random() * TUNNEL_LENGTH, KIND.TUNNEL + 0.3 + random() * 0.65,
    ], i * 4);
  }
  return data;
}

/** All shapes in the order in which the page tells its story. */
export const SHAPES = [
  createIdea, createProduct, createStack, createRings, createGermany, createTeam, createTunnel,
];
