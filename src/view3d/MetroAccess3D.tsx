import { useEffect, useMemo, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { groundHoles } from './landMaterial'
import { HALL_FLOOR, HALL_H, MOUTH, MOUTH_DROP } from './metroAccess'
import type { Access, Flight, Hall, Mouth } from './metroAccess'
import { signTexture } from './stationSigns'
import type { EntranceSign } from './stationSigns'
import { boxAlong3, Boxes, matrixAt } from './Tracks3D'
import { xrayMaterial } from './xray'

const KEYS = ['entry', 'band', 'inlay', 'steps', 'tiles', 'stone', 'paving', 'glass', 'roof', 'steel', 'light', 'floor', 'ramp', 'walls', 'lids', 'columns', 'machines', 'dark', 'lamps'] as const
type Parts = Record<(typeof KEYS)[number], THREE.Matrix4[]>

/** Stairs with a handrail on both sides */
function addStairs(p: Parts, f: Flight, rail: boolean) {
  const n = Math.max(3, Math.round((f.a.y - f.b.y) / 0.03))
  const len = Math.hypot(f.b.x - f.a.x, f.b.z - f.a.z)
  const yaw = Math.atan2(-(f.b.z - f.a.z), f.b.x - f.a.x)
  const h = (f.a.y - f.b.y) / n
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    ;(rail ? p.steps : p.entry).push(matrixAt(f.a.x + (f.b.x - f.a.x) * t, f.a.y - h * (i + 1) - 0.012, f.a.z + (f.b.z - f.a.z) * t, yaw, len / n, 0.024 + h * 0.4, f.w))
  }
  if (!rail) return
  const nx = (-(f.b.z - f.a.z) / len) * (f.w / 2 + 0.004)
  const nz = ((f.b.x - f.a.x) / len) * (f.w / 2 + 0.004)
  for (const s of [-1, 1]) {
    p.steel.push(boxAlong3(f.a.x + nx * s, f.a.y, f.a.z + nz * s, f.b.x + nx * s, f.b.y, f.b.z + nz * s, 0.008, 0.035, -0.03))
    p.steel.push(boxAlong3(f.a.x + nx * s, f.a.y, f.a.z + nz * s, f.b.x + nx * s, f.b.y, f.b.z + nz * s, 0.007, 0.007, 0.055))
  }
}

/** A passage: sloping floor with an escalator, walls and a ceiling (gone when the ground is open) */
function addPassage(p: Parts, f: Flight) {
  const { a, b } = f
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  const flat = Math.hypot(b.x - a.x, b.z - a.z) || 1
  p.floor.push(boxAlong3(a.x, a.y, a.z, b.x, b.y, b.z, f.w + 0.03, 0.02, -0.024, 0.03))
  p.lids.push(boxAlong3(a.x, a.y, a.z, b.x, b.y, b.z, f.w + 0.03, 0.02, 0.21, 0.02))
  const nx = -(b.z - a.z) / flat
  const nz = (b.x - a.x) / flat
  for (const s of [-1, 1]) {
    const o = s * (f.w / 2 + 0.01)
    p.walls.push(boxAlong3(a.x + nx * o, a.y, a.z + nz * o, b.x + nx * o, b.y, b.z + nz * o, 0.014, 0.22, -0.01))
  }
  p.steel.push(boxAlong3(a.x, a.y, a.z, b.x, b.y, b.z, 0.01, 0.045, 0))
  const n = Math.min(40, Math.round(len / 0.07))
  const yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    p.ramp.push(matrixAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + 0.004, a.z + (b.z - a.z) * t, yaw, 0.034, 0.014, f.w * 0.92))
  }
}

