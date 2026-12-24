import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RAIL, TRAM } from '../model/scale'
import { LAND_Y, RAIL_Y, TRAM_ROAD_TOP } from './heights'
import { UG_COVER } from '../model/profiles'
import { groupToWorld } from './metroAccess'
import { inCutting, openCuttings, pitSize, WALL_OFF } from './trenchCover'
import { windowsCompile } from './night'
import { xrayCompile, xrayMaterial } from './xray'
import type { XrayKind } from './xray'
import { addBridge } from './Bridges3D'
import type { Dips } from './giveWay'
import { posOn, TRAM_DIP } from './network3d'
import type { LineNet, Network3D, P } from './network3d'

const tmp = new THREE.Object3D()
const qYaw = new THREE.Quaternion()
const qPitch = new THREE.Quaternion()
const AXIS_Y = new THREE.Vector3(0, 1, 0)
const AXIS_Z = new THREE.Vector3(0, 0, 1)

/** A box from (ax,ay,az) to (bx,by,bz): `width` across, `height` tall, rising `y0` above the line. Follows slopes. */
export function boxAlong3(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, height: number, y0: number, extra = 0): THREE.Matrix4 {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const horiz = Math.hypot(dx, dz)
  const len = Math.hypot(horiz, dy) + extra
  tmp.position.set((ax + bx) / 2, (ay + by) / 2 + y0 + height / 2, (az + bz) / 2)
  qYaw.setFromAxisAngle(AXIS_Y, Math.atan2(-dz, dx))
  qPitch.setFromAxisAngle(AXIS_Z, Math.atan2(dy, horiz))
  tmp.quaternion.copy(qYaw).multiply(qPitch)
  tmp.scale.set(Math.max(len, 0.001), height, width)
  tmp.updateMatrix()
  return tmp.matrix.clone()
}

/** A flat box along the segment a->b: `width` across, `height` tall, its underside at y0. */
export function boxAlong(a: P, b: P, width: number, height: number, y0: number, extra = 0): THREE.Matrix4 {
  return boxAlong3(a.x, 0, a.z, b.x, 0, b.z, width, height, y0, extra)
}

export function matrixAt(x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, pitch = 0): THREE.Matrix4 {
  tmp.position.set(x, y, z)
  qYaw.setFromAxisAngle(AXIS_Y, yaw)
  qPitch.setFromAxisAngle(AXIS_Z, pitch)
  tmp.quaternion.copy(qYaw).multiply(qPitch)
  tmp.scale.set(sx, sy, sz)
  tmp.updateMatrix()
  return tmp.matrix.clone()
}

const tint = new THREE.Color()

/** x-ray dissolve plus lit windows */
const windowedXray = {
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
    xrayCompile(shader, 'ghost')
    windowsCompile(shader)
  },
  customProgramCacheKey: () => 'lf-xray-windows',
}

export function Boxes({ items, color, roughness = 0.9, metalness = 0, emissive, shape = 'box', geo, opacity, xray, glass, windows, tints, dips, of }: { /** what the items belong to (`of` = number of the thing, per item): they sink with it when it makes way for a train */ dips?: Dips; of?: number[]; items: THREE.Matrix4[]; color: string; /** a colour of its own for every item (then `color` should be white) */ tints?: string[]; roughness?: number; metalness?: number; emissive?: number; shape?: 'box' | 'cyl'; geo?: THREE.BufferGeometry; opacity?: number; /** takes part in seeing through things */ xray?: XrayKind; /** turns to glass in the underground view (SeeFade) */ glass?: boolean; windows?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    items.forEach((mat, i) => m.setMatrixAt(i, mat))
    m.instanceMatrix.needsUpdate = true
    if (tints) {
      tints.forEach((t, i) => m.setColorAt(i, tint.set(t)))
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    m.computeBoundingSphere()
  }, [items, tints])
  const members = useMemo(() => {
    const map = new Map<number, number[]>()
    of?.forEach((t, i) => map.get(t)?.push(i) ?? map.set(t, [i]))
    return map
  }, [of])
  useFrame(() => {
    const m = ref.current
    if (!m || !dips?.changed.length) return
    const a = m.instanceMatrix
    let any = false
    for (const t of dips.changed) {
      const { base, top } = dips.things[t]
      for (const i of members.get(t) ?? []) {
        a.array[i * 16 + 13] = items[i].elements[13] - dips.value[t] * (top - base + 0.1)
        a.addUpdateRange(i * 16 + 13, 1)
        any = true
      }
    }
    if (any) a.needsUpdate = true
  })
  if (!items.length) return null
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false} userData={glass ? { glass: 1 } : undefined}>
      {geo ? <primitive object={geo} attach="geometry" /> : shape === 'box' ? <boxGeometry args={[1, 1, 1]} /> : <cylinderGeometry args={[1, 1, 1, 12]} />}
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} emissive={emissive ? color : '#000'} emissiveIntensity={emissive ?? 0} transparent={opacity !== undefined} opacity={opacity ?? 1} {...(windows ? windowedXray : xray ? xrayMaterial(xray) : {})} />
    </instancedMesh>
  )
}

