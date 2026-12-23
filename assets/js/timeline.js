/** Pure scroll helpers, free of DOM access so they can be unit tested. */

export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export const lerp = (a, b, t) => a + (b - a) * t;

export const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * Maps section positions to a continuous scene position.
 * 2.0 means scene 2 is at rest, 2.4 means 40 % of the way from scene 2 to 3.
 *
 * @param {number[]} tops top edges relative to the viewport, in viewport heights
 * @param {number} enter position at which the morph into a section starts
 * @param {number} settle position at which that morph is finished
 */
export function scenePosition(tops, enter = 0.95, settle = 0.3) {
  let position = 0;
  for (let i = 1; i < tops.length; i++) {
    position += clamp((enter - tops[i]) / (enter - settle));
  }
  return position;
}

/** Index of the active step while a sticky section is scrolled through. */
export function activeStep(progress, count) {
  return Math.min(count - 1, Math.floor(clamp(progress) * count));
}

/**
 * Font widths for a line of letters: letters near the focus grow, the others
 * give way, so that the line as a whole keeps its length.
 */
export function letterWidths(centers, focus, { base, amplitude, radius, min, max }) {
  const gains = centers.map((c) => Math.exp(-(((c - focus) / radius) ** 2)));
  const mean = gains.reduce((sum, g) => sum + g, 0) / gains.length;
  return gains.map((g) => clamp(base + (g - mean) * amplitude, min, max));
}
