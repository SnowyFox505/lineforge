import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef, RefObject } from 'react'
import * as THREE from 'three'
import { OPERATORS } from '../model/constants'
import { trainLength } from '../model/vehicles'
import type { VehicleSpec } from '../model/vehicles'
import { LAND_Y, RAIL_Y } from './heights'
import { night, poolTexture, trainSpill } from './night'
import { fitDistance, vehicleTitle } from './showroom'
import { BODY_Y, frontMetrics, TrainStatic } from './vehicles3d'

export type ShowView = 'ganz' | 'front' | 'seite' | 'heck'

/** What covers the picture (px): the camera keeps the train in the free part. */
export interface Insets {
  top: number
  right: number
  bottom: number
}

interface Props {
  spec: VehicleSpec
  paint: string
  view: ShowView
  /** goes up when the player asks for the view again (the camera flies back to it) */
  shot: number
  dark: boolean
  insets: RefObject<Insets>
  /** no travelling trains, no camera flights */
  still: boolean
}

const FLOOR = LAND_Y
const FOV = 30
/** where a train starts its way in, and how long it takes to stop */
const RUN = 36
const RUN_TIME = 2.3
const FLIGHT = 1.5
const DAY = { bg: new THREE.Color('#dce1e8'), floor: new THREE.Color('#ccd3dc') }
const NIGHT = { bg: new THREE.Color('#070b12'), floor: new THREE.Color('#0a0f18') }

const ease = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

interface Actor {
  id: number
  spec: VehicleSpec
  paint: string
  leaving: boolean
}

/** The state of a train on the track, changed every frame. */
interface Motion {
  x: number
  v: number
  t: number
}