export interface Bufs {
  ballast: THREE.Matrix4[]
  rails: THREE.Matrix4[]
  buffers: THREE.Matrix4[]
  girders: THREE.Matrix4[]
  posts: THREE.Matrix4[]
  handrails: THREE.Matrix4[]
  piers: THREE.Matrix4[]
  walls: THREE.Matrix4[]
  /** retaining walls of open cuttings */
  trench: THREE.Matrix4[]
  roads: THREE.Matrix4[]
  curbs: THREE.Matrix4[]
  /** arched walls (embankments, masonry bridges) grouped by colour and proportion */
  arcGroups: Map<string, THREE.Matrix4[]>
  iron: THREE.Matrix4[]
  steel: THREE.Matrix4[]
  cables: THREE.Matrix4[]
  concrete: THREE.Matrix4[]
  ceilings: THREE.Matrix4[]
  /** floors of the tunnels */
  slabs: THREE.Matrix4[]
  lamps: THREE.Matrix4[]
}

export const emptyBufs = (): Bufs => ({ ballast: [], rails: [], buffers: [], girders: [], posts: [], handrails: [], piers: [], walls: [], trench: [], roads: [], curbs: [], arcGroups: new Map(), iron: [], steel: [], cables: [], concrete: [], ceilings: [], slabs: [], lamps: [] })

/** One track as a chain of short boxes that follows the (curved, possibly rising) sample points exactly. */
export function addTrack(b: Bufs, X: number[], Z: number[], Y: number[], TX: number[], TZ: number[], buffers = true) {
  const n = X.length
  const nrm = (i: number) => ({ x: -TZ[i], z: TX[i] })
  for (let j = 0; j < n - 1; j++) {
    b.ballast.push(boxAlong3(X[j], Y[j], Z[j], X[j + 1], Y[j + 1], Z[j + 1], 0.52 * RAIL, 0.1 * RAIL, RAIL_Y - 0.1 * RAIL, 0.1))
    const na = nrm(j)
    const nc = nrm(j + 1)
    for (const off of [-0.085 * RAIL, 0.085 * RAIL]) {
      b.rails.push(boxAlong3(X[j] + na.x * off, Y[j], Z[j] + na.z * off, X[j + 1] + nc.x * off, Y[j + 1], Z[j + 1] + nc.z * off, 0.07 * RAIL, 0.06 * RAIL, RAIL_Y + 0.0, 0.03))
    }
  }
  // minimal look: a plain bed with two thin rails, no individual sleepers
  // buffer stops at both ends
  for (const e of buffers ? [0, n - 1] : []) {
    const sx = e === 0 ? -1 : 1
    const ex = X[e] + TX[e] * sx * 0.12
    const ez = Z[e] + TZ[e] * sx * 0.12
    b.buffers.push(matrixAt(ex, Y[e] + RAIL_Y + 0.17 * RAIL, ez, Math.atan2(-TZ[e], TX[e]), 0.12 * RAIL, 0.22 * RAIL, 0.4 * RAIL))
  }
}

export type Pose = ReturnType<typeof posOn>