/** The opening in the ground: tiled shaft, kerb, glass railing, and on the street a glass roof and the pole for the sign */
function addMouth(p: Parts, m: Mouth, signs: THREE.Matrix4[]) {
  const yaw = Math.atan2(-m.dz, m.dx)
  const { hl } = MOUTH
  const hw = m.hw
  const at = (list: THREE.Matrix4[], u: number, y: number, v: number, l: number, h: number, w: number, pitch = 0) => list.push(matrixAt(m.x + m.dx * u - m.dz * v, m.y + y, m.z + m.dz * u + m.dx * v, yaw, l, h, w, pitch))
  const deep = MOUTH_DROP + 0.05
  for (const s of [-1, 1]) at(p.tiles, 0, -deep / 2, s * (hw + 0.004), 2 * hl, deep, 0.012)
  // a blue band and a handrail along the tiles
  const slope = Math.atan2(MOUTH_DROP, 2 * hl)
  const long = Math.hypot(MOUTH_DROP, 2 * hl)
  for (const s of [-1, 1]) {
    at(p.band, 0, -0.045, s * (hw - 0.003), 2 * hl, 0.022, 0.004)
    at(p.steel, 0, -MOUTH_DROP / 2 + 0.07, s * (hw - 0.01), long * 0.96, 0.009, 0.009, -slope)
  }
  at(p.tiles, -hl, -0.03, 0, 0.012, 0.06, 2 * hw)
  // the head of the passage
  at(p.tiles, hl + 0.004, -(MOUTH_DROP - 0.21) / 2, 0, 0.012, MOUTH_DROP - 0.21, 2 * hw + 0.02)
  if (m.kind === 'platform') {
    for (const s of [-1, 1]) {
      // no glass here: it would show through the glass roof of the station
      at(p.steel, 0, 0.034, s * hw, 2 * hl, 0.005, 0.005)
      for (const u of [-hl, 0, hl]) at(p.steel, u, 0.032, s * hw, 0.007, 0.064, 0.007)
      at(p.steel, 0, 0.064, s * hw, 2 * hl, 0.007, 0.007)
    }
    at(p.steel, hl, 0.034, 0, 0.005, 0.005, 2 * hw)
    at(p.steel, hl, 0.064, 0, 0.007, 0.007, 2 * hw)
    return
  }
  const k = 0.034
  for (const s of [-1, 1]) {
    at(p.stone, 0.01, 0.014, s * (hw + k / 2), 2 * hl + 0.06, 0.034, k)
    at(p.glass, 0.01, 0.075, s * (hw + k / 2), 2 * hl + 0.03, 0.09, 0.005)
    at(p.steel, 0.01, 0.124, s * (hw + k / 2), 2 * hl + 0.05, 0.01, 0.012)
    for (const u of [-hl + 0.02, hl + 0.01]) at(p.steel, u, 0.15, s * (hw + k / 2), 0.012, 0.3, 0.012)
    at(p.steel, 0, 0.305, s * (hw + k / 2), 2 * hl + 0.12, 0.012, 0.012)
  }
  at(p.stone, hl + k / 2, 0.014, 0, k, 0.034, 2 * hw + 2 * k)
  at(p.glass, hl + k / 2, 0.075, 0, 0.005, 0.09, 2 * hw + k)
  at(p.steel, hl + k / 2, 0.124, 0, 0.012, 0.01, 2 * hw + k)
  at(p.roof, 0, 0.316, 0, 2 * hl + 0.14, 0.008, 2 * hw + 0.12)
  at(p.light, 0.02, 0.3, 0, 2 * hl - 0.06, 0.006, 0.02)
  // paving where there is no pavement
  if (m.kind === 'plaza') {
    const w = 0.2
    for (const s of [-1, 1]) {
      at(p.paving, 0, 0.004, s * (hw + k + w / 2), 2 * (hl + w), 0.012, w)
      at(p.paving, s * (hl + (s > 0 ? k : 0) + w / 2), 0.004, 0, w, 0.012, 2 * (hw + k))
    }
  }
  at(p.steel, -hl - 0.03, 0.21, hw + 0.03, 0.013, 0.42, 0.013)
  at(signs, -hl - 0.03, 0.46, hw + 0.03, 0.1, 0.1, 0.1)
}

