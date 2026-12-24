import { UG_COVER } from '../model/profiles'
import { RAIL } from '../model/scale'
import { groupToWorld, worldToGroup } from './metroAccess'
import type { LineNet, Network3D, StationGroup } from './network3d'

/** Distance of the retaining walls from the axis of a lowered line */
export const WALL_OFF = 0.95 * RAIL
/** How far from the axis the ground is hollowed out (the ground mesh is too coarse to stop at the walls) */
const REACH = 1.95
/** From here down a railway track lies lower than the grass beside it */
export const CUT = -0.02
/** Trams lie a hair below their street anyway: only a real cutting counts */
const CUT_TRAM = -0.15

/** Does the line lie in an open cutting at this sample? */
export const inCutting = (ln: LineNet, j: number) => ln.cy[j] < (ln.line.operator === 'tram' ? CUT_TRAM : CUT) && ln.cy[j] > UG_COVER

const RINGS = [WALL_OFF + 0.02, 0.45, 0.7, 1, 1.4, REACH]

/** Half length and half width of the pit of a lowered station, up to its walls */
export const pitSize = (g: StationGroup) => ({ L: g.layout.length / 2 + 1.6 * RAIL, W: g.layout.halfWidth + 0.8 * RAIL })

/** Tells whether a point lies in the open part of a cutting or of a lowered station (`slack`: how far inside its walls) */
export function openCuttings(net: Pick<Network3D, 'lines' | 'stations'>) {
  const cell = 2
  const grid = new Map<string, [number, number, number, number, boolean][]>()
  for (const ln of net.lines) {
    for (let j = 0; j < ln.n - 1; j++) {
      if (!inCutting(ln, j) || !inCutting(ln, j + 1)) continue
      const k = `${Math.floor(ln.cx[j] / cell)},${Math.floor(ln.cz[j] / cell)}`
      const list = grid.get(k)
      const seg: [number, number, number, number, boolean] = [ln.cx[j], ln.cz[j], ln.cx[j + 1], ln.cz[j + 1], j > 0 && inCutting(ln, j - 1)]
      if (list) list.push(seg)
      else grid.set(k, [seg])
    }
  }
  const pits = Object.values(net.stations).flatMap((s) => s.groups.filter((g) => g.lift < -0.15 && g.lift > UG_COVER))
  /** between the walls of a cutting */
  const onTrack = (x: number, z: number, slack = 0.01) => {
    const gx = Math.floor(x / cell)
    const gz = Math.floor(z / cell)
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        for (const [ax, az, bx, bz, joint] of grid.get(`${gx + ox},${gz + oz}`) ?? []) {
          const [dx, dz] = [bx - ax, bz - az]
          if (joint && Math.hypot(ax - x, az - z) < WALL_OFF - slack) return true
          const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)
          if (t >= 0 && t <= 1 && Math.hypot(ax + dx * t - x, az + dz * t - z) < WALL_OFF - slack) return true
        }
      }
    }
    return false
  }
  const inPit = (x: number, z: number) =>
    pits.some((g) => {
      const { u, v } = worldToGroup(g, x, z)
      const { L, W } = pitSize(g)
      return Math.abs(u) < L && Math.abs(v) < W
    })
  const open = (x: number, z: number, slack?: number) => onTrack(x, z, slack) || inPit(x, z)
  return { open, onTrack, inPit, pits }
}

/**
 * The ground right behind the retaining walls: strips at the height the ground had before the cutting was dug, from the
 * walls to where the ground mesh is whole again, and a lid over the first metres of a tunnel. Triangles as x, y, z.
 */
export function buildCover(net: Network3D, ground: (x: number, z: number) => number): Float32Array {
  const out: number[] = []
  const { open, pits } = openCuttings(net)
  type P = [number, number]
  const quad = (a: P, b: P, c: P, d: P) => {
    const mid: P = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    if ([a, b, c, d, mid].some((p) => open(p[0], p[1]))) return
    // counter-clockwise from above
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
    for (const p of up ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) out.push(p[0], ground(p[0], p[1]) + 0.002, p[1])
  }
  for (const ln of net.lines) {
    const at = (j: number, o: number): P => [ln.cx[j] - ln.tz[j] * o, ln.cz[j] + ln.tx[j] * o]
    const cut = Array.from({ length: ln.n }, (_, j) => inCutting(ln, j))
    const reach = Math.ceil(REACH / ((ln.cum[ln.n - 1] - ln.cum[0]) / (ln.n - 1) || 1))
    for (let j = 0; j < ln.n - 1; j++) {
      const both = cut[j] && cut[j + 1]
      if (!both) {
        // a tunnel: closed on top, as far as the cutting in front of it hollows out the ground
        if (Math.min(ln.cy[j], ln.cy[j + 1]) > UG_COVER || !cut.slice(Math.max(0, j - reach), j + reach + 2).some(Boolean)) continue
        quad(at(j, -RINGS[0]), at(j, RINGS[0]), at(j + 1, RINGS[0]), at(j + 1, -RINGS[0]))
      }
      for (const s of [-1, 1]) for (let r = 0; r < RINGS.length - 1; r++) quad(at(j, RINGS[r] * s), at(j, RINGS[r + 1] * s), at(j + 1, RINGS[r + 1] * s), at(j + 1, RINGS[r] * s))
    }
  }
  // round the lowered stations, in squares of about half a cell
  for (const g of pits) {
    const { L, W } = pitSize(g)
    const p = (u: number, v: number): P => {
      const w = groupToWorld(g, u, v)
      return [w.x, w.z]
    }
    const nu = Math.ceil((2 * L) / 0.5)
    const us = [...[1.3, 0.8, 0.4].map((e) => -L - e), ...Array.from({ length: nu + 1 }, (_, i) => -L + (2 * L * i) / nu), ...[0.4, 0.8, 1.3].map((e) => L + e)]
    const nv = Math.ceil((2 * W) / 0.25)
    const vs = [...[1.3, 0.8, 0.4].map((e) => -W - e), ...Array.from({ length: nv + 1 }, (_, i) => -W + (2 * W * i) / nv), ...[0.4, 0.8, 1.3].map((e) => W + e)]
    for (let i = 0; i < us.length - 1; i++) {
      for (let k = 0; k < vs.length - 1; k++) {
        // the edges lie on the walls: test just outside of them
        const e = 0.004
        const [u0, u1, v0, v1] = [us[i], us[i + 1], vs[k], vs[k + 1]]
        if (u0 >= -L - e && u1 <= L + e && v0 >= -W - e && v1 <= W + e) continue
        const out2 = (a: number, m: number) => (Math.abs(Math.abs(a) - m) < e ? a + Math.sign(a) * e : a)
        quad(p(out2(u0, L), out2(v0, W)), p(out2(u1, L), out2(v0, W)), p(out2(u1, L), out2(v1, W)), p(out2(u0, L), out2(v1, W)))
      }
    }
  }
  return new Float32Array(out)
}
