import { describe, expect, it } from 'vitest'
import { Dips, inWay } from './giveWay'
import type { Sight, Thing } from './giveWay'

const house = (x: number, z: number, top = 2): Thing => ({ x, z, ax: 1, az: 0, hl: 0.5, hw: 0.4, base: 0.5, top })
// the camera stands to the side of a train on the x axis, looking at it from 4 units away
const side: Sight = { eye: { x: 0, y: 2, z: 4 }, head: { x: 1, y: 0.5, z: 0 }, tail: { x: -1, y: 0.5, z: 0 } }

describe('inWay', () => {
  it('finds what stands between the camera and the train, and nothing else', () => {
    expect(inWay(house(0, 2), side)).toBe(true)
    expect(inWay(house(0, -1.2), side)).toBe(false) // behind the train
    expect(inWay(house(4, 2), side)).toBe(false) // beside the view
    expect(inWay(house(0, 6), side)).toBe(false) // behind the camera
    expect(inWay(house(0, 2, 0.7), side)).toBe(false) // so low that you look over it
  })
  it('clears the room round the camera', () => {
    expect(inWay(house(1, 4), side)).toBe(true)
  })
  it('opens a station the train stands in, also seen from above', () => {
    const hall: Thing = { x: 0, z: 0, ax: 1, az: 0, hl: 2, hw: 0.7, base: 0.5, top: 1.1 }
    expect(inWay(hall, { ...side, eye: { x: 0, y: 9, z: 1 } })).toBe(true)
  })
  it('leaves the houses along the track alone when the camera follows the train', () => {
    const chase: Sight = { eye: { x: -5, y: 2.3, z: 0 }, head: { x: 1, y: 0.5, z: 0 }, tail: { x: -1, y: 0.5, z: 0 } }
    expect(inWay(house(-1, 0.7), chase)).toBe(false)
  })
})

describe('Dips', () => {
  it('sinks gently, stays down while in the way and comes back', () => {
    const d = new Dips([house(0, 2), house(4, 2)])
    d.step(0.1, side)
    expect(d.value[0]).toBeGreaterThan(0)
    expect(d.value[0]).toBeLessThan(0.5)
    for (let i = 0; i < 20; i++) d.step(0.1, side)
    expect(d.value[0]).toBe(1)
    expect(d.value[1]).toBe(0)
    expect(d.changed).toEqual([])
    for (let i = 0; i < 20; i++) d.step(0.1, null)
    expect(d.value[0]).toBe(0)
  })
})
