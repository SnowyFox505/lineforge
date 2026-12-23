import * as THREE from 'three'

/** The sky: a gradient from the horizon to the top, a glow around the sun and slowly drifting clouds. DayNight writes the uniforms. */
export const sky = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  depthTest: false,
  fog: false,
  toneMapped: false,
  uniforms: {
    uHorizon: { value: new THREE.Color('#d5e8f3') },
    uMiddle: { value: new THREE.Color('#86bce8') },
    uTop: { value: new THREE.Color('#3f83cc') },
    uBelow: { value: new THREE.Color('#a9c6d6') },
    uGlow: { value: new THREE.Color('#fff1cf') },
    uCloud: { value: new THREE.Color('#ffffff') },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec3 vDir;
uniform vec3 uHorizon, uMiddle, uTop, uBelow, uGlow, uCloud, uSun;
uniform float uTime;
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uMiddle, smoothstep(0.0, 0.2, d.y));
  col = mix(col, uTop, smoothstep(0.2, 0.9, d.y));
  col = mix(col, uBelow, smoothstep(0.0, -0.5, d.y));
  float s = max(dot(d, normalize(uSun)), 0.0);
  col += uGlow * (0.16 * pow(s, 10.0) + 0.45 * pow(s, 220.0));
  if (d.y > 0.02) {
    vec2 p = d.xz / (d.y + 0.16) * 1.7 + uTime * vec2(0.006, 0.002);
    float n = 0.52 * noise(p) + 0.27 * noise(p * 2.1 + 7.0) + 0.14 * noise(p * 4.3 + 3.0) + 0.07 * noise(p * 8.7);
    float c = smoothstep(0.52, 0.76, n) * smoothstep(0.03, 0.22, d.y);
    col = mix(col, uCloud * (0.86 + 0.14 * smoothstep(0.55, 0.8, n)), c * 0.8);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
})
