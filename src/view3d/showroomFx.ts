import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LAND_Y } from './heights'

/** The special effects of the vehicle showroom: neon letters, the wet floor, headlight beams and the light arches of the ride. */

const NOISE = /* glsl */ `
float lfHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float lfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lfHash(i), lfHash(i + vec2(1, 0)), f.x), mix(lfHash(i + vec2(0, 1)), lfHash(i + vec2(1, 1)), f.x), f.y);
}
float lfFbm(vec2 p) { return lfNoise(p) * 0.55 + lfNoise(p * 2.1 + 7.3) * 0.29 + lfNoise(p * 4.3 + 1.7) * 0.16; }
`

export const LETTERS_W = 1024
export const LETTERS_H = 384
/** the letters stand this far above the lower edge of their picture (room for the glow) */
export const LETTERS_BASE = 48

/** Neon letters. The picture holds the filled letters (red), their tubes (green) and the glow around them (blue). */
export function makeLetters() {
  const canvas = document.createElement('canvas')
  canvas.width = LETTERS_W
  canvas.height = LETTERS_H
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 4
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      map: { value: map },
      uTint: { value: new THREE.Color() },
      uBg: { value: new THREE.Color() },
      /** how far the light has come (0..1 = across the word, on to 2 = all tubes calm) */
      uReveal: { value: 0 },
      uFrom: { value: 1 },
      uOut: { value: 1 },
      uLit: { value: 1 },
      uTime: { value: 0 },
      uCount: { value: 3 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D map;
uniform vec3 uTint, uBg;
uniform float uReveal, uFrom, uOut, uLit, uTime, uCount;
${NOISE}
void main() {
  vec3 t = texture2D(map, vUv).rgb;
  // the light runs with the train: from the left, or from the right when it is seen from behind
  float x = uFrom > 0.0 ? vUv.x : 1.0 - vUv.x;
  float age = uReveal * 1.25 - x;
  float on = smoothstep(0.0, 0.05, age);
  // a tube that has just been switched on stutters for a moment
  float letter = floor(vUv.x * uCount);
  float young = 1.0 - smoothstep(0.1, 0.42, age);
  on *= mix(1.0, step(0.42, lfHash(vec2(letter, floor(uTime * 22.0)))), young);
  // and a long lit one hums
  float hum = 0.96 + 0.04 * sin(uTime * 7.0 + letter * 2.0);
  float edge = exp(-pow(age * 9.0, 2.0)) * step(uReveal, 1.0);
  vec3 body = mix(uBg, uTint, mix(0.1, mix(0.3, 0.46, uLit), on));
  vec3 tube = mix(mix(uBg, uTint, 0.3), mix(uTint * 0.95, uTint * 1.15 + 0.4, uLit), on * hum);
  float a = max(t.r, t.g);
  vec3 col = mix(body, tube, t.g) + edge * t.r * (uTint * 0.6 + 0.35) * mix(0.3, 1.0, uLit);
  float glow = t.b * on * hum * mix(0.12, 0.55, uLit) * (1.0 - a);
  gl_FragColor = vec4(mix(uTint, col, step(0.004, a)), (a + glow) * uOut);
  #include <colorspace_fragment>
}`,
  })
  return { canvas, map, mat, text: '' }
}

/** Draws the word; returns what the letters measure in shares of the picture. */
export function writeLetters(l: ReturnType<typeof makeLetters>, word: string) {
  const text = word.toUpperCase() // capitals stand on the floor, small letters would reach below it
  const g = l.canvas.getContext('2d')!
  const font = (px: number) => `700 ${px}px 'Space Grotesk Variable', system-ui, sans-serif`
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.shadowBlur = 0
  g.fillStyle = '#000'
  g.fillRect(0, 0, LETTERS_W, LETTERS_H)
  g.font = font(380)
  const px = Math.min(380, (380 * (LETTERS_W - 110)) / g.measureText(text).width)
  g.font = font(px)
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.globalCompositeOperation = 'lighter'
  const y = LETTERS_H - LETTERS_BASE
  // the glow alone: the word itself is drawn outside the picture, only its shadow falls into it
  g.shadowColor = '#00f'
  g.shadowOffsetX = LETTERS_W * 2
  g.fillStyle = '#00f'
  for (const blur of [26, 60]) {
    g.shadowBlur = blur
    g.fillText(text, LETTERS_W / 2 - LETTERS_W * 2, y)
  }
  g.shadowColor = 'transparent'
  g.shadowBlur = 0
  g.shadowOffsetX = 0
  g.fillStyle = '#f00'
  g.fillText(text, LETTERS_W / 2, y)
  g.strokeStyle = '#0f0'
  g.lineJoin = 'round'
  g.lineWidth = Math.max(4, px * 0.02)
  g.strokeText(text, LETTERS_W / 2, y)
  l.text = word
  l.map.needsUpdate = true
  l.mat.uniforms.uCount.value = text.length
  const m = g.measureText(text)
  return { w: m.width / LETTERS_W, h: m.actualBoundingBoxAscent / LETTERS_H } // with the caron of the Š
}

/**
 * The floor: lets the upside-down world through, a lot where water stands and little where it is dry, with mist creeping
 * over it. Unlit and not tone mapped, so in the haze it becomes exactly the background.
 */
export function makeFloor() {
  const u = { uShift: { value: 0 }, uTime: { value: 0 }, uLit: { value: 1 }, uMist: { value: new THREE.Color() } }
  const mat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = 'varying vec3 vLf;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLf = (modelMatrix * vec4(position, 1.0)).xyz;')
    s.fragmentShader =
      `varying vec3 vLf;\nuniform float uShift, uTime, uLit;\nuniform vec3 uMist;\n${NOISE}\n` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  vec2 q = vec2(vLf.x + uShift, vLf.z);
  float away = length(vLf.xz - cameraPosition.xz);
  float n = lfFbm(q * vec2(0.42, 0.75));
  // far away the puddles are too small to tell apart: their average
  float wet = mix(smoothstep(0.43, 0.6, n), 0.45, smoothstep(12.0, 30.0, away));
  float rim = smoothstep(0.43, 0.47, n) * (1.0 - smoothstep(0.47, 0.54, n)) * (1.0 - smoothstep(6.0, 16.0, away));
  diffuseColor.a = mix(mix(0.93, 0.76, wet), mix(0.9, 0.42, wet), uLit);
  diffuseColor.rgb += uMist * rim * 0.05 * uLit;
  float m = lfFbm(q * 0.3 + vec2(uTime * 0.05, uTime * 0.03)) * lfFbm(q * vec2(0.7, 1.1) - vec2(uTime * 0.09, 0.0));
  float mist = smoothstep(0.2, 0.5, m) * uLit * 0.3;
  diffuseColor.rgb = mix(diffuseColor.rgb, uMist, mist * 0.5);
  diffuseColor.a = mix(diffuseColor.a, 1.0, mist * 0.6);`,
      )
  }
  return { mat, u }
}

