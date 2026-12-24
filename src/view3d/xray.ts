import * as THREE from 'three'
import { LAND_Y } from './heights'

/**
 * Seeing through things in the 3D view. All materials that take part share these uniforms, so one update changes all of them.
 *  - `window`: while a train is followed, whatever stands between the camera and the train is cut open along a clean line.
 *  - `pit`: while the followed train runs underground, the ground round it is opened like an excavation (walls: SeeThrough.tsx).
 *  - `see`: the underground view. The city sinks to a flat model, the ground turns to dark glass.
 * Nothing is dithered: a cut is a cut, with a thin line in the accent colour.
 */
export const xray = {
  /** both ends of the followed train (rail level) and how wide the window round it is (world units at the train, 0 = closed) */
  head: { value: new THREE.Vector3() },
  tail: { value: new THREE.Vector3() },
  window: { value: 0 },
  /** things this close to the camera are cut as well: it may stand inside a house */
  near: { value: 0 },
  /** middle and radius of the opened ground (0 = closed) */
  pit: { value: new THREE.Vector3() },
  pitR: { value: 0 },
  /** 1 = tunnels have no lid and only low walls */
  open: { value: 0 },
  /** 0..1 underground view */
  see: { value: 0 },
  /** 1 = driving through the closed tunnel: it gets dark further ahead */
  tunnel: { value: 0 },
  /** lamp light on everything deep under the ground */
  lamp: { value: 0.3 },
  rim: { value: new THREE.Color('#c4f03a') },
}

/**
 * What a material does: `solid` houses, trees, stations (window, pit, sinks in the underground view) · `ghost` the same, but it loses
 * its colours there · `ground` land and water (only the pit) · `rail` tracks and bridges (only the window: they show where a line
 * crosses above) · `lid` tunnel ceilings (gone when open) · `wall` tunnel walls (cut low when open) ·
 * `car` trains (never cut, only lit by the tunnel lamps) · `end` the dark ends of an underground station (a lid that opens in front of the camera)
 */
export type XrayKind = 'solid' | 'ghost' | 'ground' | 'rail' | 'lid' | 'wall' | 'car' | 'end'
const KINDS: XrayKind[] = ['solid', 'ghost', 'ground', 'rail', 'lid', 'wall', 'car', 'end']

const VERTEX = /* glsl */ `
#define LF_XR
varying vec3 vXrWorld;
varying float vXrLocal;
uniform float uXrSee;
uniform float uXrBase;
uniform float uXrOpen;
`

const FRAGMENT = /* glsl */ `
varying vec3 vXrWorld;
varying float vXrLocal;
uniform vec3 uXrHead, uXrTail, uXrPit, uXrRim;
uniform float uXrWindow, uXrNear, uXrPitR, uXrOpen, uXrSee, uXrLamp, uXrTunnel;
// a line of about two pixels just outside an edge (gap < 0 outside); its width comes from the smooth value, not from the cut
float xrLine(float gap) {
  float px = max(fwidth(gap), 1e-4);
  return 1.0 - smoothstep(px * 1.5, px * 2.5, abs(gap));
}
// x > 0 = cut away, y = how much of the line along the edge
vec2 xrCut(vec3 w) {
  float cut = -1.0;
  float line = 0.0;
#if XR_KIND != 2 && XR_KIND != 6
  if (uXrWindow > 0.001) {
    // the point of the train that this line of sight passes nearest to
    vec3 ray = w - cameraPosition;
    float far = length(ray);
    ray /= far;
    vec3 v = uXrTail - uXrHead;
    vec3 o = cameraPosition - uXrHead;
    float b = dot(ray, v);
    float t = clamp((dot(v, o) - b * dot(ray, o)) / max(dot(v, v) - b * b, 1e-4), 0.0, 1.0);
    vec3 p = uXrHead + v * t;
    float along = dot(p - cameraPosition, ray);
    float gap = uXrWindow - length(cameraPosition + ray * along - p);
    // only what is nearer than the train and higher than its rails
    float drawn = xrLine(gap);
    float inFront = step(0.3, along - far) * step(p.y + 0.09, w.y);
    if (inFront > 0.5) {
      cut = max(cut, gap);
      line = drawn;
    }
    if (w.y > p.y + 0.09) cut = max(cut, uXrNear - far);
  }
#endif
#if XR_KIND != 3 && XR_KIND != 6
  if (uXrPitR > 0.001) {
    float gap = uXrPitR - length(w.xz - uXrPit.xz);
  #if XR_KIND != 2
    if (w.y > ${(LAND_Y - 0.3).toFixed(2)})
  #endif
    {
      cut = max(cut, gap);
  #if XR_KIND == 2
      line = max(line, xrLine(gap));
  #endif
    }
  }
#endif
  return vec2(cut, line);
}
`

