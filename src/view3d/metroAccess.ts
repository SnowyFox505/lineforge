import { airportBoxes, airportLayout, airportToCell } from '../model/airport'
import { POI_FOOTPRINT, poiModel } from '../model/poi'
import { UG_COVER } from '../model/profiles'
import { RAIL } from '../model/scale'
import { streetGraphOf } from '../model/streetNet'
import type { CityDoc } from '../model/types'
import { LAND_Y } from './heights'
import type { Network3D, StationGroup, StationNet } from './network3d'
import type { BoxEnds, PlatformHole } from './StationBuilding'

/**
 * The way down to underground platforms: stairs on the pavement (`Mouth`), a passage to a concourse over the end of the
 * platforms (`Hall`), stairs from there to every platform. Platforms on the surface have stairs into the same concourse, and
 * where two metro lines cross, stairs join the two platforms. Pure numbers in world units, drawn by MetroAccess3D.tsx.
 */
export interface P3 {
  x: number
  y: number
  z: number
}
/** Something people walk down, from `a` (top) to `b`; `closed` = a passage with walls and a ceiling */
export interface Flight {
  a: P3
  b: P3
  w: number
  closed: boolean
}
export interface Mouth {
  /** middle of the opening, the direction the stairs go down in, height of the ground there */
  x: number
  z: number
  dx: number
  dz: number
  y: number
  /** half width of the opening (half length: `MOUTH.hl`) */
  hw: number
  /** `street` on a pavement, `plaza` without a street (gets its own paving), `platform` on a platform of the surface station */
  kind: 'street' | 'plaza' | 'platform'
  /** for `platform`: where in which group (local, along and across), so the platform is left open there */
  group?: number
  u?: number
  v?: number
}
export interface Hall {
  x: number
  z: number
  ax: number
  az: number
  /** half length along the platforms, half width across */
  hl: number
  hw: number
}
export interface Access {
  stationId: string
  mouths: Mouth[]
  halls: Hall[]
  flights: Flight[]
  /** the metro calls here (sign U), or only other trains */
  lineIds: string[]
}

/** Half length and half width of the opening in the ground */
export const MOUTH = { hl: 0.25, hw: 0.07 }
/** How deep the stairs reach at the end of the opening */
export const MOUTH_DROP = 0.42
export const HALL_FLOOR = LAND_Y - 1.6
export const HALL_H = 0.27
const PASSAGE_W = 0.13
/** Half the roadway of a street, by its cost in the street graph (see `collectSegments`, widths as in ground3d.ts) */
const ROAD = (w: number) => (w < 0.9 ? 0.35 : w < 1.1 ? 0.26 : w < 1.2 ? 0.19 : 0.135)
/** Top of a platform above the ground of its group */
export const PLATFORM_TOP = 0.127 * RAIL

/** Platform coordinates (u along the possibly bent axis, v across) to the world */
export function groupToWorld(g: Pick<StationGroup, 'ox' | 'oz' | 'ax' | 'az' | 'curv'>, u: number, v: number) {
  const k = g.curv
  const th = k * u
  const lx = Math.abs(k) < 1e-6 ? u : Math.sin(th) / k - Math.sin(th) * v
  const lz = Math.abs(k) < 1e-6 ? v : (1 - Math.cos(th)) / k + Math.cos(th) * v
  return { x: g.ox + g.ax * lx - g.az * lz, z: g.oz + g.az * lx + g.ax * lz, dx: g.ax * Math.cos(th) - g.az * Math.sin(th), dz: g.az * Math.cos(th) + g.ax * Math.sin(th) }
}

/** The other way round */
export function worldToGroup(g: Pick<StationGroup, 'ox' | 'oz' | 'ax' | 'az' | 'curv'>, x: number, z: number) {
  const lx = (x - g.ox) * g.ax + (z - g.oz) * g.az
  const lz = -(x - g.ox) * g.az + (z - g.oz) * g.ax
  const k = g.curv
  if (Math.abs(k) < 1e-6) return { u: lx, v: lz }
  const s = Math.sign(k)
  return { u: Math.atan2(lx * s, (1 / k - lz) * s) / k, v: 1 / k - s * Math.hypot(lx, 1 / k - lz) }
}

const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(ax + dx * t - x, az + dz * t - z)
}

const isDeep = (g: StationGroup) => g.lift <= UG_COVER

