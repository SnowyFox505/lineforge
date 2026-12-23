import { useMemo } from 'react'
import * as THREE from 'three'
import { frameOf, lookKey, lookOf, lotsOf } from '../editor2d/streets'
import type { StreetLook } from '../editor2d/streets'
import { urbanAlpha } from '../editor2d/zoneSoft'
import type { UrbanKind } from '../editor2d/streets'
import type { CityDoc } from '../model/types'
import { WATER } from '../model/types'
import { Boxes } from './Tracks3D'
import { UG_COVER } from '../model/profiles'
import { poiModel, POI_FOOTPRINT } from '../model/poi'
import type { Network3D } from './network3d'

const m4 = new THREE.Matrix4()
const pos = new THREE.Vector3()
const quat = new THREE.Quaternion()
const scl = new THREE.Vector3()
const Y_AXIS = new THREE.Vector3(0, 1, 0)

export interface Building {
  x: number
  z: number
  w: number
  d: number
  h: number
  rotY: number
  shade: 0 | 1 | 2
  kind: UrbanKind
}

/** How far a house stays from the middle of a track: the rails are drawn much smaller than the houses (see model/scale.ts) */
const TRACK_CLEAR = 0.42
const TRAM_CLEAR = 0.24

/**
 * Is a lot free of tracks, stations and points of interest? Everything that needs room is a set of circles, and a lot (a
 * turned rectangle) must not touch any of them.
 */
function freeLots(doc: CityDoc, net: Network3D): (x: number, z: number, w: number, d: number, angle: number) => boolean {
  const CELL = 4
  const grid = new Map<string, { x: number; z: number; r: number }[]>()
  const mark = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const k = `${i},${j}`
        const list = grid.get(k)
        if (list) list.push({ x, z, r })
        else grid.set(k, [{ x, z, r }])
      }
    }
  }
  for (const ln of net.lines) {
    const r = ln.line.operator === 'tram' ? TRAM_CLEAR : TRACK_CLEAR
    for (let i = 0; i < ln.n; i++) {
      if (ln.cy[i] <= UG_COVER + 0.1) continue
      mark(ln.fx[i], ln.fz[i], r)
      mark(ln.bx[i], ln.bz[i], r)
    }
  }
  for (const sn of Object.values(net.stations)) {
    for (const g of sn.groups) {
      if (g.lift <= UG_COVER) continue
      const l = g.layout.length / 2 + 0.4
      const w = g.layout.halfWidth + 0.2
      for (let u = -l; u <= l; u += 0.5) for (let v = -w; v <= w; v += 0.5) mark(g.ox + g.ax * u - g.az * v, g.oz + g.az * u + g.ax * v, 0.5)
    }
    // the forecourt and the reception building (a tram halt has neither)
    if (!sn.groups.length || sn.groups.some((g) => g.lift > UG_COVER && !g.halt)) mark(sn.x, sn.z, 2.6)
  }
  // the models of the points of interest
  const half = doc.size / 2
  for (const p of doc.pois ?? []) mark(p.x + 0.5 - half, p.y + 0.5 - half, POI_FOOTPRINT[poiModel(p)] + 0.3)

  return (x, z, w, d, angle) => {
    const ca = Math.cos(angle)
    const sa = Math.sin(angle)
    const reach = Math.hypot(w, d) / 2
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        for (const c of grid.get(`${i},${j}`) ?? []) {
          const dx = c.x - x
          const dz = c.z - z
          const u = Math.max(0, Math.abs(dx * ca + dz * sa) - w / 2)
          const v = Math.max(0, Math.abs(-dx * sa + dz * ca) - d / 2)
          if (u * u + v * v < c.r * c.r) return false
        }
      }
    }
    return true
  }
}

