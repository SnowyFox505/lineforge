import * as THREE from 'three'

/**
 * Night lights. `night.value` (0 by day, 1 at night) is written by DayNight every frame and read by
 * - `windowsCompile`: lit windows on the building blocks (a shader on the instanced boxes),
 * - `carGlassCompile` and `trainSpill`: lit windows on the trains and the warm light they throw on the ground,
 * - `glowEmissives`: every lamp, headlight, sign and screen that is emissive by design shines brighter.
 */
export const night = { value: 0 }

/** How much brighter the emissive parts get at full night (1 = unchanged) */
export const NIGHT_BOOST = 2.8

/** Night amount from the daylight: lights come on in the evening twilight and go out in the morning one. */
export function nightAmount(daylight: number): number {
  const t = Math.min(1, Math.max(0, (0.75 - daylight) / 0.55))
  return t * t * (3 - 2 * t)
}

const WIN_DECL = /* glsl */ `
varying vec3 vWinLocal;
varying vec3 vWinN;
varying vec3 vWinSize;
varying float vWinSeed;
`

const WIN_FRAG_DECL = /* glsl */ `
uniform float uNight;
float winHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// 1 between a and b, with soft edges one pixel wide (w = size of a pixel in cell units): no shimmering
float winBand(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}
`

/**
 * onBeforeCompile for the instanced building boxes: windows (dark glass by day, a share of them lit at night), window frames,
 * shop windows on the ground floor and glass fronts on towers.
 * The grid is laid out on each wall (whole columns and floors with a margin at the corners, the roof edge and
 * the ground floor), so no window is cut off. Edges are smoothed by the size of a pixel and the windows blend
 * into an average glow once they get smaller than a few pixels: that keeps the picture calm while the camera moves.
 * Chain it after `xrayCompile`, both only add to the shader.
 */
