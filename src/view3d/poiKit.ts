import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { night } from './night'

/**
 * A building kit for the landmarks: a model is put together from many small pieces, every piece brings its colour, its shine
 * and the light it gives at night along as vertex data, and everything is merged into ONE mesh with one shared material.
 * So a cathedral with hundreds of pieces costs a single draw call.
 */

export interface Look {
  /** light at night (colour) and how strong */
  glow?: string
  power?: number
  /** 0 = rough stone, 1 = polished metal or glass */
  shine?: number
  /** turn of the piece itself */
  rx?: number
  ry?: number
  rz?: number
}

/** Warm lamp light */
export const LAMP = '#ffb95e'
const PANE = '#3d4c5b'
const tint = new THREE.Color()

/** A point on a rounded rectangle (superellipse): e = 2 is an ellipse, 3 a stadium */
export const roundAt = (rx: number, rz: number, a: number, e: number): [number, number] => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [rx * Math.sign(c) * Math.abs(c) ** (2 / e), rz * Math.sign(s) * Math.abs(s) ** (2 / e)]
}

export class Kit {
  private parts: THREE.BufferGeometry[] = []
  private m = new THREE.Matrix4()

  /** Everything built inside `fn` is moved (and turned about the vertical axis, and scaled; `tall` = its own scale for the height). */
  at(x: number, y: number, z: number, ry: number, fn: () => void, scale = 1, tall = scale) {
    const before = this.m.clone()
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(scale, tall, scale)))
    fn()
    this.m = before
  }

  add(source: THREE.BufferGeometry, x: number, y: number, z: number, color: string, o: Look = {}) {
    const g = source.index ? source.toNonIndexed() : source
    const n = g.getAttribute('position').count
    const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ')).setPosition(x, y, z)
    g.applyMatrix4(local.premultiply(this.m))
    if (!g.getAttribute('color')) {
      const col = new Float32Array(n * 3)
      tint.set(color)
      for (let i = 0; i < n; i++) tint.toArray(col, i * 3)
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    }
    if (!g.getAttribute('lamp')) {
      const lamp = new Float32Array(n * 4)
      tint.set(o.glow ?? '#000').multiplyScalar(o.glow ? (o.power ?? 1) : 0)
      for (let i = 0; i < n; i++) lamp.set([tint.r, tint.g, tint.b, o.shine ?? 0], i * 4)
      g.setAttribute('lamp', new THREE.BufferAttribute(lamp, 4))
    }
    g.deleteAttribute('uv')
    this.parts.push(g)
  }

  /** A box standing on y */
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: string, o?: Look) {
    this.add(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, c, o)
  }

  /** A round (or n-sided) column standing on y */
  cyl(x: number, y: number, z: number, top: number, bottom: number, h: number, c: string, o: Look & { seg?: number } = {}) {
    const seg = o.seg ?? 14
    const g = new THREE.CylinderGeometry(top, bottom, h, seg)
    this.add(seg < 10 ? flat(g) : g, x, y + h / 2, z, c, o)
  }

  ball(x: number, y: number, z: number, r: number, c: string, o?: Look & { seg?: number }) {
    this.add(new THREE.SphereGeometry(r, o?.seg ?? 14, Math.ceil((o?.seg ?? 14) * 0.7)), x, y, z, c, o)
  }

  /** A pyramid over a w x d footprint */
  pyramid(x: number, y: number, z: number, w: number, h: number, d: number, c: string, o?: Look) {
    const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, h, d)
    this.add(flat(g), x, y + h / 2, z, c, o)
  }

  /** A gabled roof (ridge along z) over a w x d footprint */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, c: string, o?: Look) {
    this.prism([[-w / 2, 0], [w / 2, 0], [0, h]], x, y, z, d, c, o)
  }

  /** A roof that leans against a wall: highest at x, falling towards +x */
  lean(x: number, y: number, z: number, w: number, h: number, d: number, c: string, o?: Look) {
    this.prism([[0, 0], [w, 0], [0, h]], x, y, z, d, c, o)
  }

  /** An outline (x, y) extruded along z, centred on z */
  prism(pts: [number, number][], x: number, y: number, z: number, d: number, c: string, o?: Look) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: d, bevelEnabled: false })
    this.add(g.translate(0, 0, -d / 2), x, y, z, c, o)
  }

  /** A body turned about the vertical axis from (radius, height) points */
  turned(x: number, y: number, z: number, pts: [number, number][], c: string, o: Look & { seg?: number } = {}) {
    this.add(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), o.seg ?? 18), x, y, z, c, o)
  }

  /** A thin bar from a to b */
  bar(a: [number, number, number], b: [number, number, number], t: number, c: string, o?: Look) {
    const from = new THREE.Vector3(...a)
    const dir = new THREE.Vector3(...b).sub(from)
    const g = new THREE.CylinderGeometry(t / 2, t / 2, dir.length(), 6)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()))
    this.add(g, from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2, c, o)
  }

  hoop(x: number, y: number, z: number, r: number, t: number, c: string, o: Look & { arc?: number; seg?: number } = {}) {
    this.add(new THREE.TorusGeometry(r, t, 5, o.seg ?? 40, o.arc ?? Math.PI * 2), x, y, z, c, o)
  }

  /** A flat panel with an arched top on a wall that faces +z; (x, y) is the middle of its foot */
  arch(x: number, y: number, z: number, w: number, h: number, c: string, o: Look & { pointed?: boolean; depth?: number } = {}) {
    const s = new THREE.Shape()
    const r = w / 2
    s.moveTo(-r, 0)
    s.lineTo(r, 0)
    if (o.pointed) {
      s.lineTo(r, h - w * 0.8)
      s.quadraticCurveTo(r, h - w * 0.25, 0, h)
      s.quadraticCurveTo(-r, h - w * 0.25, -r, h - w * 0.8)
    } else {
      s.lineTo(r, h - r)
      s.absarc(0, h - r, r, 0, Math.PI, false)
    }
    s.closePath()
    this.add(new THREE.ExtrudeGeometry(s, { depth: o.depth ?? 0.01, bevelEnabled: false, curveSegments: 5 }), x, y, z, c, o)
  }

  /** A window that lights up at night, with a frame of stone, on a wall that faces +z */
  window(x: number, y: number, z: number, w: number, h: number, o: { pointed?: boolean; square?: boolean; frame?: string; lit?: boolean } = {}) {
    const lit: Look = { shine: 0.8, glow: o.lit === false ? undefined : LAMP, power: 1.1 }
    const f = Math.min(0.02, w * 0.25)
    if (o.square) {
      if (o.frame) this.box(x, y - f, z, w + f * 2, h + f * 2, 0.012, o.frame)
      this.box(x, y, z + 0.006, w, h, 0.012, PANE, lit)
      return
    }
    if (o.frame) this.arch(x, y - f, z - 0.004, w + f * 2, h + f * 2, o.frame, { pointed: o.pointed })
    this.arch(x, y, z + 0.002, w, h, PANE, { ...lit, pointed: o.pointed })
  }

  /** A round disc on a wall that faces +z (rose windows, clock dials) */
  disc(x: number, y: number, z: number, r: number, c: string, o?: Look) {
    this.add(new THREE.CylinderGeometry(r, r, 0.012, 24).rotateX(Math.PI / 2), x, y, z, c, o)
  }

  rose(x: number, y: number, z: number, r: number, frame: string) {
    this.disc(x, y, z, r * 1.2, frame)
    this.disc(x, y, z + 0.005, r, PANE, { shine: 0.8, glow: '#ff9f6a', power: 1.2 })
    for (let i = 0; i < 4; i++) this.add(new THREE.BoxGeometry(r * 2, 0.008, 0.004), x, y, z + 0.013, frame, { rz: (i * Math.PI) / 4 })
    this.hoop(x, y, z + 0.012, r * 0.45, 0.005, frame, { seg: 16 })
  }

  /** Battlements along a line from a to b (x, z) */
  crenels(a: [number, number], b: [number, number], y: number, s: number, c: string) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(2, Math.round(len / (s * 2)))
    const ry = -Math.atan2(b[1] - a[1], b[0] - a[0])
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      this.box(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, s, s, s * 0.8, c, { ry })
    }
  }

  cross(x: number, y: number, z: number, s = 1) {
    this.box(x, y, z, 0.016 * s, 0.15 * s, 0.016 * s, GOLD, { shine: 0.8 })
    this.box(x, y + 0.09 * s, z, 0.08 * s, 0.016 * s, 0.016 * s, GOLD, { shine: 0.8 })
  }

  flag(x: number, y: number, z: number, h: number, c: string, size = 1) {
    this.cyl(x, y, z, 0.007, 0.01, h, '#c9ced6', { seg: 6, shine: 0.6 })
    this.box(x + 0.085 * size, y + h - 0.11 * size, z, 0.16 * size, 0.1 * size, 0.006, c)
  }

  tree(x: number, y: number, z: number, s = 1, c = '#5d8446') {
    this.cyl(x, y, z, 0.016 * s, 0.024 * s, 0.14 * s, '#6d5038', { seg: 6 })
    this.add(new THREE.IcosahedronGeometry(0.12 * s, 1), x, y + 0.23 * s, z, c)
  }

  cypress(x: number, y: number, z: number, s = 1) {
    this.cyl(x, y, z, 0.004, 0.06 * s, 0.42 * s, '#3c6040', { seg: 8 })
  }

  lamp(x: number, y: number, z: number) {
    this.cyl(x, y, z, 0.006, 0.009, 0.17, '#3b4048', { seg: 6 })
    this.ball(x, y + 0.185, z, 0.018, '#fff3d6', { glow: '#ffd08a', power: 2.4, seg: 8 })
  }

  /**
   * A band swept round a stadium-shaped ring. `profile` is the cross-section as half axes and height; `look` colours each
   * piece (row of the profile, step round the ring) or leaves it out.
   */
  ring(profile: [number, number, number][], seg: number, e: number, look: (row: number, step: number) => (Look & { c: string }) | null) {
    const pos: number[] = []
    const col: number[] = []
    const lamp: number[] = []
    for (let r = 0; r < profile.length - 1; r++) {
      const [ax, az, ay] = profile[r]
      const [bx, bz, by] = profile[r + 1]
      for (let s = 0; s < seg; s++) {
        const l = look(r, s)
        if (!l) continue
        const a0 = (s / seg) * Math.PI * 2
        const a1 = ((s + 1) / seg) * Math.PI * 2
        const p = roundAt(ax, az, a0, e)
        const q = roundAt(ax, az, a1, e)
        const u = roundAt(bx, bz, a0, e)
        const v = roundAt(bx, bz, a1, e)
        pos.push(p[0], ay, p[1], u[0], by, u[1], q[0], ay, q[1], q[0], ay, q[1], u[0], by, u[1], v[0], by, v[1])
        tint.set(l.c)
        for (let k = 0; k < 6; k++) col.push(tint.r, tint.g, tint.b)
        tint.set(l.glow ?? '#000').multiplyScalar(l.glow ? (l.power ?? 1) : 0)
        for (let k = 0; k < 6; k++) lamp.push(tint.r, tint.g, tint.b, l.shine ?? 0)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 4))
    g.computeVertexNormals()
    this.add(g, 0, 0, 0, '#fff')
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!
    for (const p of this.parts) p.dispose()
    this.parts = []
    return g
  }
}

