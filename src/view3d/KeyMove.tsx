import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useEditor } from '../store/editorStore'

/** Key (by its place on the keyboard) -> forward, right, turn */
const KEYS: Record<string, [number, number, number]> = {
  KeyW: [1, 0, 0],
  ArrowUp: [1, 0, 0],
  KeyS: [-1, 0, 0],
  ArrowDown: [-1, 0, 0],
  KeyD: [0, 1, 0],
  ArrowRight: [0, 1, 0],
  KeyA: [0, -1, 0],
  ArrowLeft: [0, -1, 0],
  KeyQ: [0, 0, 1],
  KeyE: [0, 0, -1],
}
const UP = new THREE.Vector3(0, 1, 0)

/** Desktop: WASD or the arrow keys move the 3D map, Q and E turn it, Shift is faster. The speed grows with the height of the camera. */
export default function KeyMove({ onMove }: { onMove?: () => void }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const held = useRef(new Set<string>())
  const fast = useRef(false)

  useEffect(() => {
    const keys = held.current
    const down = (e: KeyboardEvent) => {
      fast.current = e.shiftKey
      if (!KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, [role=slider], [role=dialog]')) return
      keys.add(e.code)
      onMove?.()
    }
    const up = (e: KeyboardEvent) => {
      fast.current = e.shiftKey
      keys.delete(e.code)
    }
    // a key let go in another window never reports back
    const clear = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [onMove])

  useFrame((_, dt) => {
    const st = useEditor.getState()
    if (!held.current.size || !controls || st.followId || st.editStationId) return
    let f = 0
    let r = 0
    let turn = 0
    for (const k of held.current) {
      f += KEYS[k][0]
      r += KEYS[k][1]
      turn += KEYS[k][2]
    }
    const step = Math.min(dt, 0.1) * (fast.current ? 2.5 : 1)
    const off = camera.position.clone().sub(controls.target)
    const ahead = new THREE.Vector3(-off.x, 0, -off.z).normalize()
    const move = ahead.clone().multiplyScalar(f).add(ahead.clone().cross(UP).multiplyScalar(r))
    if (move.lengthSq() > 0) move.normalize().multiplyScalar(step * Math.max(4, off.length() * 0.4))
    controls.target.add(move)
    // the middle of the picture stays on the map
    const half = st.doc.size / 2
    controls.target.x = Math.max(-half, Math.min(half, controls.target.x))
    controls.target.z = Math.max(-half, Math.min(half, controls.target.z))
    off.applyAxisAngle(UP, turn * step * 1.2)
    camera.position.copy(controls.target).add(off)
    controls.update()
  })
  return null
}
