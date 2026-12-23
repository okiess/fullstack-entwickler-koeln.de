/** Raw WebGL2 renderer for the morphing point cloud. */
import { SHAPES, LAYER_COUNT, TUNNEL_LENGTH } from './shapes.js';
import { clamp, lerp, smoothstep } from './timeline.js';

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location=0) in vec4 aFrom;
layout(location=1) in vec4 aFromNext;
layout(location=2) in vec4 aTo;
layout(location=3) in vec4 aToNext;
uniform float uTime, uMorph, uLayer, uDawn, uPixelRatio, uHeight, uAspect, uDistance, uSize, uCalm, uPush, uHalo;
uniform vec2 uShift, uPointer;
uniform mat3 uRotation;
out vec3 vColor;
out float vAlpha;

const vec3 DEEP = vec3(.03, .20, .52);
const vec3 AZURE = vec3(.05, .56, .95);
const vec3 AQUA = vec3(.32, .95, .86);
const vec3 PALE = vec3(.92, 1., .98);
const vec3 ASH = vec3(.62, .77, .84);

float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

vec3 glow(float b) {
  vec3 c = mix(DEEP, AZURE, smoothstep(.05, .45, b));
  c = mix(c, AQUA, smoothstep(.45, .8, b));
  return mix(c, PALE, smoothstep(.8, 1., b));
}

// Resolves one point of a shape: position, colour and brightness.
void resolve(vec4 p, vec4 next, out vec3 position, out vec3 color, out float light) {
  float kind = floor(p.w + .0001);
  float b = fract(p.w);
  position = p.xyz;
  color = ASH;
  light = b;
  if (kind == 1.) {
    float t = fract(uTime * 3.);
    position = mix(p.xyz, next.xyz, t);
    b = mix(b, fract(next.w), t);
    color = glow(b);
    light = .42 + b * .6;
  } else if (kind == 2.) {
    color = glow(b);
    light = .35 + b * .6;
  } else if (kind == 3.) {
    float d = length(p.xz);
    float wave = pow(.5 + .5 * sin(d * 7. - uTime * 1.8), 6.);
    position.y += wave * .1;
    color = mix(ASH * .8, glow(.72), wave);
    light = .28 + wave * .7;
  } else if (kind == 4.) {
    position.z = mod(p.z + uTime * .9, ${TUNNEL_LENGTH.toFixed(1)}) - ${(TUNNEL_LENGTH - 2).toFixed(1)};
    color = glow(b);
  } else if (kind == 5.) {
    float x = p.x, t = uTime;
    float twist = x * .62 + sin(x * .45 - t * .16) * .7 + t * .13;
    float width = .78 + .3 * sin(x * .7 + t * .19);
    position = vec3(
      x,
      .34 * sin(x * .85 - t * .24) + p.y * width * cos(twist),
      .3 * cos(x * .6 + t * .17) + p.y * width * sin(twist));
    color = glow(b);
    light = .3 + b * .6;
  } else if (kind >= 10.) {
    float offset = kind - 10. - uLayer;
    float lit = 1. - smoothstep(0., .9, abs(offset));
    position.y -= clamp(offset, -1., 1.) * .3;
    position.xz *= 1. + lit * .08;
    color = mix(ASH, glow(.42 + b * .45), lit);
    light = b * mix(.34, 1.15, lit);
  }
}