export function windowsCompile(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uNight = night
  shader.vertexShader =
    WIN_DECL +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
    vec3 winScale = vec3(1.0);
    vWinSeed = 0.0;
    #ifdef USE_INSTANCING
      winScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      // a whole number per building (0..63): it stays exactly the same over the whole wall
      vWinSeed = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 64.0);
    #endif
    vWinSize = winScale;
    vWinLocal = position * winScale + vec3(0.0, winScale.y * 0.5, 0.0);
    vWinN = normal;`,
    )
  shader.fragmentShader =
    WIN_DECL +
    WIN_FRAG_DECL +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float lfPane = 0.0;
      vec3 lfGlow = vec3(0.0);
      {
        vec3 an = abs(vWinN);
        // the wall must be big enough for a window grid: a low or narrow house would divide by (nearly) zero below,
        // and some phone GPUs turn that into coloured garbage pixels
        bool alongX = an.x > 0.5;
        float len = alongX ? vWinSize.z : vWinSize.x;
        if (an.y < 0.5) {
          // a house is darker near the ground: soft contact with the street
          diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(0.0, 0.45, vWinLocal.y));
        }
        if (an.y < 0.5 && len > 0.3 && vWinSize.y > 0.24) {
          float u = (alongX ? vWinLocal.z : vWinLocal.x) + len * 0.5;
          float v = vWinLocal.y;
          // whole numbers only: an interpolated float would differ a little from pixel to pixel and the hash would turn that into noise
          float seed = floor(vWinSeed + 0.5);
          // towers have glass fronts, the others walls with single windows
          float tower = step(2.35, vWinSize.y);
          float mx = 0.07;
          float yLow = vWinSize.y > 0.7 ? 0.2 : 0.09;
          float yHigh = vWinSize.y - 0.07;
          float cols = max(1.0, floor((len - 2.0 * mx) / 0.17));
          float rows = max(1.0, floor((yHigh - yLow) / 0.21));
          vec2 cell = vec2((u - mx) / ((len - 2.0 * mx) / cols), (v - yLow) / ((yHigh - yLow) / rows));
          vec2 fw = max(fwidth(cell), vec2(0.0001));
          float inRange = winBand(cell.x, 0.0, cols, max(fw.x, 0.02)) * winBand(cell.y, 0.0, rows, max(fw.y, 0.02));
          vec2 id = floor(cell);
          vec2 f = fract(cell);
          float side = an.x > 0.5 ? (vWinN.x > 0.0 ? 1.0 : 2.0) : (vWinN.z > 0.0 ? 3.0 : 4.0);
          float h = winHash(id + vec2(seed, side * 17.0));
          vec2 lo = mix(vec2(0.24, 0.24), vec2(0.07, 0.12), tower);
          vec2 hi = mix(vec2(0.76, 0.84), vec2(0.93, 0.94), tower);
          float pane = winBand(f.x, lo.x, hi.x, fw.x) * winBand(f.y, lo.y, hi.y, fw.y);
          float share = (hi.x - lo.x) * (hi.y - lo.y);
          float fwMax = max(fw.x, fw.y);
          // far away or at a grazing angle the panes are smaller than a pixel: show their average instead
          float far = smoothstep(0.14, 0.4, fwMax);
          lfPane = mix(pane, share, far) * inRange;
          // the light frame around a window, gone as soon as it would shimmer
          float frame = winBand(f.x, lo.x - 0.07, hi.x + 0.07, fw.x) * winBand(f.y, lo.y - 0.1, hi.y + 0.05, fw.y) * inRange * (1.0 - tower) * (1.0 - smoothstep(0.05, 0.2, fwMax));
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.22, vec3(0.95)), frame);
          // shop windows on the ground floor of the bigger houses
          if (vWinSize.y > 0.7) {
            float shopCols = max(1.0, floor((len - 2.0 * mx) / 0.34));
            float sx = (u - mx) / ((len - 2.0 * mx) / shopCols);
            float sf = max(fwidth(sx), 0.0001);
            float shop = winBand(fract(sx), 0.1, 0.9, sf) * winBand(sx, 0.0, shopCols, sf) * winBand(v, 0.03, 0.145, max(fwidth(v), 0.0001));
            shop = mix(shop, 0.6 * winBand(v, 0.03, 0.145, max(fwidth(v), 0.0001)), smoothstep(0.2, 0.5, sf));
            lfPane = max(lfPane, shop);
          }
          vec3 glass = mix(vec3(0.1, 0.125, 0.155), vec3(0.2, 0.29, 0.36), tower);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass * (0.8 + 0.5 * h * (1.0 - far)), lfPane * 0.92);
          if (uNight > 0.01) {
            // every wall has its own share of lit windows (a quiet block, a busy one): near and far show the same share,
            // so a far-away city is a mix of darker and brighter houses and not one flat glow
            float frac = mix(0.1, 0.5, winHash(vec2(seed * 3.0 + 1.0, side))) * (1.0 - 0.45 * tower);
            float lit = step(1.0 - frac, h);
            vec3 tint = mix(vec3(1.0, 0.76, 0.4), vec3(1.0, 0.88, 0.68), step(0.9, h));
            // (first the on/off pattern fades to its mean, then the panes to a flat glow)
            float litSoft = mix(lit, frac, smoothstep(0.04, 0.16, fwMax));
            // a little under the true mean: a whole city of walls glowing at the full mean looks like "every light is on"
            float glow = clamp(mix(pane * litSoft, share * frac * 0.6, far) * inRange, 0.0, 1.0);
            if (glow == glow) lfGlow = tint * glow * uNight * 1.5;
          }
        }
      }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n      roughnessFactor = mix(roughnessFactor, 0.22, lfPane);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      totalEmissiveRadiance += lfGlow;')
}

/**
 * onBeforeCompile for a material that is lit from inside at night (station hall windows, clock faces, glass roofs):
 * `glow` is the light colour, `strength` how bright it gets at full night. By day it adds nothing. The compiled program is
 * shared by all of them; colour and strength are uniforms of each material.
 */
export function litCompile(glow: THREE.ColorRepresentation, strength: number) {
  const col = new THREE.Color(glow)
  return (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uNight = night
    shader.uniforms.uLitCol = { value: col }
    shader.uniforms.uLitK = { value: strength }
    shader.fragmentShader =
      'uniform float uNight;\nuniform vec3 uLitCol;\nuniform float uLitK;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += uLitCol * uLitK * uNight;')
  }
}
export const LIT_KEY = () => 'lf-night-lit'

/** Soft round light pool (white in the middle, fading out), made once. Null where there is no canvas (tests). */
let poolTex: THREE.CanvasTexture | null = null
export function poolTexture(): THREE.CanvasTexture | null {
  if (poolTex || typeof document === 'undefined') return poolTex
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (!g) return null
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  // grey on black, fully opaque, used with additive blending (black adds nothing): a see-through gradient is stored
  // premultiplied, and on the iPhone its faint edge turns into randomly coloured speckles
  grad.addColorStop(0, 'rgb(242,242,242)')
  grad.addColorStop(0.35, 'rgb(115,115,115)')
  grad.addColorStop(1, 'rgb(0,0,0)')
  g.fillStyle = '#000'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  poolTex = new THREE.CanvasTexture(c)
  poolTex.colorSpace = THREE.SRGBColorSpace
  return poolTex
}

/** Warm light under every car at night (shared by all cars); DayNight sets its opacity. */
export const trainSpill = new THREE.MeshBasicMaterial({
  color: '#ffd9a0',
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
  fog: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
})

/** Lit windows on a vertex-coloured car body: the glass colour glows warm at night. */
export function carGlassCompile(glass: THREE.Color) {
  return (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uNight = night
    shader.uniforms.uGlass = { value: glass }
    shader.fragmentShader =
      'uniform float uNight;\nuniform vec3 uGlass;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR
          totalEmissiveRadiance += vec3(1.0, 0.82, 0.5) * (1.0 - smoothstep(0.0, 0.06, distance(vColor.rgb, uGlass))) * uNight * 1.1;
        #endif`,
      )
  }
}

/**
 * Makes everything that glows by design (lamps, headlights, signs, screens) brighter at night.
 * The design value is kept in `userData.lfGlow`; the scene is walked only when called.
 */
export function glowEmissives(root: THREE.Object3D, amount: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial
      if (!std.isMeshStandardMaterial) continue
      if (std.userData.lfGlow === undefined) std.userData.lfGlow = std.emissiveIntensity
      const base = std.userData.lfGlow as number
      if (base <= 0 || std.emissive.r + std.emissive.g + std.emissive.b < 0.01) continue
      std.emissiveIntensity = base * (1 + (NIGHT_BOOST - 1) * amount)
    }
  })
}
