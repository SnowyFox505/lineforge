import { useEffect, useState } from 'react'
import * as THREE from 'three'
import type { VehicleSpec } from '../model/vehicles'
import { carGeometry } from './vehicles3d'

/** Small side views of the head cars, drawn once each by a renderer of their own and kept as pictures. */
const W = 232
const H = 84
const pictures = new Map<VehicleSpec, string>()

function draw(gl: THREE.WebGLRenderer, spec: VehicleSpec, mat: THREE.Material) {
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#ffffff', '#9aa0aa', 2.4))
  const sun = new THREE.DirectionalLight('#fff6e8', 2.2)
  sun.position.set(2, 4, 5)
  scene.add(sun)
  const car = new THREE.Mesh(carGeometry(spec, 0, 'head', spec.livery), mat)
  scene.add(car)
  // the nose is always at the same place, long cars run out of the picture on the left
  const w = 1.5
  const h = (w * H) / W
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 20)
  const x = spec.lens[0] / 2 - w / 2 + 0.08
  cam.position.set(x, spec.height * 0.5 - 0.02, 6)
  gl.render(scene, cam)
  return gl.domElement.toDataURL('image/png')
}

export function useVehicleThumbs(specs: VehicleSpec[]): Map<VehicleSpec, string> {
  const [, redraw] = useState(0)
  useEffect(() => {
    const todo = specs.filter((s) => !pictures.has(s))
    if (!todo.length) return
    let gl: THREE.WebGLRenderer
    try {
      gl = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      return // no pictures then, the names are there anyway
    }
    gl.setSize(W, H, false)
    gl.toneMapping = THREE.NeutralToneMapping
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 })
    // one per moment: building a car takes a few milliseconds and the big stage must stay smooth
    const timer = window.setInterval(() => {
      const s = todo.shift()
      if (s) {
        pictures.set(s, draw(gl, s, mat))
        redraw((n) => n + 1)
      } else window.clearInterval(timer)
    }, 60)
    return () => {
      window.clearInterval(timer)
      mat.dispose()
      gl.dispose()
      gl.forceContextLoss()
    }
  }, [specs])
  return pictures
}