void main() {
  // The halo pass draws only every sixth point.
  if (uHalo > 0. && gl_VertexID % 6 != 0) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  float seed = hash(float(gl_VertexID % 65521) + .5);
  float seed2 = hash(float(gl_VertexID % 32749) + 7.3);
  vec3 pa, pb, ca, cb;
  float la, lb;
  resolve(aFrom, aFromNext, pa, ca, la);
  resolve(aTo, aToNext, pb, cb, lb);

  // Each point leaves at its own time and takes a curved way.
  float m = smoothstep(seed * .45, seed * .45 + .55, uMorph);
  float air = sin(m * 3.14159) * uCalm;
  vec3 position = mix(pa, pb, m);
  float swirl = air * (1.1 + seed2);
  float c = cos(swirl), s = sin(swirl);
  position.xz = mat2(c, s, -s, c) * position.xz;
  position += air * .55 * (vec3(seed, seed2, hash(seed * 91.7)) - .5);
  vec3 color = mix(ca, cb, m);
  float light = mix(la, lb, m) * (1. + air * .4);

  vec3 view = uRotation * position;
  float depth = uDistance - view.z;
  float focal = 2.1;
  vec2 ndc = vec2(view.x / uAspect, view.y) * focal / max(depth, .05) + uShift;

  // The pointer parts the cloud.
  vec2 away = (ndc - uPointer) * vec2(uAspect, 1.);
  float push = exp(-dot(away, away) * 26.) * .08 * uPush;
  ndc += normalize(away + 1e-4) * push / vec2(uAspect, 1.);

  float blur = abs(depth - uDistance) / uDistance;
  float sharp = uSize * uHeight * .0022 / max(depth, .3);
  float size = clamp(sharp * (1. + blur * 2.6), 1.1 * uPixelRatio, 26. * uPixelRatio);
  float spread = clamp(sharp / size, .05, 1.);

  gl_Position = depth < .12 ? vec4(2., 2., 2., 1.) : vec4(ndc, 0., 1.);
  gl_PointSize = mix(size, size * 3. + 9. * uPixelRatio, uHalo);
  vAlpha = clamp(light, 0., 1.2) * mix(spread, 1., .25) * smoothstep(.1, .7, depth) * smoothstep(12., 6., depth);
  vAlpha *= mix(1., .085 * (1. - uDawn), uHalo);
  vColor = mix(color, vec3(.0, .16, .24), uDawn);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
uniform float uDawn;
out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float a = smoothstep(1., .25, dot(p, p)) * vAlpha;
  // Light adds up on the dark ground, ink covers the bright one.
  outColor = vec4(vColor * a, a * uDawn);
}`;

const BACKDROP_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.;
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

const BACKDROP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uDawn, uAspect;
uniform vec2 uGlow;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 d = (vUv * 2. - 1. - uGlow) * vec2(uAspect, 1.);
  vec3 night = vec3(.012, .050, .075) + vec3(.010, .105, .150) * exp(-dot(d, d) * .75);
  vec3 day = mix(vec3(.66, .98, .92), vec3(.20, .80, .84), smoothstep(.0, 1.5, length(d)));
  // Dawn rises from the lower edge.
  float rise = smoothstep(0., 1., clamp(uDawn * 2. - vUv.y, 0., 1.));
  outColor = vec4(mix(night, day, rise) + (hash(gl_FragCoord.xy) - .5) / 180., 1.);
}`;

/**
 * Camera for each scene. `sweep` turns the shape while
 * its section is scrolled, `shift` moves the shape on screen (-1 to 1), so that
 * the text keeps its own space. `portrait` overrides values on narrow screens.
 */
const VIEWS = [
  { yaw: -0.22, pitch: 0.16, distance: 4.1, shift: [0, 0.2], spin: 0, size: 0.9, portrait: { distance: 5.8, shift: [0, 0.1], size: 1.7 } },
  { yaw: -0.55, pitch: 0.12, distance: 6.2, shift: [0.44, 0], spin: 0, sweep: 0.8, size: 1, portrait: { distance: 10.6, shift: [-0.05, 0.48] } },
  { yaw: 0.72, pitch: 0.5, distance: 5.7, shift: [0.44, 0], spin: 0.05, size: 1, portrait: { distance: 8.6, shift: [0, 0.44] } },
  { yaw: 0, pitch: 0.95, distance: 4.7, shift: [0.43, 0], spin: 0.04, size: 1, portrait: { distance: 8, shift: [0, 0.36] } },
  { yaw: -0.35, pitch: 0.95, distance: 5, shift: [-0.4, 0], spin: 0, size: 1, portrait: { distance: 8, shift: [0, 0.38] } },
  { yaw: 0.2, pitch: 0.3, distance: 5.2, shift: [0.38, 0.02], spin: 0.12, size: 1, portrait: { distance: 9, shift: [0, 0.36] } },
  { yaw: 0, pitch: 0, distance: 2.4, shift: [0, 0], spin: 0, size: 0.8, portrait: { distance: 3.4 } },
];

