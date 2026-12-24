import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { gameTime, sunAt } from '../sim/clock'
import { glowEmissives, night, nightAmount, trainSpill } from './night'
import { updateWindowLights } from './windowLights'
import type { SunState } from '../sim/clock'
import { sky } from './sky'
import { useShadows } from './shadows'
import { xray } from './xray'

/**
 * Day and night: the sky dome with its clouds, the haze, the light and its shadows, the sun and the moon and the stars all follow the game time
 * (`gameTime.minutes`, see sim/clock.ts). Everything is written straight to the objects each frame, no React state.
 */

const c = (hex: string) => new THREE.Color(hex)

/** sky colours (horizon, middle, top, below the horizon) by time of day */
const SKY = {
  day: [c('#c4dff0'), c('#7db7e6'), c('#3f83cc'), c('#9fc0d3')],
  dusk: [c('#ffb37a'), c('#c2779a'), c('#4a5596'), c('#7a5f7c')],
  night: [c('#1b2a45'), c('#0d1729'), c('#050a14'), c('#0a1220')],
}

/** the sky of the underground view: a dark room, whatever the time */
const ROOM = [c('#101b29'), c('#0b131e'), c('#070c14'), c('#0b131e')]

const tmp = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()]

/** Sky colours: night, mixed with day by the daylight and with a warm tint near the horizon. */
function skyColors(sun: SunState): THREE.Color[] {
  for (let i = 0; i < 4; i++) {
    tmp[i].copy(SKY.night[i]).lerp(SKY.day[i], sun.daylight).lerp(SKY.dusk[i], sun.glow * 0.85).lerp(ROOM[i], xray.see.value)
  }
  return tmp
}

interface Props {
  size: number
  /** a new value when the scene has changed: the shadows are drawn again */
  version: unknown
}

const STARS = 420

