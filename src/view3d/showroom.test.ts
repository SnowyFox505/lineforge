import { describe, expect, it } from 'vitest'
import { FLEET, fitDistance, LETTERS_CLEAR, lettersBack, lettersTurn, vehicleTitle } from './showroom'

describe('showroom', () => {
  it('has a title of its own for every named model', () => {
    for (const v of FLEET.filter((s) => s.model)) expect(vehicleTitle(v).name, v.model).not.toBe(v.label && /^(MUC|BLN|NUE)/.test(v.label) ? v.label : 'Klassik')
    expect(new Set(FLEET.map((v) => vehicleTitle(v).name)).size).toBe(FLEET.length)
  })

  it('keeps the letters out of the track from every side', () => {
    for (let az = 0; az < Math.PI * 2; az += 0.05)
      for (const dist of [1.5, 4, 12])
        for (const k of [0.05, 0.2, 0.45]) {
          const [fx, fz] = [-Math.cos(az), -Math.sin(az)]
          const back = lettersBack(fx, fz, dist, 4, k)
          const half = k * (dist + back)
          const { nx, nz, side } = lettersTurn(fx, fz, back, half)
          expect(Math.hypot(nx, nz)).toBeCloseTo(1)
          // both ends on the far side of the track; the letters run at right angles to where they face
          for (const end of [-half, half]) expect(side + end * nx, `az ${az} dist ${dist} k ${k}`).toBeGreaterThan(LETTERS_CLEAR - 1e-6)
        }
    // nothing changes where nothing is in the way
    expect(lettersBack(0, -1, 4, 4, 0.3)).toBe(4)
    expect(lettersTurn(-0.3, -Math.sqrt(0.91), 6, 2).nx).toBeCloseTo(0.3)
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
