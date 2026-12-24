import { describe, expect, it } from 'vitest'
import { FLEET, fitDistance, vehicleTitle } from './showroom'

describe('showroom', () => {
  it('has a title of its own for every named model', () => {
    for (const v of FLEET.filter((s) => s.model)) expect(vehicleTitle(v).name, v.model).not.toBe(v.label && /^(MUC|BLN|NUE)/.test(v.label) ? v.label : 'Klassik')
    expect(new Set(FLEET.map((v) => vehicleTitle(v).name)).size).toBe(FLEET.length)
  })

  it('moves the camera back until the box fits', () => {
    const box = { x0: -3, x1: 3, y0: 0, y1: 1, hw: 0.2 }
    const side = Math.PI / 2
    // seen from the side: half length 3 at 90 % of the half width, measured at the near wall
    const d = fitDistance(box, side, 0, 40, 2, 0.9, 0.9)
    expect(d).toBeCloseTo(0.2 + 3 / (0.9 * 2 * Math.tan(Math.PI / 9)), 5)
    // a narrow screen needs more distance, a view along the track less than one from the side
    expect(fitDistance(box, side, 0, 40, 0.5, 0.9, 0.9)).toBeGreaterThan(d)
    expect(fitDistance(box, 0.3, 0.2, 40, 0.5, 0.9, 0.9)).toBeLessThan(fitDistance(box, side, 0.2, 40, 0.5, 0.9, 0.9))
  })
})