/** Boxes for every free building lot inside a city or suburb area. */
export function buildBuildings(doc: CityDoc, net: Network3D): Building[] {
  const { size, zoneGrid, zones } = doc
  if (!zoneGrid || !zones?.length) return []
  const kindOf = new Map(zones.map((z) => [z.id, z.kind]))
  const lookById = new Map(zones.map((z) => [z.id, lookOf(z)]))
  const half = size / 2
  const isFree = freeLots(doc, net)
  const soft = urbanAlpha(doc)
  const cellKind = (x: number, y: number): UrbanKind | null => {
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    if (cx < 0 || cy < 0 || cx >= size || cy >= size) return null
    const k = kindOf.get(zoneGrid[cy * size + cx])
    return k === 'city' || k === 'suburb' ? k : null
  }
  /** share of city cells around a point: the denser the centre, the taller the buildings */
  const density = (x: number, y: number) => {
    let n = 0
    let t = 0
    for (let dy = -6; dy <= 6; dy += 2) {
      for (let dx = -6; dx <= 6; dx += 2) {
        t++
        if (cellKind(x + dx, y + dy) === 'city') n++
      }
    }
    return n / t
  }
  /** the street look of the area at a point */
  const lookAt = (x: number, y: number): StreetLook | null => {
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    if (cx < 0 || cy < 0 || cx >= size || cy >= size) return null
    return lookById.get(zoneGrid[cy * size + cx]) ?? null
  }
  // every street look that is used by an area of the kind
  const looksOf = (kind: UrbanKind): StreetLook[] => {
    const seen = new Map<string, StreetLook>()
    for (const z of zones) if (z.kind === kind) seen.set(lookKey(lookOf(z)), lookOf(z))
    return [...seen.values()]
  }
  const out: Building[] = []
  for (const kind of ['city', 'suburb'] as UrbanKind[]) {
    for (const look of looksOf(kind)) {
      const lk = lookKey(look)
      for (const lot of lotsOf(kind, size, look, frameOf(doc))) {
      if (cellKind(lot.x, lot.y) !== kind) continue
      // the lot belongs to the street look of the area it stands in
      const here = lookAt(lot.x, lot.y)
      if (!here || lookKey(here) !== lk) continue
      // the whole lot must lie inside the area, on land and clear of the tracks
      const ca = Math.cos(lot.angle)
      const sa = Math.sin(lot.angle)
      const hw = lot.w * 0.45
      const hd = lot.d * 0.45
      const probe: [number, number][] = [
        [lot.x, lot.y],
        [lot.x + ca * hw, lot.y + sa * hw],
        [lot.x - ca * hw, lot.y - sa * hw],
        [lot.x - sa * hd, lot.y + ca * hd],
        [lot.x + sa * hd, lot.y - ca * hd],
      ]
      let ok = true
      for (const [px, py] of probe) {
        const cx = Math.floor(px)
        const cy = Math.floor(py)
        if (cellKind(px, py) !== kind || doc.terrain[cy * size + cx] === WATER) {
          ok = false
          break
        }
      }
      if (!ok || !isFree(lot.x - half, lot.y - half, lot.w, lot.d, lot.angle)) continue
      // towards the edge of a town the houses thin out and get lower, like the ground fades into grass
      const edge = soft[Math.floor(lot.y) * size + Math.floor(lot.x)]
      if (edge < 0.12 || (edge < 0.75 && lot.rand > edge * 1.35)) continue
      const dens = kind === 'city' ? density(lot.x, lot.y) : 0.3
      let h: number
      if (kind === 'city') {
        // one cornice height per block, a little variation per house, taller towards the centre
        h = 1.0 + lot.blockRand * 0.5 + dens * 0.8 + (lot.rand - 0.5) * 0.3
        if (dens > 0.8 && lot.blockRand > 0.94 && lot.rand > 0.5) h += 1.4 + lot.rand * 1.2
      } else {
        h = 0.34 + lot.rand * 0.2
      }
      h *= 0.55 + 0.45 * edge
      out.push({
        x: lot.x - half,
        z: lot.y - half,
        w: lot.w,
        d: lot.d,
        h,
        rotY: -lot.angle,
        shade: Math.floor(((lot.rand * 13) % 1) * 2.99) as 0 | 1 | 2,
        kind,
      })
      }
    }
  }
  return out
}

const SHADES = ['#dfe3e9', '#cfd4db', '#eceff3']
const ROOF = '#9aa2ad'

function matrixOf(b: Building, groundY: number, lift = 0): THREE.Matrix4 {
  pos.set(b.x, groundY + (b.h + lift) / 2, b.z)
  quat.setFromAxisAngle(Y_AXIS, b.rotY)
  scl.set(b.w, b.h + lift, b.d)
  return m4.compose(pos, quat, scl).clone()
}

/** Simple building blocks for the city and suburb areas (no detail, they just give the town its mass). */
export default function Buildings3D({ doc, net }: { doc: CityDoc; net: Network3D }) {
  const sets = useMemo(() => {
    const list = buildBuildings(doc, net)
    const bodies: THREE.Matrix4[][] = [[], [], []]
    const roofs: THREE.Matrix4[] = []
    const houses: THREE.Matrix4[] = []
    for (const b of list) {
      const g = net.groundAt(b.x, b.z)
      if (b.kind === 'suburb') {
        houses.push(matrixOf(b, g, 0.02))
        roofs.push(matrixOf({ ...b, h: 0.07, w: b.w * 1.04, d: b.d * 1.04 }, g + b.h + 0.02, 0))
      } else {
        bodies[b.shade].push(matrixOf(b, g, 0.02))
        if (b.h > 1.5) roofs.push(matrixOf({ ...b, h: 0.05, w: b.w * 0.55, d: b.d * 0.55 }, g + b.h + 0.02, 0))
      }
    }
    return { bodies, roofs, houses }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.zoneGrid, doc.zones, doc.terrain, doc.size, net])
  return (
    <group>
      {sets.bodies.map((items, i) => (
        <Boxes key={i} items={items} color={SHADES[i]} roughness={0.85} xray windows />
      ))}
      <Boxes items={sets.houses} color="#e9ecf0" roughness={0.9} xray windows />
      <Boxes items={sets.roofs} color={ROOF} roughness={0.8} xray />
    </group>
  )
}