/** Points along the line axis between two arc lengths. */
export function deckPoints(ln: LineNet, d0: number, d1: number): Pose[] {
  const step = 0.4
  const lo = Math.max(0, d0)
  const hi = Math.min(ln.total, d1)
  const cnt = Math.max(2, Math.ceil((hi - lo) / step))
  const pts: Pose[] = []
  for (let k = 0; k <= cnt; k++) pts.push(posOn(ln, 'c', lo + ((hi - lo) * k) / cnt))
  return pts
}

export const sideOf = (p: Pose, o: number) => ({ x: p.x - p.tz * o, z: p.z + p.tx * o })

/**
 * Where the deck of a bridge or viaduct stands on piers. A pier is never put where a track of another
 * line runs underneath: the span simply gets longer there and the next pier follows right after.
 */
export function deckPiers(net: Network3D, ln: LineNet, d0: number, d1: number): { x: number; z: number; h: number; ground: number; yaw: number }[] {
  const pts = deckPoints(ln, d0, d1)
  const out: { x: number; z: number; h: number; ground: number; yaw: number }[] = []
  let pier = 1.5
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k]
    pier += k > 0 ? Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z) : 0
    if (!(pier >= 2.6 || k === 0 || k === pts.length - 1)) continue
    const g = net.groundAt(p.x, p.z)
    const h = p.y + RAIL_Y - 0.46 - g
    if (h <= 0.2) {
      pier = 0
      continue
    }
    const spots = [-1, 1].map((sgn) => sideOf(p, 0.3 * sgn))
    if (spots.some((s) => net.trackBelow(s.x, s.z, p.y, ln.line.id))) continue // try again at the next sample
    pier = 0
    for (const s of spots) out.push({ x: s.x, z: s.z, h, ground: g, yaw: Math.atan2(-p.tz, p.tx) })
  }
  return out
}

/** A tram track set into the street: just two flush rails (the road surface is added along the whole line). */
function addStreetTrack(b: Bufs, X: number[], Z: number[], Y: number[], TX: number[], TZ: number[]) {
  const n = X.length
  for (let j = 0; j < n - 1; j++) {
    const na = { x: -TZ[j], z: TX[j] }
    const nc = { x: -TZ[j + 1], z: TX[j + 1] }
    for (const off of [-0.085 * TRAM, 0.085 * TRAM]) {
      b.rails.push(boxAlong3(X[j] + na.x * off, Y[j] + TRAM_DIP, Z[j] + na.z * off, X[j + 1] + nc.x * off, Y[j + 1] + TRAM_DIP, Z[j + 1] + nc.z * off, 0.07 * TRAM, 0.012, TRAM_ROAD_TOP - 0.004, 0.02))
    }
  }
}

/** Half the width of the street a tram runs on: just wider than its two tracks with a car on each; the whole street is about as wide as those of the map */
const ROAD_HALF = 0.5 * TRAM

/** The street a tram runs on: asphalt strip with kerbs along the whole line. */
function addRoad(b: Bufs, ln: LineNet) {
  for (let j = 0; j < ln.n - 1; j++) {
    const a = { x: ln.cx[j], z: ln.cz[j], y: ln.cy[j] + TRAM_DIP }
    const c = { x: ln.cx[j + 1], z: ln.cz[j + 1], y: ln.cy[j + 1] + TRAM_DIP }
    b.roads.push(boxAlong3(a.x, a.y, a.z, c.x, c.y, c.z, ROAD_HALF * 2, TRAM_ROAD_TOP - (LAND_Y - 0.01), LAND_Y - 0.01, 0.05))
    for (const sgn of [-1, 1]) {
      const o = ROAD_HALF * sgn
      b.curbs.push(boxAlong3(a.x - ln.tz[j] * o, a.y, a.z + ln.tx[j] * o, c.x - ln.tz[j + 1] * o, c.y, c.z + ln.tx[j + 1] * o, 0.12 * TRAM, TRAM_ROAD_TOP - (LAND_Y - 0.01) + 0.012, LAND_Y - 0.01, 0.05))
    }
  }
}