function compile(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Shader program failed: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const amount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < amount; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/** Column-major rotation: yaw around y, then pitch around x. */
function rotationMatrix(yaw, pitch) {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  return [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];
}

export class PointScene {
  constructor(canvas, { pointCount, calm = false }) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas;
    this.gl = gl;
    this.count = pointCount;
    this.calm = calm;
    this.maxPixelRatio = 2;
    this.points = compile(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.backdrop = compile(gl, BACKDROP_VERTEX, BACKDROP_FRAGMENT);
    this.buffers = [];
    this.pointArray = gl.createVertexArray();
    this.emptyArray = gl.createVertexArray();
    this.resize();
  }

  /** Shapes are generated on first use, which keeps the start fast. */
  prepare(index) {
    if (this.buffers[index] || !SHAPES[index]) return;
    const { gl } = this;
    const data = SHAPES[index](this.count);
    const padded = new Float32Array(data.length + 4);
    padded.set(data);
    padded.set(data.subarray(data.length - 4), data.length);
    this.buffers[index] = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[index]);
    gl.bufferData(gl.ARRAY_BUFFER, padded, gl.STATIC_DRAW);
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    const { clientWidth, clientHeight } = this.canvas;
    this.ratio = ratio;
    this.canvas.width = Math.round(clientWidth * ratio);
    this.canvas.height = Math.round(clientHeight * ratio);
    this.aspect = clientWidth / clientHeight;
  }

  viewAt(index) {
    const { portrait, ...view } = VIEWS[index];
    return this.aspect < 0.85 ? { ...view, ...portrait } : view;
  }

  bind(location, index) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[index]);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(location + 1);
    gl.vertexAttribPointer(location + 1, 4, gl.FLOAT, false, 16, 16);
  }

  /** @param {{time:number, position:number, layer:number, dawn:number, pointer:number[], push:number, sweep:number, intro:number}} state */
  render({ time, position, layer, dawn, pointer, push, sweep, intro }) {
    const { gl } = this;
    const last = SHAPES.length - 1;
    const from = Math.min(last, Math.floor(clamp(position, 0, last)));
    const to = Math.min(last, from + 1);
    const morph = clamp(position - from);
    this.prepare(from);
    this.prepare(to);

    const a = this.viewAt(from);
    const b = this.viewAt(to);
    const t = smoothstep(0, 1, morph);
    const swing = (view) => (this.calm ? 0 : view.spin * time + (view.sweep ?? 0) * sweep);
    // Spinning scenes come to rest at the same angle, modulo a full turn.
    const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
    const yawA = a.yaw + swing(a);
    const yawB = b.yaw + swing(b);
    const yaw = yawA + turn(yawB - yawA) * t + pointer[0] * 0.16;
    const pitch = lerp(a.pitch, b.pitch, t) - pointer[1] * 0.1;
    const distance = lerp(a.distance, b.distance, t) + (1 - intro) * 3;
    const shift = [lerp(a.shift[0], b.shift[0], t), lerp(a.shift[1], b.shift[1], t)];

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(this.backdrop.program);
    gl.bindVertexArray(this.emptyArray);
    gl.uniform1f(this.backdrop.uniforms.uDawn, dawn);
    gl.uniform1f(this.backdrop.uniforms.uAspect, this.aspect);
    gl.uniform2f(this.backdrop.uniforms.uGlow, shift[0], shift[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const { program, uniforms } = this.points;
    gl.useProgram(program);
    gl.bindVertexArray(this.pointArray);
    this.bind(0, from);
    this.bind(2, to);
    gl.uniform1f(uniforms.uTime, this.calm ? 2 : time);
    gl.uniform1f(uniforms.uMorph, morph);
    gl.uniform1f(uniforms.uLayer, clamp(layer, 0, LAYER_COUNT - 1));
    gl.uniform1f(uniforms.uDawn, smoothstep(0.3, 0.8, dawn));
    gl.uniform1f(uniforms.uPixelRatio, this.ratio);
    gl.uniform1f(uniforms.uHeight, this.canvas.height);
    gl.uniform1f(uniforms.uAspect, this.aspect);
    gl.uniform1f(uniforms.uDistance, distance);
    gl.uniform1f(uniforms.uSize, lerp(a.size, b.size, t) * 2.9);
    gl.uniform1f(uniforms.uCalm, this.calm ? 0 : 1);
    gl.uniform1f(uniforms.uPush, push);
    gl.uniform2f(uniforms.uShift, shift[0], shift[1]);
    gl.uniform2f(uniforms.uPointer, pointer[0], pointer[1]);
    gl.uniformMatrix3fv(uniforms.uRotation, false, rotationMatrix(yaw, pitch));
    gl.uniform1f(uniforms.uHalo, 0);
    gl.drawArrays(gl.POINTS, 0, this.count);
    if (dawn < 1) {
      gl.uniform1f(uniforms.uHalo, 1);
      gl.drawArrays(gl.POINTS, 0, this.count);
    }
  }

  /** Trades sharpness for speed on slow devices. */
  reduceQuality() {
    if (this.maxPixelRatio <= 1) return false;
    this.maxPixelRatio = Math.max(1, Math.min(this.ratio, this.maxPixelRatio) - 0.5);
    this.resize();
    return true;
  }
}
