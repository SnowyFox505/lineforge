import { describe, expect, it } from 'vitest'
import { createCity } from '../model/factory'
import { layoutLines } from '../plan/layout'
import { interchangeShape } from './interchangeShape'

describe('interchange symbol', () => {
  const build = (second: [number, number][]) => {
    const d = createCity('x', 'creative', 128)
    const at = (id: string, x: number, y: number) => (d.stations[id] = { id, name: id, x, y, type: 'standard' })
    at('m', 50, 50)
    at('a', 20, 50)
    at('b', 80, 50)
    at('c', ...second[0])
    at('e', ...second[1])
    d.lines.A = { id: 'A', name: 'A', operator: 'sbahn', color: '#000', stations: ['a', 'm', 'b'] }
    d.lines.B = { id: 'B', name: 'B', operator: 'sbahn', color: '#000', stations: ['c', 'm', 'e'] }
    return interchangeShape(d, layoutLines(d, 0.82, { source: 'geo', smooth: 10 }), 'm')
  }

  it('stretches across lines that run side by side', () => {
    const shape = build([
      [20, 50],
      [80, 50],
    ])!
    expect(shape.span).toBeGreaterThan(0.5)
    expect(Math.abs(Math.sin(shape.angle))).toBeGreaterThan(0.95)
  })

  it('stays a square where the lines cross', () => {
    expect(
      build([
        [50, 20],
        [50, 80],
      ]),
    ).toBeNull()
  })
})