/** What a stair on the surface has to keep clear of */
function obstacles(doc: CityDoc, net: Network3D) {
  const half = doc.size / 2
  const tracks = new Map<string, { x: number; z: number; r: number }[]>()
  for (const ln of net.lines) {
    const r = ln.line.operator === 'tram' ? 0.2 : 0.34
    for (let i = 0; i < ln.n; i++) {
      if (ln.cy[i] <= UG_COVER) continue
      for (const [x, z] of [[ln.fx[i], ln.fz[i]], [ln.bx[i], ln.bz[i]]]) {
        const k = `${Math.floor(x)},${Math.floor(z)}`
        const l = tracks.get(k)
        if (l) l.push({ x, z, r })
        else tracks.set(k, [{ x, z, r }])
      }
    }
  }
  const surface = Object.values(net.stations).flatMap((s) => s.groups.filter((g) => !isDeep(g)))
  const pois = (doc.pois ?? []).map((p) => ({ x: p.x + 0.5 - half, z: p.y + 0.5 - half, r: POI_FOOTPRINT[poiModel(p)] + 0.25 }))
  const kinds = new Map((doc.zones ?? []).map((z) => [z.id, z.kind]))
  /** is this spot of the ground free (streets are looked at elsewhere)? */
  return (x: number, z: number, airport = false) => {
    if (Math.abs(x) > half - 0.6 || Math.abs(z) > half - 0.6) return false
    const kind = kinds.get(doc.zoneGrid?.[Math.floor(z + half) * doc.size + Math.floor(x + half)] ?? 0)
    if (kind === 'mountain' || kind === 'forest' || (kind === 'airport' && !airport)) return false
    // flat dry land
    if (Math.abs(net.groundAt(x, z) - LAND_Y) > 0.015) return false
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (tracks.get(`${Math.floor(x) + i},${Math.floor(z) + j}`)?.some((t) => Math.hypot(t.x - x, t.z - z) < t.r)) return false
    for (const g of surface) {
      if (Math.hypot(g.ox - x, g.oz - z) > g.layout.length + 3) continue
      const { u, v } = worldToGroup(g, x, z)
      const side = v * g.annex > 0 && !g.halt ? 0.62 : 0.2
      if (Math.abs(u) < g.layout.length / 2 + 0.35 && Math.abs(v) < g.layout.halfWidth + side) return false
    }
    return !pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.r)
  }
}

interface Street {
  ax: number
  az: number
  bx: number
  bz: number
  road: number
}

/** How far stairs on the street may be from the concourse, and the distance they like best */
const REACH = 4.2
const LIKED = 1.7

interface Ctx {
  doc: CityDoc
  streets: Street[]
  free: ReturnType<typeof obstacles>
  terminals: { x: number; z: number; dx: number; dz: number }[]
}

function context(doc: CityDoc, net: Network3D): Ctx {
  const half = doc.size / 2
  const graph = streetGraphOf(doc)
  const streets: Street[] = []
  if (graph) for (let e = 0; e < graph.ea.length; e++) streets.push({ ax: graph.nx[graph.ea[e]] - half, az: graph.ny[graph.ea[e]] - half, bx: graph.nx[graph.eb[e]] - half, bz: graph.ny[graph.eb[e]] - half, road: ROAD(graph.ew[e]) })
  // in front of the terminal of every airport, on the side of the town
  const terminals: Ctx['terminals'] = []
  for (const box of airportBoxes(doc)) {
    const l = airportLayout(box)
    if (!l.terminal) continue
    for (let u = l.terminal.u0 + 0.5; u <= l.terminal.u1 - 0.5; u += 0.5) {
      const p = airportToCell(l, u, l.terminal.v1 + 0.18)
      const q = airportToCell(l, u + 1, l.terminal.v1 + 0.18)
      terminals.push({ x: p.x - half, z: p.y - half, dx: q.x - p.x, dz: q.y - p.y })
    }
  }
  return { doc, streets, free: obstacles(doc, net), terminals }
}

