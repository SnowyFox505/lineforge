import { describe, expect, it } from 'vitest'
import { createCity } from './factory'
import { estimatedPopulation, populationOf } from './population'

describe('population', () => {
  const doc = createCity('x', 'creative', 64)
  const zone = { id: 1, kind: 'city' as const, name: 'Mitte' }
  doc.zones = [zone]
  doc.zoneGrid = new Uint16Array(64 * 64).fill(1, 0, 100)

  it('is estimated from the area until the player sets it', () => {
    expect(estimatedPopulation(doc, zone)).toBe(2500)
    expect(populationOf(doc, zone)).toBe(2500)
    expect(populationOf(doc, { ...zone, population: 12000 })).toBe(12000)
  })

  it('is nothing where nobody lives', () => {
    expect(estimatedPopulation(doc, { id: 1, kind: 'airport', name: 'F' })).toBe(0)
  })
})
