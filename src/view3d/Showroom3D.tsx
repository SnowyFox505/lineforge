import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef, RefObject } from 'react'
import * as THREE from 'three'
import { OPERATORS } from '../model/constants'
import { trainLength } from '../model/vehicles'
import type { VehicleSpec } from '../model/vehicles'
import { LAND_Y, RAIL_Y } from './heights'
import { night, poolTexture, trainSpill } from './night'
import { fitDistance, lettersBack, lettersTurn, vehicleTitle } from './showroom'
import { ARCH_H, ARCH_STEP, archGeo, archGlowGeo, ARCHES, beamGeo, beamMat, LETTERS_BASE, LETTERS_H, LETTERS_W, makeFloor, makeLetters, SLEEPER_STEP, sleeperGeo, writeLetters } from './showroomFx'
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
  /** the train is under way: light arches rush past, as fast as this vehicle is in the game */
  ride: boolean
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

const white = new THREE.Color('#fff')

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
const poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), color: '#ffe9c0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0, toneMapped: false })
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
          {[-1, 1].map((s) => (
            <mesh key={`b${s}`} geometry={beamGeo} material={beamMat} position={[len / 2 + 0.02, BODY_Y + spec.height * 0.16, s * lampZ]} rotation={[0, 0, -0.035]} renderOrder={6} />
          ))}
          <mesh geometry={plane} material={poolMat} position={[len / 2 + 1.5, FLOOR + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.6, 1.5, 1]} renderOrder={4} />
          <mesh geometry={plane} material={shadowMat} position={[0, FLOOR + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[len * 1.12, spec.width * 3.2, 1]} renderOrder={2} />
        </>
      )}
    </group>
  )
}

const SLEEPERS = 240
const sleeperMat = new THREE.MeshStandardMaterial({ color: '#3d424b', roughness: 0.95 })
const archGlowMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
const archMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, opacity: 0, depthWrite: false })

// an arch right in front of the camera would wipe across the picture as a bright bar
for (const m of [archMat, archGlowMat])
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vFar;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;')
    s.fragmentShader = 'varying float vFar;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(1.6, 4.2, vFar);')
  }

/** The same thing again and again along the track */
function Row({ geometry, material, step, count, y = 0, order = 0 }: { geometry: THREE.BufferGeometry; material: THREE.Material; step: number; count: number; y?: number; order?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    for (let i = 0; i < count; i++) ref.current!.setMatrixAt(i, m.makeTranslation((i - count / 2) * step, y, 0))
    ref.current!.instanceMatrix.needsUpdate = true
  }, [count, step, y])
  return <instancedMesh ref={ref} args={[geometry, material, count]} renderOrder={order} frustumCulled={false} />
}

