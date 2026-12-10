import type { CityDoc, Zone } from './types'

export const POPULATION_MAX = 2_000_000

/** people per cell: a district is built much denser than a suburb */
const DENSITY = { city: 25, suburb: 8 }

/** A guess from the painted area, rounded to hundreds; 0 for areas where nobody lives. */
export function estimatedPopulation(doc: CityDoc, zone: Zone): number {
  if (zone.kind !== 'city' && zone.kind !== 'suburb') return 0
  let cells = 0
  for (const id of doc.zoneGrid ?? []) if (id === zone.id) cells++
  return Math.round((cells * DENSITY[zone.kind]) / 100) * 100
}

export const populationOf = (doc: CityDoc, zone: Zone): number => zone.population ?? estimatedPopulation(doc, zone)

/** The step of the plus and minus buttons grows with the number. */
export const populationStep = (n: number): number => (n < 2_000 ? 100 : n < 20_000 ? 1_000 : n < 200_000 ? 5_000 : 25_000)
