import { Canvas, useThree } from '@react-three/fiber'
import { AnimatePresence } from 'motion/react'
import { OrbitControls, AdaptiveDpr } from '@react-three/drei'
import { useCallback, useEffect, useMemo, useState } from 'react'
import ShrinkOverlay from './ShrinkOverlay'
import { loadView, saveCamView } from '../ui/viewMemory'
import * as THREE from 'three'
import { paintGround } from './ground3d'
import { coverMaterial, landMaterial, waterMaterial } from './landMaterial'
import { buildCover } from './trenchCover'
import { makeSampler } from '../model/terrainField'
import type { CityDoc } from '../model/types'
import { useEditor } from '../store/editorStore'
import Icon from '../ui/Icon'
import { lookOf, UG_LIFT } from '../model/profiles'
import Airports3D from './Airport3D'
import Buildings3D from './Buildings3D'
import Forests3D from './Forests3D'
import { buildMountains, mountainHeightAt } from '../model/mountains'
import DayNight from './DayNight'
import NightGlow from './NightGlow'
import Pois3D from './Pois3D'
import Label3D from './Label3D'
import { LegPanel, LegPicker } from './LegTools'
import StationBuilding from './StationBuilding'
import { labelHolder } from '../model/links'
import { signFor } from './stationSigns'
import MetroAccess3D, { useGroundHoles } from './MetroAccess3D'
import { metroAccess, stationHoles } from './metroAccess'
import { BASE_Y, groundHeight, LAND_Y, WATER_Y } from './heights'
import { netFor, SPEEDS, world } from '../sim/world'
import type { Network3D, StationGroup, StationNet } from './network3d'
import Tracks3D from './Tracks3D'
import FollowCam from './FollowCam'
import FollowHud from './FollowHud'
import { followState } from './follow'
import TouchRig, { TOUCHES } from './TouchRig'
import KeyMove from './KeyMove'
import { LineGlow, Pit, SeeFade } from './SeeThrough'
import { xrayMaterial } from './xray'
import Trains3D from './Trains3D'

const c = (hex: string) => new THREE.Color(hex)

/** Points of the ground mesh per cell */
const meshPoints = (size: number) => (size <= 256 ? 2 : 1)

/** Smooth terrain with real river beds. Resolution doubles on small maps so the banks stay round. */
function buildTerrain(doc: CityDoc, field: Float32Array, carve: (x: number, z: number, h: number) => number, rise: (u: number, v: number, x: number, z: number) => number) {
  const { size } = doc
  const r = meshPoints(size)
  const m = size * r
  const n = m + 1
  const sample = makeSampler(field, size)
  const pos = new Float32Array(n * n * 3)
  const uv = new Float32Array(n * n * 2)
  const heights = new Float32Array(n * n)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const idx = j * n + i
      const u = i / r
      const v = j / r
      const h = carve(u - size / 2, v - size / 2, groundHeight(sample(u, v))) + rise(u, v, u - size / 2, v - size / 2)
      heights[idx] = h
      pos[idx * 3] = u - size / 2
      pos[idx * 3 + 1] = h
      pos[idx * 3 + 2] = v - size / 2
      uv[idx * 2] = i / m
      uv[idx * 2 + 1] = 1 - j / m
    }
  }
  const index = new Uint32Array(m * m * 6)
  let k = 0
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) {
      const a = j * n + i
      const b = a + 1
      const d = a + n
      const e = d + 1
      index[k++] = a
      index[k++] = d
      index[k++] = b
      index[k++] = b
      index[k++] = d
      index[k++] = e
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(index, 1))
  geo.computeVertexNormals()

  // Four walls make the map a solid block, so river banks show their cross-section
  const sp: number[] = []
  const sc: number[] = []
  const si: number[] = []
  const top = c('#6b5a45')
  const bottom = c('#2a241f')
  const wall = (pts: [number, number, number][]) => {
    const base = sp.length / 3
    for (const [x, y, z] of pts) {
      sp.push(x, y, z, x, BASE_Y, z)
      sc.push(top.r, top.g, top.b, bottom.r, bottom.g, bottom.b)
    }
    for (let q = 0; q < pts.length - 1; q++) {
      const a = base + q * 2
      si.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
  }
  const row = (j: number) => Array.from({ length: n }, (_, i) => [i / r - size / 2, heights[j * n + i], j / r - size / 2] as [number, number, number])
  const col = (i: number) => Array.from({ length: n }, (_, j) => [i / r - size / 2, heights[j * n + i], j / r - size / 2] as [number, number, number])
  wall(row(0))
  wall(row(m))
  wall(col(0))
  wall(col(m))
  const skirt = new THREE.BufferGeometry()
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3))
  skirt.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3))
  skirt.setIndex(si)
  skirt.computeVertexNormals()
  /** height of the ground anywhere on the map (between the points of the mesh) */
  const heightAt = (x: number, z: number) => {
    const u = Math.min(m - 0.001, Math.max(0, (x + size / 2) * r))
    const v = Math.min(m - 0.001, Math.max(0, (z + size / 2) * r))
    const i = Math.floor(u)
    const j = Math.floor(v)
    const a = j * n + i
    const f = u - i
    const g = v - j
    return (heights[a] * (1 - f) + heights[a + 1] * f) * (1 - g) + (heights[a + n] * (1 - f) + heights[a + n + 1] * f) * g
  }
  return { geo, skirt, heightAt }
}

