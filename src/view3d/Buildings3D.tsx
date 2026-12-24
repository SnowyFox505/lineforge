import { useMemo } from 'react'
import * as THREE from 'three'
import { avenueDistance, avenuesOf, frameOf, lookKey, lookOf, lotsOf, patchAt, rng, streetPatches } from '../editor2d/streets'
import type { Lot, StreetLook } from '../editor2d/streets'
import { urbanAlpha } from '../editor2d/zoneSoft'
import type { UrbanKind } from '../editor2d/streets'
import type { CityDoc } from '../model/types'
import { WATER } from '../model/types'
import type { Thing } from './giveWay'
import { useDips } from './SeeThrough'
import { Boxes } from './Tracks3D'
import { UG_COVER } from '../model/profiles'
import { poiModel, POI_FOOTPRINT } from '../model/poi'
import { metroAccess } from './metroAccess'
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
  kind: UrbanKind
  /** a random number of its own (0..1): colours, small differences */
  rand: number
  /** a flat roof with a parapet, or a pitched one (its ridge runs along the longer side) */
  roof: 'flat' | 'pitched'
}

/** How far a house stays from the middle of a track: the rails are drawn much smaller than the houses (see model/scale.ts) */
const TRACK_CLEAR = 0.42
const TRAM_CLEAR = 0.24

/**
 * Is a lot free of tracks, stations and points of interest? Everything that needs room is a set of circles, and a lot (a
 * turned rectangle) must not touch any of them.
 */
export function freeLots(doc: CityDoc, net: Network3D): (x: number, z: number, w: number, d: number, angle: number) => boolean {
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
  // stairs down to the metro
  for (const a of metroAccess(doc, net)) for (const m of a.mouths) if (m.kind !== 'platform') for (const t of [-0.3, 0, 0.3]) mark(m.x + m.dx * t, m.z + m.dz * t, 0.2)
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
  /** detached houses in a row along the four sides of a suburb block, their gardens meet in the middle */
  const suburbHouses = (lot: Lot): Building[] => {
    const r = rng(Math.round(lot.rand * 1e9))
    // the lot is the middle 44 % of its block (see lotsOf)
    const W = lot.w / 0.44
    const D = lot.d / 0.44
    const list: Building[] = []
    const ca = Math.cos(lot.angle)
    const sa = Math.sin(lot.angle)
    const row = (len: number, off: number, alongU: boolean) => {
      const n = Math.max(1, Math.floor(len / 1.15))
      for (let k = 0; k < n; k++) {
        const t = -len / 2 + ((k + 0.5) * len) / n + (r() - 0.5) * 0.25
        const o = off + (r() - 0.5) * 0.12
        const [u, v] = alongU ? [t, o] : [o, t]
        const long = 0.58 + r() * 0.2
        const deep = 0.46 + r() * 0.1
        const side = r() < 0.3 // some houses turn their gable to the street
        const rand = r()
        list.push({ x: lot.x + ca * u - sa * v - half, z: lot.y + sa * u + ca * v - half, w: alongU !== side ? long : deep, d: alongU !== side ? deep : long, h: 0.26 + r() * 0.14, rotY: -lot.angle, kind: 'suburb', rand, roof: rand > 0.9 ? 'flat' : 'pitched' })
      }
    }
    const inset = 0.5
    row(W - 0.3, D / 2 - inset, true)
    row(W - 0.3, -D / 2 + inset, true)
    if (D > 3.4) {
      row(D - 2.4, W / 2 - inset, false)
      row(D - 2.4, -W / 2 + inset, false)
    }
    return list
  }
  const out: Building[] = []
  for (const kind of ['city', 'suburb'] as UrbanKind[]) {
    for (const look of looksOf(kind)) {
      const lk = lookKey(look)
      const frame = frameOf(doc)
      const patches = kind === 'suburb' ? streetPatches(kind, size, look, frame) : []
      const avenues = avenuesOf(size, frame)
      for (const lot of lotsOf(kind, size, look, frame)) {
      if (kind === 'suburb') {
        for (const b of suburbHouses(lot)) {
          const cx = b.x + half
          const cy = b.z + half
          const here = lookAt(cx, cy)
          if (cellKind(cx, cy) !== kind || !here || lookKey(here) !== lk) continue
          if (doc.terrain[Math.floor(cy) * size + Math.floor(cx)] === WATER) continue
          const edge = soft[Math.floor(cy) * size + Math.floor(cx)]
          if (edge < 0.2 || b.rand > edge * 1.6) continue
          if (patchAt(patches, cx, cy) !== patchAt(patches, lot.x, lot.y) || avenueDistance(avenues, cx, cy) < 0.95) continue
          if (isFree(b.x, b.z, b.w, b.d, -b.rotY)) out.push(b)
        }
        continue
      }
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
      const dens = density(lot.x, lot.y)
      // one cornice height per block, a little variation per house, taller towards the centre
      let h = 1.0 + lot.blockRand * 0.5 + dens * 0.8 + (lot.rand - 0.5) * 0.3
      if (dens > 0.8 && lot.blockRand > 0.94 && lot.rand > 0.5) h += 1.4 + lot.rand * 1.2
      h *= 0.55 + 0.45 * edge
      out.push({
        x: lot.x - half,
        z: lot.y - half,
        w: lot.w,
        d: lot.d,
        h,
        rotY: -lot.angle,
        kind,
        rand: (lot.rand * 13) % 1,
        // old blocks have tiled roofs; high houses and the newer blocks are flat
        roof: h > 1.95 || Math.min(lot.w, lot.d) < 0.85 || lot.blockRand > 0.62 ? 'flat' : 'pitched',
      })
      }
    }
  }
  return out
}

