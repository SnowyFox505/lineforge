import * as THREE from 'three'
import { carOffsets, VEHICLES } from '../../model/vehicles'
import type { PoiModel } from '../../model/poi'
import { night, poolTexture, windowsCompile } from '../../view3d/night'
import { WHEEL } from '../../view3d/poiAttractions'
import { kitMaterial } from '../../view3d/poiKit'
import { poiPart } from '../../view3d/poiModels'
import { sky as gameSky } from '../../view3d/sky'
import { GLASS } from '../../view3d/vehicleModels/parts'
import { carGeometry } from '../../view3d/vehicles3d'
import { windowLightsAt, windowLights } from '../../view3d/windowLights'
import { headSpeed } from './motion'

/**
 * The film of the update screen, in the 3D world of the game: a glowing line is forged through a plan, the city grows out of the
 * ground beside it, every station is one real step of the update. At the terminal a train comes in and the camera boards it.
 */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** 0..1 with a little overshoot, the same curve as `lfGrow` in the shaders */
const pop = (x: number) => {
  const t = clamp01(x) - 1
  return 1 + 2.3 * t * t * t + 1.3 * t * t
}

const DECK = 0.9
const GAUGE = 0.095
const ROUTE = [[0, 6], [0, 0], [2.4, -10], [-2.6, -23], [2.6, -34], [0, -41.5], [0, -44], [0, -52], [0, -62], [0, -76]]
/** where the steps stand along the line, and where the line ends (the hall needs a straight line: its last bend is over at z = -44) */
const STOPS = [14, 27, 40]
const END = 62
/** the hall of the terminal */
const HALL = { from: END - 10, to: END + 5, r: 2.5 }
/** the finale, in seconds after the head has arrived */
const TURN = 1.35
const TRAIN_IN = 0.45
const TRAIN_STOP = 2.75
const BOARD = 3.05
const INSIDE = 3.95

const GROW = /* glsl */ `
uniform float uHead;
attribute float aGrow;
float lfGrow() {
  float t = clamp((uHead - aGrow) / 5.0, 0.0, 1.0) - 1.0;
  return 1.0 + 2.3 * t * t * t + 1.3 * t * t;
}
`

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

interface Sample {
  x: number
  z: number
  tx: number
  tz: number
}

export interface FilmOptions {
  accent: string
  family: string
}

export class UpdateFilm {
  /** called when the head reaches a station (hit1..3) and the terminal (finale) */
  onCue: (cue: 'hit1' | 'hit2' | 'hit3' | 'finale') => void = () => {}
  private passed = 0
  /** the steps that are done (0..3); the head waits at the station of the next one */
  stage = 0
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(56, 1, 0.02, 160)
  private accent: THREE.Color
  private opts: FilmOptions
  private head = { value: 0 }
  private headPos = { value: new THREE.Vector3() }
  private time = { value: 0 }
  private v = 0
  private t = 0
  private arrived = -1
  private samples: Sample[] = []
  private step = 0
  private light: THREE.PointLight
  private core: THREE.Sprite
  private halo: THREE.Sprite
  private ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private risers: { o: THREE.Object3D; at: number; drop: number }[] = []
  private sparks: { p: Float32Array; v: Float32Array; life: Float32Array; geo: THREE.BufferGeometry; next: number }
  private train = new THREE.Group()
  private cars: { g: THREE.Group; off: number }[] = []
  private door!: { room: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; leaves: THREE.Mesh[] }
  private versionSign!: { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D }
  private wheel: THREE.Object3D | null = null
  private look = new THREE.Vector3()
  private own: { dispose: () => void }[] = []