const archCache = new Map<number, THREE.BufferGeometry>()
/**
 * One span of a masonry arcade: a wall of width 1 and height `aspect` with a round-arched opening,
 * 1 deep (scaled per instance). Proportions are kept, so tall arches stay round.
 */
function archGeometry(aspect: number) {
  const hit = archCache.get(aspect)
  if (hit) return hit
  const shape = new THREE.Shape()
  shape.moveTo(-0.5, 0)
  shape.lineTo(0.5, 0)
  shape.lineTo(0.5, aspect)
  shape.lineTo(-0.5, aspect)
  shape.closePath()
  const crown = aspect - (aspect > 0.5 ? 0.17 : 0.1)
  let r = Math.min(0.36, crown * 0.9)
  let spring = crown - r
  if (spring < 0) {
    r = crown
    spring = 0
  }
  if (r > 0.08) {
    const hole = new THREE.Path()
    hole.moveTo(-r, 0)
    hole.lineTo(-r, spring)
    hole.absarc(0, spring, r, Math.PI, 0, true)
    hole.lineTo(r, 0)
    hole.closePath()
    shape.holes.push(hole)
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 12 })
  g.translate(0, 0, -0.5)
  archCache.set(aspect, g)
  return g
}

const ARCH_COLOR: Record<string, string> = { stone: '#b9b0a3', brick: '#a65d43' }

/** Deck on a row of round arches: the user's embankment, or a masonry / brick bridge over water. */
export function addArches(b: Bufs, net: Network3D, ln: LineNet, d0: number, d1: number, span: number, col: 'stone' | 'brick') {
  const pts = deckPoints(ln, d0, d1)
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k]
    const q = pts[k + 1]
    // the top of the deck lies a little below the top of the ballast: two faces in the same plane would flicker
    b.girders.push(boxAlong3(p.x, p.y, p.z, q.x, q.y, q.z, 1.25 * RAIL, 0.12, RAIL_Y - 0.14, 0.06))
    for (const sgn of [-1, 1]) {
      const a = sideOf(p, 0.6 * RAIL * sgn)
      const c = sideOf(q, 0.6 * RAIL * sgn)
      b.curbs.push(boxAlong3(a.x, p.y, a.z, c.x, q.y, c.z, 0.06, 0.1, RAIL_Y - 0.02, 0.04))
    }
  }
  // evenly spaced spans over the whole length, so the first and the last arch touch the ends
  const total = pts.reduce((acc, p, k) => (k ? acc + Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z) : 0), 0)
  const n = Math.max(1, Math.round(total / span))
  const w = total / n
  let acc = w / 2
  let walked = 0
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k]
    const q = pts[k + 1]
    const seg = Math.hypot(q.x - p.x, q.z - p.z)
    while (acc - walked < seg + 1e-6 && acc < total) {
      const t = (acc - walked) / (seg || 1)
      const x = p.x + (q.x - p.x) * t
      const z = p.z + (q.z - p.z) * t
      const y = p.y + (q.y - p.y) * t
      const g = net.groundAt(x, z)
      const top = y + RAIL_Y - 0.12
      const h = top - g
      if (h > 0.2) {
        const aspect = Math.ceil((h / w) * 10) / 10
        const yaw = Math.atan2(-(q.z - p.z), q.x - p.x)
        const key = `${col}|${aspect.toFixed(1)}`
        const list = b.arcGroups.get(key) ?? []
        list.push(matrixAt(x, top - aspect * w, z, yaw, w * 1.01, w, 1.1 * RAIL * 1.25))
        b.arcGroups.set(key, list)
      }
      acc += w
    }
    walked += seg
  }
}