/** Best places for `count` stairs: near the concourse, spread round the station, on both sides of a street where there is one */
function placeMouths(ctx: Ctx, sn: StationNet, halls: Hall[], count: number, taken: Mouth[]): Mouth[] {
  const near = ctx.streets.filter((s) => segDist(sn.x, sn.z, s.ax, s.az, s.bx, s.bz) < REACH + 3)
  const cands: { m: Mouth; cost: number }[] = []
  const goal = halls.length ? halls : [{ x: sn.x, z: sn.z, ax: sn.ax, az: sn.az, hl: 0, hw: 0 }]
  const add = (x: number, z: number, dx: number, dz: number, kind: Mouth['kind'], road: number, airport = false, reach = REACH) => {
    let best = goal[0]
    for (const h of goal) if (Math.hypot(h.x - x, h.z - z) < Math.hypot(best.x - x, best.z - z)) best = h
    // down towards the concourse
    const s = (best.x - x) * dx + (best.z - z) * dz >= 0 ? 1 : -1
    const d = Math.hypot(best.x - x - dx * s * MOUTH.hl, best.z - z - dz * s * MOUTH.hl)
    if (d > reach || (halls.length > 0 && d < 0.75)) return
    for (const t of [-1, 0, 1]) {
      const px = x + dx * t * (MOUTH.hl + 0.12)
      const pz = z + dz * t * (MOUTH.hl + 0.12)
      if (!ctx.free(px, pz, airport)) return
      if (near.some((st) => segDist(px, pz, st.ax, st.az, st.bx, st.bz) < st.road + MOUTH.hw + 0.01)) return
    }
    cands.push({ m: { x, z, dx: dx * s, dz: dz * s, y: LAND_Y, hw: MOUTH.hw, kind }, cost: Math.abs(d - LIKED) + (kind === 'plaza' ? 3 : 0) - road })
  }
  for (const s of near) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
    if (len < 1) continue
    const dx = (s.bx - s.ax) / len
    const dz = (s.bz - s.az) / len
    const off = s.road + MOUTH.hw + 0.035
    for (let t = 0.4; t <= len - 0.4; t += 0.2) for (const side of [-1, 1]) add(s.ax + dx * t - dz * off * side, s.az + dz * t + dx * off * side, dx, dz, 'street', s.road)
  }
  for (const t of ctx.terminals) add(t.x, t.z, t.dx, t.dz, 'plaza', 3, true, 18)
  // no street: a small square of its own beside the platforms
  for (let r = 1.2; r <= 3.6; r += 0.4) for (let a = 0; a < 16; a++) {
    const c = Math.cos((a * Math.PI) / 8)
    const s = Math.sin((a * Math.PI) / 8)
    add(sn.x + c * r, sn.z + s * r, -s, c, 'plaza', 0)
  }
  const out: Mouth[] = []
  while (out.length < count) {
    let best: { m: Mouth; cost: number } | null = null
    for (const c of cands) {
      if (taken.some((m) => Math.hypot(m.x - c.m.x, m.z - c.m.z) < 0.85) || out.some((m) => Math.hypot(m.x - c.m.x, m.z - c.m.z) < 1.5)) continue
      // on another side of the station than the others
      let cost = c.cost
      for (const m of out) {
        const a = Math.hypot(m.x - sn.x, m.z - sn.z) || 1
        const b = Math.hypot(c.m.x - sn.x, c.m.z - sn.z) || 1
        cost += 1.1 * (1 + ((m.x - sn.x) * (c.m.x - sn.x) + (m.z - sn.z) * (c.m.z - sn.z)) / (a * b))
      }
      if (!best || cost < best.cost) best = { m: c.m, cost }
    }
    // a square in the meadow is a makeshift: one is enough
    if (!best || (best.m.kind === 'plaza' && out.length > 0 && best.cost > 3)) break
    out.push(best.m)
  }
  return out
}

/** The nearest point on the outline of a concourse */
function doorOf(h: Hall, x: number, z: number) {
  const u = (x - h.x) * h.ax + (z - h.z) * h.az
  const v = -(x - h.x) * h.az + (z - h.z) * h.ax
  let cu = Math.max(-h.hl + 0.08, Math.min(h.hl - 0.08, u))
  let cv = Math.max(-h.hw + 0.08, Math.min(h.hw - 0.08, v))
  if (Math.abs(u) - h.hl > Math.abs(v) - h.hw) cu = Math.sign(u || 1) * h.hl
  else cv = Math.sign(v || 1) * h.hw
  return { x: h.x + h.ax * cu - h.az * cv, z: h.z + h.az * cu + h.ax * cv, d: Math.hypot(Math.max(0, Math.abs(u) - h.hl), Math.max(0, Math.abs(v) - h.hw)) }
}