export default function DayNight({ size, version }: Props) {
  const hemi = useRef<THREE.HemisphereLight>(null)
  const main = useRef<THREE.DirectionalLight>(null)
  const fill = useRef<THREE.DirectionalLight>(null)
  const sunMesh = useRef<THREE.Mesh>(null)
  const moonMesh = useRef<THREE.Mesh>(null)
  const stars = useRef<THREE.Points>(null)
  const dome = useRef<THREE.Mesh>(null)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const glowState = useRef({ amount: -1, frames: 0 })
  const radius = Math.max(600, size * 4) * 0.8
  // dev hook: the clock this component reads (modules can be loaded twice after hot reloads)
  if (import.meta.env.DEV) (window as unknown as { __gt: unknown }).__gt = gameTime

  // stars on the upper half of a sphere
  const starGeo = useMemo(() => {
    const pos = new Float32Array(STARS * 3)
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < STARS; i++) {
      const u = rnd() * Math.PI * 2
      const v = Math.acos(0.05 + rnd() * 0.95) // keep them above the horizon
      pos.set([Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return g
  }, [])

  const haze = useMemo(() => new THREE.Fog('#d5e8f3', 100, 1000), [])
  const updateShadows = useShadows(main, size, version)
  const col = useMemo(() => ({ a: new THREE.Color(), b: new THREE.Color() }), [])

  useFrame((_, dt) => {
    const sun = sunAt(gameTime.minutes)
    const { daylight, glow, dir, elevation } = sun
    const reach = size * 1.1
    const see = xray.see.value

    // the light comes from the sun by day and from the moon at night (the other side of the sky)
    const up = elevation >= 0
    // lower and more from the side than the disc in the sky: at noon the shadows would hide behind the houses
    const lx = (up ? dir.x : -dir.x) - 0.45
    const ly = Math.max(0.2, (up ? dir.y : -dir.y) * 0.85)
    const lz = 0.28
    if (main.current) {
      updateShadows(lx, ly, lz, reach, daylight)
      main.current.intensity = 0.75 + daylight * 2.85 + glow * 1.4
      // white-warm at noon, orange at the horizon, pale blue moonlight
      col.a.set('#fff0d9').lerp(col.b.set('#ff9d5c'), glow * 0.9)
      main.current.color.copy(col.a).lerp(col.b.set('#a3b8ff'), 1 - daylight)
      // the underground view has a light of its own, the same day and night, without shadows
      main.current.intensity = THREE.MathUtils.lerp(main.current.intensity, 2, see)
      main.current.color.lerp(col.b.set('#dfe9ff'), see)
      main.current.shadow.intensity *= 1 - see
    }
    if (fill.current) fill.current.intensity = 0.2 + daylight * 0.1
    if (hemi.current) {
      hemi.current.intensity = 1.2 + daylight * 0.35 + glow * 0.8
      hemi.current.color.set('#6584cc').lerp(col.a.set('#cfe2ff'), daylight).lerp(col.b.set('#ffc197'), glow * 0.35)
      hemi.current.intensity = THREE.MathUtils.lerp(hemi.current.intensity, 1.5, see)
      hemi.current.groundColor.set('#1a2a3a').lerp(col.a.set('#6d7a58'), daylight)
    }

    // night lights: windows (shader uniform) and every emissive lamp / headlight / sign
    night.value = nightAmount(daylight)
    updateWindowLights(gameTime.minutes)
    trainSpill.opacity = night.value * 0.5
    trainSpill.visible = night.value > 0.01
    const gs = glowState.current
    gs.frames++
    if (Math.abs(night.value - gs.amount) > 0.015 || (night.value > 0.01 && gs.frames > 90)) {
      glowEmissives(scene, night.value)
      gs.amount = night.value
      gs.frames = 0
    }

    // sun, moon and stars sit on a big sphere round the camera
    const cp = camera.position
    const place = (m: THREE.Mesh | null, sx: number, sy: number, sz: number, visible: boolean) => {
      if (!m) return
      m.visible = visible
      m.position.set(cp.x + sx * radius, cp.y + sy * radius, cp.z + sz * radius)
      m.lookAt(cp)
    }
    place(sunMesh.current, dir.x, dir.y, dir.z, dir.y > -0.05 && see < 0.5)
    place(moonMesh.current, -dir.x, -dir.y, -dir.z, -dir.y > -0.05 && see < 0.5)
    if (sunMesh.current) {
      const m = sunMesh.current.material as THREE.MeshBasicMaterial
      m.color.set('#fff6d8').lerp(col.a.set('#ff8a3d'), glow)
    }
    if (stars.current) {
      stars.current.position.copy(cp)
      stars.current.rotation.y = (gameTime.minutes / 1440) * Math.PI * 2 * 0.25
      const m = stars.current.material as THREE.PointsMaterial
      const o = Math.max(0, 1 - daylight * 1.6)
      m.opacity = o
      stars.current.visible = o > 0.01
    }

    // the sky dome, and a haze in the colour of the horizon that grows with the distance
    const [horizon, middle, top, below] = skyColors(sun)
    const u = sky.uniforms
    u.uHorizon.value.copy(horizon)
    u.uMiddle.value.copy(middle)
    u.uTop.value.copy(top)
    u.uBelow.value.copy(below)
    u.uSun.value.set(dir.x, dir.y, dir.z)
    u.uGlow.value.set('#fff1cf').lerp(col.a.set('#ff9a55'), glow).multiplyScalar(daylight * (1 - see))
    u.uCloud.value.set('#2a3650').lerp(col.a.set('#ffffff'), daylight).lerp(col.b.set('#ffc3a0'), glow * 0.6).lerp(ROOM[1], see)
    u.uTime.value += Math.min(dt, 0.1)
    dome.current?.position.copy(cp)
    haze.color.copy(horizon)
    const away = cp.y + 30
    haze.near = away * 1.6 + size * 0.25
    haze.far = haze.near + size * 3.2
    if (scene.fog !== haze) scene.fog = haze
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#cfe2ff', '#1d3a30', 1.7]} />
      <directionalLight ref={main} castShadow position={[size * 0.6, size * 0.9, size * 0.35]} intensity={2.3} color="#fff0d9" />
      <mesh ref={dome} renderOrder={-20} frustumCulled={false} material={sky} scale={radius * 1.15}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      <directionalLight ref={fill} position={[-size * 0.5, size * 0.4, -size * 0.6]} intensity={0.35} color="#7aa8ff" />
      <mesh ref={sunMesh} renderOrder={-10}>
        <circleGeometry args={[radius * 0.045, 32]} />
        <meshBasicMaterial color="#fff6d8" fog={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={moonMesh} renderOrder={-10}>
        <circleGeometry args={[radius * 0.032, 32]} />
        <meshBasicMaterial color="#e9eefc" fog={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <points ref={stars} geometry={starGeo} renderOrder={-11} frustumCulled={false} scale={radius}>
        <pointsMaterial color="#ffffff" size={2} sizeAttenuation={false} transparent opacity={0} depthWrite={false} fog={false} toneMapped={false} />
      </points>
    </>
  )
}