/** A concourse: floor, columns, ticket machines, lamps, and walls that are open where stairs and passages come in */
function addHall(p: Parts, h: Hall, flights: Flight[]) {
  const yaw = Math.atan2(-h.az, h.ax)
  const at = (list: THREE.Matrix4[], u: number, y: number, v: number, l: number, hh: number, w: number) => list.push(matrixAt(h.x + h.ax * u - h.az * v, HALL_FLOOR + y, h.z + h.az * u + h.ax * v, yaw, l, hh, w))
  at(p.floor, 0, -0.014, 0, 2 * h.hl, 0.026, 2 * h.hw)
  // guiding strips in the floor
  for (const s of [-1, 1]) at(p.inlay, 0, 0.001, s * h.hw * 0.45, 2 * h.hl - 0.1, 0.004, 0.02)
  for (const u of [-1, 0, 1]) at(p.inlay, u * h.hl * 0.6, 0.001, 0, 0.02, 0.004, 2 * h.hw - 0.1)
  at(p.lids, 0, HALL_H + 0.012, 0, 2 * h.hl + 0.03, 0.024, 2 * h.hw + 0.03)
  for (const s of [-1, 1]) {
    at(p.columns, 0, HALL_H / 2, s * h.hw * 0.45, 0.035, HALL_H, 0.035)
    at(p.lamps, 0, HALL_H - 0.006, s * h.hw * 0.7, 1.5 * h.hl, 0.01, 0.025)
    at(p.machines, 0.1 * s, 0.05, s * (h.hw - 0.035), 0.05, 0.1, 0.035)
  }
  // doors: where the end of a flight lies on this side
  const doors = flights.flatMap((f) => [f.a, f.b].filter((e) => Math.abs(e.y - HALL_FLOOR) < 1e-6).map((e) => ({ u: (e.x - h.x) * h.ax + (e.z - h.z) * h.az, v: -(e.x - h.x) * h.az + (e.z - h.z) * h.ax, w: f.w / 2 + 0.02 })))
  for (const s of [-1, 1]) {
    for (const along of [true, false]) {
      const half = along ? h.hl : h.hw
      const gaps = doors
        .filter((d) => (along ? Math.abs(d.v - s * h.hw) < 0.1 && Math.abs(d.u) < h.hl : Math.abs(d.u - s * h.hl) < 0.1 && Math.abs(d.v) < h.hw))
        .map((d) => [(along ? d.u : d.v) - d.w, (along ? d.u : d.v) + d.w])
        .sort((a, b) => a[0] - b[0])
      let from = -half
      for (const [a, b] of [...gaps, [half, half]]) {
        if (a - from > 0.02) at(p.walls, along ? (from + a) / 2 : s * h.hl, HALL_H / 2, along ? s * h.hw : (from + a) / 2, along ? a - from : 0.016, HALL_H, along ? 0.016 : a - from)
        from = Math.max(from, b)
      }
    }
  }
}

/** Everything of the ways down as boxes (world units) */
function build(access: Access[], signOf: (lineIds: string[]) => EntranceSign) {
  const p = Object.fromEntries(KEYS.map((k) => [k, []])) as unknown as Parts
  const signs: Record<EntranceSign, THREE.Matrix4[]> = { U: [], S: [], Bf: [], H: [] }
  for (const a of access) {
    const list = signs[a.lineIds.length ? signOf(a.lineIds) : 'U']
    for (const m of a.mouths) addMouth(p, m, list)
    for (const h of a.halls) addHall(p, h, a.flights)
    for (const f of a.flights) {
      if (f.closed) addPassage(p, f)
      else addStairs(p, f, f.a.y < HALL_FLOOR + 0.01)
      // stairs that go down through a platform: the opening in it
      if (!f.closed && f.a.y < HALL_FLOOR - 0.1) {
        const l = Math.hypot(f.b.x - f.a.x, f.b.z - f.a.z)
        const o = 0.07
        p.dark.push(matrixAt(f.a.x + ((f.b.x - f.a.x) / l) * o, f.a.y + 0.002, f.a.z + ((f.b.z - f.a.z) / l) * o, Math.atan2(-(f.b.z - f.a.z), f.b.x - f.a.x), 2 * o, 0.004, f.w))
      }
    }
  }
  return { p, signs }
}

function Signs({ sign, items }: { sign: EntranceSign; items: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    items.forEach((m, i) => ref.current?.setMatrixAt(i, m))
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
  }, [items])
  if (!items.length) return null
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial map={signTexture(sign)} emissive="#ffffff" emissiveMap={signTexture(sign)} emissiveIntensity={0.4} {...xrayMaterial('solid')} />
    </instancedMesh>
  )
}

