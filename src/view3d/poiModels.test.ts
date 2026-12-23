import { describe, expect, it } from 'vitest'
import { POI_FOOTPRINT, POI_MODELS } from '../model/poi'
import { poiPart } from './poiModels'

describe('models of the points of interest', () => {
  for (const { id } of Object.values(POI_MODELS).flat()) {
    it(`${id} is sound, stands on the ground and keeps to its plot`, () => {
      const g = poiPart(id, '#d0433f')
      const pos = g.getAttribute('position')
      expect(Array.from(pos.array).every(Number.isFinite)).toBe(true)
      expect(Array.from(g.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
      g.computeBoundingBox()
      const b = g.boundingBox!
      expect(b.min.y).toBeLessThan(0)
      expect(b.min.y).toBeGreaterThan(-0.3)
      // houses keep 0.3 away from the footprint (Buildings3D)
      expect(Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z)).toBeLessThanOrEqual(POI_FOOTPRINT[id] + 0.3)
      expect(pos.count / 3).toBeLessThan(45000)
    })
  }
})
