import { stopsAt } from '../model/stops'
import type { CityDoc, Pt } from '../model/types'

/**
 * How the symbol of an interchange lies over its lines: when they all run the same way through the station it stretches
 * across them (`angle` = direction of the stretch, `span` = distance between the outer lines in cells, `shift` = the middle
 * of the bundle seen from the station). Lines that cross get none: they keep the square.
 */
export function interchangeShape(doc: CityDoc, paths: Record<string, Pt[]>, id: string): { angle: number; span: number; shift: Pt } | null {
  const st = doc.stations[id]
  const hits: { q: Pt; t: Pt }[] = []
  for (const line of Object.values(doc.lines)) {
    const pts = paths[line.id]
    if (!pts || pts.length < 2 || !stopsAt(line, id)) continue
    let best = Infinity
    let hit: (typeof hits)[number] | null = null
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]
      const dx = pts[i + 1].x - a.x
      const dy = pts[i + 1].y - a.y
      const l2 = dx * dx + dy * dy || 1
      const u = Math.max(0, Math.min(1, ((st.x - a.x) * dx + (st.y - a.y) * dy) / l2))
      const q = { x: a.x + dx * u, y: a.y + dy * u }
      const d = Math.hypot(q.x - st.x, q.y - st.y)
      if (d < best) {
        best = d
        const len = Math.sqrt(l2)
        hit = { q, t: { x: dx / len, y: dy / len } }
      }
    }
    // a line that ends elsewhere (a linked stop) does not stretch this symbol
    if (hit && best < 2) hits.push(hit)
  }
  if (hits.length < 2) return null
  const ref = hits[0].t
  if (hits.some((h) => Math.abs(h.t.x * ref.x + h.t.y * ref.y) < 0.9)) return null
  const n = { x: -ref.y, y: ref.x }
  const offs = hits.map((h) => (h.q.x - st.x) * n.x + (h.q.y - st.y) * n.y)
  const lo = Math.min(...offs)
  const hi = Math.max(...offs)
  const mid = (lo + hi) / 2
  return { angle: Math.atan2(n.y, n.x), span: hi - lo, shift: { x: n.x * mid, y: n.y * mid } }
}
