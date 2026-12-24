import { describe, expect, it } from 'vitest'
import { createCity } from '../model/factory'
import { appendStation } from '../model/routing'
import { streetGraphOf } from '../model/streetNet'
import type { CityDoc, OperatorId } from '../model/types'
import { freeLots } from './Buildings3D'
import { LAND_Y } from './heights'
import { groupToWorld, HALL_FLOOR, metroAccess, MOUTH, worldToGroup } from './metroAccess'
import { buildNetwork3D } from './network3d'

function town(lines: [string, OperatorId, string[]][]): CityDoc {
  let d = createCity('T', 'creative', 96)
  d = { ...d, zones: [{ id: 1, kind: 'city', name: 'Stadt' }], zoneGrid: new Uint8Array(96 * 96).fill(1) } as unknown as CityDoc
  for (const [id, x, y] of [['a', 15, 48], ['m', 48, 48], ['b', 80, 48], ['c', 48, 15], ['e', 48, 80]] as [string, number, number][]) d = { ...d, stations: { ...d.stations, [id]: { id, name: id, x, y, type: 'standard' } } }
  for (const [id, operator] of lines) d = { ...d, lines: { ...d.lines, [id]: { id, name: id, operator, color: '#fff', stations: [], via: [], segs: [] } } }
  for (const [id, , sts] of lines) for (const s of sts) d = appendStation(d, id, s)
  return d
}

describe('ways down to the metro', () => {
  const d = town([['U', 'ubahn', ['a', 'm', 'b']], ['V', 'ubahn', ['c', 'm', 'e']], ['S', 'sbahn', ['a', 'm', 'b']]])
  const net = buildNetwork3D(d)
  const all = metroAccess(d, net)
  const m = all.find((a) => a.stationId === 'm')!

  it('gives every underground station stairs on the pavement, beside the roadway and clear of each other', () => {
    expect(all.map((a) => a.stationId).sort()).toEqual(['a', 'b', 'c', 'e', 'm'])
    const g = streetGraphOf(d)!
    const mouths = all.flatMap((a) => a.mouths.filter((x) => x.kind !== 'platform'))
    for (const a of all) expect(a.mouths.filter((x) => x.kind === 'street').length).toBeGreaterThanOrEqual(2)
    for (const [i, p] of mouths.entries()) {
      for (const q of mouths.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.8)
      let near = Infinity
      for (let e = 0; e < g.ea.length; e++) {
        const [ax, az, bx, bz] = [g.nx[g.ea[e]] - 48, g.ny[g.ea[e]] - 48, g.nx[g.eb[e]] - 48, g.ny[g.eb[e]] - 48]
        const t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
        near = Math.min(near, Math.hypot(ax + (bx - ax) * t - p.x, az + (bz - az) * t - p.z))
      }
      // 0.135 = half the narrowest roadway
      expect(near).toBeGreaterThan(0.135 + MOUTH.hw)
    }
  })

  it('leads all the way: from every opening to a concourse, from there to every platform, and between crossing lines', () => {
    const ends = (y: number) => m.flights.filter((f) => Math.abs(f.b.y - y) < 0.05)
    const deep = net.stations.m.groups.filter((g) => g.lift < -1).sort((a, b) => b.lift - a.lift)
    expect(deep.length).toBe(2)
    // every opening has its own passage that starts where its stairs end
    const passages = m.flights.filter((f) => f.closed)
    expect(passages.length).toBe(m.mouths.length)
    for (const p of passages) {
      expect(p.b.y).toBe(HALL_FLOOR)
      expect(m.flights.some((f) => !f.closed && Math.hypot(f.b.x - p.a.x, f.b.y - p.a.y, f.b.z - p.a.z) < 1e-6)).toBe(true)
      expect(m.halls.some((h) => Math.hypot(h.x - p.b.x, h.z - p.b.z) < Math.hypot(h.hl, h.hw) + 1e-6)).toBe(true)
    }
    for (const g of deep) expect(ends(LAND_Y + g.lift + 0.034).length).toBeGreaterThanOrEqual(g.layout.platforms.length)
    // and the platforms of the station above have stairs of their own
    expect(m.mouths.filter((x) => x.kind === 'platform').length).toBeGreaterThan(0)
  })

  it('keeps houses off the stairs', () => {
    const free = freeLots(d, net)
    for (const x of m.mouths) expect(free(x.x, x.z, 0.3, 0.3, 0)).toBe(false)
  })

  it('turns platform coordinates of a bent station into world ones and back', () => {
    for (const curv of [0, 0.2, -0.35]) {
      const g = { ox: 3, oz: -2, ax: 0.6, az: 0.8, curv }
      const w = groupToWorld(g, 1.1, -0.3)
      const l = worldToGroup(g, w.x, w.z)
      expect(l.u).toBeCloseTo(1.1, 6)
      expect(l.v).toBeCloseTo(-0.3, 6)
    }
  })
})