function stationAccess(ctx: Ctx, sn: StationNet, taken: Mouth[], straight: boolean): Access | null {
  // the station editor shows a station on a bend straight
  const groups = straight ? sn.groups.map((g) => ({ ...g, curv: 0 })) : sn.groups
  const deep = groups.filter(isDeep).sort((a, b) => b.lift - a.lift)
  const surface = groups.filter((g) => !isDeep(g) && g.kind === 'main' && !g.halt)
  if (!deep.length && !(surface.length && sn.design.ubahn)) return null
  const lineIds = deep.flatMap((g) => g.lineIds)
  const flights: Flight[] = []
  const top = deep[0] as StationGroup | undefined
  // a concourse over each end of the platforms, stairs down to every platform
  let halls: Hall[] = []
  const stairs: Flight[][] = []
  if (top) {
    const L = top.layout.length / 2
    const yp = LAND_Y + top.lift + PLATFORM_TOP
    const run = Math.min(0.46, L - 0.2)
    for (const s of [-1, 1]) {
      const c = groupToWorld(top, s * (L + 0.3), 0)
      halls.push({ x: c.x, z: c.z, ax: c.dx, az: c.dz, hl: 0.42, hw: Math.max(0.34, top.layout.halfWidth + 0.08) })
      stairs.push(top.layout.platforms.filter((p) => p.z1 - p.z0 > 0.1).map((p) => {
        const v = (p.z0 + p.z1) / 2
        const a = groupToWorld(top, s * (L - 0.06), v)
        const b = groupToWorld(top, s * (L - 0.06 - run), v)
        return { a: { x: a.x, y: HALL_FLOOR, z: a.z }, b: { x: b.x, y: yp, z: b.z }, w: Math.min(0.1, (p.z1 - p.z0) * 0.55), closed: false }
      }))
    }
  }
  const lines = new Set(groups.flatMap((g) => g.lineIds)).size
  const mouths = placeMouths(ctx, sn, halls, lines >= 3 ? 4 : 2, taken)
  // stairs on the platforms of the station above, towards the nearer concourse
  if (top) {
    for (const g of surface) {
      if (g.lift > 0.15) continue
      const L = g.layout.length / 2
      g.layout.platforms.filter((p) => p.z1 - p.z0 > 0.13).slice(0, 4).forEach((p, i) => {
        const v = (p.z0 + p.z1) / 2
        const s = i % 2 ? -1 : 1
        const u = s * Math.min(L - 0.45, L * 0.36)
        const w = groupToWorld(g, u, v)
        mouths.push({ x: w.x, z: w.z, dx: w.dx * s, dz: w.dz * s, y: LAND_Y + g.lift + PLATFORM_TOP, hw: Math.min(0.055, (p.z1 - p.z0) * 0.3), kind: 'platform', group: g.index, u, v })
      })
    }
  }
  const used = halls.map(() => false)
  for (const m of mouths) {
    const e = { x: m.x + m.dx * MOUTH.hl, y: m.y - MOUTH_DROP, z: m.z + m.dz * MOUTH.hl }
    flights.push({ a: { x: m.x - m.dx * MOUTH.hl, y: m.y, z: m.z - m.dz * MOUTH.hl }, b: e, w: m.hw * 2, closed: false })
    if (!halls.length) continue
    const doors = halls.map((h) => doorOf(h, e.x, e.z))
    // the nearer one, but not right across the platforms
    const cost = doors.map((d) => {
      let c = d.d
      for (let t = 0.1; t < 1; t += 0.2) {
        const q = worldToGroup(top!, e.x + (d.x - e.x) * t, e.z + (d.z - e.z) * t)
        if (Math.abs(q.u) < top!.layout.length / 2 && Math.abs(q.v) < top!.layout.halfWidth) c += 0.5
      }
      return c
    })
    const k = cost[1] < cost[0] ? 1 : 0
    used[k] = true
    flights.push({ a: e, b: { x: doors[k].x, y: HALL_FLOOR, z: doors[k].z }, w: PASSAGE_W, closed: true })
  }
  // a concourse nobody comes into is not built, but there is always one
  if (halls.length && !used.some(Boolean)) used[0] = true
  stairs.forEach((list, k) => used[k] && flights.push(...list))
  halls = halls.filter((_, k) => used[k])
  // where metro lines cross: from the upper platforms straight down to the lower ones
  for (const low of deep.slice(1)) {
    const L = low.layout.length / 2
    for (const p of low.layout.platforms) {
      const v = (p.z0 + p.z1) / 2
      for (const s of [-1, 1]) {
        // where an upper platform passes over this one
        let from = -1
        for (let u = 0.08; u < L - 0.45; u += 0.04) {
          const w = groupToWorld(low, u * s, v)
          const q = worldToGroup(top!, w.x, w.z)
          if (Math.abs(q.u) < top!.layout.length / 2 - 0.05 && top!.layout.platforms.some((t) => q.v > t.z0 + 0.03 && q.v < t.z1 - 0.03)) from = u
        }
        if (from < 0) continue
        const a = groupToWorld(low, s * from, v)
        const b = groupToWorld(low, s * Math.min(L - 0.04, from + 0.75), v)
        flights.push({ a: { x: a.x, y: LAND_Y + top!.lift + PLATFORM_TOP, z: a.z }, b: { x: b.x, y: LAND_Y + low.lift + PLATFORM_TOP, z: b.z }, w: Math.min(0.1, (p.z1 - p.z0) * 0.55), closed: false })
      }
    }
  }
  return { stationId: sn.st.id, mouths, halls, flights, lineIds }
}

