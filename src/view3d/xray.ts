import * as THREE from 'three'
import { LAND_Y } from './heights'

/**
 * Seeing through things in the 3D view. All materials that take part share these uniforms, so one update changes all of them.
 *  - `pit`: while the followed train runs underground, the ground round it is opened like an excavation (walls: SeeThrough.tsx).
 *  - `see`: the underground view. The city sinks to a flat model, the ground turns to dark glass.
 * Nothing is dithered and nothing gets a hole: what hides a train above ground makes way as a whole (giveWay.ts).
 */
export const xray = {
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
}

/**
 * What a material does: `solid` landmarks, stations (pit, sinks in the underground view) · `ghost` the same, but it loses
 * its colours there · `ground` land and water (only the pit) · `rail` tracks and bridges (never cut: they show where a line
 * crosses above) · `lid` tunnel ceilings (gone when open) · `wall` tunnel walls (cut low when open) ·
 * `car` trains (never cut, only lit by the tunnel lamps) · `end` the dark ends of an underground station (a lid that opens in front of the camera) ·
 * `roof` roofs and walls of a station (as solid; its covering opens like louvres above the followed train, the ribs stay) · `annex` the
 * station building (as solid; pressed flat while it hides the train)
 */
export type XrayKind = 'solid' | 'ghost' | 'ground' | 'rail' | 'lid' | 'wall' | 'car' | 'end' | 'roof' | 'annex'
const KINDS: XrayKind[] = ['solid', 'ghost', 'ground', 'rail', 'lid', 'wall', 'car', 'end', 'roof', 'annex']

/** Distance of the ribs of an open station roof, and how much of its walls always stays closed (world units) */
const RIB_GAP = 0.27
const ROOF_WALL = 0.17

const VERTEX = /* glsl */ `
#define LF_XR
varying vec3 vXrWorld;
varying float vXrLocal;
uniform float uXrSee;
uniform float uXrBase;
uniform float uXrOpen;
uniform vec4 uXrLouvre;
`

const FRAGMENT = /* glsl */ `
varying vec3 vXrWorld;
varying float vXrLocal;
uniform vec3 uXrPit;
uniform vec4 uXrAxis, uXrLouvre;
uniform float uXrBase, uXrPitR, uXrOpen, uXrSee, uXrLamp, uXrTunnel;
bool xrCut(vec3 w) {
#if XR_KIND == 8
  if (uXrLouvre.z > 0.0 && w.y > uXrBase + ${ROOF_WALL.toFixed(2)}) {
    // fields across the tracks, fixed to the building; those above the train are open, towards both ends they close
    float u = dot(w.xz - uXrAxis.xy, uXrAxis.zw) / ${RIB_GAP.toFixed(2)};
    float mid = (floor(u) + 0.5) * ${RIB_GAP.toFixed(2)};
    float out_ = max(max(uXrLouvre.x - mid, mid - uXrLouvre.y), 0.0);
    float gap = uXrLouvre.z * (1.0 - smoothstep(0.0, 0.7, out_)) * 0.9;
    if (abs(fract(u) - 0.5) < 0.5 * gap) return true;
  }
#endif
#if XR_KIND == 9
  if (uXrLouvre.w > 0.99) return true;
#endif
#if XR_KIND != 3 && XR_KIND != 6
  if (uXrPitR > 0.001 && length(w.xz - uXrPit.xz) < uXrPitR) {
  #if XR_KIND == 2
    return true;
  #else
    return w.y > ${(LAND_Y - 0.3).toFixed(2)};
  #endif
  }
#endif
  return false;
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
  if (xrCut(vXrWorld)) discard;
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
}
#include <opaque_fragment>`

/** How a station makes way for the followed train */
export interface Fold {
  /** middle and direction of the platforms (x, z, ax, az) */
  axis: { value: THREE.Vector4 }
  /** the roof is open from .x to .y along the axis, by .z (0..1); .w presses the station building flat */
  louvre: { value: THREE.Vector4 }
}
export const newFold = (): Fold => ({ axis: { value: new THREE.Vector4(0, 0, 1, 0) }, louvre: { value: new THREE.Vector4() } })
const STANDS = newFold()

/** onBeforeCompile for the standard and basic materials of three.js. Works for instanced, bent (`Bend`) and plain meshes. `base`: what sinks stops here */
export function xrayCompile(shader: THREE.WebGLProgramParametersWithUniforms, kind: XrayKind = 'solid', base = LAND_Y, fold = STANDS) {
  Object.assign(shader.uniforms, {
    uXrPit: xray.pit,
    uXrPitR: xray.pitR,
    uXrOpen: xray.open,
    uXrSee: xray.see,
    uXrLamp: xray.lamp,
    uXrTunnel: xray.tunnel,
    uXrBase: { value: base },
    uXrAxis: fold.axis,
    uXrLouvre: fold.louvre,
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
        n <= 2 || kind === 'roof' || kind === 'annex'
          ? `{
      // the city sinks to a relief a few centimetres high
      float xrDown = max(vXrWorld.y - uXrBase, 0.0) * -${kind === 'annex' ? 'max(uXrSee * 0.93, uXrLouvre.w)' : 'uXrSee * 0.93'};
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
 * night light of a window) stays. A mesh or a whole group can ask for another kind with `userData.xray`.
 */
export function joinXray(root: THREE.Object3D | null, kind: XrayKind = 'solid', base = LAND_Y, fold = STANDS) {
  if (!root) return
  const own = (root.userData.xray as XrayKind | undefined) ?? kind
  const mats = (root as THREE.Mesh).material
  for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
    if (m.userData.xr || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue
    m.userData.xr = true
    const before = m.onBeforeCompile
    const key = m.customProgramCacheKey?.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
      before?.call(m, shader, renderer)
      xrayCompile(shader, own, base, fold)
    }
    m.customProgramCacheKey = () => `${key ? key() : ''}|lf-xray-${own}`
    m.needsUpdate = true
  }
  for (const c of root.children) joinXray(c, own, base, fold)
}
