import { describe, expect, it } from 'vitest'
import { createCity } from '../model/factory'
import { UG_COVER } from '../model/profiles'
import { appendStation } from '../model/routing'
import type { CityDoc, OperatorId } from '../model/types'
import { LAND_Y, RAIL_Y } from './heights'
import { buildNetwork3D, type LineNet } from './network3d'
import { buildCover, WALL_OFF } from './trenchCover'

/** Repeatable random numbers */
const rng = (s: number) => () => ((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s = (s + Math.imul(s ^ (s >>> 7), 61 | s)) ^ s), ((s ^ (s >>> 14)) >>> 0) / 4294967296)

/** A made-up city: twelve stations at different heights, six lines criss-cross */
function city(seed: number): CityDoc {
  const r = rng(seed * 7919 + 13)
  let d = createCity('T', 'creative', 96)
  const ids = Array.from({ length: 12 }, (_, i) => `s${i}`)
  for (const id of ids) {
    const at = { x: 8 + Math.floor(r() * 80), y: 8 + Math.floor(r() * 80) }
    const u = r()
    const height = u < 0.25 ? { underground: true } : u < 0.35 ? { height: 'lowered' } : u < 0.45 ? { height: 'elevated' } : {}
    d = { ...d, stations: { ...d.stations, [id]: { id, name: id, ...at, type: 'standard', ...height } } } as CityDoc
  }
  const ops: OperatorId[] = ['sbahn', 'regional', 'ubahn', 'ubahn', 'fernverkehr', 'sbahn']
  ops.forEach((operator, k) => {
    const id = `L${k}`
    d = { ...d, lines: { ...d.lines, [id]: { id, name: id, operator, color: '#fff', stations: [], via: [], segs: [] } } }
    for (const s of [...ids].sort(() => r() - 0.5).slice(0, 4)) d = appendStation(d, id, s)
  })
  return d
}

const nets = Array.from({ length: 12 }, (_, i) => buildNetwork3D(city(i + 1)))

/** The ground as it is drawn: a mesh with two points per cell */
const meshOf = (carve: (x: number, z: number, h: number) => number) => (x: number, z: number) => {
  const g = (i: number, j: number) => carve(i / 2, j / 2, LAND_Y)
  const [i, j] = [Math.floor(x * 2), Math.floor(z * 2)]
  const [u, v] = [x * 2 - i, z * 2 - j]
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
}

describe('tracks and the ground', () => {
  it('never lets the grass cover the rails outside of tunnels', () => {
    let buried = 0
    for (const net of nets) {
      const h = meshOf(net.carve)
      for (const ln of net.lines) {
        for (let j = 2; j < ln.n - 2; j++) {
          // right at the mouth of a tunnel the ground closes over the track
          if ([-2, -1, 0, 1, 2].some((k) => ln.cy[j + k] <= UG_COVER)) continue
          if (h(ln.fx[j], ln.fz[j]) > RAIL_Y + ln.cy[j] + 0.02 || h(ln.bx[j], ln.bz[j]) > RAIL_Y + ln.cy[j] + 0.02) buried++
        }
      }
    }
    expect(buried).toBe(0)
  })

  it('brings the ground up to the retaining walls and leaves the track open', () => {
    let quads = 0
    let blocked = 0
    for (const net of nets) {
      const cover = buildCover(net, () => LAND_Y)
      quads += cover.length / 18
      for (let q = 0; q < cover.length; q += 18) {
        const [x, z] = [(cover[q] + cover[q + 6]) / 2, (cover[q + 2] + cover[q + 8]) / 2]
        for (const ln of net.lines) {
          for (let j = 0; j < ln.n - 1; j++) {
            if (Math.min(ln.cy[j], ln.cy[j + 1]) <= UG_COVER || ln.cy[j] > -0.1) continue
            if (Math.hypot(ln.cx[j] - x, ln.cz[j] - z) < WALL_OFF * 0.6) blocked++
          }
        }
      }
    }
    expect(blocked).toBe(0)
    expect(quads).toBeGreaterThan(100)
  })

  it('leads crossing lines over each other, and tunnels stay below ground', () => {
    const bad: string[] = []
    const near = (l: LineNet, d: number) => [...l.stops, ...l.through].some((s) => Math.abs(d - s.d) < s.half + s.taper + 3)
    nets.forEach((net, n) =>
      net.lines.forEach((a, ai) =>
        net.lines.slice(ai + 1).forEach((b) => {
          for (let j = 0; j < a.n; j++) {
            for (let k = 0; k < b.n; k++) {
              if (Math.hypot(a.cx[j] - b.cx[k], a.cz[j] - b.cz[k]) > 0.2 || near(a, a.cum[j]) || near(b, b.cum[k])) continue
              if (Math.abs(a.tx[j] * b.tx[k] + a.tz[j] * b.tz[k]) < 0.7 && Math.abs(a.cy[j] - b.cy[k]) < 0.5) bad.push(`${n + 1} ${a.line.id}x${b.line.id} ${a.cy[j].toFixed(2)} ${b.cy[k].toFixed(2)}`)
            }
          }
        }),
      ),
    )
    expect(bad).toEqual([])
  })
})
