import { describe, expect, it } from 'vitest'
import { createCity } from '../model/factory'
import { appendStation } from '../model/routing'
import type { CityDoc, Line } from '../model/types'
import { netFor } from '../sim/world'
import { buildBuildings } from './Buildings3D'

function town(withLine: boolean): CityDoc {
  let d = createCity('T', 'creative', 96)
  d.zones = [{ id: 1, kind: 'city', name: 'Stadt' }]
  d.zoneGrid = new Uint16Array(96 * 96).fill(1)
  if (!withLine) return d
  d = {
    ...d,
    stations: Object.fromEntries([12, 48, 84].map((x, i) => [`s${i}`, { id: `s${i}`, name: `S${i}`, x, y: 48, type: 'standard' }])) as CityDoc['stations'],
    lines: { A: { id: 'A', name: 'S1', operator: 'sbahn', color: '#a00', stations: [] } as unknown as Line },
  }
  for (const id of ['s0', 's1', 's2']) d = appendStation(d, 'A', id)
  return d
}

describe('houses along the tracks', () => {
  it('a line takes only a narrow strip out of a town', () => {
    const all = town(false)
    const cut = town(true)
    const before = buildBuildings(all, netFor(all)).length
    const after = buildBuildings(cut, netFor(cut)).length
    expect(after).toBeLessThan(before)
    expect(after).toBeGreaterThan(before * 0.85)
  })

  it('no house stands on the rails', () => {
    const d = town(true)
    const net = netFor(d)
    const houses = buildBuildings(d, net)
    for (const ln of net.lines) {
      for (let i = 0; i < ln.n; i++) {
        for (const b of houses) {
          const dx = ln.cx[i] - b.x
          const dz = ln.cz[i] - b.z
          if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue
          const ca = Math.cos(-b.rotY)
          const sa = Math.sin(-b.rotY)
          const inside = Math.abs(dx * ca + dz * sa) < b.w / 2 && Math.abs(-dx * sa + dz * ca) < b.d / 2
          expect(inside).toBe(false)
        }
      }
    }
  })
})
