import { describe, expect, it } from 'vitest'
import { ENTER_TIME, headSpeed, holeAt, OPEN_TIME, TOP_SPEED } from './motion'

const button = { x: 280, y: 60, w: 96, h: 42 }
const icon = { x: 300, y: 81 }

describe('holeAt', () => {
  it('opens inside the button before the dive', () => {
    for (let t = 0; t < OPEN_TIME * 0.8; t += 0.02) {
      const h = holeAt(t, button, icon, 390, 844)
      expect(h.x).toBeGreaterThanOrEqual(button.x - 0.01)
      expect(h.x + h.w).toBeLessThanOrEqual(button.x + button.w + 0.01)
    }
  })
  it('covers every corner of phone and desktop at the end', () => {
    for (const [W, H] of [[390, 844], [844, 390], [1920, 1080]]) {
      const h = holeAt(ENTER_TIME, button, icon, W, H)
      // the straight middle part reaches the centre, the round end reaches the corner
      expect(h.r).toBeGreaterThan(Math.hypot(W, H) / 2)
      expect(h.x + h.w / 2).toBeCloseTo(W / 2)
      expect(h.y + h.h / 2).toBeCloseTo(H / 2)
    }
  })
  it('never shrinks once the dive is under way', () => {
    let last = 0
    for (let t = OPEN_TIME + 0.2; t <= ENTER_TIME; t += 0.016) {
      const { zoom } = holeAt(t, button, icon, 1100, 750)
      expect(zoom).toBeGreaterThanOrEqual(last)
      last = zoom
    }
  })
})

describe('headSpeed', () => {
  const run = (dt: number) => {
    let s = 0
    let v = 0
    let t = 0
    for (; t < 20 && s < 29.99; t += dt) {
      v = headSpeed(v, 30 - s, dt)
      expect(v).toBeLessThanOrEqual(TOP_SPEED)
      s = Math.min(30, s + v * dt)
    }
    return { s, t }
  }
  it('stops at the limit and gets there, at any frame rate', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20]) {
      const { s, t } = run(dt)
      expect(s).toBeGreaterThan(29.9)
      expect(t).toBeLessThan(6)
    }
  })
})
