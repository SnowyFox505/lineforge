import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { shownColor } from '../model/branchLook'
import { useEditor } from '../store/editorStore'
import { LAND_Y, WATER_Y } from './heights'
import { night } from './night'
import { Dips, giveWay } from './giveWay'
import type { Thing } from './giveWay'
import type { Network3D } from './network3d'
import { ribbonArrays, ribbonLanes } from './seeLines'
import { xray } from './xray'

const SOIL = /* glsl */ `
float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
// pebbles: a few cells hold a rounded stone
float stones(vec2 p) { vec2 i = floor(p), f = fract(p) - 0.5; float r = h2(i); vec2 o = (vec2(h2(i + 3.1), h2(i + 7.7)) - 0.5) * 0.5; return step(0.86, r) * (0.4 + 0.6 * h2(i + 5.3)) * smoothstep(0.3, 0.22, length((f - o) * vec2(1.0, 1.35))); }
vec3 layers(vec2 p, float bed) {
  float d = bed - p.y + (n2(p * vec2(0.7, 0.4)) - 0.5) * 0.3;
  vec3 c = mix(vec3(0.17, 0.095, 0.05), vec3(0.36, 0.22, 0.12), smoothstep(0.16, 0.24, d));
  c = mix(c, vec3(0.45, 0.31, 0.18), smoothstep(0.62, 0.68, d));
  c = mix(c, vec3(0.27, 0.19, 0.14), smoothstep(1.12, 1.2, d));
  c = mix(c, vec3(0.2, 0.17, 0.16), smoothstep(1.75, 1.85, d));
  c *= 0.82 + 0.36 * n2(p * vec2(3.0, 9.0));
  c = mix(c, vec3(0.42, 0.39, 0.36) * (0.8 + 0.3 * n2(p * 9.0)), stones(p * 8.0) * step(0.7, d) * 0.7);
  return mix(c, vec3(0.13, 0.25, 0.06), step(d, 0.07));
}
`
const SEGMENTS = 120

/** The opened ground round a train that runs underground: the wall shows the layers of the soil (and the river, if one is cut), the floor lies under the tunnel. */
export function Pit({ heightAt, floorY }: { heightAt: (x: number, z: number) => number; floorY: number }) {
  const root = useRef<THREE.Group>(null)
  const disc = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, SEGMENTS, 1, true)
    g.setAttribute('aBed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
    return g
  }, [])
  const [wall, floor] = useMemo(() => {
    const make = (body: string, side: THREE.Side) =>
      new THREE.ShaderMaterial({
        side,
        uniforms: { uLight: { value: 1 }, uR: xray.pitR, uC: xray.pit },
        vertexShader: 'attribute float aBed; varying vec3 vW; varying float vBed; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vBed = aBed; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec3 vW; varying float vBed; uniform float uLight, uR; uniform vec3 uC;\n${SOIL}\nvoid main(){ vec3 c; ${body} gl_FragColor = vec4(c * uLight, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      })
    return [
      make(
        `// drawn on two world planes, so it stays where it is while the opening moves on, and has no seam
         vec2 n = abs(normalize(vW.xz - uC.xz));
         c = mix(layers(vec2(vW.x, vW.y), vBed), layers(vec2(vW.z + 40.0, vW.y), vBed), smoothstep(0.4, 0.6, n.x / (n.x + n.y)));
         c *= mix(0.45, 1.0, smoothstep(0.0, 1.6, vW.y - uC.y)); // darker towards the floor
         if (vW.y > vBed) c = mix(vec3(0.05, 0.24, 0.33), vec3(0.12, 0.42, 0.52), smoothstep(vBed, ${WATER_Y.toFixed(3)}, vW.y));`,
        THREE.BackSide,
      ),
      make(
        `vec2 p = vW.xz; float far = length(p - uC.xz) / max(uR, 0.01);
         c = mix(vec3(0.2, 0.135, 0.085), vec3(0.3, 0.21, 0.135), n2(p * 1.3));
         c *= 0.8 + 0.4 * n2(p * 7.0);
         c = mix(c, vec3(0.38, 0.35, 0.32) * (0.8 + 0.3 * n2(p * 11.0)), stones(p * 9.0) * 0.55);
         c *= mix(1.0, 0.42, smoothstep(0.45, 1.0, far));`,
        THREE.FrontSide,
      ),
    ]
  }, [])
  useEffect(
    () => () => {
      geo.dispose()
      wall.dispose()
      floor.dispose()
    },
    [geo, wall, floor],
  )

  useFrame(() => {
    const g = root.current
    if (!g) return
    const r = xray.pitR.value
    g.visible = r > 0.05
    if (!g.visible) return
    const c = xray.pit.value
    c.y = floorY
    g.position.set(c.x, 0, c.z)
    wall.uniforms.uLight.value = floor.uniforms.uLight.value = 1.5 - night.value * 0.6
    const pos = geo.attributes.position as THREE.BufferAttribute
    const bed = geo.attributes.aBed as THREE.BufferAttribute
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      const h = heightAt(c.x + x, c.z + z)
      const top = Math.max(h, WATER_Y - 0.01)
      pos.setXYZ(i, x, top, z)
      pos.setXYZ(i + SEGMENTS + 1, x, floorY, z)
      bed.setX(i, h)
      bed.setX(i + SEGMENTS + 1, h)
    }
    pos.needsUpdate = bed.needsUpdate = true
    disc.current?.scale.set(r, r, 1)
  })
  return (
    <group ref={root} visible={false} userData={{ noShadow: true }}>
      <mesh geometry={geo} material={wall} frustumCulled={false} raycast={() => {}} />
      <mesh ref={disc} material={floor} rotation={[-Math.PI / 2, 0, 0]} position={[0, floorY, 0]} frustumCulled={false} raycast={() => {}}>
        <circleGeometry args={[1, 72]} />
      </mesh>
    </group>
  )
}