/** Every track deep under the ground as a set of points: is there one within `r` of a place? */
export function deepTracks(lines: LineNet[]) {
  const cells = new Map<string, [number, number, number][]>()
  const put = (x: number, y: number, z: number) => {
    const key = `${Math.floor(x)},${Math.floor(z)}`
    const c = cells.get(key)
    if (c) c.push([x, y, z])
    else cells.set(key, [[x, y, z]])
  }
  const run = (x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>) => {
    for (let i = 0; i < x.length - 1; i++) {
      if (y[i] > UG_COVER + 0.12) continue
      const steps = Math.max(1, Math.ceil(Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]) / 0.08))
      for (let s = 0; s < steps; s++) put(x[i] + ((x[i + 1] - x[i]) * s) / steps, y[i], z[i] + ((z[i + 1] - z[i]) * s) / steps)
    }
  }
  for (const ln of lines) {
    run(ln.fx, ln.cy, ln.fz)
    run(ln.bx, ln.cy, ln.bz)
    for (const s of [...ln.sidings, ...ln.crossovers]) run(s.x, s.y, s.z)
  }
  return (x: number, y: number, z: number, r: number) => {
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) {
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
        if (cells.get(`${i},${j}`)?.some((p) => Math.abs(p[1] - y) < 0.4 && Math.hypot(p[0] - x, p[2] - z) < r)) return true
      }
    }
    return false
  }
}

/** Tunnel box around the track where it runs under the ground (seen in the underground view). `onTrack`: no wall may stand on a track, where tunnels meet they open into each other. */
function addTunnel(b: Bufs, ln: LineNet, onTrack: ReturnType<typeof deepTracks>) {
  // how far the tracks reach to either side of the axis: the tube widens where they fan out before a station
  const lo = new Float32Array(ln.n)
  const hi = new Float32Array(ln.n)
  const reach = (j: number, x: number, z: number) => {
    const o = -(x - ln.cx[j]) * ln.tz[j] + (z - ln.cz[j]) * ln.tx[j]
    lo[j] = Math.min(lo[j], o)
    hi[j] = Math.max(hi[j], o)
  }
  for (let j = 0; j < ln.n; j++) {
    reach(j, ln.fx[j], ln.fz[j])
    reach(j, ln.bx[j], ln.bz[j])
  }
  for (const s of ln.sidings) {
    for (let i = 0; i < s.x.length; i++) {
      let best = 0
      let d = Infinity
      for (let j = 0; j < ln.n; j++) {
        const e = (ln.cx[j] - s.x[i]) ** 2 + (ln.cz[j] - s.z[i]) ** 2
        if (e < d) [d, best] = [e, j]
      }
      if (Math.abs(ln.cy[best] - s.y[i]) < 0.5) for (const j of [best - 1, best, best + 1]) if (j >= 0 && j < ln.n) reach(j, s.x[i], s.z[i])
    }
  }
  const at = (j: number, o: number) => ({ x: ln.cx[j] - ln.tz[j] * o, z: ln.cz[j] + ln.tx[j] * o })
  const SIDE = 0.47 * RAIL
  // on the platforms the box of the station takes over (UndergroundShell)
  const inStation = (d: number) => ln.stops.some((s) => Math.abs(d - s.d) < s.half + 0.3)
  for (let j = 0; j < ln.n - 1; j++) {
    if (ln.cy[j] > UG_COVER + 0.12 || ln.cy[j + 1] > UG_COVER + 0.12 || (inStation(ln.cum[j]) && inStation(ln.cum[j + 1]))) continue
    const mid = [at(j, (lo[j] + hi[j]) / 2), at(j + 1, (lo[j + 1] + hi[j + 1]) / 2)]
    const wide = Math.max(hi[j] - lo[j], hi[j + 1] - lo[j + 1]) + SIDE * 2 + 0.12
    b.ceilings.push(boxAlong3(mid[0].x, ln.cy[j], mid[0].z, mid[1].x, ln.cy[j + 1], mid[1].z, wide, 0.1, RAIL_Y + 0.95 * RAIL, 0.06))
    // the floor slab under the ballast
    b.slabs.push(boxAlong3(mid[0].x, ln.cy[j], mid[0].z, mid[1].x, ln.cy[j + 1], mid[1].z, wide, 0.07, RAIL_Y - 0.1, 0.06))
    for (const [k, sgn] of [[lo, -1], [hi, 1]] as const) {
      const p = at(j, k[j] + SIDE * sgn)
      const q = at(j + 1, k[j + 1] + SIDE * sgn)
      if ([0, 0.25, 0.5, 0.75, 1].some((t) => onTrack(p.x + (q.x - p.x) * t, ln.cy[j], p.z + (q.z - p.z) * t, 0.4 * RAIL))) continue
      // up into the ceiling, no gap
      b.walls.push(boxAlong3(p.x, ln.cy[j], p.z, q.x, ln.cy[j + 1], q.z, 0.1, 0.95 * RAIL + 0.14, RAIL_Y - 0.1, 0.06))
      // a lamp on alternating sides
      if (j % 10 === (sgn > 0 ? 0 : 5)) {
        const l = at(j, k[j] + (SIDE - 0.055) * sgn)
        b.lamps.push(matrixAt(l.x, ln.cy[j] + RAIL_Y + 0.72 * RAIL, l.z, Math.atan2(-ln.tz[j], ln.tx[j]), 0.14, 0.018, 0.012))
      }
    }
  }
}

