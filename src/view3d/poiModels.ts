import type * as THREE from 'three'
import type { PoiModel } from '../model/poi'
import { domeFrame, gondola, tvTower, wheelFrame, wheelRim } from './poiAttractions'
import { Kit } from './poiKit'
import { castle, cathedral, cemetery, church, cityGate, clockTower, townHall } from './poiLandmarks'
import { athleticsStadium, footballStadium } from './poiStadiums'

export type PoiPart = PoiModel | 'wheelRim' | 'gondola' | 'minuteHand' | 'hourHand'

const BUILD: Record<PoiPart, (k: Kit, accent: string) => void> = {
  football: footballStadium,
  arena: athleticsStadium,
  wheel: wheelFrame,
  wheelRim,
  gondola,
  tvtower: tvTower,
  dome: domeFrame,
  gate: cityGate,
  clocktower: clockTower,
  cathedral,
  church,
  townhall: townHall,
  cemetery,
  castle,
  minuteHand: (k) => k.box(0, -0.03, 0.006, 0.016, 0.2, 0.004, '#1d1d22'),
  hourHand: (k) => k.box(0, -0.025, 0, 0.024, 0.135, 0.004, '#1d1d22'),
}

const built = new Map<string, THREE.BufferGeometry>()

/** The merged geometry of a model; built once and shared by all places of the same kind. */
export function poiPart(part: PoiPart, accent = ''): THREE.BufferGeometry {
  const key = `${part}|${accent}`
  let g = built.get(key)
  if (!g) {
    const k = new Kit()
    BUILD[part](k, accent)
    built.set(key, (g = k.build()))
  }
  return g
}
