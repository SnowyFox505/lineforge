import type * as THREE from 'three'
import { sky } from './sky'
import { night } from './night'
import { WATER_THRESHOLD } from '../model/terrainField'
import { xrayCompile } from './xray'

const NOISE = /* glsl */ `
float lfHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.y);
}
float lfNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lfHash(i), lfHash(i + vec2(1.0, 0.0)), f.x), mix(lfHash(i + vec2(0.0, 1.0)), lfHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

/** The underground view: the ground becomes dark glass on which streets and districts are only just visible, clearer the steeper you look down */
const GLASS = /* glsl */ `
      if (uXrSee > 0.001) {
        vec3 look = normalize(cameraPosition - vXrWorld);
        float bright = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 glass = mix(vec3(0.014, 0.027, 0.048), vec3(0.055, 0.098, 0.15), smoothstep(0.1, 0.75, bright));
        outgoingLight = mix(outgoingLight, glass, uXrSee);
        diffuseColor.a = mix(1.0, mix(0.86, 0.5, smoothstep(0.05, 0.7, look.y)), uXrSee);
      }
      #include <opaque_fragment>`

/** Openings in the ground for the stairs down to the metro (filled by `useGroundHoles`) */
export const groundHoles = { cells: { value: null as THREE.Texture | null }, list: { value: null as THREE.Texture | null }, size: { value: 0 } }
const HOLES = /* glsl */ `
uniform highp sampler2D uHoleCells, uHoles;
uniform float uHoleSize;
bool lfHole(int i, vec2 w) {
  if (i == 0) return false;
  vec4 o = texelFetch(uHoles, ivec2(0, i - 1), 0);
  vec2 r = texelFetch(uHoles, ivec2(1, i - 1), 0).xy;
  vec2 p = w - o.xy;
  return abs(dot(p, o.zw)) < r.x && abs(dot(p, vec2(-o.w, o.z))) < r.y;
}
`

/** The ground: fine grain close up, bare rock on steep slopes and snow on the peaks (plus the x-ray bubble). */
export const landMaterial = {
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
    xrayCompile(shader, 'ground')
    shader.uniforms.uLfNight = night
    Object.assign(shader.uniforms, { uHoleCells: groundHoles.cells, uHoles: groundHoles.list, uHoleSize: groundHoles.size })
    shader.vertexShader = 'varying vec3 vLfN;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLfN = normal;')
    shader.fragmentShader =
      'varying vec3 vLfN;\nuniform float uLfNight;\n' +
      NOISE +
      HOLES +
      shader.fragmentShader.replace('#include <opaque_fragment>', GLASS).replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      if (uHoleSize > 0.0) {
        vec4 c = floor(texelFetch(uHoleCells, ivec2(clamp(floor(vXrWorld.xz + uHoleSize * 0.5), 0.0, uHoleSize - 1.0)), 0) * 255.0 + 0.5);
        if (lfHole(int(c.r + c.g * 256.0), vXrWorld.xz) || lfHole(int(c.b + c.a * 256.0), vXrWorld.xz)) discard;
      }
      {
        vec2 p = vXrWorld.xz;
        float px = length(fwidth(p));
        float grain = (lfNoise(p * 2.3) - 0.5) * 0.1 + (lfNoise(p * 9.0) - 0.5) * 0.12 * (1.0 - smoothstep(0.03, 0.12, px));
        diffuseColor.rgb *= 1.0 + grain;
        float y = vXrWorld.y + (lfNoise(p * 1.7) - 0.5) * 0.7;
        float steep = 1.0 - normalize(vLfN).y;
        vec3 rock = mix(vec3(0.27, 0.25, 0.22), vec3(0.42, 0.4, 0.36), lfNoise(p * 3.1 + vXrWorld.y * 2.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, rock, smoothstep(0.9, 2.2, y + steep * 2.2) * step(0.75, vXrWorld.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.91, 0.95), smoothstep(3.7, 4.5, y - steep * 1.2));
        // colours fade in the dark
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), uLfNight * 0.7);
      }`,
      )
  },
  customProgramCacheKey: () => 'lf-land',
}

/** The strips of grass behind the walls of a cutting: gone in the underground view, two layers of glass would look darker than one */
export const coverMaterial = {
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
    landMaterial.onBeforeCompile(shader)
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'if (uXrSee > 0.5) discard;\n#include <map_fragment>')
  },
  customProgramCacheKey: () => 'lf-cover',
}

/** Water: small moving waves, the sky mirrored at a flat angle, glints of the sun. */
export const waterMaterial = {
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
    xrayCompile(shader, 'ground')
    shader.uniforms.uTime = sky.uniforms.uTime
    shader.uniforms.uSkyCol = sky.uniforms.uMiddle
    // the river is drawn cell by cell; through the glass ground only the water itself may show, with its smooth bank
    shader.vertexShader = 'attribute float aWater;\nvarying float vWater;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWater = aWater;')
    shader.fragmentShader =
      'varying float vWater;\nuniform float uTime;\nuniform vec3 uSkyCol;\n' +
      NOISE +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      {
        vec2 p = vXrWorld.xz;
        float px = length(fwidth(p));
        vec2 a = p * 2.2 + uTime * vec2(0.35, 0.22);
        vec2 b = p * 5.1 - uTime * vec2(0.28, 0.41);
        float e = 0.12;
        float n0 = lfNoise(a) + 0.5 * lfNoise(b);
        vec2 slope = vec2(lfNoise(a + vec2(e, 0.0)) + 0.5 * lfNoise(b + vec2(e, 0.0)), lfNoise(a + vec2(0.0, e)) + 0.5 * lfNoise(b + vec2(0.0, e))) - n0;
        slope *= 1.0 - smoothstep(0.08, 0.5, px);
        normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);
      }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
        float fresnel = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight = mix(outgoingLight, uSkyCol, fresnel * 0.65);
        diffuseColor.a = mix(diffuseColor.a, 0.96, fresnel);
        if (uXrSee > 0.02 && vWater < ${WATER_THRESHOLD.toFixed(3)}) discard;
        outgoingLight = mix(outgoingLight, vec3(0.04, 0.17, 0.27), uXrSee);
        diffuseColor.a = mix(diffuseColor.a, 0.6, uXrSee);
      }
      #include <opaque_fragment>`,
        )
  },
  customProgramCacheKey: () => 'lf-water',
}
