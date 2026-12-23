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
 * How much of a text is lit up while it is scrolled in, from 0 to 1.
 * In the stacked layout the animation covers the upper half of the screen, so
 * the text is complete while it still stands below, but already fully visible.
 *
 * @param {number} top upper edge of the text, in viewport heights
 * @param {number} height height of the text, in viewport heights
 */
export function readingProgress(top, height, stacked) {
  const start = stacked ? 0.97 : 0.85;
  const end = stacked ? Math.min(0.6, 0.92 - height) : 0.4 - height * 0.6;
  return clamp((start - top) / (start - end));
}