const flat = (g: THREE.BufferGeometry) => {
  const f = g.index ? g.toNonIndexed() : g
  f.computeVertexNormals()
  return f
}

export const GOLD = '#d9ad3a'

/** Repeatable random numbers */
export function dice(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

/** The one material of all kit models: colours from the pieces, lamps and lit windows at night, walls lit warmly from below. */
export const kitMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide })
kitMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uNight = night
  shader.vertexShader =
    'attribute vec4 lamp;\nvarying vec4 vLamp;\nvarying vec2 vKit;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLamp = lamp;\n  vKit = vec2(position.y, normal.y);')
  shader.fragmentShader =
    'uniform float uNight;\nvarying vec4 vLamp;\nvarying vec2 vKit;\n' +
    shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.25, vLamp.a);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vLamp.a * 0.45;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  // floodlights at the foot of the walls
  float flood = vLamp.r + vLamp.g + vLamp.b > 0.0 ? 0.0 : 0.42 * exp(-max(vKit.x, 0.0) * 0.75) * (1.0 - abs(vKit.y));
  totalEmissiveRadiance += (vLamp.rgb + diffuseColor.rgb * vec3(1.0, 0.74, 0.44) * flood) * uNight;`,
      )
}
kitMaterial.customProgramCacheKey = () => 'lf-kit'