/** A deck on piers: over water or, when the track is lifted off the ground, as a viaduct. */
export function addDeck(b: Bufs, net: Network3D, ln: LineNet, d0: number, d1: number) {
  const pts = deckPoints(ln, d0, d1)
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k]
    const q = pts[k + 1]
    b.girders.push(boxAlong3(p.x, p.y, p.z, q.x, q.y, q.z, 1.1 * RAIL, 0.34, RAIL_Y - 0.46, 0.06))
    for (const sgn of [-1, 1]) {
      const a = sideOf(p, 0.6 * sgn)
      const c = sideOf(q, 0.6 * sgn)
      b.handrails.push(boxAlong3(a.x, p.y, a.z, c.x, q.y, c.z, 0.03, 0.03, RAIL_Y + 0.16, 0.04))
    }
  }
  let acc = 0
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k]
    acc += k > 0 ? Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z) : 0
    if (k === 0 || acc >= 1.4 || k === pts.length - 1) {
      acc = 0
      for (const sgn of [-1, 1]) {
        const s = sideOf(p, 0.6 * sgn)
        b.posts.push(matrixAt(s.x, p.y + RAIL_Y + 0.08, s.z, 0, 0.03, 0.18, 0.03))
      }
    }
  }
  for (const pr of deckPiers(net, ln, d0, d1)) b.piers.push(matrixAt(pr.x, pr.ground + pr.h / 2 - 0.05, pr.z, pr.yaw, 0.17, pr.h + 0.1, 0.17))
}

/** Retaining walls along both sides of the stretches that run below ground level. */
function addTrenchWalls(b: Bufs, ln: LineNet, { onTrack, inPit }: ReturnType<typeof openCuttings>, over: { x: number; y: number; z: number }[]) {
  // a tram only sits a hair below its street: no retaining walls
  if (ln.line.operator === 'tram') return
  const top = LAND_Y + 0.04
  for (let j = 0; j < ln.n - 1; j++) {
    // the face of the tunnel mouth, from the ceiling of the tunnel up to the grass
    const k = ln.cy[j] > UG_COVER ? j : j + 1
    if (ln.cy[j] > UG_COVER !== ln.cy[j + 1] > UG_COVER && !inPit(ln.cx[k], ln.cz[k])) {
      const low = RAIL_Y + ln.cy[k] + 0.95 * RAIL
      b.trench.push(matrixAt(ln.cx[k], (low + top) / 2, ln.cz[k], Math.atan2(-ln.tz[k], ln.tx[k]), 0.12, top - low, 2 * WALL_OFF + 0.14))
    }
    const ya = LAND_Y + ln.cy[j] - 0.12
    const yb = LAND_Y + ln.cy[j + 1] - 0.12
    const y0 = Math.min(ya, yb)
    const h = top - y0
    if (h < 0.2 || ln.cy[j] <= UG_COVER || ln.cy[j + 1] <= UG_COVER) continue
    for (const sgn of [-1, 1]) {
      const o = WALL_OFF * sgn
      // where two cuttings run into each other no wall stands in the other one's track
      const [mx, mz] = [(ln.cx[j] + ln.cx[j + 1]) / 2 - ln.tz[j] * o, (ln.cz[j] + ln.cz[j + 1]) / 2 + ln.tx[j] * o]
      if (onTrack(mx, mz, 0.06) || (inPit(ln.cx[j] - ln.tz[j] * o, ln.cz[j] + ln.tx[j] * o) && inPit(ln.cx[j + 1] - ln.tz[j + 1] * o, ln.cz[j + 1] + ln.tx[j + 1] * o))) continue
      // under a track that crosses the cutting the wall ends below its little bridge
      const bridge = over.find((p) => Math.hypot(p.x - mx, p.z - mz) < 0.42)
      const wall = bridge ? RAIL_Y + bridge.y - 0.1 - y0 : h
      if (wall < 0.05) continue
      b.trench.push(
        boxAlong3(ln.cx[j] - ln.tz[j] * o, 0, ln.cz[j] + ln.tx[j] * o, ln.cx[j + 1] - ln.tz[j + 1] * o, 0, ln.cz[j + 1] + ln.tx[j + 1] * o, 0.14, wall, y0, 0.08),
      )
    }
  }
}