const glowMat = new THREE.SpriteMaterial({ map: poolTexture(), color: '#fff0cf', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0 })
const beamMat = new THREE.MeshBasicMaterial({ map: poolTexture(), color: '#ffe9c0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0, toneMapped: false })
const shadowMat = new THREE.MeshBasicMaterial({ color: '#000', alphaMap: poolTexture(), depthWrite: false, transparent: true, opacity: 0.5 })
const plane = new THREE.PlaneGeometry(1, 1)

function ShowTrain({ spec, paint, mirror }: { spec: VehicleSpec; paint: string; mirror?: boolean }) {
  const len = trainLength(spec)
  const lampZ = frontMetrics(spec).capHW * 0.62
  return (
    <group>
      <TrainStatic spec={spec} color={paint} paint={paint} line={spec.kind === 'fernverkehr' ? 'ICE' : `${OPERATORS[spec.kind].prefix}5`} />
      {!mirror && (
        <>
          {[-1, 1].map((s) => (
            <sprite key={s} material={glowMat} position={[len / 2 + 0.03, BODY_Y + spec.height * 0.16, s * lampZ]} scale={0.34} renderOrder={5} />
          ))}
          <mesh geometry={plane} material={beamMat} position={[len / 2 + 1.5, FLOOR + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.6, 1.5, 1]} renderOrder={4} />
          <mesh geometry={plane} material={shadowMat} position={[0, FLOOR + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[len * 1.12, spec.width * 3.2, 1]} renderOrder={2} />
        </>
      )}
    </group>
  )
}

function Track({ accent }: { accent: string }) {
  const top = RAIL_Y + 0.012
  return (
    <group>
      <mesh position={[0, (FLOOR + RAIL_Y) / 2 - 0.01, 0]}>
        <boxGeometry args={[160, RAIL_Y - FLOOR, 0.5]} />
        <meshStandardMaterial color="#565b64" roughness={0.9} />
      </mesh>
      {[-0.1, 0.1].map((z) => (
        <mesh key={z} position={[0, top, z]}>
          <boxGeometry args={[160, 0.03, 0.026]} />
          <meshStandardMaterial color="#d5dbe3" metalness={0.9} roughness={0.25} />
        </mesh>
      ))}
      {[-0.56, 0.56].map((z) => (
        <mesh key={z} position={[0, FLOOR + 0.004, z]}>
          <boxGeometry args={[160, 0.006, 0.011]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

/** The name in big letters: a plane that always stands behind the train as the camera sees it. */
function makeLetters() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 320
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 4
  const mat = new THREE.MeshBasicMaterial({ alphaMap: map, transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 })
  return { canvas, map, mat, text: '' }
}

function writeLetters(l: ReturnType<typeof makeLetters>, word: string) {
  const text = word.toUpperCase() // capitals stand on the floor, small letters would reach below it
  const g = l.canvas.getContext('2d')!
  const { width: w, height: h } = l.canvas
  const font = (px: number) => `700 ${px}px 'Space Grotesk Variable', system-ui, sans-serif`
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.font = font(400)
  const px = Math.min(400, (400 * (w - 20)) / g.measureText(text).width)
  g.font = font(px)
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.fillStyle = '#fff'
  g.fillText(text, w / 2, h - 12)
  l.text = word
  l.map.needsUpdate = true
  // what the letters themselves measure, in shares of the canvas
  return { w: g.measureText(text).width / w, h: (px * 0.7 + 12) / h }
}

function Stage({ spec, paint, accent, view, shot, dark, insets, still }: Props & { accent: string }) {
  const { scene, camera, size, gl } = useThree()
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const nextId = useRef(1)
  const [cast, setCast] = useState<Actor[]>([{ id: 0, spec, paint, leaving: false }])
  const motions = useRef(new Map<number, Motion>())
  const groups = useRef(new Map<string, THREE.Group>())
  const world = useRef({ lit: dark ? 1 : 0, letters: 0, share: { w: 1, h: 1 }, ins: null as Insets | null, tint: new THREE.Color(paint) })
  const rig = useRef({ auto: true, t: still ? FLIGHT : 0, from: null as null | { az: number; el: number; d: number; target: THREE.Vector3 } })
  const letters = useMemo(() => makeLetters(), [])
  const lettersMesh = useRef<THREE.Mesh>(null)
  const lettersLow = useRef<THREE.Mesh>(null)
  const halo = useRef<THREE.Mesh>(null)
  const floor = useRef<THREE.MeshBasicMaterial>(null)
  const key = useRef<THREE.DirectionalLight>(null)
  const rim = useRef<THREE.DirectionalLight>(null)
  const sky = useRef<THREE.HemisphereLight>(null)
  const haloMat = useMemo(() => new THREE.MeshBasicMaterial({ map: poolTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false, opacity: 0 }), [])

  // another vehicle: the one on stage leaves, the new one comes in behind it
  const current = cast[cast.length - 1]
  if (current.spec !== spec) {
    const next: Actor = { id: nextId.current++, spec, paint, leaving: false }
    setCast(still ? [next] : [...cast.map((a) => ({ ...a, leaving: true })), next].slice(-3))
  } else if (current.paint !== paint) setCast([...cast.slice(0, -1), { ...current, paint }])

  // the camera flies to the chosen view, from wherever the player left it
  useEffect(() => {
    const target = controls.current?.target.clone() ?? new THREE.Vector3(0, FLOOR + 0.3, 0)
    const off = camera.position.clone().sub(target)
    const d = off.length()
    const r = rig.current
    if (r.from || !r.auto || r.t > 0) r.from = { az: Math.atan2(off.z, off.x), el: Math.asin(THREE.MathUtils.clamp(off.y / d, -1, 1)), d, target }
    r.auto = true
    r.t = still ? FLIGHT : 0
  }, [spec, view, shot, camera, still])

  useEffect(() => {
    scene.background = new THREE.Color()
    scene.fog = new THREE.Fog('#000', 10, 40)
    const before = night.value
    return () => {
      night.value = before
      trainSpill.opacity = 0
      letters.map.dispose()
      letters.mat.dispose()
      haloMat.dispose()
      ;(camera as THREE.PerspectiveCamera).clearViewOffset()
    }
  }, [scene, camera, letters, haloMat])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const w = world.current
    const cam = camera as THREE.PerspectiveCamera
    const soft = still ? 1 : 1 - Math.exp(-dt * 5)

    // --- light: day and night are one slider
    w.lit = mix(w.lit, dark ? 1 : 0, still ? 1 : 1 - Math.exp(-dt * 3.5))
    const lit = w.lit
    const bg = scene.background as THREE.Color
    bg.lerpColors(DAY.bg, NIGHT.bg, lit)
    w.tint.lerp(new THREE.Color(paint), soft)
    bg.lerp(w.tint, 0.035)
    const fog = scene.fog as THREE.Fog
    fog.color.copy(bg)
    if (floor.current) {
      floor.current.color.lerpColors(DAY.floor, NIGHT.floor, lit)
      floor.current.opacity = mix(0.86, 0.7, lit)
    }
    if (key.current) key.current.intensity = mix(2.6, 2.1, lit)
    if (rim.current) rim.current.intensity = mix(0.7, 1.5, lit)
    if (sky.current) sky.current.intensity = mix(1.5, 0.75, lit)
    scene.environmentIntensity = mix(0.75, 0.5, lit)
    night.value = lit * 0.5
    trainSpill.opacity = lit * 0.26
    glowMat.opacity = mix(0.3, 1, lit)
    beamMat.opacity = lit * 0.34
    shadowMat.opacity = mix(0.55, 0.8, lit)

    // --- trains
    let ahead: { x: number; half: number } | null = null
    const gone = new Set<number>()
    for (const a of cast) {
      const half = trainLength(a.spec) / 2
      let m = motions.current.get(a.id)
      if (!m) motions.current.set(a.id, (m = { x: still ? 0 : -RUN, v: 0, t: still ? RUN_TIME : 0 }))
      // called off before it could be seen (quick tapping): it does not have to pass through first
      if (a.leaving && m.v === 0 && m.x < -RUN * 0.4) {
        gone.add(a.id)
        continue
      }
      if (a.leaving) {
        m.v = Math.min(46, m.v + dt * (9 + m.v * 1.1))
        m.x += m.v * dt
        if (m.x > RUN + 30) gone.add(a.id)
      } else {
        m.t = Math.min(RUN_TIME, m.t + dt)
        m.x = -RUN * (1 - m.t / RUN_TIME) ** 3
      }
      if (ahead) m.x = Math.min(m.x, ahead.x - ahead.half - half - 1.2)
      ahead = { x: m.x, half }
      for (const k of ['up', 'low']) groups.current.get(`${a.id}${k}`)?.position.setX(m.x)
    }
    if (gone.size) {
      for (const id of gone) motions.current.delete(id)
      setCast((c) => c.filter((a) => !gone.has(a.id)))
    }

    // --- the free part of the picture
    const want = insets.current
    w.ins = w.ins && !still ? { top: mix(w.ins.top, want.top, soft), right: mix(w.ins.right, want.right, soft), bottom: mix(w.ins.bottom, want.bottom, soft) } : { ...want }
    const freeW = Math.max(120, size.width - w.ins.right)
    const freeH = Math.max(120, size.height - w.ins.top - w.ins.bottom)
    cam.setViewOffset(size.width, size.height, w.ins.right / 2, (w.ins.bottom - w.ins.top) / 2, size.width, size.height)

    // --- camera
    const ctl = controls.current
    if (!ctl) return
    const r = rig.current
    const len = trainLength(spec)
    if (r.auto) {
      r.t += dt
      const tall = freeW / freeH < 1.15
      const idle = still ? 0 : Math.max(0, r.t - FLIGHT)
      const swing = Math.sin(idle * 0.32)
      const box = { x0: -len / 2, x1: len / 2, y0: FLOOR, y1: BODY_Y + spec.height + 0.12, hw: spec.width / 2 }
      let az = tall ? 0.36 * Math.min(1, Math.sqrt(6.5 / len)) : 0.86
      let el = tall ? 0.3 : 0.2
      if (view === 'ganz') az += swing * 0.1
      else if (view === 'seite') {
        // a narrow screen shows one car at a time and the camera walks along the train
        const part = Math.min(len, tall ? 2.5 : len)
        const mid = ((len - part) / 2) * Math.cos(idle * 0.28)
        box.x0 = mid - part / 2
        box.x1 = mid + part / 2
        az = Math.PI / 2
        el = 0.05
      } else {
        const front = view === 'front'
        const end = Math.min(1.1, len / 2)
        box.x0 = front ? len / 2 - end : -len / 2
        box.x1 = front ? len / 2 : -len / 2 + end
        az = (front ? 0.5 : Math.PI - 0.5) + swing * 0.12
        el = 0.13
      }
      const d = fitDistance(box, az, el, FOV, size.width / size.height, (freeW / size.width) * 0.94, (freeH / size.height) * 0.8)
      const goal = new THREE.Vector3((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, 0)
      const f = r.from
      const k = f ? ease(Math.min(1, r.t / FLIGHT)) : 1
      if (f && k < 1) {
        const turn = THREE.MathUtils.euclideanModulo(az - f.az + Math.PI, Math.PI * 2) - Math.PI
        az = f.az + turn * k
        el = mix(f.el, el, k)
        goal.lerpVectors(f.target, goal, k)
      }
      const dist = f && k < 1 ? mix(f.d, d, k) : d
      ctl.target.copy(goal)
      cam.position.set(goal.x + dist * Math.cos(el) * Math.cos(az), goal.y + dist * Math.sin(el), goal.z + dist * Math.cos(el) * Math.sin(az))
      cam.lookAt(goal)
    }
    const dist = cam.position.distanceTo(ctl.target)
    fog.near = dist + len * 0.5
    fog.far = dist + len * 0.5 + 24

    // --- the letters stand behind the train, as wide as the picture allows
    const text = vehicleTitle(spec).big
    if (letters.text !== text) {
      w.letters = still ? 0 : Math.max(0, w.letters - dt * 4)
      if (w.letters <= 0) w.share = writeLetters(letters, text)
    } else w.letters = Math.min(1, w.letters + dt * (still ? 99 : 1.1))
    const flat = new THREE.Vector3(ctl.target.x - cam.position.x, 0, ctl.target.z - cam.position.z).normalize()
    const back = 2.4 + Math.abs(flat.x) * len * 0.55
    const seen = 2 * (dist + back) * Math.tan((FOV * Math.PI) / 360)
    const planeW = Math.min((seen * (size.width / size.height) * (freeW / size.width) * 0.9) / w.share.w, (seen * (freeH / size.height) * 0.46) / w.share.h / (320 / 1024))
    const planeH = planeW * (320 / 1024)
    const show = ease(w.letters)
    letters.mat.color.copy(bg).lerp(w.tint, mix(0.34, 0.5, lit))
    letters.mat.opacity = show
    for (const m of [lettersMesh.current, lettersLow.current]) {
      if (!m) continue
      m.position.set(ctl.target.x + flat.x * back, FLOOR + (planeH / 2 - (12 / 320) * planeH - (1 - show) * planeH * 0.25), ctl.target.z + flat.z * back)
      m.scale.set(planeW, planeH, 1)
      m.rotation.y = Math.atan2(-flat.x, -flat.z)
      m.visible = show > 0.01
    }
    if (halo.current) {
      const m = halo.current
      m.position.set(ctl.target.x + flat.x * (back + 1), FLOOR + seen * 0.1, ctl.target.z + flat.z * (back + 1))
      m.scale.set(seen * 2.6, seen * 1.7, 1)
      m.rotation.y = Math.atan2(-flat.x, -flat.z)
    }
    haloMat.color.copy(w.tint)
    haloMat.opacity = lit * 0.2
  })

  const trains = (level: 'up' | 'low') =>
    cast.map((a) => (
      <group
        key={a.id}
        position={[still ? 0 : -RUN, 0, 0]}
        ref={(g) => {
          if (g) groups.current.set(`${a.id}${level}`, g)
          else groups.current.delete(`${a.id}${level}`)
        }}
      >
        <ShowTrain spec={a.spec} paint={a.paint} mirror={level === 'low'} />
      </group>
    ))

  return (
    <>
      <hemisphereLight ref={sky} args={['#e9f0ff', '#8f939c', 1]} />
      <directionalLight ref={key} position={[5, 9, 7]} color="#fff3e0" />
      <directionalLight ref={rim} position={[-7, 4, -6]} color="#9db8ff" />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#20252d']} />
        {[-6, -2, 2, 6].map((x) => (
          <Lightformer key={x} form="rect" intensity={3.2} position={[x, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[2.6, 1, 1]} />
        ))}
        <Lightformer form="rect" intensity={1.3} position={[0, 1.6, 8]} scale={[18, 1.4, 1]} />
        <Lightformer form="rect" intensity={0.9} position={[0, 1.6, -8]} scale={[18, 1.4, 1]} />
      </Environment>

      {trains('up')}
      <Track accent={accent} />
      {/* after the floor (-1), or the floor would lie over them up to the horizon */}
      <mesh ref={halo} geometry={plane} material={haloMat} renderOrder={0} />
      <mesh ref={lettersMesh} geometry={plane} material={letters.mat} renderOrder={1} />

      {/* the same once more upside down under a floor that lets a little of it through: a polished floor for the price of a second drawing */}
      <group position={[0, FLOOR * 2, 0]} scale={[1, -1, 1]}>
        {trains('low')}
        <Track accent={accent} />
        <mesh ref={lettersLow} geometry={plane} material={letters.mat} renderOrder={-3} />
      </group>
      <mesh position={[0, FLOOR, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[400, 400]} />
        {/* unlit and not tone mapped, so in the haze it becomes exactly the background; no depth, so the glow behind the train lies on it */}
        <meshBasicMaterial ref={floor} transparent toneMapped={false} depthWrite={false} />
      </mesh>

      <OrbitControls
        ref={controls}
        domElement={gl.domElement}
        enableDamping
        enablePan={false}
        minDistance={1}
        maxDistance={34}
        maxPolarAngle={Math.PI / 2 - 0.02}
        onStart={() => (rig.current.auto = false)}
      />
    </>
  )
}

/** The stage of the vehicle gallery: trains come in out of the dark, stop on a polished floor and leave again. */
export default function Showroom3D(props: Props & { accent: string }) {
  return (
    <Canvas camera={{ position: [9, 3, 9], fov: FOV, near: 0.1, far: 300 }} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping }} dpr={[1, 2]} style={{ touchAction: 'none' }}>
      <Stage {...props} />
    </Canvas>
  )
}
