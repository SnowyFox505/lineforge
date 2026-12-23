import * as THREE from 'three'

/**
 * The lights behind the windows of the houses. Every window has a timetable of its own for each night (when somebody comes home,
 * changes rooms, goes to bed, gets up again), so the lights come on one after the other in the evening, others are lit an
 * hour later, only a few stay on after midnight, and the next night looks different.
 *
 * The present state is a small picture, one pixel per window (red: flats, green: offices, blue: how white the light is).
 * The house shader (`windowsCompile` in night.ts) looks its windows up there. Far away the graphics chip averages the
 * neighbouring windows by itself (mipmaps), so a distant wall keeps its brighter and darker parts instead of one flat glow.
 */

/** A house uses one tile of the picture: TILE x TILE windows; there are TILES x TILES different tiles */
export const TILE = 32
export const TILES = 8
export const LIGHTS_SIZE = TILE * TILES
const N = LIGHTS_SIZE * LIGHTS_SIZE
/** spans of light per window and night: two in the evening, one in the morning */
const SPANS = 3

/** minutes since noon: a night runs from noon to noon, so midnight is nothing special */
const at = (h: number, m = 0) => (((h + 12) % 24) * 60) + m

interface Timetable {
  from: Float32Array
  to: Float32Array
}
const table = (): Timetable => ({ from: new Float32Array(N * SPANS), to: new Float32Array(N * SPANS) })
const homes = table()
const offices = table()
/** how bright a lamp is and how long it takes to come on (game minutes, = seconds at normal speed) */
const power = new Float32Array(N)
const fade = new Float32Array(N)
const pixels = new Uint8Array(N * 4)
let planned: number | null = null

function rng(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Makes the timetables of one night. */
function plan(night: number) {
  planned = night
  homes.from.fill(0)
  homes.to.fill(0)
  offices.from.fill(0)
  offices.to.fill(0)
  const r = rng(Math.imul(night + 11, 7919))
  const span = (t: Timetable, i: number, k: number, from: number, to: number) => {
    if (to <= from) return
    t.from[i * SPANS + k] = from
    t.to[i * SPANS + k] = to
  }
  // quiet houses and busy ones
  const busy = Array.from({ length: TILES * TILES }, () => 0.3 + r() * 0.6)
  // in an office a floor closes more or less together
  const closing = Array.from({ length: TILES * LIGHTS_SIZE }, () => at(17) + r() * r() * 270)
  for (let i = 0; i < N; i++) {
    const x = i % LIGHTS_SIZE
    const y = Math.floor(i / LIGHTS_SIZE)
    const tile = Math.floor(y / TILE) * TILES + Math.floor(x / TILE)
    power[i] = 0.5 + r() * 0.5
    fade[i] = 0.8 + r() * 1.6
    // most lamps are warm, a few are white
    pixels[i * 4 + 2] = r() < 0.8 ? r() * 90 : 150 + r() * 105
    pixels[i * 4 + 3] = 255

    if (r() < busy[tile]) {
      const bed = at(21, 15) + (r() + r()) * 105
      const home = at(16, 40) + (r() + r()) * 120
      const leave = home + 35 + r() * 170
      span(homes, i, 0, home, Math.min(leave, bed))
      const back = leave + 15 + r() * 100
      if (r() < 0.65) span(homes, i, 1, back, Math.min(back + 30 + r() * 150, bed + r() * 40))
    }
    const late = r()
    if (late < 0.025) span(homes, i, 1, at(20) + r() * 200, at(4) + r() * 150) // awake (or a stairwell) all night
    else if (late < 0.075) span(homes, i, 1, at(23) + r() * 300, at(23) + r() * 300 + 12) // up for a moment
    if (r() < busy[tile] * 0.45) {
      const up = at(5) + (r() + r()) * 75
      span(homes, i, 2, up, Math.min(up + 20 + r() * 60, at(7, 30) + r() * 40))
    }

    if (r() < 0.75) span(offices, i, 0, at(16, 40) + r() * 100, closing[y * TILES + Math.floor(x / TILE)] + (r() - 0.5) * 70)
    if (r() < 0.16) {
      const clean = at(19) + r() * 210
      span(offices, i, 1, clean, clean + 15 + r() * 40)
    } else if (r() < 0.03) span(offices, i, 1, at(18), at(6))
    if (r() < 0.4) span(offices, i, 2, at(6) + r() * 100, at(7, 20) + r() * 60)
  }
}

function glow(t: Timetable, i: number, m: number): number {
  let b = 0
  for (let k = i * SPANS; k < i * SPANS + SPANS; k++) {
    if (m <= t.from[k] || m >= t.to[k]) continue
    b = Math.max(b, Math.min(1, (m - t.from[k]) / fade[i], (t.to[k] - m) / fade[i]))
  }
  return b * b * (3 - 2 * b)
}

/** The picture of all windows at a game time (minutes since midnight of day 1). The array is reused. */
export function windowLightsAt(minutes: number): Uint8Array {
  const t = minutes - 720
  const night = Math.floor(t / 1440)
  if (night !== planned) plan(night)
  const m = t - night * 1440
  for (let i = 0; i < N; i++) {
    pixels[i * 4] = glow(homes, i, m) * power[i] * 255
    pixels[i * 4 + 1] = glow(offices, i, m) * power[i] * 255
  }
  return pixels
}

const tex = new THREE.DataTexture(pixels, LIGHTS_SIZE, LIGHTS_SIZE, THREE.RGBAFormat)
tex.magFilter = THREE.LinearFilter
tex.minFilter = THREE.LinearMipmapLinearFilter
tex.generateMipmaps = true
tex.anisotropy = 8
tex.needsUpdate = true
export const windowLights = { value: tex }

let shown = NaN
let wait = 0
/** Called every frame: brings the picture up to date, at most about ten times a second. */
export function updateWindowLights(minutes: number) {
  if (wait-- > 0 || minutes === shown) return
  wait = 5
  shown = minutes
  windowLightsAt(minutes)
  tex.needsUpdate = true
}