/** Little bridges where a track on the ground crosses an open cutting; returns the places */
function addCuttingBridges(b: Bufs, lines: LineNet[], { onTrack }: ReturnType<typeof openCuttings>) {
  const over: { x: number; y: number; z: number }[] = []
  for (const ln of lines) {
    for (let j = 0; j < ln.n - 1; j++) {
      if (inCutting(ln, j) || inCutting(ln, j + 1) || ln.cy[j] <= UG_COVER || ln.cy[j] >= 0.35) continue
      const near = [-0.5, 0, 0.5].some((o) => onTrack(ln.cx[j] - ln.tz[j] * o * RAIL, ln.cz[j] + ln.tx[j] * o * RAIL, 0))
      if (!near) continue
      over.push({ x: ln.cx[j], y: ln.cy[j], z: ln.cz[j] })
      b.girders.push(boxAlong3(ln.cx[j], ln.cy[j], ln.cz[j], ln.cx[j + 1], ln.cy[j + 1], ln.cz[j + 1], 1.25 * RAIL, 0.07, RAIL_Y - 0.1, 0.5))
    }
  }
  return over
}

/** The two ends of a lowered station: a wall across the pit, open where the tracks come in. */
function addPitEnds(b: Bufs, { pits, onTrack }: ReturnType<typeof openCuttings>) {
  for (const g of pits) {
    const { L, W } = pitSize(g)
    const n = Math.ceil((2 * W) / 0.1)
    const [y0, y1] = [LAND_Y + g.lift - 0.12, LAND_Y + 0.04]
    for (const end of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const p = groupToWorld(g, L * end, -W + (2 * W * (i + 0.5)) / n)
        const q = groupToWorld(g, (L + 0.15) * end, -W + (2 * W * (i + 0.5)) / n)
        if (onTrack(p.x, p.z, 0.04) || onTrack(q.x, q.z, 0.04)) continue
        b.trench.push(matrixAt(p.x, (y0 + y1) / 2, p.z, Math.atan2(-p.dz, p.dx), 0.1, y1 - y0, (2 * W) / n + 0.004))
      }
    }
  }
}

/** Stretches of a line that are lifted off the ground (higher station level, crossing over another line). */
function liftedRuns(ln: LineNet): { d0: number; d1: number }[] {
  const out: { d0: number; d1: number }[] = []
  let start = -1
  for (let j = 0; j < ln.n; j++) {
    const up = ln.cy[j] >= 0.35
    if (up && start < 0) start = j
    if ((!up || j === ln.n - 1) && start >= 0) {
      const end = up ? j : j - 1
      out.push({ d0: ln.cum[start], d1: ln.cum[end] })
      start = -1
    }
  }
  return out
}