const cache = new WeakMap<Network3D, Access[]>()

/** The ways down of every station that has platforms under the ground (cached per network). */
export function metroAccess(doc: CityDoc, net: Network3D): Access[] {
  const hit = cache.get(net)
  if (hit) return hit
  const out: Access[] = []
  if (Object.values(net.stations).some((s) => s.groups.length && (s.design.ubahn || s.groups.some(isDeep)))) {
    const ctx = context(doc, net)
    const taken: Mouth[] = []
    for (const sn of Object.values(net.stations)) {
      const a = stationAccess(ctx, sn, taken, false)
      if (!a) continue
      out.push(a)
      taken.push(...a.mouths)
    }
  }
  cache.set(net, out)
  return out
}

/** The same for one station, drawn straight (station editor). */
export function straightAccess(doc: CityDoc, net: Network3D, id: string): Access | null {
  const sn = net.stations[id]
  return sn ? stationAccess(context(doc, net), sn, metroAccess(doc, net).filter((a) => a.stationId !== id).flatMap((a) => a.mouths), true) : null
}

/** Openings of a tunnel box at both ends (local z from, to): where tracks run through; null = the tunnel ends here, a wall closes it. */
export function boxEnds(net: Network3D, g: StationGroup, at: number): [([number, number] | null), ([number, number] | null)] {
  const ends: [([number, number] | null), ([number, number] | null)] = [null, null]
  const see = (x: number, y: number, z: number) => {
    if (Math.abs(y - g.lift) > 0.3 || Math.hypot(x - g.ox, z - g.oz) > at + 2) return
    const { u, v } = worldToGroup(g, x, z)
    if (Math.abs(Math.abs(u) - at) > 0.3 || Math.abs(v) > g.layout.halfWidth + 0.4) return
    const k = u < 0 ? 0 : 1
    const e = ends[k]
    ends[k] = e ? [Math.min(e[0], v), Math.max(e[1], v)] : [v, v]
  }
  for (const id of [...g.lineIds, ...g.passIds]) {
    const ln = net.lines.find((l) => l.line.id === id)
    if (!ln) continue
    for (let j = 0; j < ln.n; j++) {
      see(ln.fx[j], ln.cy[j], ln.fz[j])
      see(ln.bx[j], ln.cy[j], ln.bz[j])
    }
  }
  const side = 0.47 * RAIL + 0.05
  return ends.map((e) => (e ? [e[0] - side, e[1] + side] : null)) as typeof ends
}

/** What the ways down mean for the platforms: openings in the upper ones, and where the tunnels enter the lower ones */
export function stationHoles(net: Network3D, access: Access[]) {
  const out = new Map<StationGroup, { holes?: PlatformHole[]; ends?: BoxEnds }>()
  for (const sn of Object.values(net.stations)) {
    const mouths = access.find((a) => a.stationId === sn.st.id)?.mouths ?? []
    for (const g of sn.groups) {
      const holes = mouths.filter((m) => m.group === g.index).map((m) => ({ u: m.u!, v: m.v!, hl: MOUTH.hl, hw: m.hw }))
      out.set(g, { holes: holes.length ? holes : undefined, ends: g.lift <= UG_COVER ? boxEnds(net, g, g.layout.length / 2 + 1.5 * RAIL) : undefined })
    }
  }
  return out
}
