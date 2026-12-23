/** The numbers behind the update film: no DOM and no three.js, so they can be tested. */

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Hole extends Box {
  /** corner radius */
  r: number
  /** how much bigger than life the menu is around the hole */
  zoom: number
  /** where the middle of the button is now */
  cx: number
  cy: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** seconds: the porthole opens inside the button, then the camera dives through it */
export const OPEN_TIME = 0.42
export const DIVE_TIME = 1.15
export const ENTER_TIME = OPEN_TIME + DIVE_TIME

/**
 * The hole in the menu at time `t` after the press. It opens from the icon of the button to the whole button and then grows
 * (evenly for the eye, so exponentially) until its round ends lie outside the screen.
 */
export function holeAt(t: number, button: Box, icon: { x: number; y: number }, W: number, H: number): Hole {
  const open = smooth(clamp01(t / OPEN_TIME))
  const dive = clamp01((t - OPEN_TIME * 0.8) / (ENTER_TIME - OPEN_TIME * 0.8))
  // a short breath before the dive
  const breath = -0.05 * Math.sin(Math.PI * clamp01(dive / 0.22))
  const full = (Math.hypot(W, H) * 1.06) / button.h
  const zoom = Math.exp(Math.log(full) * dive * dive * (1.6 - 0.6 * dive)) + breath
  const pan = smooth(clamp01(dive * 1.15))
  // the button itself travels to the middle of the screen
  const cx = mix(button.x + button.w / 2, W / 2, pan)
  const cy = mix(button.y + button.h / 2, H / 2, pan)
  const w = mix(0, button.w, open)
  const h = mix(0, button.h, Math.min(1, open * 1.6))
  const ox = mix(icon.x - (button.x + button.w / 2), 0, open)
  const oy = mix(icon.y - (button.y + button.h / 2), 0, open)
  return { x: cx + (ox - w / 2) * zoom, y: cy + (oy - h / 2) * zoom, w: w * zoom, h: h * zoom, r: (Math.min(w, h) / 2) * zoom, zoom, cx, cy }
}

/** The fastest the glowing head runs, in world units per second */
export const TOP_SPEED = 13

/**
 * The next speed of the head: it speeds up gently and brakes in time for `limit`, the first station whose step is not done yet.
 * With every step done in time it never slows down on the way.
 */
export function headSpeed(v: number, left: number, dt: number): number {
  const brake = Math.sqrt(2 * 16 * Math.max(0, left))
  return Math.max(0, Math.min(v + 9 * dt, TOP_SPEED, brake))
}