/** `moving` collects the groups that run past during the ride */
function Track({ accent, moving, mirror }: { accent: string; mirror?: boolean; moving: (kind: 'sleepers' | 'arches', g: THREE.Group | null) => void }) {
  const top = RAIL_Y + 0.012
  return (
    <group>
      <mesh position={[0, (FLOOR + RAIL_Y) / 2 - 0.01, 0]}>
        <boxGeometry args={[160, RAIL_Y - FLOOR, 0.5]} />
        <meshStandardMaterial color="#565b64" roughness={0.9} />
      </mesh>
      <group ref={(g) => moving('sleepers', g)}>
        <Row geometry={sleeperGeo} material={sleeperMat} step={SLEEPER_STEP} count={SLEEPERS} y={RAIL_Y - 0.008} />
      </group>
      <group ref={(g) => moving('arches', g)}>
        <Row geometry={archGeo} material={archMat} step={ARCH_STEP} count={ARCHES} order={mirror ? -2 : 2} />
        <Row geometry={archGlowGeo} material={archGlowMat} step={ARCH_STEP} count={ARCHES} order={mirror ? -2 : 2} />
      </group>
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

function Stage({ spec, paint, accent, view, shot, dark, ride, insets, still }: Props & { accent: string }) {
  const { scene, camera, size, gl } = useThree()
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const nextId = useRef(1)
  const [cast, setCast] = useState<Actor[]>([{ id: 0, spec, paint, leaving: false }])
  const motions = useRef(new Map<number, Motion>())
  const groups = useRef(new Map<string, THREE.Group>())
  const world = useRef({ lit: dark ? 1 : 0, out: 0, reveal: 0, time: 0, run: 0, way: 0, share: { w: 1, h: 1 }, ins: null as Insets | null, tint: new THREE.Color(paint) })
  const rig = useRef({ auto: true, t: still ? FLIGHT : 0, from: null as null | { az: number; el: number; d: number; target: THREE.Vector3 } })
  const letters = useMemo(() => makeLetters(), [])
  const lettersMesh = useRef<THREE.Mesh>(null)
  const lettersLow = useRef<THREE.Mesh>(null)
  const halo = useRef<THREE.Mesh>(null)
  const floor = useMemo(() => makeFloor(), [])
  const rows = useRef({ sleepers: new Set<THREE.Group>(), arches: new Set<THREE.Group>() })
  const lamps = useRef<(THREE.PointLight | null)[]>([])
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
      floor.mat.dispose()
      ;(camera as THREE.PerspectiveCamera).clearViewOffset()
    }
  }, [scene, camera, letters, haloMat, floor])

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
    w.time += dt
    floor.mat.color.lerpColors(DAY.floor, NIGHT.floor, lit)
    floor.u.uLit.value = lit
    floor.u.uTime.value = w.time
    floor.u.uMist.value.copy(bg).lerp(w.tint, 0.3)

    // --- the ride: the world runs past, the train stays in the picture
    w.run += THREE.MathUtils.clamp((ride ? 1 : 0) - w.run, -dt * 0.55, dt * 0.42)
    const pace = ease(w.run) * (6 + spec.speed * 1.9)
    w.way += pace * dt
    floor.u.uShift.value = w.way
    for (const g of rows.current.sleepers) g.position.x = -(w.way % SLEEPER_STEP)
    const rise = ease(Math.min(1, w.run * 2.2))
    archMat.opacity = rise
    archGlowMat.opacity = rise * lit * 0.13
    archGlowMat.color.copy(w.tint)
    archMat.color.copy(w.tint).lerp(white, mix(0.15, 0.55, lit))
    for (const g of rows.current.arches) {
      g.visible = rise > 0.01
      // they grow out of the floor
      g.position.set(-(w.way % ARCH_STEP), FLOOR * (1 - rise), 0)
      g.scale.y = Math.max(0.001, rise)
    }
    // two real lights ride along with the arches nearest to the train, so the light runs over its roof and sides
    lamps.current.forEach((l, i) => {
      if (!l) return
      l.position.x = (i === 0 ? ARCH_STEP / 2 : -ARCH_STEP / 2) + ARCH_STEP / 2 - (w.way % ARCH_STEP)
      l.color.copy(archMat.color)
      l.intensity = rise * mix(5, 9, lit) * Math.max(0, Math.cos((l.position.x / ARCH_STEP) * (Math.PI / 2)))
    })
    if (key.current) key.current.intensity = mix(2.6, 2.1, lit)
    if (rim.current) rim.current.intensity = mix(0.7, 1.5, lit)
    if (sky.current) sky.current.intensity = mix(1.5, 0.75, lit)
    scene.environmentIntensity = mix(0.75, 0.5, lit)
    night.value = lit * 0.5
    trainSpill.opacity = lit * 0.26
    glowMat.opacity = mix(0.3, 1, lit)
    poolMat.opacity = lit * 0.4
    beamMat.uniforms.uPower.value = lit * 0.34
    shadowMat.opacity = mix(0.55, 0.8, lit)

    // --- trains
    let ahead: { x: number; half: number } | null = null
    let arriving: Motion | null = null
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
        arriving = m
      }
      if (ahead) m.x = Math.min(m.x, ahead.x - ahead.half - half - 1.2)
      ahead = { x: m.x, half }
      for (const k of ['up', 'low']) groups.current.get(`${a.id}${k}`)?.position.set(m.x, Math.sin(w.time * 23) * 0.0022 * w.run, 0)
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
      cam.position.y += (Math.sin(w.time * 31) + Math.sin(w.time * 19.3)) * 0.0022 * w.run
    }
    // speed widens the view
    const fov = FOV + 5 * ease(w.run)
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    const dist = cam.position.distanceTo(ctl.target)
    fog.near = dist + len * 0.5
    fog.far = dist + len * 0.5 + 24

    // --- the letters stand behind the train, as wide as the picture allows
    const text = vehicleTitle(spec).big
    if (letters.text !== text) {
      w.out = still ? 0 : Math.max(0, w.out - dt * 4)
      if (w.out <= 0) {
        w.share = writeLetters(letters, text)
        w.reveal = 0
      }
    } else w.out = Math.min(1, w.out + dt * (still ? 99 : 3))
    const flat = new THREE.Vector3(ctl.target.x - cam.position.x, 0, ctl.target.z - cam.position.z).normalize()
    // the letters must not grow out of the top of the picture
    const ratio = LETTERS_H / LETTERS_W
    const widthAt = (back: number) => {
      const seen = 2 * (dist + back) * Math.tan((FOV * Math.PI) / 360)
      const foot = new THREE.Vector3(ctl.target.x + flat.x * back, FLOOR, ctl.target.z + flat.z * back).project(cam).y
      const room = Math.max(seen * 0.12, (1 - 32 / size.height - foot) * (dist + back) * Math.tan((cam.fov * Math.PI) / 360) * 0.95)
      return Math.min(room / w.share.h / ratio, (seen * (size.width / size.height) * (freeW / size.width) * 0.9) / w.share.w, (seen * (freeH / size.height) * 0.46) / w.share.h / ratio)
    }
    const base = 2.4 + Math.abs(flat.x) * len * 0.55
    const back = lettersBack(flat.x, flat.z, dist, base, (widthAt(base) * w.share.w) / 2 / (dist + base))
    const seen = 2 * (dist + back) * Math.tan((FOV * Math.PI) / 360)
    const wide = widthAt(back)
    const turn = lettersTurn(flat.x, flat.z, back, (wide * w.share.w) / 2)
    // turned letters have one end nearer to the camera, which looks bigger: it has to fit as well
    const nearer = ((wide * w.share.w) / 2) * Math.abs(turn.nx * flat.z - turn.nz * flat.x)
    const planeW = wide * (1 - nearer / (dist + back))
    const planeH = planeW * ratio
    // the train switches the letters on: the light follows its head across the picture
    if (letters.text === text) {
      if (still) w.reveal = 2
      else if (arriving) {
        const head = new THREE.Vector3(arriving.x + len / 2, FLOOR, 0)
        const a = head.clone().project(cam)
        const b = head.setX(head.x + 0.5).project(cam)
        const from = b.x >= a.x ? 1 : -1
        letters.mat.uniforms.uFrom.value = from
        const half = (planeW * w.share.w) / (seen * (size.width / size.height))
        const mid = -w.ins.right / size.width
        const at = a.z < 1 ? ((a.x - mid) * from + half) / (2 * half) : 0
        // it never runs back, and once the train stands it goes on to the end by itself
        const done = arriving.t / RUN_TIME
        w.reveal = Math.max(w.reveal, Math.min(1, at), done > 0.6 ? w.reveal + dt * 0.9 : 0)
      }
    }
    const lu = letters.mat.uniforms
    lu.uReveal.value = w.reveal
    lu.uTime.value = w.time
    lu.uLit.value = lit
    // seen along the track they would only be a line, and beyond it they change sides
    lu.uOut.value = ease(w.out) * THREE.MathUtils.smoothstep(Math.abs(flat.z), 0.04, 0.12)
    lu.uBg.value.copy(bg)
    lu.uTint.value.copy(w.tint)
    for (const m of [lettersMesh.current, lettersLow.current]) {
      if (!m) continue
      m.position.set(ctl.target.x + flat.x * back, FLOOR + planeH * (0.5 - LETTERS_BASE / LETTERS_H), ctl.target.z - Math.sign(turn.nz) * turn.side)
      m.scale.set(planeW, planeH, 1)
      m.rotation.y = Math.atan2(turn.nx, turn.nz)
      m.visible = w.out > 0.01
    }
    if (halo.current) {
      const m = halo.current
      m.position.set(ctl.target.x + flat.x * (back + 1), FLOOR + seen * 0.1, ctl.target.z + flat.z * (back + 1))
      m.scale.set(seen * 2.6, seen * 1.7, 1)
      m.rotation.y = Math.atan2(-flat.x, -flat.z)
    }
    haloMat.color.copy(w.tint)
    haloMat.opacity = lit * mix(0.05, 0.2, Math.min(1, w.reveal))
  })

  const moving = (kind: 'sleepers' | 'arches', g: THREE.Group | null) => {
    if (g) rows.current[kind].add(g)
    else rows.current[kind].clear()
  }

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
      {[0, 1].map((i) => (
        <pointLight
          key={i}
          ref={(l) => {
            lamps.current[i] = l
          }}
          position={[0, FLOOR + ARCH_H - 0.1, 0.45]}
          distance={5}
          intensity={0}
        />
      ))}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#20252d']} />
        {[-6, -2, 2, 6].map((x) => (
          <Lightformer key={x} form="rect" intensity={3.2} position={[x, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[2.6, 1, 1]} />
        ))}
        <Lightformer form="rect" intensity={1.3} position={[0, 1.6, 8]} scale={[18, 1.4, 1]} />
        <Lightformer form="rect" intensity={0.9} position={[0, 1.6, -8]} scale={[18, 1.4, 1]} />
      </Environment>

      {trains('up')}
      <Track accent={accent} moving={moving} />
      {/* after the floor (-1), or the floor would lie over them up to the horizon */}
      <mesh ref={halo} geometry={plane} material={haloMat} renderOrder={0} />
      <mesh ref={lettersMesh} geometry={plane} material={letters.mat} renderOrder={1} />

      {/* the same once more upside down under a floor that lets a little of it through: a polished floor for the price of a second drawing */}
      <group position={[0, FLOOR * 2, 0]} scale={[1, -1, 1]}>
        {trains('low')}
        <Track accent={accent} moving={moving} mirror />
        <mesh ref={lettersLow} geometry={plane} material={letters.mat} renderOrder={-3} />
      </group>
      <mesh position={[0, FLOOR, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[400, 400]} />
        <primitive object={floor.mat} attach="material" />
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
    <Canvas resize={{ offsetSize: true }} camera={{ position: [9, 3, 9], fov: FOV, near: 0.1, far: 300 }} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping }} dpr={[1, 2]} style={{ touchAction: 'none' }}>
      <Stage {...props} />
    </Canvas>
  )
}
