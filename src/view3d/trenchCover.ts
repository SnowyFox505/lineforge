import { UG_COVER } from '../model/profiles'
import { RAIL } from '../model/scale'
import { groupToWorld, worldToGroup } from './metroAccess'
import type { LineNet, Network3D, StationGroup } from './network3d'

/** Distance of the retaining walls from the axis of a lowered line */
export const WALL_OFF = 0.95 * RAIL
/** From here down a railway track lies lower than the grass beside it */
export const CUT = -0.02
/** Trams lie a hair below their street anyway: only a real cutting counts */
const CUT_TRAM = -0.15

/** Does the line lie in an open cutting at this sample? */
export const inCutting = (ln: LineNet, j: number) => ln.cy[j] < (ln.line.operator === 'tram' ? CUT_TRAM : CUT) && ln.cy[j] > UG_COVER

/** Strips that follow the walls exactly; further out the squares of the ground mesh take over */
const RINGS = [WALL_OFF + 0.02, 0.45, 0.7]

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

/** The height of the ground mesh between its points (`cell` apart), split into the same triangles as the mesh */
export const meshHeight = (cell: number, node: (x: number, z: number) => number) => (x: number, z: number) => {
  const [i, j] = [Math.floor(x / cell), Math.floor(z / cell)]
  const [u, v] = [x / cell - i, z / cell - j]
  const at = (a: number, b: number) => node((i + a) * cell, (j + b) * cell)
  const [b, d] = [at(1, 0), at(0, 1)]
  if (u + v <= 1) {
    const a = at(0, 0)
    return a + (b - a) * u + (d - a) * v
  }
  const e = at(1, 1)
  return e + (d - e) * (1 - u) + (b - e) * (1 - v)
}

/**
 * The ground as it was before the cuttings were dug, laid over the hollow in the ground mesh wherever no track lies open:
 * whole squares of the mesh (so there is no seam where the hollow ends), small squares near the walls and strips along
 * them. `ground` is the height at the points of the mesh, `cell` their distance. Triangles as x, y, z.
 */
export function buildCover(net: Network3D, ground: (x: number, z: number) => number, cell: number, half = Infinity): Float32Array {
  const out: number[] = []
  const { open, pits } = openCuttings(net)
  const height = meshHeight(cell, ground)
  type P = [number, number]
  const quad = (a: P, b: P, c: P, d: P) => {
    const mid: P = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    if ([a, b, c, d, mid].some((p) => open(p[0], p[1]))) return false
    // counter-clockwise from above, split like the mesh (from b to d)
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
    for (const p of up ? [a, b, d, b, c, d] : [a, d, b, b, d, c]) out.push(p[0], height(p[0], p[1]) + 0.002, p[1])
    return true
  }
  const square = (x: number, z: number, w: number) => quad([x, z], [x + w, z], [x + w, z + w], [x, z + w])
  // points of the mesh that were dug down, and one square more all round: the light on it is bent there too
  const seen = new Set<string>()
  const squares = new Map<string, [number, number]>()
  const look = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r) / cell); i <= Math.ceil((x + r) / cell); i++) {
      for (let j = Math.floor((z - r) / cell); j <= Math.ceil((z + r) / cell); j++) {
        const key = `${i},${j}`
        if (seen.has(key)) continue
        seen.add(key)
        const h = net.uncarved(i * cell, j * cell)
        if (net.carve(i * cell, j * cell, h) > h - 1e-4) continue
        for (let a = -2; a <= 1; a++) for (let b = -2; b <= 1; b++) squares.set(`${i + a},${j + b}`, [i + a, j + b])
      }
    }
  }
  for (const ln of net.lines) for (let j = 0; j < ln.n; j++) if (inCutting(ln, j)) look(ln.cx[j], ln.cz[j], 1.8)
  for (const g of pits) look(g.ox, g.oz, Math.hypot(pitSize(g).L, pitSize(g).W) + 1.5)
  const parts = Math.round(cell / 0.125)
  for (const [i, j] of squares.values()) {
    const [x, z] = [i * cell, j * cell]
    if (Math.min(x, z) < -half || Math.max(x, z) + cell > half) continue
    // the opening may cross a big square without touching its corners
    let free = true
    for (let a = 0; a <= 4 && free; a++) for (let b = 0; b <= 4 && free; b++) free = !open(x + (a * cell) / 4, z + (b * cell) / 4)
    if (free && square(x, z, cell)) continue
    for (let a = 0; a < parts; a++) for (let b = 0; b < parts; b++) square(x + a * 0.125, z + b * 0.125, 0.125)
  }
  for (const ln of net.lines) {
    const at = (j: number, o: number): P => [ln.cx[j] - ln.tz[j] * o, ln.cz[j] + ln.tx[j] * o]
    const cut = Array.from({ length: ln.n }, (_, j) => inCutting(ln, j))
    for (let j = 0; j < ln.n - 1; j++) {
      if (!cut[j] || !cut[j + 1]) {
        // right behind the front of a tunnel or beside the first metre of a ramp
        if (!cut.slice(Math.max(0, j - 1), j + 3).some(Boolean)) continue
        if (Math.min(ln.cy[j], ln.cy[j + 1]) <= UG_COVER) quad(at(j, -RINGS[0]), at(j, RINGS[0]), at(j + 1, RINGS[0]), at(j + 1, -RINGS[0]))
      }
      for (const s of [-1, 1]) for (let r = 0; r < RINGS.length - 1; r++) quad(at(j, RINGS[r] * s), at(j, RINGS[r + 1] * s), at(j + 1, RINGS[r + 1] * s), at(j + 1, RINGS[r] * s))
    }
  }
  // along the walls of the lowered stations
  for (const g of pits) {
    const { L, W } = pitSize(g)
    const p = (u: number, v: number): P => {
      const w = groupToWorld(g, u, v)
      return [w.x, w.z]
    }
    const nu = Math.ceil((2 * L) / 0.5)
    const us = [-L - 0.4, ...Array.from({ length: nu + 1 }, (_, i) => -L + (2 * L * i) / nu), L + 0.4]
    const nv = Math.ceil((2 * W) / 0.25)
    const vs = [-W - 0.4, ...Array.from({ length: nv + 1 }, (_, i) => -W + (2 * W * i) / nv), W + 0.4]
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