/** Water surface only where there is water (a plane over the whole map would flood lowered tracks). */
function buildWater(size: number, field: Float32Array) {
  const n = size + 1
  const pos: number[] = []
  const idx: number[] = []
  const water: number[] = []
  const half = size / 2
  let v = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const m = Math.max(field[y * n + x], field[y * n + x + 1], field[(y + 1) * n + x], field[(y + 1) * n + x + 1])
      if (m < 0.3) continue
      pos.push(x - half, WATER_Y, y - half, x + 1 - half, WATER_Y, y - half, x - half, WATER_Y, y + 1 - half, x + 1 - half, WATER_Y, y + 1 - half)
      water.push(field[y * n + x], field[y * n + x + 1], field[(y + 1) * n + x], field[(y + 1) * n + x + 1])
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
      v += 4
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The ground is painted once into a texture (see ground3d.ts). */
function buildTexture(doc: CityDoc) {
  const tex = new THREE.CanvasTexture(paintGround(doc))
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function Terrain({ doc, net }: { doc: CityDoc; net: Network3D }) {
  // mountains lift the ground, but never where a line runs: the rails stay in a valley
  const mountains = useMemo(() => buildMountains(doc), [doc.zoneGrid, doc.zones, doc.size]) // eslint-disable-line react-hooks/exhaustive-deps
  const rise = useMemo(
    () => (u: number, v: number, x: number, z: number) => {
      if (!mountains) return 0
      const h = mountainHeightAt(mountains, u, v)
      return h > 0.01 ? h * net.railClearance(x, z) : 0
    },
    [mountains, net],
  )
  const { geo, skirt, heightAt } = useMemo(() => buildTerrain(doc, net.field, net.carve, rise), [doc.size, net.field, net.carve, rise]) // eslint-disable-line react-hooks/exhaustive-deps
  // the grass right behind the retaining walls: the ground mesh is hollowed out wider than the cutting
  const cover = useMemo(() => {
    const half = doc.size / 2
    const cell = 1 / meshPoints(doc.size)
    const base = (x: number, z: number) => {
      const [a, b] = [Math.min(half, Math.max(-half, x)), Math.min(half, Math.max(-half, z))]
      return net.uncarved(a, b) + rise(a + half, b + half, a, b)
    }
    const pos = buildCover(net, base, cell, half)
    // lit like the ground around it: the slope between the neighbouring points of the mesh
    const nor = new Float32Array(pos.length)
    for (let i = 0; i < pos.length; i += 3) {
      const [x, z] = [pos[i], pos[i + 2]]
      const n = new THREE.Vector3(base(x - cell, z) - base(x + cell, z), 2 * cell, base(x, z - cell) - base(x, z + cell)).normalize()
      n.toArray(nor, i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2).map((_, i) => (i % 2 ? 0.5 - pos[((i - 1) / 2) * 3 + 2] / doc.size : pos[(i / 2) * 3] / doc.size + 0.5)), 2))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    return g
  }, [doc.size, net, rise])
  useEffect(() => () => cover.dispose(), [cover])
  const tex = useMemo(() => buildTexture(doc), [doc.terrain, doc.zoneGrid, doc.zones, doc.size]) // eslint-disable-line react-hooks/exhaustive-deps
  // a big picture: give its memory back when the ground is painted anew
  useEffect(() => () => tex.dispose(), [tex])
  const water = useMemo(() => buildWater(doc.size, net.field), [doc.size, net.field])
  // the opened ground reaches down to the deepest tunnel
  const floorY = useMemo(() => LAND_Y - 0.05 + Math.min(UG_LIFT, ...net.lines.map((l) => l.cy.reduce((a, b) => Math.min(a, b), 0))), [net])
  return (
    <group userData={{ noShadow: true }}>
      <mesh geometry={geo} receiveShadow userData={{ glass: 0 }}>
        <meshStandardMaterial map={tex} color="#ffffff" roughness={0.95} metalness={0} {...landMaterial} />
      </mesh>
      <mesh geometry={cover} receiveShadow userData={{ glass: 0 }}>
        <meshStandardMaterial map={tex} color="#ffffff" roughness={0.95} metalness={0} {...coverMaterial} />
      </mesh>
      <mesh geometry={skirt} userData={{ glass: 0 }}>
        <meshStandardMaterial vertexColors roughness={1} side={THREE.DoubleSide} {...xrayMaterial('ghost')} />
      </mesh>
      {/* the underside: without it the x-ray view of a tunnel would look through the map into the sky */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, BASE_Y, 0]}>
        <planeGeometry args={[doc.size, doc.size]} />
        <meshStandardMaterial color="#3b3229" roughness={1} {...xrayMaterial('ghost')} />
      </mesh>
      <Pit heightAt={heightAt} floorY={floorY} />
      {/* water surface */}
      <mesh geometry={water} receiveShadow renderOrder={0.5}>
        <meshStandardMaterial color="#2f8fae" transparent opacity={0.72} roughness={0.16} metalness={0} depthWrite={false} {...waterMaterial} />
      </mesh>
    </group>
  )
}

