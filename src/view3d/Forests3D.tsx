import { useMemo } from 'react'
import * as THREE from 'three'
import type { CityDoc } from '../model/types'
import { WATER } from '../model/types'
import { POI_FOOTPRINT, poiModel } from '../model/poi'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { avenueDistance, avenuesOf, frameOf, lookKey, lookOf, streetSegments } from '../editor2d/streets'
import { buildBuildings, freeLots } from './Buildings3D'
import type { Thing } from './giveWay'
import { useDips } from './SeeThrough'
import { Boxes } from './Tracks3D'
import type { Network3D } from './network3d'

export interface Trees {
  /** crowns in two shades of green, and the trunks */
  crowns: [THREE.Matrix4[], THREE.Matrix4[]]
  trunks: THREE.Matrix4[]
}

const TREES_PER_CELL = 2
/** Trees keep off the rails: no tree where the spot is less free than this (see `Network3D.railClearance`) */
const MIN_CLEARANCE = 0.4

const hash = (x: number, y: number, salt: number) => {
  let h = Math.imul(x + 1013, 374761393) ^ Math.imul(y + 7919, 668265263) ^ Math.imul(salt + 31, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** The trees of all forest areas: a few per cell, on land, off the tracks and stations. */
export function buildTrees(doc: CityDoc, net: Pick<Network3D, 'groundAt' | 'railClearance'>): Trees {
  const out: Trees = { crowns: [[], []], trunks: [] }
  const { zoneGrid, zones, size } = doc
  if (!zoneGrid || !zones?.length) return out
  const forest = new Set(zones.filter((z) => z.kind === 'forest').map((z) => z.id))
  if (!forest.size) return out
  const half = size / 2
  const pois = (doc.pois ?? []).map((p) => ({ x: p.x + 0.5 - half, z: p.y + 0.5 - half, r: POI_FOOTPRINT[poiModel(p)] + 0.6 }))
  const m = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const scl = new THREE.Vector3()
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      if (!forest.has(zoneGrid[i]) || doc.terrain[i] === WATER) continue
      for (let k = 0; k < TREES_PER_CELL; k++) {
        const wx = x + 0.1 + hash(x, y, k * 7 + 1) * 0.8 - half
        const wz = y + 0.1 + hash(x, y, k * 7 + 2) * 0.8 - half
        if (net.railClearance(wx, wz) < MIN_CLEARANCE) continue
        if (pois.some((p) => Math.hypot(p.x - wx, p.z - wz) < p.r)) continue
        const gy = net.groundAt(wx, wz)
        const h = 0.55 + hash(x, y, k * 7 + 3) * 0.5
        const r = 0.2 + hash(x, y, k * 7 + 4) * 0.13
        const trunk = h * 0.3
        pos.set(wx, gy, wz)
        scl.set(0.045, trunk, 0.045)
        out.trunks.push(new THREE.Matrix4().compose(pos, quat, scl))
        pos.set(wx, gy + trunk * 0.8, wz)
        scl.set(r, h - trunk * 0.8, r)
        out.crowns[hash(x, y, k * 7 + 5) > 0.5 ? 0 : 1].push(m.compose(pos, quat, scl).clone())
      }
    }
  }
  return out
}

/** Round trees outside the forests: street trees and gardens in towns, a few on the meadows. At most this many (phones). */
const MAX_PARK_TREES = 9000
const OCC = 4 // squares per cell of the grid that says where houses and streets are

/** Is a point inside a convex polygon (either direction round)? */
function inside(poly: [number, number][], x: number, y: number): boolean {
  let side = 0
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    const c = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    if (c && side && c !== side) return false
    side ||= c
  }
  return true
}

export interface ParkTree {
  x: number
  z: number
  /** height of the whole tree */
  h: number
  rand: number
}