/** Things that make way for the followed train: moved on every frame, `Boxes` reads `dips` (see its props `dips` and `of`). */
export function useDips(things: Thing[]): Dips {
  const dips = useMemo(() => new Dips(things), [things])
  useFrame((_, dt) => dips.step(Math.min(dt, 0.1), giveWay.sight, giveWay.soon))
  return dips
}

/** A building of its own (landmark, terminal): sinks into the ground as a whole while it hides the followed train. Not for turned ones. */
export function MakeWay({ children }: { children: ReactNode }) {
  const root = useRef<THREE.Group>(null)
  const dips = useRef<Dips | null>(null)
  useEffect(() => {
    dips.current = null // measured when it is needed
  }, [children])
  useFrame((_, dt) => {
    const g = root.current
    if (!g || (!dips.current && !giveWay.sight)) return
    if (!dips.current) {
      g.position.y = 0
      const b = new THREE.Box3().setFromObject(g)
      if (b.isEmpty()) return
      dips.current = new Dips([{ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, ax: 1, az: 0, hl: (b.max.x - b.min.x) / 2, hw: (b.max.z - b.min.z) / 2, base: Math.min(LAND_Y, b.min.y), top: b.max.y }])
    }
    const d = dips.current
    d.step(Math.min(dt, 0.1), giveWay.sight, giveWay.soon)
    if (d.changed.length) g.position.y = -d.value[0] * (d.things[0].top - LAND_Y + 0.1)
  })
  return <group ref={root}>{children}</group>
}

/**
 * Fades the underground view in and out. Everything with `userData.glass` (the number is its drawing order) then wears a see-through
 * twin of its material. The twins are compiled ahead, so that the switch does not stall; solid materials stay the normal case, because
 * see-through ones are much dearer for a phone.
 */