/** Stairs, passages and concourses of all stations with platforms under the ground (planned in metroAccess.ts). */
export default function MetroAccess3D({ access, signOf, cutaway = false }: { /** without ceilings and with glass walls (station editor) */ cutaway?: boolean; access: Access[]; signOf: (lineIds: string[]) => EntranceSign }) {
  const { p, signs } = useMemo(() => build(access, signOf), [access]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <Boxes items={p.steps} color="#c3c8d0" roughness={0.85} xray="solid" />
      {/* gone where the ground is opened: they stand in it */}
      <Boxes items={p.entry} color="#c3c8d0" roughness={0.85} emissive={0.05} xray="ground" />
      <Boxes items={p.tiles} color="#e9e4d4" roughness={0.5} emissive={0.07} xray="ground" />
      <Boxes items={p.band} color="#2f6fb8" roughness={0.5} emissive={0.12} xray="ground" />
      <Boxes items={p.stone} color="#a9afb8" roughness={0.9} xray="solid" />
      <Boxes items={p.paving} color="#c4c0b5" roughness={0.95} xray="solid" />
      <Boxes items={p.floor} color="#a89c84" roughness={0.7} emissive={0.05} xray="solid" />
      <Boxes items={p.inlay} color="#5d6673" roughness={0.7} xray="solid" />
      <Boxes items={p.ramp} color="#6d747e" roughness={0.5} metalness={0.4} xray="solid" />
      <Boxes items={p.steel} color="#8f99a6" roughness={0.45} metalness={0.25} xray="solid" />
      <Boxes items={p.columns} color="#2f6fb8" roughness={0.6} xray="wall" />
      <Boxes items={p.machines} color="#c8412f" roughness={0.6} emissive={0.15} xray="solid" />
      <Boxes items={p.dark} color="#14171c" roughness={1} xray="solid" />
      <Boxes items={p.walls} color="#b9c0ca" roughness={0.85} xray="wall" opacity={cutaway ? 0.35 : undefined} />
      {!cutaway && <Boxes items={p.lids} color="#7d8591" roughness={0.9} xray="lid" />}
      {!cutaway && <Boxes items={p.lamps} color="#fff2cf" roughness={0.5} emissive={0.9} xray="lid" />}
      <Boxes items={p.light} color="#fff2cf" roughness={0.5} emissive={0.7} xray="solid" />
      <Boxes items={p.roof} color="#9fd0ea" roughness={0.1} metalness={0.2} opacity={0.5} xray="solid" />
      <Boxes items={p.glass} color="#9fd0ea" roughness={0.1} metalness={0.2} opacity={0.4} xray="solid" />
      {(Object.keys(signs) as EntranceSign[]).map((s) => (
        <Signs key={s} sign={s} items={signs[s]} />
      ))}
    </group>
  )
}

/** Opens the ground over the stairs: a small picture says which openings lie in a cell, a second one holds the openings. */
export function useGroundHoles(access: Access[], size: number) {
  const tex = useMemo(() => {
    const mouths = access.flatMap((a) => a.mouths)
    const cells = new Uint8Array(size * size * 4)
    const list = new Float32Array(Math.max(1, mouths.length) * 2 * 4)
    mouths.forEach((m, i) => {
      list.set([m.x, m.z, m.dx, m.dz, MOUTH.hl, m.hw, 0, 0], i * 8)
      const seen = new Set<number>()
      for (const u of [-1, 0, 1]) for (const v of [-1, 1]) {
        const x = Math.floor(m.x + m.dx * u * MOUTH.hl - m.dz * v * m.hw + size / 2)
        const z = Math.floor(m.z + m.dz * u * MOUTH.hl + m.dx * v * m.hw + size / 2)
        if (x >= 0 && z >= 0 && x < size && z < size) seen.add((z * size + x) * 4)
      }
      // two openings fit into a cell
      for (const c of seen) for (const o of [c, c + 2]) if (!cells[o] && !cells[o + 1]) {
        cells[o] = (i + 1) & 255
        cells[o + 1] = (i + 1) >> 8
        break
      }
    })
    const a = new THREE.DataTexture(cells, size, size)
    const b = new THREE.DataTexture(list, 2, Math.max(1, mouths.length), THREE.RGBAFormat, THREE.FloatType)
    a.needsUpdate = b.needsUpdate = true
    return [a, b]
  }, [access, size])
  useLayoutEffect(() => {
    groundHoles.cells.value = tex[0]
    groundHoles.list.value = tex[1]
    groundHoles.size.value = size
  }, [tex, size])
  useEffect(() => () => tex.forEach((t) => t.dispose()), [tex])
}
