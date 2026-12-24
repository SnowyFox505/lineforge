import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { poiModel, POI_FOOTPRINT } from '../model/poi'
import type { PoiModel } from '../model/poi'
import { useEditor } from '../store/editorStore'
import { clockHands, gameTime } from '../sim/clock'
import { BED_Y, LAND_Y } from './heights'
import type { Network3D } from './network3d'
import { LIT_KEY, litCompile } from './night'
import { DOME, WHEEL } from './poiAttractions'
import { CLOCK, HALL_CLOCK } from './poiLandmarks'
import { kitMaterial } from './poiKit'
import { poiPart } from './poiModels'
import { MakeWay } from './SeeThrough'
import { joinXray } from './xray'

/** The points of interest in 3D: merged models (see poiKit.ts) plus the few parts that move or are see-through. */

const ACCENT = { stadium: '#d0433f', attraction: '#2f8fcc', landmark: '#d9a21f' } as const

function FerrisWheel({ accent }: { accent: string }) {
  const wheel = useRef<THREE.Group>(null)
  const cabins = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (!wheel.current || !cabins.current) return
    wheel.current.rotation.z += dt * 0.12
    // the gondolas travel with the rim but always hang down
    cabins.current.children.forEach((c, i) => {
      const a = wheel.current!.rotation.z + (i / WHEEL.cabins) * Math.PI * 2
      c.position.set(Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 0)
    })
  })
  return (
    <group position={[0, WHEEL.hub, 0]}>
      <group ref={wheel}>
        <mesh geometry={poiPart('wheelRim', accent)} material={kitMaterial} />
      </group>
      <group ref={cabins}>
        {Array.from({ length: WHEEL.cabins }, (_, i) => (
          <mesh key={i} geometry={poiPart('gondola', i % 2 ? accent : '#f1f3f6')} material={kitMaterial} />
        ))}
      </group>
    </group>
  )
}

/** The glass of the dome and its two side houses, lit from inside at night */
function DomeGlass() {
  const { r, base, side } = DOME
  const lit = useMemo(() => litCompile('#ffd9a0', 0.4), [])
  const glass = <meshStandardMaterial color="#b9dbe6" roughness={0.12} metalness={0.15} transparent opacity={0.34} depthWrite={false} onBeforeCompile={lit} customProgramCacheKey={LIT_KEY} />
  return (
    <group>
      <mesh position={[0, base, 0]}>
        <sphereGeometry args={[r, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {glass}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (r + 0.2), 0.12, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[side, side, 0.42, 20, 1, false, 0, Math.PI]} />
          {glass}
        </mesh>
      ))}
    </group>
  )
}

/** The hands on the four sides of a tower: they show the game time (see sim/clock) */
function ClockHands({ y, z, x0 = 0, z0 = 0, scale = 1 }: { y: number; z: number; x0?: number; z0?: number; scale?: number }) {
  const root = useRef<THREE.Group>(null)
  useFrame(() => {
    const h = clockHands(gameTime.minutes)
    // seen from the front a clockwise turn is a negative rotation about z
    for (const face of root.current?.children ?? []) {
      face.children[0].children[0].rotation.z = -h.minute * Math.PI * 2
      face.children[0].children[1].rotation.z = -h.hour * Math.PI * 2
    }
  })
  return (
    <group ref={root} position={[x0, y, z0]}>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
          <group position={[0, 0, z + 0.024 * scale]} scale={scale}>
            <mesh geometry={poiPart('minuteHand')} material={kitMaterial} />
            <mesh geometry={poiPart('hourHand')} material={kitMaterial} />
          </group>
        </group>
      ))}
    </group>
  )
}

function Model({ model, accent }: { model: PoiModel; accent: string }) {
  return (
    <group>
      <mesh geometry={poiPart(model, accent)} material={kitMaterial} />
      {model === 'wheel' && <FerrisWheel accent={accent} />}
      {model === 'dome' && <DomeGlass />}
      {model === 'clocktower' && <ClockHands y={CLOCK.y} z={CLOCK.z} />}
      {model === 'townhall' && <ClockHands y={HALL_CLOCK.y} z={HALL_CLOCK.z} z0={-0.15} scale={HALL_CLOCK.scale} />}
    </group>
  )
}

const ROUND: PoiModel[] = ['football', 'arena', 'tvtower', 'dome', 'castle']

/** On a river bank the plot stays level and gets a stone foundation down to the river bed */
function Foundation({ model, accent }: { model: PoiModel; accent: string }) {
  const g = poiPart(model, accent)
  if (!g.boundingBox) g.computeBoundingBox()
  const b = g.boundingBox!
  const h = LAND_Y - BED_Y
  return (
    <mesh position={[(b.min.x + b.max.x) / 2, -h / 2 - 0.02, (b.min.z + b.max.z) / 2]} scale={[(b.max.x - b.min.x) * 0.99, h, (b.max.z - b.min.z) * 0.99]}>
      {ROUND.includes(model) ? <cylinderGeometry args={[0.5, 0.5, 1, 40]} /> : <boxGeometry args={[1, 1, 1]} />}
      <meshStandardMaterial color="#a39d90" roughness={0.95} />
    </mesh>
  )
}

/** All points of interest of the city on the ground. */
export default function Pois3D({ net }: { net: Network3D }) {
  const pois = useEditor((s) => s.doc.pois)
  const size = useEditor((s) => s.doc.size)
  const half = size / 2
  const root = useRef<THREE.Group>(null)
  useEffect(() => joinXray(root.current))
  return (
    <group ref={root}>
      {(pois ?? []).map((p) => {
        const x = p.x + 0.5 - half
        const z = p.y + 0.5 - half
        const model = poiModel(p)
        const r = POI_FOOTPRINT[model]
        const bank = [0, 1, 2, 3, 4, 5, 6, 7, 8].some((i) => {
          const a = (i * Math.PI) / 4
          return net.groundAt(x + (i < 8 ? Math.cos(a) * r : 0), z + (i < 8 ? Math.sin(a) * r : 0)) < LAND_Y - 0.08
        })
        return (
          <group key={p.id} position={[x, LAND_Y, z]}>
            <MakeWay>
              <Model model={model} accent={ACCENT[p.kind]} />
            </MakeWay>
            {bank && <Foundation model={model} accent={ACCENT[p.kind]} />}
          </group>
        )
      })}
    </group>
  )
}