const MAIN = /* glsl */ `
{
#if XR_KIND == 4 || XR_KIND == 7
  if (uXrOpen > 0.02) discard;
#endif
#if XR_KIND == 7
  if (distance(vXrWorld, cameraPosition) < 3.0) discard;
#endif
  vec2 xr = xrCut(vXrWorld);
  if (xr.x > 0.0) discard;
  // deep down there is no sun: the lamps of the tunnel
  outgoingLight += diffuseColor.rgb * vec3(1.0, 0.88, 0.72) * uXrLamp * smoothstep(-0.55, -0.85, vXrWorld.y);
#if XR_KIND == 1
  outgoingLight = mix(outgoingLight, vec3(0.13, 0.2, 0.29) * (0.55 + dot(outgoingLight, vec3(0.6))), uXrSee);
  diffuseColor.a = mix(diffuseColor.a, 0.5, uXrSee);
#endif
#if XR_KIND == 5
  // a cable duct along the wall
  outgoingLight *= 1.0 - 0.45 * smoothstep(0.03, 0.02, abs(vXrLocal - 0.1));
#endif
  outgoingLight *= mix(1.0, exp(-max(distance(vXrWorld, cameraPosition) - 0.4, 0.0) * 0.3), uXrTunnel * smoothstep(-0.55, -0.85, vXrWorld.y));
  outgoingLight = mix(outgoingLight, uXrRim, xr.y * 0.9);
}
#include <opaque_fragment>`

/** onBeforeCompile for the standard and basic materials of three.js. Works for instanced, bent (`Bend`) and plain meshes. `base`: what sinks stops here */
export function xrayCompile(shader: THREE.WebGLProgramParametersWithUniforms, kind: XrayKind = 'solid', base = LAND_Y) {
  Object.assign(shader.uniforms, {
    uXrHead: xray.head,
    uXrTail: xray.tail,
    uXrWindow: xray.window,
    uXrNear: xray.near,
    uXrPit: xray.pit,
    uXrPitR: xray.pitR,
    uXrOpen: xray.open,
    uXrSee: xray.see,
    uXrLamp: xray.lamp,
    uXrTunnel: xray.tunnel,
    uXrRim: xray.rim,
    uXrBase: { value: base },
  })
  const n = KINDS.indexOf(kind)
  shader.vertexShader =
    VERTEX +
    shader.vertexShader
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
    vXrLocal = position.y;
    vec4 xrPos = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      xrPos = instanceMatrix * xrPos;
    #endif
    vXrWorld = (modelMatrix * xrPos).xyz;`,
      )
      .replace(
        '#include <clipping_planes_vertex>',
        n <= 2
          ? `{
      // the city sinks to a relief a few centimetres high
      float xrDown = max(vXrWorld.y - uXrBase, 0.0) * uXrSee * -0.93;
      mvPosition.xyz += viewMatrix[1].xyz * xrDown;
      gl_Position = projectionMatrix * mvPosition;
    }
    #include <clipping_planes_vertex>`
          : kind === 'wall'
            ? `{
      // an open tunnel keeps only a low kerb
      vec4 xrUp = vec4(0.0, 1.0, 0.0, 0.0);
      #ifdef USE_INSTANCING
        xrUp = instanceMatrix * xrUp;
      #endif
      float xrDown = (position.y + 0.5) * 0.66 * uXrOpen * length((modelMatrix * xrUp).xyz);
      vXrWorld.y -= xrDown;
      mvPosition.xyz -= viewMatrix[1].xyz * xrDown;
      gl_Position = projectionMatrix * mvPosition;
    }
    #include <clipping_planes_vertex>`
            : '#include <clipping_planes_vertex>',
      )
  shader.fragmentShader =
    `#define XR_KIND ${n}\n` +
    FRAGMENT +
    shader.fragmentShader
      // the shadows of the houses end at the ground, they do not fall into the tunnels
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('receiveShadow', '(receiveShadow && vXrWorld.y > -0.55)'))
      .replace('#include <opaque_fragment>', MAIN)
}

/** Props for a material that takes part. */
const props = new Map<XrayKind, { onBeforeCompile: (s: THREE.WebGLProgramParametersWithUniforms) => void; customProgramCacheKey: () => string }>()
export function xrayMaterial(kind: XrayKind) {
  let p = props.get(kind)
  if (!p) props.set(kind, (p = { onBeforeCompile: (s) => xrayCompile(s, kind), customProgramCacheKey: () => `lf-xray-${kind}` }))
  return p
}

/**
 * Lets every standard material below `root` take part. What is already hooked into a material (the bend of a curved station, the
 * night light of a window) stays. A mesh can ask for another kind with `userData.xray`.
 */
export function joinXray(root: THREE.Object3D | null, kind: XrayKind = 'solid', base = LAND_Y) {
  root?.traverse((o) => {
    const mats = (o as THREE.Mesh).material
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      if (m.userData.xr || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue
      m.userData.xr = true
      const own = (o.userData.xray as XrayKind | undefined) ?? kind
      const before = m.onBeforeCompile
      const key = m.customProgramCacheKey?.bind(m)
      m.onBeforeCompile = (shader, renderer) => {
        before?.call(m, shader, renderer)
        xrayCompile(shader, own, base)
      }
      m.customProgramCacheKey = () => `${key ? key() : ''}|lf-xray-${own}`
      m.needsUpdate = true
    }
  })
}