/** Lowest terrain height under an elevated platform complex (its pillars stand on it). */
function groundUnder(net: Network3D, g: StationGroup): number {
  let low = Infinity
  for (const u of [-1, 0, 1]) {
    for (const v of [-1, 0, 1]) {
      const lu = (u * g.layout.length) / 2
      const lv = v * g.layout.halfWidth
      low = Math.min(low, net.groundAt(g.ox + g.ax * lu - g.az * lv, g.oz + g.az * lu + g.ax * lv))
    }
  }
  return low
}

function Stations({ net }: { net: Network3D }) {
  const setEdit = useEditor((s) => s.setEditStation)
  const doc = useEditor((s) => s.doc)
  const access = useMemo(() => metroAccess(doc, net), [doc, net])
  useGroundHoles(access, doc.size)
  // what the ways down mean for the platforms: openings in the upper ones, and where the tunnels enter the lower ones
  const byGroup = useMemo(() => stationHoles(net, access), [net, access])
  return (
    <>
      <MetroAccess3D access={access} signOf={(ids) => signFor(net, ids)} />
      {Object.values(net.stations).map((sn) => {
        const { st } = sn
        const main = sn.groups.find((g) => g.kind === 'main') ?? sn.groups[0]
        const tall = Math.max(0, ...sn.groups.map((g) => g.lift)) + (sn.design.roof === 'hall' ? 2.1 : sn.design.roof === 'glass' ? 1.9 : 1.5)
        const tap = (g: { layout: StationNet['layout'] }) => (
          <mesh
            position={[0, LAND_Y + 0.5, 0]}
            onClick={(e) => {
              // a drag that happens to end over a station is no tap (the finger moved: the map was turned or moved)
              if (e.delta > 6) return
              e.stopPropagation()
              setEdit(st.id)
            }}
          >
            <boxGeometry args={[g.layout.length + 2, 1.4, g.layout.halfWidth * 2 + 2]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        )
        return (
          <group key={st.id}>
            {sn.groups.length === 0 && (
              // a station without lines: platforms with short tracks
              <group position={[sn.x, 0, sn.z]} rotation={[0, sn.angle, 0]}>
                <StationBuilding design={sn.design} layout={sn.layout} usedZ={[]} />
                {tap(sn)}
              </group>
            )}
            {sn.groups.map((g) => (
              <group key={g.index} position={[g.ox, 0, g.oz]} rotation={[0, g.angle, 0]}>
                <StationBuilding design={g.design} layout={g.layout} curve={g.curv} annex={g.annex} halt={g.halt} noTracks lift={g.lift} groundY={groundUnder(net, g)} pillarFree={(lx, lz) => !net.trackBelow(g.ox + g.ax * lx - g.az * lz, g.oz + g.az * lx + g.ax * lz, g.lift)} shell={g.kind === 'main' && !g.halt && lookOf(st) !== 'offen' ? lookOf(st) : null} holes={byGroup.get(g)?.holes} ends={byGroup.get(g)?.ends} entrance={g === main && g.kind !== 'tram' && g.lift === 0 ? (st.type === 'hauptbahnhof' || st.type === 'interchange' ? 'big' : st.type === 'standard' || st.type === 'tramstop' ? null : 'small') : null} />
                {tap(g)}
              </group>
            ))}
            {labelHolder(doc, st.id) === st.id && <Label3D text={st.name} position={[sn.x, tall + 0.9, sn.z]} />}
          </group>
        )
      })}
    </>
  )
}


/** Initial camera: frame the network (or a patch of the map if empty), taking the screen aspect into account. */
function useInitialCamera(doc: CityDoc) {
  return useMemo(() => {
    // where the player left the camera last time
    const saved = loadView(doc.id).cam
    if (saved) return { target: saved.t, position: saved.p }
    const half = doc.size / 2
    const sts = Object.values(doc.stations)
    let cx = 0
    let cz = 0
    let extent = Math.min(doc.size, 60)
    if (sts.length) {
      const xs = sts.map((s) => s.x + 0.5 - half)
      const zs = sts.map((s) => s.y + 0.5 - half)
      cx = (Math.min(...xs) + Math.max(...xs)) / 2
      cz = (Math.min(...zs) + Math.max(...zs)) / 2
      extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 24) + 16
    }
    const aspect = Math.min(1.6, window.innerWidth / Math.max(1, window.innerHeight))
    const dist = (extent / Math.min(1, aspect)) * 1.2
    return {
      target: [cx, 0, cz] as [number, number, number],
      position: [cx + dist * 0.3, dist * 0.72, cz + dist * 0.72] as [number, number, number],
    }
    // Computed once per mounted scene; the user owns the camera afterwards.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Remembers the camera of the city (when a drag ends, and when the 3D view is left) so it opens the same way next time. */
function CamMemory({ cityId }: { cityId: string }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as { target: { x: number; y: number; z: number }; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void } | null
  useEffect(() => {
    if (!controls) return
    const save = () => {
      // a camera that follows a train is not the one to come back to
      if (useEditor.getState().followId || useEditor.getState().shrinkTo) return
      const p = camera.position
      const t = controls.target
      saveCamView(cityId, { p: [p.x, p.y, p.z], t: [t.x, t.y, t.z] })
    }
    controls.addEventListener('end', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      controls.removeEventListener('end', save)
      document.removeEventListener('visibilitychange', save)
      save()
    }
  }, [camera, controls, cityId])
  return null
}

/** Dev only: lets scripted browser tests place the camera. */
function DevCam() {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  const scene = useThree((s) => s.scene)
  if (import.meta.env.DEV) (window as unknown as { __cam: unknown }).__cam = { camera, controls, scene }
  return null
}

export default function Scene3D() {
  const doc = useEditor((s) => s.doc)
  const editId = useEditor((s) => s.editStationId)
  const cam = useInitialCamera(doc)
  const net = useMemo(() => netFor(doc), [doc])
  if (import.meta.env.DEV) (window as unknown as { __net: unknown }).__net = net
  const [auto, setAuto] = useState(false)
  const [see, setSee] = useState(false)
  // speed and pause belong to the world (they stay when you switch views)
  const [running, setRunning] = useState(world.running)
  const [speedIdx, setSpeedIdx] = useState(world.speedIdx)
  const followId = useEditor((s) => s.followId)
  const setFollow = useEditor((s) => s.setFollow)
  const stopAuto = useCallback(() => setAuto(false), [])
  world.running = running
  world.speedIdx = speedIdx

  return (
    <div className={`absolute inset-0 ${editId ? 'invisible' : ''}`} style={{ background: 'radial-gradient(ellipse at 50% 38%, #1a2a3a 0%, #0a1017 55%, #06080c 100%)' }}>
      <Canvas resize={{ offsetSize: true }} shadows="percentage" frameloop={editId ? 'never' : 'always'} camera={{ position: cam.position, fov: 42, near: 1, far: Math.max(600, doc.size * 4) }} gl={{ alpha: true, antialias: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }} dpr={[1, 2]} performance={{ min: 0.55 }}>
        {/* while the camera moves the picture is drawn at a lower resolution, and sharp again once it rests */}
        <AdaptiveDpr />
        {/* sky, sun, moon, stars and light follow the game time */}
        <DayNight size={doc.size} version={net} />
        <Terrain doc={doc} net={net} />
        <Buildings3D doc={doc} net={net} />
        <Forests3D doc={doc} net={net} />
        <Airports3D doc={doc} net={net} />
        <LineGlow net={net} />
        <SeeFade see={see} />
        <LegPicker net={net} see={see} />
        <Tracks3D net={net} />
        <Stations net={net} />
        <NightGlow net={net} />
        <Pois3D net={net} />
        <group userData={{ noShadow: true }}>
          <Trains3D net={net} />
        </group>
        <DevCam />
        <CamMemory cityId={doc.id} />
        <ShrinkOverlay />
        <TouchRig onGesture={stopAuto} />
        <KeyMove onMove={stopAuto} />
        <FollowCam />
        <OrbitControls
          makeDefault
          regress
          touches={TOUCHES}
          screenSpacePanning={false}
          enableDamping
          dampingFactor={0.08}
          autoRotate={auto}
          autoRotateSpeed={0.5}
          onStart={() => setAuto(false)}
          maxPolarAngle={Math.PI / 2.1}
          minDistance={5}
          maxDistance={doc.size * 3}
          target={cam.target}
        />
      </Canvas>

      <LegPanel net={net} />
      <AnimatePresence>{followId && <FollowHud key="follow" />}</AnimatePresence>
      <div className="pointer-events-none absolute bottom-[98px] right-3 z-10 flex flex-col gap-2">
        <button onClick={() => setAuto((a) => !a)} aria-label="Automatisch drehen" className={`glass pointer-events-auto grid h-11 w-11 place-items-center rounded-full active:scale-90 ${auto ? 'text-accent' : ''}`}>
          <Icon name="undo2" size={19} />
        </button>
        <button
          onClick={() => {
            if (followId) setFollow(null)
            else if (followState.trainIds[0]) setFollow(followState.trainIds[0])
          }}
          aria-label={followId ? 'Folgen beenden' : 'Einem Zug folgen'}
          className={`glass pointer-events-auto grid h-11 w-11 place-items-center rounded-full active:scale-90 ${followId ? 'text-accent' : ''}`}
        >
          <Icon name="train" size={19} />
        </button>
        <button onClick={() => setSee((v) => !v)} aria-label="Untergrund anzeigen" className={`glass pointer-events-auto grid h-11 w-11 place-items-center rounded-full active:scale-90 ${see ? 'text-accent' : ''}`}>
          <Icon name="layers" size={19} />
        </button>
        <button onClick={() => setRunning((r) => !r)} aria-label={running ? 'Verkehr anhalten' : 'Verkehr starten'} className={`glass pointer-events-auto grid h-11 w-11 place-items-center rounded-full active:scale-90 ${running ? 'text-accent' : ''}`}>
          <Icon name={running ? 'pause' : 'play'} size={19} />
        </button>
        <button onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)} aria-label="Geschwindigkeit" className="glass pointer-events-auto grid h-11 w-11 place-items-center rounded-full text-sm font-bold active:scale-90">
          ×{SPEEDS[speedIdx]}
        </button>
      </div>

    </div>
  )
}
