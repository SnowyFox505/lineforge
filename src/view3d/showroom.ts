import type { OperatorId } from '../model/types'
import { VEHICLE_MODELS } from '../model/vehicles'
import type { VehicleSpec } from '../model/vehicles'

/** The vehicles of the showroom in the order they are presented, and the sums behind its camera (no three.js, tested). */
export const SHOW_ORDER: OperatorId[] = ['sbahn', 'ubahn', 'tram', 'regional', 'fernverkehr']
export const FLEET: VehicleSpec[] = SHOW_ORDER.flatMap((k) => VEHICLE_MODELS[k])

export interface VehicleTitle {
  name: string
  /** the city it runs in, when it belongs to one */
  place?: string
  /** the word that stands behind the train in big letters */
  big: string
}

const TITLES: Record<string, VehicleTitle> = {
  '484': { name: 'BR 484', place: 'Berlin', big: '484' },
  '481': { name: 'BR 481', place: 'Berlin', big: '481' },
  '1420b': { name: 'ET 1420 Blau', place: 'München', big: '1420' },
  '1420': { name: 'ET 1420 Grau', place: 'München', big: '1420' },
  m423: { name: 'BR 423', place: 'München', big: '423' },
  j: { name: 'J / JK', place: 'Berlin', big: 'J/JK' },
  h: { name: 'Baureihe H', place: 'Berlin', big: 'H' },
  f79: { name: 'F-Serie', place: 'Berlin', big: 'F' },
  c2: { name: 'C2', place: 'München', big: 'C2' },
  a2: { name: 'A2', place: 'München', big: 'A2' },
  g1: { name: 'G1', place: 'Nürnberg', big: 'G1' },
  tm1: { name: 'Avenio', place: 'München', big: 'Avenio' },
  tm2: { name: 'Avenio T', place: 'München', big: 'Avenio T' },
  tm3: { name: 'Variobahn', place: 'München', big: 'Vario' },
  tm4: { name: 'R2.2', place: 'München', big: 'R2.2' },
  tb1: { name: 'Flexity', place: 'Berlin', big: 'Flexity' },
  tb2: { name: 'Urbanliner', place: 'Berlin', big: 'Urban' },
  skoda: { name: 'Škoda Doppelstock', big: 'Škoda' },
  talent2: { name: 'Talent 2', big: 'Talent' },
  kiss: { name: 'IC 2 KISS', big: 'KISS' },
  desiro: { name: 'Desiro HC', big: 'Desiro' },
  desiroodeg: { name: 'Desiro HC ODEG', big: 'ODEG' },
  ice4: { name: 'ICE 4', big: 'ICE 4' },
  ice1: { name: 'ICE 1', big: 'ICE 1' },
  ice3: { name: 'ICE 3', big: 'ICE 3' },
}

export function vehicleTitle(spec: VehicleSpec): VehicleTitle {
  return TITLES[spec.model ?? ''] ?? { name: spec.label ?? 'Klassik', big: spec.label ?? 'U-Bahn' }
}

export interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
  /** half width across the track */
  hw: number
}

/**
 * How far away the camera has to be to see the whole box. `az`/`el` = direction from the box to the camera (radians; az 0 =
 * in front of the train), `fov` vertical in degrees, `fx`/`fy` = share of the half screen the box may fill.
 */
export function fitDistance(b: Box, az: number, el: number, fov: number, aspect: number, fx: number, fy: number): number {
  const dir = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]
  const right = [Math.sin(az), 0, -Math.cos(az)]
  const up = [-Math.sin(el) * Math.cos(az), Math.cos(el), -Math.sin(el) * Math.sin(az)]
  const tan = Math.tan((fov * Math.PI) / 360)
  let d = 0.4
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const c = [(sx * (b.x1 - b.x0)) / 2, (sy * (b.y1 - b.y0)) / 2, sz * b.hw]
        const dot = (v: number[]) => c[0] * v[0] + c[1] * v[1] + c[2] * v[2]
        // the corner is `towards` nearer than the middle of the box: |side| <= share * tan * (d - towards)
        const towards = dot(dir)
        d = Math.max(d, towards + Math.abs(dot(right)) / (fx * tan * aspect), towards + Math.abs(dot(up)) / (fy * tan))
      }
  return d
}

/** The letters keep this far away from the middle of the track: outside the light arches and their glow */
export const LETTERS_CLEAR = 1.4

/**
 * How far behind the train the letters stand so that they never reach into the track. `fx`/`fz` = direction the camera looks
 * (level, length 1, the track runs along x), `dist` to the train, `base` the distance they like best, `k` = half their width
 * per unit of distance from the camera. They move back at most `EXTRA_BACK`; what is missing then is done by `lettersTurn`.
 */
const EXTRA_BACK = 5
export function lettersBack(fx: number, fz: number, dist: number, base: number, k: number): number {
  const gain = Math.abs(fz) - Math.abs(fx) * k
  const need = gain > 0.001 ? (Math.abs(fx) * k * dist + LETTERS_CLEAR) / gain : Infinity
  return Math.min(base + EXTRA_BACK, Math.max(base, need))
}

/**
 * Which way the letters face (`nx`/`nz`, level, towards the camera) and how far beside the track their middle is (`side`).
 * They look straight at the camera unless one end would then stand in the track: they turn along the track just as far as needed.
 */
export function lettersTurn(fx: number, fz: number, back: number, half: number): { nx: number; nz: number; side: number } {
  const side = Math.max(Math.abs(fz) * back, LETTERS_CLEAR)
  const across = Math.min(Math.abs(fx), (side - LETTERS_CLEAR) / half)
  return { nx: -Math.sign(fx) * across, nz: (fz > 0 ? -1 : 1) * Math.sqrt(1 - across * across), side }
}