  constructor(canvas: HTMLCanvasElement, opts: FilmOptions) {
    this.opts = opts
    this.accent = new THREE.Color(opts.accent)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    night.value = 1
    windowLightsAt(20 * 60 + 40)
    windowLights.value.needsUpdate = true

    const curve = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
    const n = 420
    this.step = curve.getLength() / n
    curve.arcLengthDivisions = 1200
    curve.updateArcLengths()
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n)
      const d = curve.getTangentAt(i / n)
      this.samples.push({ x: p.x, z: p.z, tx: d.x, tz: d.z })
    }

    this.scene.fog = new THREE.Fog('#a4606a', 18, 74)
    this.buildSky()
    this.scene.add(new THREE.HemisphereLight('#9297cc', '#3a2f38', 1.5))
    const sun = new THREE.DirectionalLight('#ff9a5c', 2.1)
    sun.position.set(-14, 7, -30)
    const fill = new THREE.DirectionalLight('#a3a9dc', 0.85)
    fill.position.set(12, 14, 20)
    this.scene.add(sun, fill)
    this.buildGround()
    this.buildCity()
    this.buildLine()
    this.buildStops()
    this.buildTerminal()
    this.buildTrain()

    this.light = new THREE.PointLight('#ffb25e', 0, 13, 1.5)
    this.core = this.glow('#fff3d6', 0.9)
    this.halo = this.glow('#ff8a2e', 3.4)
    this.scene.add(this.light, this.core, this.halo)
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: this.accent }, uK: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uK; void main(){ float r = length(vUv); float a = pow(smoothstep(uK * 0.72, uK, r), 3.0) * (1.0 - smoothstep(uK, uK + 0.012, r)); gl_FragColor = vec4(uColor * a * (1.0 - uK) * 0.55, 1.0); }',
      }),
    )
    this.ring.rotation.x = -Math.PI / 2
    this.ring.scale.setScalar(44)
    this.ring.visible = false
    this.scene.add(this.ring)
    this.sparks = this.buildSparks()
    this.place(0)
    this.renderer.compile(this.scene, this.camera)
  }

  /** a point beside the line: `s` along it, `side` to the right */
  private at(s: number, side = 0): Sample {
    const i = Math.min(this.samples.length - 1.001, Math.max(0, s / this.step))
    const a = this.samples[Math.floor(i)]
    const b = this.samples[Math.floor(i) + 1]
    const f = i % 1
    const tx = mix(a.tx, b.tx, f)
    const tz = mix(a.tz, b.tz, f)
    return { x: mix(a.x, b.x, f) - tz * side, z: mix(a.z, b.z, f) + tx * side, tx, tz }
  }

  private nearest(x: number, z: number) {
    let d = Infinity
    let s = 0
    for (let i = 0; i < this.samples.length; i += 2) {
      const e = Math.hypot(this.samples[i].x - x, this.samples[i].z - z)
      if (e < d) {
        d = e
        s = i * this.step
      }
    }
    return { d, s }
  }

  /** A material whose things rise out of the ground when the head has come by (`aGrow` = where along the line) */
  private growing(mat: THREE.MeshStandardMaterial, mode: 'instances' | 'drop', windows = false) {
    mat.onBeforeCompile = (shader) => {
      if (windows) windowsCompile(shader)
      shader.uniforms.uHead = this.head
      shader.vertexShader =
        GROW +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          (mode === 'instances'
            ? 'float lfK = lfGrow();\n transformed.y = lfK < 1.0 ? transformed.y + lfK - 1.0 : (transformed.y + 0.5) * lfK - 0.5;\n if (lfK <= 0.001) transformed *= 0.0;\n'
            : 'transformed.y -= (1.0 - lfGrow()) * 1.6;\n') + '#include <project_vertex>',
        )
    }
    mat.customProgramCacheKey = () => `lf-film-${mode}-${windows}`
    this.own.push(mat)
    return mat
  }

  private glow(color: string, size: number) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: poolTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
    s.scale.setScalar(size)
    return s
  }

  private buildSky() {
    const m = gameSky.clone()
    const u = m.uniforms
    u.uHorizon.value = new THREE.Color('#ff9a62')
    u.uMiddle.value = new THREE.Color('#7a4f8c')
    u.uTop.value = new THREE.Color('#111a44')
    u.uBelow.value = new THREE.Color('#3a2c4a')
    u.uGlow.value = new THREE.Color('#ffcf8a')
    u.uCloud.value = new THREE.Color('#c77a8c')
    u.uSun.value = new THREE.Vector3(-0.22, 0.05, -1)
    u.uTime = this.time
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), m)
    dome.renderOrder = -10
    dome.frustumCulled = false
    dome.onBeforeRender = (_r, _s, cam) => dome.position.copy(cam.position)
    this.scene.add(dome)
    this.own.push(m)
  }

  private buildGround() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAccent: { value: this.accent }, uPos: this.headPos, uTime: this.time, uFog: { value: (this.scene.fog as THREE.Fog).color } },
      vertexShader: 'varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 v = viewMatrix * w; vD = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: /* glsl */ `
