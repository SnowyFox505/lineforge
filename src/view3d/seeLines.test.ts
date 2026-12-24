import { describe, expect, it } from 'vitest'
import { ribbonLanes } from './seeLines'

const line = (z: number, y = 0) => ({ n: 60, cx: Array.from({ length: 60 }, (_, i) => i * 0.4), cz: Array(60).fill(z), cy: Array(60).fill(y) })

describe('ribbonLanes', () => {
  it('puts lines on the same rails side by side and leaves the others in the middle', () => {
    const [a, b, far, deep] = ribbonLanes([line(0), line(0), line(9), line(0, -2)])
    expect(a[30]).toBeCloseTo(-0.5)
    expect(b[30]).toBeCloseTo(0.5)
    expect(far[30]).toBe(0)
    expect(deep[30]).toBe(0)
  })
})