/** Plaster, brick and stone of the town, lighter plaster in the suburbs, glass and concrete for towers */
const WALLS = ['#e6dcc8', '#dccbaa', '#d2b496', '#bd9880', '#d9dbda', '#c8cfc6', '#dcc6b8', '#bcc4cb', '#ece7dc', '#c9ab96', '#a98879', '#dfd4b8']
const VILLA_WALLS = ['#f3eee2', '#efe3c8', '#e9d4bd', '#e4e6e3', '#dce3d5', '#e8c9ae']
const TOWER_WALLS = ['#aebac4', '#c3c8cc', '#a3b0b8', '#cbc7bd']
const TILES = ['#a86a55', '#b57b63', '#976050', '#846055', '#6b7077', '#776a62']
const pick = (list: string[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))]

function matrixOf(b: Pick<Building, 'x' | 'z' | 'w' | 'd' | 'h' | 'rotY'>, groundY: number, turned = false): THREE.Matrix4 {
  pos.set(b.x, groundY + b.h / 2, b.z)
  quat.setFromAxisAngle(Y_AXIS, b.rotY + (turned ? Math.PI / 2 : 0))
  scl.set(turned ? b.d : b.w, b.h, turned ? b.w : b.d)
  return m4.compose(pos, quat, scl).clone()
}

/** A gable roof of size 1 x 1 x 1 around the origin, its ridge along x. */
export function gableGeometry(): THREE.BufferGeometry {
  const h = 0.5
  const [a, b, c, d] = [[-h, -h, h], [h, -h, h], [h, -h, -h], [-h, -h, -h]]
  const [e, f] = [[-h, h, 0], [h, h, 0]]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat(), 3))
  g.computeVertexNormals()
  return g
}

/** The houses of the city and suburb areas: walls with windows, tiled gable roofs or flat roofs with a parapet. */
export default function Buildings3D({ doc, net }: { doc: CityDoc; net: Network3D }) {
  const sets = useMemo(() => {
    const set = () => ({ items: [] as THREE.Matrix4[], tints: [] as string[], of: [] as number[] })
    const walls = set()
    const roofs = set()
    const flats = set()
    const things: Thing[] = []
    for (const b of buildBuildings(doc, net)) {
      const g = net.groundAt(b.x, b.z) - 0.03
      const villa = b.kind === 'suburb'
      const r2 = (b.rand * 7.31) % 1
      const id = things.length
      walls.items.push(matrixOf(b, g))
      walls.of.push(id)
      walls.tints.push(pick(villa ? VILLA_WALLS : b.h > 2.35 ? TOWER_WALLS : WALLS, b.rand))
      const top = g + b.h
      if (b.roof === 'pitched') {
        const turned = b.d > b.w
        const over = villa ? 0.08 : 0.03
        roofs.items.push(matrixOf({ ...b, w: b.w + over, d: b.d + over, h: Math.min(b.w, b.d) * (villa ? 0.46 : 0.36) }, top, turned))
        roofs.of.push(id)
        roofs.tints.push(pick(TILES, r2))
      } else {
        // parapet, and a small box for lift and air conditioning
        flats.items.push(matrixOf({ ...b, w: b.w + 0.03, d: b.d + 0.03, h: 0.045 }, top - 0.01))
        flats.of.push(id)
        flats.tints.push(r2 > 0.75 ? '#7d9468' : '#a9a8a4')
        if (!villa) {
          const ca = Math.cos(b.rotY)
          const sa = Math.sin(b.rotY)
          const u = (r2 - 0.5) * b.w * 0.4
          flats.items.push(matrixOf({ x: b.x + ca * u, z: b.z - sa * u, w: b.w * 0.3, d: b.d * 0.34, h: 0.13, rotY: b.rotY }, top))
          flats.of.push(id)
          flats.tints.push('#8b9096')
        }
      }
      const over = b.roof === 'pitched' ? Math.min(b.w, b.d) * (villa ? 0.46 : 0.36) : 0.13
      things.push({ x: b.x, z: b.z, ax: Math.cos(b.rotY), az: -Math.sin(b.rotY), hl: b.w / 2, hw: b.d / 2, base: g, top: top + over })
    }
    return { walls, roofs, flats, things }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.zoneGrid, doc.zones, doc.terrain, doc.size, net])
  const gable = useMemo(gableGeometry, [])
  const dips = useDips(sets.things)
  return (
    <group>
      <Boxes items={sets.walls.items} tints={sets.walls.tints} dips={dips} of={sets.walls.of} color="#ffffff" roughness={0.88} xray="ghost" glass windows />
      <Boxes items={sets.roofs.items} tints={sets.roofs.tints} dips={dips} of={sets.roofs.of} color="#ffffff" geo={gable} roughness={0.9} xray="ghost" glass />
      <Boxes items={sets.flats.items} tints={sets.flats.tints} dips={dips} of={sets.flats.of} color="#ffffff" roughness={0.9} xray="ghost" glass />
    </group>
  )
}