varying vec3 vW;
varying float vD;
uniform vec3 uAccent, uPos, uFog;
uniform float uTime;
float line(float x, float every, float w) {
  float d = abs(fract(x / every + 0.5) - 0.5) * every;
  float a = max(fwidth(x), 0.0001);
  return (1.0 - smoothstep(w - a, w + a, d)) * min(1.0, w * 2.5 / a);
}
void main() {
  vec2 p = vW.xz;
  float dist = length(p - uPos.xz);
  // the plan ahead of the head, the finished city behind it
  float front = p.y - uPos.z - abs(p.x - uPos.x) * 0.3;
  float built = smoothstep(-3.0, 2.0, front);
  float street = max(line(p.x, 4.0, 0.36), line(p.y, 4.0, 0.36));
  float mid = max(line(p.x, 4.0, 0.02) * step(0.5, fract(p.y * 1.6)), line(p.y, 4.0, 0.02) * step(0.5, fract(p.x * 1.6)));
  float fine = max(line(p.x, 1.0, 0.008), line(p.y, 1.0, 0.008));
  float edge = max(abs(line(p.x, 4.0, 0.38) - line(p.x, 4.0, 0.35)), abs(line(p.y, 4.0, 0.38) - line(p.y, 4.0, 0.35)));
  vec3 plan = vec3(0.012, 0.02, 0.05) + vec3(0.03, 0.07, 0.2) * fine + vec3(0.10, 0.2, 0.5) * edge;
  vec3 city = mix(vec3(0.055, 0.06, 0.075), vec3(0.03, 0.031, 0.042), street) + vec3(0.3) * mid * street;
  // street lamps
  vec2 l = vec2(p.x, p.y);
  vec2 cell = abs(fract(l / 2.0) - 0.5) * 2.0;
  float pool = exp(-dot(cell, cell) * 7.0) * street;
  city += vec3(1.0, 0.6, 0.26) * pool * 0.5;
  vec3 c = mix(plan, city, built);
  // the light of the forge runs over the ground, and the seam between plan and city glows
  c += vec3(1.0, 0.5, 0.18) * 0.5 * exp(-dist * 0.75);
  c += uAccent * 0.55 * exp(-abs(front) * 1.7) * exp(-dist * 0.075) * (0.25 + 0.75 * max(edge, fine));
  c = mix(c, uFog, smoothstep(20.0, 66.0, vD));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    })
    const g = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mat)
    g.rotation.x = -Math.PI / 2
    g.position.z = -30
    this.scene.add(g)
  }

  private buildCity() {
    const r = rng(20)
    const marks: { part: PoiModel; x: number; z: number; r: number; turn: number; scale: number }[] = [
      { part: 'cathedral', x: -7.4, z: -8, r: 2.4, turn: 0.5, scale: 1.15 },
      { part: 'wheel', x: 8.6, z: -17, r: 2.4, turn: -0.7, scale: 1.25 },
      { part: 'football', x: -10, z: -31, r: 3.4, turn: 0.4, scale: 1.2 },
      { part: 'townhall', x: 7.6, z: -33, r: 2.3, turn: -1.2, scale: 1.15 },
      { part: 'tvtower', x: -6.6, z: -47, r: 2, turn: 0, scale: 1.4 },
      { part: 'castle', x: 11, z: -47, r: 2.6, turn: 0, scale: 1.2 },
    ]
    for (const m of marks) {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(poiPart(m.part, this.opts.accent), kitMaterial))
      if (m.part === 'wheel') {
        this.wheel = new THREE.Group()
        this.wheel.position.y = WHEEL.hub
        this.wheel.add(new THREE.Mesh(poiPart('wheelRim', this.opts.accent), kitMaterial))
        g.add(this.wheel)
      }
      g.position.set(m.x, 0, m.z)
      g.rotation.y = m.turn
      g.scale.setScalar(m.scale)
      this.scene.add(g)
      const { s, d } = this.nearest(m.x, m.z)
      this.risers.push({ o: g, at: s + d * 0.25 - 4, drop: 0 })
    }

    const houses: { m: THREE.Matrix4; at: number; c: THREE.Color }[] = []
    const trees: { m: THREE.Matrix4; at: number; c: THREE.Color }[] = []
    const walls = ['#d9cbb4', '#c9b08c', '#b86f52', '#a65a48', '#e2ddd2', '#9aa7b5', '#c7bfae', '#8d5a4a'].map((c) => new THREE.Color(c))
    const glass = ['#5f7f9c', '#48637f', '#6e8a94'].map((c) => new THREE.Color(c))
    const greens = ['#3f6b35', '#4f7d3b', '#35602f'].map((c) => new THREE.Color(c))
    const quat = new THREE.Quaternion()
    const push = (list: typeof houses, x: number, z: number, w: number, h: number, d: number, at: number, c: THREE.Color) =>
      list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, h / 2, z), quat, new THREE.Vector3(w, h, d)), at, c })
    for (let bx = -8; bx < 8; bx++) {
      for (let bz = -20; bz < 4; bz++) {
        for (let k = 0; k < 4; k++) {
          const x = bx * 4 + 2 + (k % 2 ? 0.78 : -0.78)
          const z = bz * 4 + 2 + (k < 2 ? 0.78 : -0.78)
          const { d, s } = this.nearest(x, z)
          const nearStop = STOPS.some((q) => Math.abs(q - s) < 4)
          const nearHall = s > HALL.from - 1.5
          const clear = nearHall ? 4 : nearStop ? 2.9 : 1.75
          const taken = marks.some((m) => Math.hypot(m.x - x, m.z - z) < m.r + 0.7)
          // the start is there from the beginning, so the first look through the button already shows a town
          const at = s + d * 0.3 - 5 - r() * 2.4
          if (taken || d < clear || r() < 0.08) {
            if (!taken && d > (nearStop ? 2.2 : 1.2) && !nearHall) push(trees, x + (r() - 0.5) * 0.6, z + (r() - 0.5) * 0.6, 0.5 + r() * 0.25, 0.7 + r() * 0.4, 0.5 + r() * 0.25, at, greens[Math.floor(r() * 3)])
            continue
          }
          // (no towers at the start: the camera comes down there)
          const tower = d > 3.4 && z < -7 && r() < 0.15
          const h = tower ? 2.6 + r() * 2.6 : 0.65 + r() * (d < 4 ? 0.75 : 1.5)
          push(houses, x, z, 1.02 + r() * 0.34, h, 1.02 + r() * 0.34, at, (tower ? glass : walls)[Math.floor(r() * (tower ? glass : walls).length)])
        }
      }
    }
    const make = (list: typeof houses, geo: THREE.BufferGeometry, mat: THREE.Material) => {
      geo.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(list.map((h) => h.at)), 1))
      const mesh = new THREE.InstancedMesh(geo, mat, list.length)
      list.forEach((h, i) => {
        mesh.setMatrixAt(i, h.m)
        mesh.setColorAt(i, h.c)
      })
      mesh.frustumCulled = false
      this.scene.add(mesh)
    }
    make(houses, new THREE.BoxGeometry(1, 1, 1), this.growing(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'instances', true))
    make(trees, new THREE.IcosahedronGeometry(0.5, 1), this.growing(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 'instances'))
  }

  /** a bar with a rectangular section that follows the line; `ahead` = how far before the head it starts to rise */
  private bar(from: number, to: number, side: number, half: number, low: number, high: number, ahead = 0) {
    const pos: number[] = []
    const grow: number[] = []
    const across: number[] = []
    const idx: number[] = []
    const n = Math.ceil((to - from) / 0.3)
    for (let i = 0; i <= n; i++) {
      const s = mix(from, to, i / n)
      const a = this.at(s, side - half)
      const b = this.at(s, side + half)
      pos.push(a.x, high, a.z, b.x, high, b.z, b.x, low, b.z, a.x, low, a.z)
      for (let k = 0; k < 4; k++) grow.push(s - ahead)
      across.push(-1, 1, 1, -1)
      if (i < n) for (let k = 0; k < (low === high ? 1 : 4); k++) {
        const p = i * 4 + k
        const q = i * 4 + ((k + 1) % 4)
        idx.push(p, q, p + 4, q, q + 4, p + 4)
      }
    }
    if (low !== high) idx.push(0, 2, 1, 0, 3, 2, n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aGrow', new THREE.Float32BufferAttribute(grow, 1))
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(across, 1))
    g.setIndex(idx)
    return g
  }

  private buildLine() {
    const deck = this.growing(new THREE.MeshStandardMaterial({ color: '#8f8a86', roughness: 0.9, flatShading: true, side: THREE.DoubleSide }), 'drop')
    const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
      const mesh = new THREE.Mesh(g, m)
      mesh.frustumCulled = false
      mesh.renderOrder = order
      this.scene.add(mesh)
    }
    add(this.bar(0, END + 5, 0, 0.36, DECK - 0.16, DECK, 7), deck)
    for (const s of [-1, 1]) add(this.bar(0, END + 5, s * 0.36, 0.025, DECK - 0.1, DECK + 0.07, 6), deck)
    // the viaduct rises just ahead of the head, which then welds the rails on it
    const at: number[] = []
    for (let s = 1; s < END + 5; s += 1.7) at.push(s)
    const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.growing(new THREE.MeshStandardMaterial({ color: '#7d7874', roughness: 0.95 }), 'instances'), at.length)
    pillars.geometry.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(at.map((s) => s - 8)), 1))
    at.forEach((s, i) => {
      const p = this.at(s)
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p.tx, p.tz))
      pillars.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, (DECK - 0.1) / 2, p.z), q, new THREE.Vector3(0.44, DECK - 0.1, 0.16)))
    })
    pillars.frustumCulled = false
    this.scene.add(pillars)

    // the rails: white hot at the head, then orange, then they cool down to the colour of the line
    const rail = (soft: boolean) =>
      new THREE.ShaderMaterial({
        transparent: soft,
        depthWrite: !soft,
        side: THREE.DoubleSide,
        blending: soft ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uHead: this.head, uAccent: { value: this.accent }, uTime: this.time },
        vertexShader: 'attribute float aGrow; attribute float aSide; varying float vS; varying float vSide; varying float vD; void main(){ vS = aGrow; vSide = aSide; vec4 v = modelViewMatrix * vec4(position, 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }',
        fragmentShader: /* glsl */ `
varying float vS;
varying float vSide;
varying float vD;
uniform float uHead, uTime;
uniform vec3 uAccent;
void main() {
  float age = uHead - vS;
  if (age < 0.0) discard;
  vec3 c = mix(vec3(1.0, 0.95, 0.8), vec3(1.0, 0.45, 0.1), smoothstep(0.0, 1.8, age));
  c = mix(c, uAccent, smoothstep(1.2, 6.5, age));
  // light runs along the finished line, after the head
  float pulse = pow(0.5 + 0.5 * sin(vS * 0.9 - uTime * 9.0), 8.0);
  ${soft
    ? 'float a = pow(1.0 - abs(vSide), 1.3) * (0.13 + 0.8 * exp(-age * 0.8) + 0.12 * pulse) * exp(-vD * 0.03) * mix(1.0, 0.4, smoothstep(5.0, 12.0, age)); gl_FragColor = vec4(c * a, 1.0);'
    : 'gl_FragColor = vec4(c * (0.8 + 0.5 * pulse + 1.4 * exp(-age)), 1.0);'}
  #include <colorspace_fragment>
}`,
      })
    const hard = rail(false)
    for (const s of [-1, 1]) add(this.bar(0, END + 1.5, s * GAUGE, 0.014, DECK, DECK + 0.035), hard)
    add(this.bar(0, END + 1.5, 0, 0.335, DECK + 0.012, DECK + 0.012), rail(true), 3)
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    b.position.set(x, y, z)
    return b
  }

  private sign(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = Math.round((1024 * h) / w)
    const ctx = c.getContext('2d')!
    draw(ctx, c.width, c.height)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }))
    this.own.push(tex)
    return { mesh, tex, ctx }
  }

  /** a station sign in the look of the game: a badge in the colour of the line and the name of the step */
  private plate(g: CanvasRenderingContext2D, W: number, H: number, badge: string, text: string, big = false) {
    g.fillStyle = '#0b1530'
    g.fillRect(0, 0, W, H)
    g.strokeStyle = 'rgba(255,255,255,0.85)'
    g.lineWidth = H * 0.035
    g.strokeRect(H * 0.06, H * 0.06, W - H * 0.12, H - H * 0.12)
    const bw = badge ? H * 0.62 : 0
    if (badge) {
      g.fillStyle = this.opts.accent
      g.beginPath()
      g.roundRect(H * 0.2, H * 0.2, bw, H * 0.6, H * 0.16)
      g.fill()
      g.fillStyle = '#0b1530'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = `700 ${H * 0.44}px ${this.opts.family}`
      g.fillText(badge, H * 0.2 + bw / 2, H * 0.52)
    }
    const left = badge ? H * 0.2 + bw + H * 0.2 : H * 0.2
    let size = H * (big ? 0.6 : 0.44)
    g.font = `700 ${size}px ${this.opts.family}`
    const room = W - left - H * 0.22
    const wide = g.measureText(text).width
    if (wide > room) g.font = `700 ${(size *= room / wide)}px ${this.opts.family}`
    g.fillStyle = '#fff'
    g.textAlign = big ? 'center' : 'left'
    g.textBaseline = 'middle'
    g.fillText(text, big ? left + room / 2 : left, H * 0.52)
  }

  private buildStops() {
    const stone = new THREE.MeshStandardMaterial({ color: '#b9b3a8', roughness: 0.9, flatShading: true, side: THREE.DoubleSide })
    const steel = new THREE.MeshStandardMaterial({ color: '#39424f', roughness: 0.5, metalness: 0.4 })
    const lamp = new THREE.MeshBasicMaterial({ color: '#ffe2ad', side: THREE.DoubleSide })
    const roof = new THREE.MeshStandardMaterial({ color: '#8c93a3', roughness: 0.6, metalness: 0.2, flatShading: true, side: THREE.DoubleSide })
    const edge = new THREE.MeshBasicMaterial({ color: this.accent, side: THREE.DoubleSide })
    const names = ['Version suchen', 'Speicher leeren', 'Städte sichern']
    STOPS.forEach((s, i) => {
      const g = new THREE.Group()
      // platforms, roofs and their edges follow the bend of the line, so the track always has its room
      const along = (half: number, side: number, width: number, low: number, high: number, m: THREE.Material) => {
        const b = new THREE.Mesh(this.bar(s - half, s + half, side, width / 2, low, high), m)
        b.frustumCulled = false
        g.add(b)
      }
      for (const side of [-1, 1]) {
        along(2.3, side * 0.99, 1.08, 0, DECK + 0.1, stone)
        along(2.3, side * 0.5, 0.04, DECK + 0.1, DECK + 0.106, edge)
        along(1.8, side * 1.3, 0.78, DECK + 0.895, DECK + 0.945, roof)
        along(1.7, side * 1.1, 0.05, DECK + 0.875, DECK + 0.895, lamp)
        along(1.8, side * 0.9, 0.02, DECK + 0.89, DECK + 0.95, edge)
        for (const e of [-1.3, 0, 1.3]) {
          const q = this.at(s + e, side * 1.3)
          g.add(this.box(0.05, 0.85, 0.05, q.x, DECK + 0.48, q.z, steel))
        }
      }
      const p = this.at(s - 0.6)
      const gantry = new THREE.Group()
      for (const side of [-1, 1]) gantry.add(this.box(0.07, DECK + 2.3, 0.07, side * 1.72, (DECK + 2.3) / 2, 0, steel))
      gantry.add(this.box(3.5, 0.07, 0.07, 0, DECK + 2.3, 0, steel))
      const { mesh } = this.sign(2.9, 0.58, (c, W, H) => this.plate(c, W, H, String(i + 1), names[i]))
      mesh.position.set(0, DECK + 1.95, 0.05)
      gantry.add(mesh)
      gantry.position.set(p.x, 0, p.z)
      gantry.rotation.y = Math.atan2(-p.tx, -p.tz)
      g.add(gantry)
      this.scene.add(g)
      // the sign has to be readable long before the head is there
      this.risers.push({ o: g, at: s - 13, drop: 3.4 })
    })
  }

  private buildTerminal() {
    const g = new THREE.Group()
    const stone = new THREE.MeshStandardMaterial({ color: '#b9b3a8', roughness: 0.85 })
    const steel = new THREE.MeshStandardMaterial({ color: '#2d3644', roughness: 0.45, metalness: 0.5 })
    const lit = new THREE.MeshBasicMaterial({ color: '#ffe0a6' })
    const strip = new THREE.MeshBasicMaterial({ color: this.accent })
    const wood = new THREE.MeshStandardMaterial({ color: '#9c6b43', roughness: 0.7 })
    const tiles = this.tiles()
    const a = this.at(HALL.from).z
    const b = this.at(HALL.to).z
    const len = a - b
    const mid = (a + b) / 2
    for (const side of [-1, 1]) {
      g.add(this.box(1.9, DECK + 0.1, len, side * 1.4, (DECK + 0.1) / 2, mid, stone))
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.9, len), tiles)
      floor.rotation.x = -Math.PI / 2
      floor.position.set(side * 1.4, DECK + 0.101, mid)
      g.add(floor)
      // lamps and benches
      for (let z = b + 2.2; z < a - 2; z += 3.2) {
        g.add(this.box(0.035, 0.95, 0.035, side * 1.95, DECK + 0.55, z, steel), this.box(0.3, 0.025, 0.05, side * 1.85, DECK + 1.02, z, lit))
        g.add(this.box(0.16, 0.03, 0.8, side * 1.95, DECK + 0.24, z + 1.5, wood), this.box(0.03, 0.16, 0.8, side * 2.03, DECK + 0.33, z + 1.5, wood))
        for (const e of [-0.3, 0.3]) g.add(this.box(0.12, 0.13, 0.03, side * 1.95, DECK + 0.165, z + 1.5 + e, steel))
      }
      g.add(this.box(0.05, 0.012, len, side * 0.52, DECK + 0.104, mid, strip))
    }
    const rib = new THREE.TorusGeometry(HALL.r, 0.055, 6, 40, Math.PI)
    const tube = new THREE.TorusGeometry(HALL.r - 0.08, 0.018, 5, 40, Math.PI)
    for (let z = b; z <= a + 0.01; z += len / 9) {
      const r = new THREE.Mesh(rib, steel)
      r.position.set(0, DECK, z)
      const l = new THREE.Mesh(tube, lit)
      l.position.copy(r.position)
      g.add(r, l)
    }
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(HALL.r, HALL.r, len, 40, 1, true, -Math.PI / 2, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#86a6d6', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    )
    roof.rotation.x = -Math.PI / 2
    roof.position.set(0, DECK, mid)
    g.add(roof)
    const sign = this.sign(2.9, 0.72, () => {})
    this.versionSign = { tex: sign.tex, ctx: sign.ctx }
    sign.mesh.position.set(0, DECK + 1.5, this.at(END).z - 1.6)
    g.add(sign.mesh, this.box(3, 0.82, 0.08, 0, DECK + 1.5, this.at(END).z - 1.66, steel))
    // the end of the line
    const stop = this.at(END + 2.3).z
    g.add(this.box(0.5, 0.07, 0.08, 0, DECK + 0.2, stop, new THREE.MeshStandardMaterial({ color: '#c8322b', roughness: 0.6 })))
    for (const e of [-0.13, 0.13]) g.add(this.box(0.05, 0.22, 0.2, e, DECK + 0.11, stop - 0.12, steel))
    this.scene.add(g)
    this.risers.push({ o: g, at: HALL.from - 15, drop: 4 })
    this.setVersion('')
  }

  /** polished tiles with a rough strip along the edge */
  private tiles() {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 128
    const g = c.getContext('2d')!
    const r = rng(4)
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 4; y++) {
        const v = 150 + r() * 34
        g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.92})`
        g.fillRect(x * 32, y * 32, 32, 32)
        g.strokeStyle = 'rgba(40,40,55,0.55)'
        g.strokeRect(x * 32 + 0.5, y * 32 + 0.5, 32, 32)
      }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.y = 34
    tex.anisotropy = 8
    this.own.push(tex)
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.1 })
  }

  get speed() {
    return this.arrived < 0 ? this.v : 0
  }

  /** 0..1 along the line */
  get way() {
    return Math.min(1, this.head.value / END)
  }

  setVersion(version: string) {
    const { ctx, tex } = this.versionSign
    this.plate(ctx, ctx.canvas.width, ctx.canvas.height, '', version ? `Version ${version}` : 'Neue Version', true)
    tex.needsUpdate = true
  }

  private buildTrain() {
    const spec = VEHICLES.sbahn
    const paint = `#${this.accent.getHexString()}`
    const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 })
    // so close to the train a flat bright window would look like paper: ceiling lamps above, seats below
    body.onBeforeCompile = (shader) => {
      shader.uniforms.uGlass = { value: new THREE.Color(GLASS) }
      shader.vertexShader = 'varying vec3 vCar;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCar = position;')
      shader.fragmentShader =
        'varying vec3 vCar;\nuniform vec3 uGlass;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  float pane = 1.0 - smoothstep(0.0, 0.06, distance(vColor.rgb, uGlass));
  if (pane > 0.0) {
    // what the eye sees 0.2 behind the glass moves with the eye
    vec3 e = normalize(vViewPosition);
    float x = vCar.x + e.x * 0.2;
    float y = vCar.y - e.y * 0.2;
    float seat = step(0.42, fract(x * 5.2)) * (1.0 - smoothstep(0.165, 0.175, y));
    float lamp = smoothstep(0.27, 0.3, y);
    vec3 in_ = mix(vec3(0.3, 0.19, 0.1), vec3(0.62, 0.45, 0.26), smoothstep(0.12, 0.3, y)) + vec3(0.5, 0.45, 0.35) * lamp;
    in_ = mix(in_, vec3(0.06, 0.07, 0.12), seat * 0.85);
    totalEmissiveRadiance += in_ * pane;
  }`,
        )
    }
    body.customProgramCacheKey = () => 'lf-film-car'
    const off = carOffsets(spec)
    off.forEach((o, i) => {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(carGeometry(spec, i, i === 0 ? 'head' : i === off.length - 1 ? 'tail' : 'mid', paint), body))
      this.train.add(g)
      this.cars.push({ g, off: o })
    })
    for (const s of [-1, 1]) {
      const l = this.glow('#fff0cf', 0.42)
      l.position.set(spec.lens[0] / 2 + 0.02, 0.09, s * spec.width * 0.3)
      this.cars[0].g.add(l)
    }
    // the way in: a room behind the door, drawn by a shader on one flat piece (parallax included), and two leaves in front of it
    const h = 0.32
    const w = 0.3
    const room = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.ShaderMaterial({
        uniforms: { uCam: { value: new THREE.Vector3() }, uAccent: { value: this.accent } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
varying vec3 vP;
uniform vec3 uCam, uAccent;
float band(float x, float a, float b) { float f = max(fwidth(x), 0.0002); return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
void main() {
  vec3 d = normalize(vP - uCam);
  vec3 lo = vec3(-1.0, -0.16, -0.34), hi = vec3(1.0, 0.16, 0.0);
  vec3 q = max((lo - vP) / d, (hi - vP) / d);
  float t = min(q.x, min(q.y, q.z));
  vec3 p = vP + d * t;
  vec3 c;
  if (t == q.y && d.y > 0.0) {
    c = vec3(0.62, 0.63, 0.66) + vec3(2.2, 2.0, 1.7) * (band(p.z, -0.25, -0.21) + band(p.z, -0.13, -0.09));
  } else if (t == q.y) {
    c = vec3(0.13, 0.15, 0.19) + 0.1 * band(p.z, -0.2, -0.14);
  } else if (t == q.z) {
    // the other side: a closed door in the middle, windows and seats beside it
    float ax = abs(p.x);
    c = vec3(0.74, 0.73, 0.7);
    float door = band(ax, 0.0, 0.14);
    c = mix(c, vec3(0.2, 0.23, 0.28), door);
    c = mix(c, vec3(0.03, 0.05, 0.12), door * band(ax, 0.02, 0.115) * band(p.y, -0.04, 0.1));
    c = mix(c, uAccent, door * band(ax, 0.0, 0.006));
    c = mix(c, vec3(0.05, 0.07, 0.16), band(ax, 0.2, 0.52) * band(p.y, -0.02, 0.1));
    c = mix(c, uAccent * 0.75, band(ax, 0.2, 0.55) * band(p.y, -0.15, -0.035));
  } else {
    c = vec3(0.6);
  }
  c *= 0.75 + 0.35 * (p.y + 0.16) / 0.32;
  // soft corners
  c *= mix(0.6, 1.0, smoothstep(0.0, 0.07, p.z + 0.34 + (t == q.z ? 1.0 : 0.0))) * mix(0.7, 1.0, smoothstep(0.0, 0.05, p.y + 0.16 + (t == q.y ? 1.0 : 0.0)));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
      }),
    )
    const car = this.cars[1].g
    // outside everything the model itself has on its wall
    const shape = carGeometry(spec, 1, 'mid', paint)
    shape.computeBoundingBox()
    const z = shape.boundingBox!.max.z
    room.position.set(0, 0.03 + h / 2, z + 0.004)
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1b2129', roughness: 0.4, metalness: 0.3 })
    // the same light behind the glass as in the other windows
    const shade = this.sign(1, 1, (g, W, H) => {
      const fade = g.createLinearGradient(0, 0, 0, H)
      fade.addColorStop(0, '#ebe5da')
      fade.addColorStop(0.35, '#d9cdbd')
      fade.addColorStop(0.75, '#b09c86')
      fade.addColorStop(1, '#7d7685')
      g.fillStyle = fade
      g.fillRect(0, 0, W, H)
    })
    const pane = shade.mesh.material
    const seam = new THREE.MeshBasicMaterial({ color: this.accent })
    const leaves = [-1, 1].map((s) => {
      const leaf = this.box(w / 2, h + 0.01, 0.008, (s * w) / 4, 0.03 + h / 2, z + 0.01, leafMat)
      leaf.add(this.box(w * 0.39, h * 0.74, 0.002, 0, h * 0.07, 0.0045, pane), this.box(0.004, h, 0.002, (-s * w) / 4 + s * 0.004, 0, 0.0045, seam))
      return leaf
    })
    car.add(room, ...leaves)
    this.door = { room, leaves }
    this.train.visible = false
    this.scene.add(this.train)
  }

  private buildSparks() {
    const n = 260
    const p = new Float32Array(n * 3).fill(-99)
    const life = new Float32Array(n)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3))
    geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1))
    const pts = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'attribute float aLife; varying float vL; void main(){ vL = aLife; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = aLife <= 0.0 ? 0.0 : clamp(46.0 * aLife / -v.z, 1.5, 16.0); }',
        fragmentShader: 'varying float vL; void main(){ if (vL <= 0.0) discard; float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.9, 0.6), vL) * max(0.0, 1.0 - r) * 1.6, 1.0); }',
      }),
    )
    pts.frustumCulled = false
    this.scene.add(pts)
    return { p, v: new Float32Array(n * 3), life, geo, next: 0 }
  }

  private spark(count: number, x: number, y: number, z: number, power: number) {
    const k = this.sparks
    for (let c = 0; c < count; c++) {
      const i = k.next++ % k.life.length
      const a = Math.random() * Math.PI * 2
      const f = power * (0.3 + Math.random() * 0.9)
      k.p.set([x, y, z], i * 3)
      k.v.set([Math.cos(a) * f, (0.6 + Math.random()) * f * 1.1, Math.sin(a) * f], i * 3)
      k.life[i] = 0.55 + Math.random() * 0.45
    }
  }

  private stepSparks(dt: number) {
    const k = this.sparks
    for (let i = 0; i < k.life.length; i++) {
      if (k.life[i] <= 0) continue
      k.life[i] -= dt * 1.5
      k.v[i * 3 + 1] -= 7 * dt
      for (let c = 0; c < 3; c++) k.p[i * 3 + c] += k.v[i * 3 + c] * dt
      if (k.p[i * 3 + 1] < 0.02) {
        k.p[i * 3 + 1] = 0.02
        k.v[i * 3 + 1] *= -0.4
      }
    }
    k.geo.attributes.position.needsUpdate = true
    k.geo.attributes.aLife.needsUpdate = true
  }

  resize(W: number, H: number) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(W, H, false)
    this.camera.aspect = W / H
    // a tall phone sees as much of the street as a wide screen
    this.camera.fov = W < H ? 72 : 54
    this.camera.updateProjectionMatrix()
  }

  /** puts everything where it belongs for the present head */
  private place(dt: number) {
    if (this.arrived >= 0) this.head.value = END + Math.min(16, (this.t - this.arrived) * 11)
    const s = this.head.value
    const p = this.at(Math.min(s, END))
    this.headPos.value.set(p.x, DECK + 0.06, p.z)
    const cold = this.arrived < 0 ? 1 : 1 - smooth((this.t - this.arrived) / 1.1)
    const flick = 0.85 + 0.15 * Math.sin(this.t * 47) * Math.sin(this.t * 31)
    this.core.position.copy(this.headPos.value)
    this.halo.position.copy(this.headPos.value)
    this.light.position.copy(this.headPos.value).y += 0.6
    this.light.intensity = 26 * cold * flick
    if (cold < 0.5) {
      // the fire is out: the same lamp now lights the hall for the train
      this.light.color.set('#ffe3bd')
      this.light.position.set(1.7, DECK + 1.7, this.at(END - 2).z + 0.6)
      this.light.intensity = 11 * (1 - 2 * cold)
    }
    this.core.scale.setScalar(0.85 * cold * flick + 0.001)
    this.halo.scale.setScalar(3.4 * cold * flick + 0.001)
    for (const r of this.risers) {
      const k = pop((s - r.at) / 6)
      r.o.visible = k > 0.002
      if (r.drop) r.o.position.y = (k - 1) * r.drop
      else r.o.scale.y = Math.max(0.001, k) * r.o.scale.x
    }
    if (this.wheel) this.wheel.rotation.z += dt * 0.25
  }

  /** the train `back` units before its stop */
  private placeTrain(back: number) {
    for (const c of this.cars) {
      const p = this.at(END - 2 - back + c.off)
      c.g.position.set(p.x, DECK + 0.035 + 0.07, p.z)
      c.g.rotation.y = Math.atan2(-p.tz, p.tx)
    }
  }

  /**
   * One picture. `enter` (0..1) is how far the camera has come through the button.
   * Returns how close the camera is to being inside the train: 0 on the way, 1 inside.
   */
  frame(dt: number, enter: number): number {
    this.t += dt
    this.time.value = this.t
    if (this.arrived < 0 && enter > 0.35) {
      const limit = this.stage < STOPS.length ? STOPS[this.stage] : END
      this.v = headSpeed(this.v, limit - this.head.value, dt)
      this.head.value = Math.min(limit, this.head.value + this.v * dt)
      const h = this.headPos.value
      this.spark(this.v > 1 ? 3 : 1, h.x, h.y, h.z, 1.5)
      if (this.passed < STOPS.length && this.head.value >= STOPS[this.passed] - 0.05) {
        this.passed++
        this.spark(60, h.x, h.y, h.z, 2.6)
        this.onCue(`hit${this.passed}` as 'hit1' | 'hit2' | 'hit3')
      }
      if (this.head.value >= END - 0.05) {
        this.head.value = END
        this.arrived = this.t
        this.spark(130, h.x, h.y, h.z, 3.4)
        this.onCue('finale')
      }
    }
    this.place(dt)
    this.stepSparks(dt)

    // behind the head, a little to the side, looking ahead of it
    const s = Math.min(END, this.head.value)
    const a = this.at(Math.max(0, s - 4.6), 0.2 * Math.sin(s * 0.13))
    const b = this.at(s + 3.4)
    const cam = this.camera
    const sway = Math.sin(this.t * 0.9) * 0.05
    const chase = new THREE.Vector3(a.x, DECK + 1.28 + sway, a.z + (s < 4.6 ? 4.6 - s : 0))
    const aim = new THREE.Vector3(b.x, DECK + 0.62, b.z)
    // from high above the plan down to the line
    const down = smooth((enter - 0.15) / 0.85)
    const high = 1 - down
    cam.position.set(chase.x + high * 5, chase.y + high * 15, chase.z + high * 9)
    aim.y -= high * 1.5
    this.look.copy(aim)
    cam.up.set(0, 1, 0)
    cam.lookAt(this.look)
    // lean into the bend
    const bend = this.at(s + 2).tx - this.at(Math.max(0, s - 2)).tx
    cam.rotateZ(-bend * 0.35 * down)

    if (this.arrived < 0) {
      this.renderer.render(this.scene, cam)
      return 0
    }

    // the finale: land on the platform, look back for the train, let it stop in front of us and get in
    const f = this.t - this.arrived
    // the turn starts from the very angles the flight ended with
    const from = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ')
    this.ring.visible = f < 1.6
    this.ring.position.set(this.headPos.value.x, DECK + 0.125, this.headPos.value.z)
    this.ring.material.uniforms.uK.value = Math.min(1, 1 - (1 - f / 1.6) ** 2)
    const stopZ = this.at(END - 2).z
    const turn = smooth(f / TURN)
    const face = smooth((f - TRAIN_IN - 1.15) / (BOARD - TRAIN_IN - 1.05))
    const go = clamp01((f - BOARD) / (INSIDE - BOARD))
    const board = go * go * (1.7 - 0.7 * go)
    const wait = new THREE.Vector3(1.2, DECK + 0.46, stopZ - 0.5)
    cam.position.lerpVectors(chase, wait, turn)
    cam.position.x = mix(cam.position.x, 0.285, board)
    cam.position.y = mix(cam.position.y, DECK + 0.105 + 0.19, board)
    cam.position.z = mix(cam.position.z, stopZ, smooth((f - TRAIN_STOP + 0.5) / 1.1))
    // yaw: 0 = along the line, 90 degrees = towards the train, 165 = back along the track
    const yaw = mix(mix(from.y, 2.88, turn), Math.PI / 2, face)
    const pitch = mix(from.x, mix(0.02, -0.06, face) * (1 - board), turn)
    cam.rotation.set(pitch, yaw, from.z * (1 - turn), 'YXZ')
    this.train.visible = f > TRAIN_IN
    if (this.train.visible) {
      const u = 1 - clamp01((f - TRAIN_IN) / (TRAIN_STOP - TRAIN_IN))
      this.placeTrain(34 * u ** 2.3)
      // the wind of the arriving train
      const shake = 0.012 * smooth((f - TRAIN_IN) / 1.2) * u
      cam.position.x += Math.sin(this.t * 61) * shake
      cam.position.y += Math.sin(this.t * 53) * shake
    }
    const open = smooth((f - TRAIN_STOP - 0.05) / 0.5)
    this.door.leaves.forEach((l, i) => (l.position.x = (i ? 1 : -1) * (0.075 + 0.146 * open)))
    this.door.room.updateWorldMatrix(true, false)
    this.door.room.worldToLocal(this.door.room.material.uniforms.uCam.value.copy(cam.position))
    this.renderer.render(this.scene, cam)
    return board
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material !== kitMaterial) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
    })
    this.own.forEach((o) => o.dispose())
    night.value = 0
    this.renderer.dispose()
  }
}