/** Minimal track: a plain bed with two thin steel rails per track, buffer stops at the ends, bridges and viaducts. */
export default function Tracks3D({ net }: { net: Network3D }) {
  const data = useMemo(() => {
    const b = emptyBufs()
    const onTrack = deepTracks(net.lines)
    const cuttings = openCuttings(net)
    addPitEnds(b, cuttings)
    const over = addCuttingBridges(b, net.lines, cuttings)
    for (const ln of net.lines) {
      if (ln.line.operator === 'tram') {
        addRoad(b, ln)
        addStreetTrack(b, ln.fx, ln.fz, ln.cy, ln.ftx, ln.ftz)
        addStreetTrack(b, ln.bx, ln.bz, ln.cy, ln.btx, ln.btz)
        for (const s of ln.sidings) addStreetTrack(b, s.x, s.z, s.y, s.tx, s.tz)
        for (const s of ln.crossovers) addStreetTrack(b, s.x, s.z, s.y, s.tx, s.tz)
      } else {
        // a ring has no ends, so no buffer stops either
        addTrack(b, ln.fx, ln.fz, ln.cy, ln.ftx, ln.ftz, !ln.line.loop)
        addTrack(b, ln.bx, ln.bz, ln.cy, ln.btx, ln.btz, !ln.line.loop)
        for (const s of ln.sidings) addTrack(b, s.x, s.z, s.y, s.tx, s.tz, false)
        for (const s of ln.crossovers) addTrack(b, s.x, s.z, s.y, s.tx, s.tz, false)
      }
      for (const br of ln.bridges) addBridge(b, net, ln, br)
      for (const run of liftedRuns(ln)) {
        // an embankment chosen by the user rests on an arcade, everything else on piers
        const mid = (run.d0 + run.d1) / 2
        const leg = ln.legs.find((lg) => mid >= lg.d0 && mid <= lg.d1)
        if (leg?.profile === 'embankment') addArches(b, net, ln, run.d0, run.d1, 1.15, 'stone')
        else addDeck(b, net, ln, run.d0, run.d1)
      }
      addTunnel(b, ln, onTrack)
      addTrenchWalls(b, ln, cuttings, over)
    }
    return b
  }, [net])

  return (
    <group>
      <Boxes items={data.ballast} color="#4a4d54" roughness={1} xray="rail" />
      <Boxes items={data.rails} color="#d6dde8" roughness={0.3} metalness={0.8} xray="rail" />
      <Boxes items={data.buffers} color="#c0392b" roughness={0.7} xray="rail" />
      <Boxes items={data.girders} color="#8d96a3" roughness={0.8} xray="rail" />
      <Boxes items={data.handrails} color="#cfd5de" roughness={0.5} metalness={0.4} xray="rail" />
      <Boxes items={data.posts} color="#cfd5de" roughness={0.5} metalness={0.4} xray="rail" />
      <Boxes items={data.piers} color="#9aa3af" roughness={0.9} shape="cyl" xray="rail" />
      <Boxes items={data.trench} color="#b4bcc7" roughness={0.9} xray="rail" />
      <Boxes items={data.walls} color="#8d97a5" roughness={0.9} xray="wall" />
      <Boxes items={data.roads} color="#2d3138" roughness={0.95} xray="rail" />
      <Boxes items={data.curbs} color="#8e969f" roughness={0.9} xray="rail" />
      {[...data.arcGroups.entries()].map(([key, items]) => {
        const [col, aspect] = key.split('|')
        return <Boxes key={key} items={items} color={ARCH_COLOR[col]} roughness={0.95} geo={archGeometry(Number(aspect))} xray="rail" />
      })}
      <Boxes items={data.iron} color="#56707a" roughness={0.6} metalness={0.5} xray="rail" />
      <Boxes items={data.steel} color="#e9eef4" roughness={0.4} metalness={0.4} xray="rail" />
      <Boxes items={data.cables} color="#cfd6de" roughness={0.5} metalness={0.3} xray="rail" />
      <Boxes items={data.concrete} color="#d7dce3" roughness={0.8} xray="rail" />
      <Boxes items={data.ceilings} color="#7d8591" roughness={0.9} xray="lid" />
      <Boxes items={data.slabs} color="#5f6772" roughness={0.95} xray="rail" />
      <Boxes items={data.lamps} color="#ffe2ac" emissive={1.4} xray="lid" />
    </group>
  )
}
