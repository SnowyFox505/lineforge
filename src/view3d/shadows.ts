import { useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { giveWay } from './giveWay'

/** The sun has to move this far (radians) before the shadows are drawn again */
const SUN_STEP = 0.012

/**
 * Shadows of the sun (and the moon). The shadow map covers the part of the city the camera looks at and is drawn only when
 * something has changed (the view has moved on, the sun, the city), not in every frame: that keeps phones fast.
 * Trains cast none, they would leave it behind.
 */
export function useShadows(light: RefObject<THREE.DirectionalLight | null>, size: number, version: unknown) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3 } | null
  const last = useRef({ x: 0, z: 0, r: 0, dir: new THREE.Vector3(), casters: -1, frame: 0 })

  useEffect(() => {
    gl.shadowMap.autoUpdate = false
  }, [gl])
  useEffect(() => {
    last.current.casters = -1
    last.current.frame = 0
  }, [version])

  return useCallback(
    (dx: number, dy: number, dz: number, reach: number, daylight: number) => {
      const l = light.current
      if (!l) return
      const st = last.current
      let dirty = false
      // new meshes (houses, stations) appear a few frames after the city has changed
      if (st.frame++ % 45 === 0) {
        const n = markCasters(scene)
        if (n !== st.casters) dirty = true
        st.casters = n
      }
      // houses that made way for a train take their shadow along
      if (giveWay.moved && st.frame % 12 === 0) {
        giveWay.moved = false
        dirty = true
      }
      // the nearer the camera, the smaller and sharper the lit part
      const half = size / 2
      const focus = controls?.target
      const fx = Math.max(-half, Math.min(half, focus?.x ?? 0))
      const fz = Math.max(-half, Math.min(half, focus?.z ?? 0))
      const r = Math.min(size * 0.75, Math.max(14, camera.position.distanceTo(focus ?? camera.position) * 1.15 + 6))
      const dir = new THREE.Vector3(dx, dy, dz).normalize()
      if (Math.hypot(fx - st.x, fz - st.z) > st.r * 0.14 || Math.abs(r - st.r) > st.r * 0.14 || dir.angleTo(st.dir) > SUN_STEP) dirty = true
      if (dirty) {
        Object.assign(st, { x: fx, z: fz, r })
        st.dir.copy(dir)
        const cam = l.shadow.camera
        cam.left = cam.bottom = -r
        cam.right = cam.top = r
        cam.near = 1
        cam.far = reach + size
        cam.updateProjectionMatrix()
        if (l.shadow.mapSize.x !== 2048) l.shadow.mapSize.set(2048, 2048)
        // about one and a half shadow pixels: no stripes on the walls
        l.shadow.normalBias = (r / 1024) * 1.4
        l.shadow.bias = -0.0004
        l.position.set(fx + dir.x * reach, dir.y * reach, fz + dir.z * reach)
        l.target.position.set(fx, 0, fz)
        l.target.updateMatrixWorld()
        gl.shadowMap.needsUpdate = true
      }
      l.shadow.intensity = 0.4 + 0.4 * daylight
    },
    [camera, controls, gl, light, scene, size],
  )
}

/** Everything solid casts and catches shadows, except what lies in a group marked `userData.noShadow` (trains, ground). Returns how many cast. */
function markCasters(root: THREE.Object3D): number {
  let n = 0
  const walk = (o: THREE.Object3D) => {
    if (o.userData.noShadow) return
    const m = o as THREE.Mesh
    if (m.isMesh) {
      const mat = m.material as THREE.MeshStandardMaterial
      if (mat.isMeshStandardMaterial && !mat.transparent) {
        m.castShadow = m.receiveShadow = true
        n += (m as THREE.InstancedMesh).count ?? 1
      } else m.castShadow = false
    }
    o.children.forEach(walk)
  }
  walk(root)
  return n
}
