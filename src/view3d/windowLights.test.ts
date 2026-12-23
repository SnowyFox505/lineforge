import { describe, expect, it } from 'vitest'
import { LIGHTS_SIZE, TILE, windowLightsAt } from './windowLights'

const N = LIGHTS_SIZE * LIGHTS_SIZE
/** which flats are lit at an hour (of day 1, later hours run on) */
const lit = (h: number) => {
  const p = windowLightsAt(h * 60)
  return Array.from({ length: N }, (_, i) => p[i * 4] > 40)
}
const share = (h: number) => lit(h).filter(Boolean).length / N

describe('window lights', () => {
  it('come on bit by bit in the evening, never all of them, and most are out at night', () => {
    expect(share(13)).toBe(0)
    const evening = [17, 17.5, 18, 18.5, 19, 19.5].map(share)
    for (let i = 1; i < evening.length; i++) expect(evening[i]).toBeGreaterThan(evening[i - 1])
    // no moment at which they all jump on
    for (let i = 1; i < evening.length; i++) expect(evening[i] - evening[i - 1]).toBeLessThan(0.15)
    expect(share(20)).toBeGreaterThan(0.2)
    expect(share(20)).toBeLessThan(0.6)
    expect(share(27)).toBeGreaterThan(0.01)
    expect(share(27)).toBeLessThan(0.08)
    expect(share(30.5)).toBeGreaterThan(share(27))
  })

  it('are other windows an hour later and the next night', () => {
    const a = lit(19)
    for (const h of [20.5, 43]) {
      const b = lit(h)
      const same = a.filter((v, i) => v && b[i]).length / a.filter(Boolean).length
      expect(same).toBeLessThan(0.75)
    }
  })

  it('fade in and out instead of jumping', () => {
    const before = windowLightsAt(19 * 60).slice()
    const after = windowLightsAt(19 * 60 + 0.1)
    let jump = 0
    for (let i = 0; i < N; i++) jump = Math.max(jump, Math.abs(after[i * 4] - before[i * 4]))
    expect(jump).toBeLessThan(60)
  })

  it('differ from house to house', () => {
    const p = lit(20)
    const tiles = new Map<number, number>()
    p.forEach((v, i) => {
      const t = Math.floor(i / LIGHTS_SIZE / TILE) * 100 + Math.floor((i % LIGHTS_SIZE) / TILE)
      tiles.set(t, (tiles.get(t) ?? 0) + (v ? 1 : 0) / (TILE * TILE))
    })
    expect(Math.max(...tiles.values()) - Math.min(...tiles.values())).toBeGreaterThan(0.2)
  })
})