export function SeeFade({ see }: { see: boolean }) {
  const { gl, scene, camera } = useThree()
  const twins = useRef(new Map<THREE.Mesh, { solid: THREE.Material; glass: THREE.Material }>())
  const on = useRef(false)
  const at = useRef(0)
  /** frames until new twins are compiled: haze and lights have to be there first, they are part of the program */
  const warm = useRef(0)

  const wear = (glass: boolean) => {
    on.current = glass
    for (const [m, t] of twins.current) {
      if (glass) {
        // the solid one may have got a new picture or colour since
        t.glass.copy(t.solid)
        t.glass.transparent = true
      }
      m.material = glass ? t.glass : t.solid
      m.renderOrder = glass ? (m.userData.glass as number) : 0
    }
  }

  // after every change of the city: twins for new meshes, none for those that are gone
  useEffect(() => {
    const seen = new Set<THREE.Mesh>()
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.userData.glass === undefined) return
      seen.add(m)
      if (twins.current.has(m)) return
      const solid = m.material as THREE.Material
      const glass = solid.clone()
      glass.onBeforeCompile = solid.onBeforeCompile
      glass.customProgramCacheKey = solid.customProgramCacheKey
      twins.current.set(m, { solid, glass })
      warm.current = 20
    })
    for (const [m, t] of twins.current) {
      if (seen.has(m)) continue
      t.glass.dispose()
      twins.current.delete(m)
    }
  })
  useEffect(() => {
    const all = twins.current
    return () => {
      xray.see.value = 0
      for (const t of all.values()) t.glass.dispose()
      all.clear()
    }
  }, [])

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1) / 0.9
    const t = (at.current = Math.min(1, Math.max(0, at.current + (see ? step : -step))))
    xray.see.value = t * t * (3 - 2 * t)
    const glass = see || t > 0
    if (glass !== on.current) wear(glass)
    if (warm.current > 0 && --warm.current === 0 && !glass) {
      wear(true)
      gl.compile(scene, camera)
      wear(false)
    }
    // while they fade they still hide what is behind them (else the ground would be drawn over the houses), later the lines show through
    if (glass) for (const w of twins.current.values()) w.glass.depthWrite = xray.see.value < 0.6
  })
  return null
}

/** The lines as glowing bands in their colours: only in the underground view, light runs along them. */
export function LineGlow({ net }: { net: Network3D }) {
  const doc = useEditor((s) => s.doc)
  const root = useRef<THREE.Group>(null)
  const time = useMemo(() => ({ value: 0 }), [])
  const bands = useMemo(() => {
    const lanes = ribbonLanes(net.lines)
    return net.lines.map((ln, l) => {
      const a = ribbonArrays(ln, lanes[l])
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(a.position, 3))
      g.setAttribute('side', new THREE.BufferAttribute(a.side, 4))
      g.setAttribute('run', new THREE.BufferAttribute(a.run, 1))
      g.setIndex(a.index)
      const m = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: { uColor: { value: new THREE.Color(shownColor(doc, ln.line)) }, uSee: xray.see, uTime: time },
        vertexShader: `attribute vec4 side; attribute float run; varying float vS, vRun, vDeep; uniform float uSee;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  // never thinner than a few pixels, however far away
  float half_ = max(0.1, distance(w.xyz, cameraPosition) * 0.0042);
  w.xz += side.xy * half_ * (side.z * 1.9 + side.w * 2.3);
  vS = side.z * 1.9; vRun = run; vDeep = smoothstep(${(LAND_Y - 0.5).toFixed(2)}, ${(LAND_Y - 1).toFixed(2)}, position.y);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragmentShader: `varying float vS, vRun, vDeep; uniform vec3 uColor; uniform float uSee, uTime;
void main() {
  float d = abs(vS);
  float core = 1.0 - smoothstep(0.75, 1.0, d);
  float glow = pow(max(0.0, 1.0 - d / 1.9), 2.0) * mix(0.25, 0.7, vDeep);
  // a light that runs along the tunnel
  float beat = pow(0.5 + 0.5 * sin(vRun * 0.7 - uTime * 2.4), 14.0) * vDeep;
  vec3 c = uColor * mix(0.75, 1.0, vDeep) + beat * 0.45 * core;
  gl_FragColor = vec4(c, max(core * mix(0.6, 0.9, vDeep), glow) * uSee);
  #include <colorspace_fragment>
}`,
      })
      return { g, m, id: ln.line.id }
    })
  }, [net, doc, time])
  useEffect(
    () => () => {
      for (const b of bands) {
        b.g.dispose()
        b.m.dispose()
      }
    },
    [bands],
  )
  useFrame((_, dt) => {
    time.value += Math.min(dt, 0.1)
    if (root.current) root.current.visible = xray.see.value > 0.01
  })
  return (
    <group ref={root} visible={false} userData={{ noShadow: true }}>
      {bands.map((b) => (
        <mesh key={b.id} geometry={b.g} material={b.m} frustumCulled={false} renderOrder={6} raycast={() => {}} />
      ))}
    </group>
  )
}