/** One headlight beam: a cone that gets weaker with the distance and towards its edge. +x is forward, the lamp at x = 0. */
export const beamGeo = new THREE.CylinderGeometry(0.42, 0.03, 3.4, 24, 1, true).rotateZ(-Math.PI / 2).translate(1.7, 0, 0)
export const beamMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: { uPower: { value: 0 } },
  vertexShader: 'varying float vX; varying vec3 vN, vV; void main(){ vX = position.x / 3.4; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying float vX; varying vec3 vN, vV; uniform float uPower; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1.0, 0.92, 0.76) * e * pow(1.0 - vX, 1.8) * uPower, 1.0); }',
})

/** The ride: light arches over the track, `ARCH_STEP` apart */
export const ARCH_STEP = 7
export const ARCHES = 16
export const ARCH_H = 1.55
const ARCH_W = 1.05
const arch = (tube: number) =>
  mergeGeometries([
    new THREE.BoxGeometry(tube, ARCH_H, tube).translate(0, LAND_Y + ARCH_H / 2, ARCH_W),
    new THREE.BoxGeometry(tube, ARCH_H, tube).translate(0, LAND_Y + ARCH_H / 2, -ARCH_W),
    new THREE.BoxGeometry(tube, tube, ARCH_W * 2 + tube).translate(0, LAND_Y + ARCH_H, 0),
  ])!
export const archGeo = arch(0.045)
/** the light around the tubes: the same shape, thicker and thicker, added on top */
export const archGlowGeo = mergeGeometries([arch(0.09), arch(0.15), arch(0.23)])!
/** Sleepers: without them the track would not show that the train moves */
export const SLEEPER_STEP = 0.36
export const sleeperGeo = new THREE.BoxGeometry(0.13, 0.012, 0.42)
