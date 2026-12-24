import * as THREE from 'three'
import type { Network3D } from './network3d'

export type EntranceSign = 'U' | 'S' | 'Bf' | 'H'
export const SIGN_COLOR: Record<EntranceSign, string> = { U: '#0b4fa8', S: '#1a8a3d', Bf: '#a31a21', H: '#1f8a3a' }
const signTextures = new Map<EntranceSign, THREE.CanvasTexture>()
/** Sign above the entrance of a station: U for the metro, S for the S-Bahn, Bf for other trains. */
export function signTexture(sign: EntranceSign) {
  const hit = signTextures.get(sign)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = SIGN_COLOR[sign]
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = sign === 'H' ? '#ffd400' : '#fff'
  g.font = `700 ${sign === 'Bf' ? 72 : 96}px 'Space Grotesk Variable', system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(sign, 64, 70)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  signTextures.set(sign, t)
  return t
}

/** Tangents of a sampled curve. */

/** Entrance sign of a station group: U if the metro calls there, S for the S-Bahn, else Bf. */
export function signFor(net: Network3D, lineIds: string[]): EntranceSign {
  const ops = lineIds.map((id) => net.lines.find((l) => l.line.id === id)?.line.operator)
  return ops.includes('ubahn') ? 'U' : ops.includes('sbahn') ? 'S' : 'Bf'
}
