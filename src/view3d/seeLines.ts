import { RAIL_Y, TRAM_ROAD_TOP } from './heights'
import { TRAM_DIP } from './network3d'
import type { LineNet } from './network3d'

/** The glowing line ribbons of the underground view (no three.js, tested). */

/** Lines on the same rails lie side by side: which lane every sample of every line gets, in lane widths from the middle */
export function ribbonLanes(lines: Pick<LineNet, 'n' | 'cx' | 'cz' | 'cy'>[]): Float32Array[] {
  const CELL = 0.6
  const at = new Map<string, number[]>()
  const key = (ln: (typeof lines)[number], i: number, dx = 0, dz = 0) => `${Math.floor(ln.cx[i] / CELL) + dx},${Math.floor(ln.cz[i] / CELL) + dz},${Math.round(ln.cy[i])}`
  lines.forEach((ln, l) => {
    for (let i = 0; i < ln.n; i++) {
      const k = key(ln, i)
      const list = at.get(k)
      if (!list) at.set(k, [l])
      else if (!list.includes(l)) list.push(l)
    }
  })
  return lines.map((ln, l) => {
    const raw = new Float32Array(ln.n)
    for (let i = 0; i < ln.n; i++) {
      const here = new Set<number>()
      for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) for (const o of at.get(key(ln, i, dx, dz)) ?? []) here.add(o)
      const order = [...here].sort((a, b) => a - b)
      raw[i] = order.indexOf(l) - (order.length - 1) / 2
    }
    // change lanes gently
    const out = new Float32Array(ln.n)
    const R = 8
    for (let i = 0; i < ln.n; i++) {
      let sum = 0
      let cnt = 0
      for (let j = Math.max(0, i - R); j <= Math.min(ln.n - 1, i + R); j++, cnt++) sum += raw[j]
      out[i] = sum / cnt
    }
    return out
  })
}

/** Flat band along a line: two vertices per sample; the shader pushes them apart (attribute `side`: normal x, normal z, ±1, lane). */
export function ribbonArrays(ln: LineNet, lanes: Float32Array): { position: Float32Array; side: Float32Array; run: Float32Array; index: number[] } {
  const position = new Float32Array(ln.n * 6)
  const side = new Float32Array(ln.n * 8)
  const run = new Float32Array(ln.n * 2)
  const index: number[] = []
  // just above the rails: a tram's lie in its street
  const top = ln.line.operator === 'tram' ? TRAM_DIP + TRAM_ROAD_TOP + 0.02 : RAIL_Y + 0.022
  for (let i = 0; i < ln.n; i++) {
    for (const s of [0, 1]) {
      const v = i * 2 + s
      position.set([ln.cx[i], ln.cy[i] + top, ln.cz[i]], v * 3)
      // the lane is counted across a fixed side, so lines that run in opposite directions do not swap
      const flip = ln.tx[i] < 0 || (ln.tx[i] === 0 && ln.tz[i] < 0) ? -1 : 1
      side.set([-ln.tz[i], ln.tx[i], s ? 1 : -1, lanes[i] * flip], v * 4)
      run[v] = ln.cum[i]
    }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
  }
  return { position, side, run, index }
}