/** Places for the round trees: never on a street, a house, the rails or in the water. */
export function parkTrees(doc: CityDoc, net: Network3D): ParkTree[] {
  const { size, zoneGrid, zones } = doc
  const half = size / 2
  const n = size * OCC
  const taken = new Uint8Array(n * n)
  const disc = (x: number, y: number, r: number) => {
    for (let j = Math.max(0, Math.floor((y - r) * OCC)); j <= Math.min(n - 1, Math.floor((y + r) * OCC)); j++) {
      for (let i = Math.max(0, Math.floor((x - r) * OCC)); i <= Math.min(n - 1, Math.floor((x + r) * OCC)); i++) taken[j * n + i] = 1
    }
  }
  const line = (x0: number, y0: number, x1: number, y1: number, r: number, cell?: [number, number][]) => {
    const l = Math.hypot(x1 - x0, y1 - y0)
    for (let t = 0; t <= l; t += 0.25) {
      const x = x0 + ((x1 - x0) * t) / (l || 1)
      const y = y0 + ((y1 - y0) * t) / (l || 1)
      if (x < -1 || y < -1 || x > size + 1 || y > size + 1) continue
      // the streets of a neighbourhood are much longer than it is and are cut off at its outline (a convex shape)
      if (cell && !inside(cell, x, y)) continue
      disc(x, y, r)
    }
  }
  const kinds = new Map((zones ?? []).map((z) => [z.id, z.kind]))
  const frame = frameOf(doc)
  const seen = new Set<string>()
  for (const z of zones ?? []) {
    if (z.kind !== 'city' && z.kind !== 'suburb') continue
    const key = `${z.kind}|${lookKey(lookOf(z))}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const p of streetSegments(z.kind, size, lookOf(z), frame)) {
      for (const g of p.major) line(...g, 0.3, p.patch.cell)
      for (const g of p.minor) line(...g, 0.18, p.patch.cell)
      p.patch.cell.forEach((a, k) => line(...a, ...p.patch.cell[(k + 1) % p.patch.cell.length], 0.25))
    }
  }
  const av = avenuesOf(size, frame)
  for (const b of buildBuildings(doc, net)) {
    const ca = Math.cos(b.rotY)
    const sa = Math.sin(b.rotY)
    for (let u = -b.w / 2; u <= b.w / 2 + 0.01; u += 0.2) for (let v = -b.d / 2; v <= b.d / 2 + 0.01; v += 0.2) disc(b.x + half + ca * u + sa * v, b.z + half - sa * u + ca * v, 0.08)
  }
  const free = freeLots(doc, net)
  const out: ParkTree[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (doc.terrain[y * size + x] === WATER) continue
      const kind = kinds.get(zoneGrid?.[y * size + x] ?? 0)
      if (kind === 'forest' || kind === 'mountain' || kind === 'airport') continue
      // meadows: groups of trees here and there
      const grove = hash(x >> 3, y >> 3, 77) > 0.72 ? 0.16 : 0.012
      const want = kind === 'city' ? 0.85 : kind === 'suburb' ? 1.5 : grove
      for (let k = 0; k < Math.ceil(want); k++) {
        if (hash(x, y, k * 5 + 60) > want - k) continue
        const px = x + hash(x, y, k * 5 + 61)
        const py = y + hash(x, y, k * 5 + 62)
        if (taken[Math.floor(py * OCC) * n + Math.floor(px * OCC)]) continue
        if (kind && avenueDistance(av, px, py) < 0.45) continue
        const rand = hash(x, y, k * 5 + 63)
        const h = kind === 'suburb' ? 0.3 + rand * 0.25 : 0.38 + rand * 0.34
        if (!free(px - half, py - half, 0.3, 0.3, 0)) continue
        out.push({ x: px - half, z: py - half, h, rand: hash(x, y, k * 5 + 64) })
      }
    }
  }
  if (out.length <= MAX_PARK_TREES) return out
  const keep = MAX_PARK_TREES / out.length
  return out.filter((t) => (t.rand * 97) % 1 < keep)
}

const PINES = ['#3f6b3c', '#4a7844', '#375f3a', '#547f48']
const LEAVES = ['#66894a', '#739654', '#587d45', '#829e5c', '#6f8c4d']
const pick = (list: string[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))]

/** A pine: two cones, one above the other (radius 1, height 1, standing on the origin). */
function pineGeometry(): THREE.BufferGeometry {
  const low = new THREE.ConeGeometry(1, 0.66, 7, 1, true).translate(0, 0.33, 0)
  const high = new THREE.ConeGeometry(0.72, 0.62, 7, 1, true).translate(0, 0.69, 0)
  return mergeGeometries([low, high])!
}

/** A round, slightly uneven crown (radius 1 around the origin). */
function crownGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // the same corner gets the same push in every triangle
    const k = 0.86 + 0.26 * Math.abs(Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7))
    p.setXYZ(i, v.x * k, v.y * k * 0.95, v.z * k)
  }
  g.computeVertexNormals()
  return g
}

/** Pines on the forest areas, round trees in towns, gardens and on the meadows (all instanced). */
export default function Forests3D({ doc, net }: { doc: CityDoc; net: Network3D }) {
  const sets = useMemo(() => {
    const forest = buildTrees(doc, net)
    const trunks = [...forest.trunks]
    const pines = [...forest.crowns[0], ...forest.crowns[1]]
    const crowns: THREE.Matrix4[] = []
    const crownTints: string[] = []
    const q = new THREE.Quaternion()
    for (const t of parkTrees(doc, net)) {
      const y = net.groundAt(t.x, t.z)
      const r = t.h * (0.34 + t.rand * 0.08)
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rand * 6.28)
      trunks.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, y, t.z), q, new THREE.Vector3(0.025, t.h * 0.5, 0.025)))
      crowns.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, y + t.h - r * 0.9, t.z), q, new THREE.Vector3(r, r * 1.05, r)))
      crownTints.push(pick(LEAVES, (t.rand * 5.7) % 1))
    }
    // trunk and crown of a tree stand on the same spot and make way together
    const things: Thing[] = []
    const at = new Map<string, number>()
    const spot = (m: THREE.Matrix4) => `${m.elements[12]},${m.elements[14]}`
    const own = (m: THREE.Matrix4, top: number, r: number) => {
      const [x, y, z] = [m.elements[12], m.elements[13], m.elements[14]]
      at.set(spot(m), things.push({ x, z, ax: 1, az: 0, hl: r, hw: r, base: Math.min(y, net.groundAt(x, z)), top }) - 1)
      return things.length - 1
    }
    const size = new THREE.Vector3()
    const pineOf = pines.map((m) => own(m, m.elements[13] + size.setFromMatrixScale(m).y, size.x))
    const crownOf = crowns.map((m) => own(m, m.elements[13] + size.setFromMatrixScale(m).y, size.x))
    const trunkOf = trunks.map((m) => at.get(spot(m)) ?? -1)
    return { things, pineOf, crownOf, trunkOf, trunks, pines, pineTints: pines.map((m) => pick(PINES, Math.abs(Math.sin(m.elements[12] * 12.9 + m.elements[14] * 78.2)))), crowns, crownTints }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.zoneGrid, doc.zones, doc.terrain, doc.size, doc.pois, net])
  const dips = useDips(sets.things)
  const pine = useMemo(pineGeometry, [])
  const crown = useMemo(crownGeometry, [])
  const trunk = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), [])
  return (
    <group>
      <Boxes items={sets.trunks} dips={dips} of={sets.trunkOf} color="#6b5138" geo={trunk} roughness={1} xray="ghost" glass />
      <Boxes items={sets.pines} dips={dips} of={sets.pineOf} tints={sets.pineTints} color="#ffffff" geo={pine} roughness={0.95} xray="ghost" glass />
      <Boxes items={sets.crowns} dips={dips} of={sets.crownOf} tints={sets.crownTints} color="#ffffff" geo={crown} roughness={0.95} xray="ghost" glass />
    </group>
  )
}
