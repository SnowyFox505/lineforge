import * as THREE from 'three'
import { dice, GOLD, Kit, LAMP } from './poiKit'

/** The town landmarks: gate, clock tower, cathedral, church, town hall, cemetery, castle. Front towards +z. */

const STONE = '#d9cfb8'
const STONE_LIGHT = '#e8e0cd'
const STONE_DARK = '#b3a78e'
const SLATE = '#74726f'
const COPPER = '#6fa595'
const TILE = '#b0745e'
const PAVING = '#bdb8ac'
const DOOR = '#5b3f2b'
const DARK = '#2a2e35'

/** The four sides of a square tower, each seen from its front */
const sides = (k: Kit, x: number, z: number, fn: (i: number) => void) => {
  for (let i = 0; i < 4; i++) k.at(x, 0, z, (i * Math.PI) / 2, () => fn(i))
}
/** The four corners of a square */
const corners = (h: number, fn: (x: number, z: number) => void) => {
  for (const x of [-h, h]) for (const z of [-h, h]) fn(x, z)
}

export function cityGate(k: Kit) {
  k.box(0, -0.12, 0, 2.7, 0.15, 1.3, PAVING)
  k.box(0, 0.03, 0, 2.0, 0.035, 0.84, STONE_DARK)
  k.box(0, 0.065, 0, 1.92, 0.035, 0.76, STONE)
  const xs = [-0.8, -0.49, -0.17, 0.17, 0.49, 0.8]
  for (const x of xs) {
    for (const z of [-0.29, 0.29]) {
      k.box(x, 0.1, z, 0.15, 0.03, 0.15, STONE_LIGHT)
      k.turned(x, 0.13, z, [[0.066, 0], [0.066, 0.02], [0.058, 0.035], [0.057, 0.3], [0.049, 0.66], [0.062, 0.69], [0.062, 0.71]], STONE_LIGHT, { seg: 16 })
      k.box(x, 0.84, z, 0.15, 0.03, 0.15, STONE)
    }
    // walls between the front and the back row
    k.box(x, 0.1, 0, 0.07, 0.75, 0.46, STONE)
  }
  // entablature with its little blocks, then the stepped attic
  k.box(0, 0.87, 0, 1.86, 0.07, 0.74, STONE)
  k.box(0, 0.94, 0, 1.82, 0.08, 0.7, STONE_LIGHT)
  for (let i = 0; i < 19; i++) for (const s of [-1, 1]) k.box(-0.86 + i * 0.0955, 0.945, s * 0.353, 0.035, 0.07, 0.012, STONE_DARK)
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.box(s * 0.913, 0.945, -0.29 + i * 0.0966, 0.012, 0.07, 0.035, STONE_DARK)
  k.box(0, 1.02, 0, 1.98, 0.035, 0.84, STONE)
  k.box(0, 1.055, 0, 1.6, 0.13, 0.6, STONE_LIGHT)
  k.box(0, 1.075, 0.302, 0.72, 0.09, 0.012, STONE_DARK)
  k.box(0, 1.185, 0, 1.66, 0.025, 0.66, STONE)
  k.box(0, 1.21, 0, 0.78, 0.06, 0.5, STONE)
  // four horses, the chariot and the winged figure with her staff
  const G = '#5f9683'
  const o = { shine: 0.35 }
  k.at(0, 1.27, 0.02, 0, () => {
    for (const x of [-0.24, -0.085, 0.085, 0.24]) k.at(x, 0, 0.1, x * 0.35, () => {
      for (const lx of [-0.022, 0.022]) for (const lz of [-0.055, 0.06]) k.box(lx, 0, lz, 0.014, 0.09, 0.016, G, o)
      k.ball(0, 0.11, 0, 0.04, G, { ...o, seg: 10 })
      k.box(0, 0.075, 0, 0.062, 0.065, 0.15, G, o)
      k.box(0, 0.12, 0.085, 0.034, 0.1, 0.045, G, { ...o, rx: 0.45 })
      k.box(0, 0.2, 0.135, 0.03, 0.034, 0.075, G, { ...o, rx: 0.4 })
      k.bar([0, 0.12, -0.075], [0, 0.04, -0.105], 0.014, G, o)
    })
    k.box(0, 0.05, -0.1, 0.15, 0.09, 0.12, G, o)
    for (const s of [-1, 1]) k.cyl(s * 0.09, 0, -0.1, 0.055, 0.055, 0.02, G, { ...o, rz: Math.PI / 2 })
    k.turned(0, 0.12, -0.1, [[0.05, 0], [0.032, 0.12], [0.038, 0.17], [0.012, 0.2]], G, { ...o, seg: 10 })
    k.ball(0, 0.35, -0.1, 0.024, G, { ...o, seg: 8 })
    for (const s of [-1, 1]) k.box(s * 0.05, 0.22, -0.135, 0.06, 0.14, 0.012, G, { ...o, rz: -s * 0.5 })
    k.bar([0.06, 0.2, -0.06], [0.06, 0.5, -0.06], 0.01, GOLD, { shine: 0.8 })
    k.hoop(0.06, 0.5, -0.06, 0.028, 0.006, GOLD, { seg: 14, shine: 0.8 })
  })
  // the two gate houses at the sides, like small temples
  for (const s of [-1, 1]) {
    k.box(s * 1.13, 0.03, 0.1, 0.32, 0.05, 0.92, STONE_DARK)
    k.box(s * 1.13, 0.08, 0.02, 0.24, 0.42, 0.62, STONE_LIGHT)
    for (const x of [-0.1, 0, 0.1]) k.turned(s * 1.13 + x, 0.08, 0.48, [[0.03, 0], [0.026, 0.03], [0.021, 0.38], [0.03, 0.42]], STONE_LIGHT, { seg: 10 })
    k.box(s * 1.13, 0.5, 0.1, 0.32, 0.06, 0.88, STONE)
    k.gable(s * 1.13, 0.56, 0.1, 0.34, 0.12, 0.9, SLATE)
    k.gable(s * 1.13, 0.562, 0.1, 0.3, 0.105, 0.906, STONE_LIGHT)
    k.at(s * 1.13, 0, 0.332, 0, () => k.arch(0, 0.08, 0, 0.09, 0.26, DOOR))
    k.at(s * 1.25, 0, 0, (s * Math.PI) / 2, () => [-0.18, 0, 0.18].forEach((x) => k.window(x, 0.22, 0, 0.07, 0.16, { frame: STONE })))
  }
  for (const x of [-0.98, -0.33, 0.33, 0.98]) k.lamp(x, 0.03, 0.6)
}

/** The clock faces themselves (dial and moving hands) are added by Pois3D at CLOCK */
export const CLOCK = { y: 1.92, z: 0.301 }

export function clockTower(k: Kit) {
  k.box(0, -0.12, 0, 1.3, 0.14, 1.3, PAVING)
  k.box(0, 0.02, 0, 0.92, 0.05, 0.92, STONE_DARK)
  k.box(0, 0.07, 0, 0.82, 0.22, 0.82, STONE)
  k.box(0, 0.29, 0, 0.74, 0.04, 0.74, STONE_DARK)
  k.box(0, 0.33, 0, 0.54, 1.2, 0.54, '#c98f6f')
  corners(0.27, (x, z) => {
    k.box(x, 0.33, z, 0.1, 1.2, 0.1, STONE)
    for (let i = 0; i < 6; i++) k.box(x, 0.4 + i * 0.2, z, 0.115, 0.07, 0.115, STONE_LIGHT)
  })
  sides(k, 0, 0, (i) => {
    if (i === 0) {
      k.arch(0, 0.02, 0.41, 0.26, 0.38, STONE_LIGHT, { depth: 0.03 })
      k.arch(0, 0.02, 0.43, 0.18, 0.32, DOOR, { depth: 0.02 })
    } else k.window(0, 0.12, 0.41, 0.12, 0.13, { square: true, frame: STONE_LIGHT })
    for (const y of [0.48, 0.84, 1.2]) for (const x of [-0.09, 0.09]) k.window(x, y, 0.272, 0.075, 0.24, { frame: STONE_LIGHT, lit: (i + Math.round(y * 10)) % 3 !== 0 })
    k.box(0, 0.74, 0.275, 0.46, 0.03, 0.02, STONE)
    k.box(0, 1.1, 0.275, 0.46, 0.03, 0.02, STONE)
  })
  // clock stage between two cornices
  k.box(0, 1.53, 0, 0.7, 0.05, 0.7, STONE_LIGHT)
  k.box(0, 1.58, 0, 0.6, 0.68, 0.6, STONE)
  corners(0.3, (x, z) => k.cyl(x, 1.58, z, 0.045, 0.045, 0.68, STONE_LIGHT, { seg: 10 }))
  sides(k, 0, 0, () => {
    k.at(0, CLOCK.y, CLOCK.z, 0, () => {
      k.box(0, -0.25, -0.004, 0.5, 0.5, 0.012, '#b98263')
      k.disc(0, 0, 0.004, 0.225, GOLD, { shine: 0.8 })
      k.disc(0, 0, 0.01, 0.2, '#fbf6e4', { glow: '#ffedc4', power: 1.5 })
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6
        const big = i % 3 === 0
        k.add(new THREE.BoxGeometry(big ? 0.022 : 0.012, big ? 0.05 : 0.032, 0.004), Math.sin(a) * 0.165, Math.cos(a) * 0.165, 0.018, '#22252b', { rz: -a })
      }
    })
  })
  k.box(0, 2.26, 0, 0.76, 0.05, 0.76, STONE_LIGHT)
  // parapet, corner turrets, the open belfry and its bell
  k.box(0, 2.31, 0, 0.7, 0.06, 0.7, STONE)
  corners(0.31, (x, z) => {
    k.cyl(x, 2.3, z, 0.05, 0.05, 0.2, STONE_LIGHT, { seg: 8 })
    k.cyl(x, 2.5, z, 0, 0.065, 0.17, COPPER, { seg: 8, shine: 0.3 })
    k.ball(x, 2.68, z, 0.014, GOLD, { shine: 0.9, seg: 6 })
  })
  corners(0.18, (x, z) => k.box(x, 2.37, z, 0.09, 0.34, 0.09, STONE))
  sides(k, 0, 0, () => {
    k.arch(0, 2.37, 0.1, 0.24, 0.3, '#3a2f28', { glow: LAMP, power: 0.8 })
    k.box(0, 2.66, 0.2, 0.42, 0.05, 0.05, STONE)
  })
  k.turned(0, 2.42, 0, [[0.09, 0], [0.07, 0.05], [0.05, 0.13], [0.01, 0.15]], GOLD, { shine: 0.9 })
  k.box(0, 2.71, 0, 0.54, 0.04, 0.54, STONE_LIGHT)
  // copper roof in two slopes with a gilded tip
  k.cyl(0, 2.75, 0, 0.17, 0.36, 0.26, COPPER, { seg: 4, ry: Math.PI / 4, shine: 0.3 })
  sides(k, 0, 0, () => {
    k.box(0, 2.76, 0.2, 0.09, 0.12, 0.08, STONE_LIGHT)
    k.gable(0, 2.88, 0.2, 0.12, 0.06, 0.1, COPPER, { shine: 0.3 })
    k.window(0, 2.78, 0.241, 0.045, 0.08)
  })
  k.cyl(0, 3.01, 0, 0.1, 0.12, 0.12, STONE_LIGHT, { seg: 8 })
  k.cyl(0, 3.13, 0, 0, 0.15, 0.55, COPPER, { seg: 8, shine: 0.3 })
  k.ball(0, 3.7, 0, 0.034, GOLD, { shine: 0.9, seg: 10 })
  k.cyl(0, 3.72, 0, 0.004, 0.008, 0.18, GOLD, { shine: 0.9, seg: 6 })
  corners(0.55, (x, z) => k.lamp(x, 0.02, z))
}

export function cathedral(k: Kit) {
  k.box(0, -0.12, 0, 2.0, 0.14, 2.75, PAVING)
  k.box(0, 0.02, 0.02, 1.3, 0.035, 2.5, STONE_DARK)
  const y0 = 0.05
  // the two west towers in storeys that get slimmer, with buttresses, pinnacles and tall open spires
  for (const tx of [-0.36, 0.36]) {
    const stage: [number, number, number][] = [[y0, 0.62, 0.44], [0.67, 0.56, 0.4], [1.23, 0.5, 0.35]]
    for (const [y, h, w] of stage) {
      k.box(tx, y, 1.0, w, h, w, STONE)
      k.box(tx, y + h - 0.03, 1.0, w + 0.05, 0.035, w + 0.05, STONE_LIGHT)
      corners(w / 2, (x, z) => {
        k.box(tx + x, y, 1.0 + z, 0.085, h - 0.04, 0.085, STONE_LIGHT)
        k.pyramid(tx + x, y + h, 1.0 + z, 0.075, 0.17, 0.075, STONE_DARK)
      })
      sides(k, tx, 1.0, (i) => {
        if (y === y0 && i === 0) return
        for (const x of [-w / 5.2, w / 5.2]) k.window(x, y + 0.1, w / 2, 0.075, h - 0.2, { pointed: true, frame: STONE_LIGHT, lit: y < 1 })
      })
    }
    k.cyl(tx, 1.73, 1.0, 0.135, 0.15, 0.32, STONE, { seg: 8, ry: Math.PI / 8 })
    for (let i = 0; i < 8; i++) k.at(tx, 0, 1.0, (i * Math.PI) / 4, () => {
      k.window(0, 1.77, 0.13, 0.05, 0.22, { pointed: true, lit: false })
      k.pyramid(0, 2.05, 0.13, 0.05, 0.12, 0.03, STONE_LIGHT)
    })
    k.cyl(tx, 2.05, 1.0, 0.008, 0.145, 0.95, STONE_DARK, { seg: 8, ry: Math.PI / 8 })
    // crockets climbing up the edges of the spire
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) {
      const t = 0.1 + j * 0.17
      const a = (i * Math.PI) / 4 + Math.PI / 8
      k.box(tx + Math.sin(a) * 0.145 * (1 - t), 2.05 + t * 0.95, 1.0 + Math.cos(a) * 0.145 * (1 - t), 0.022, 0.028, 0.022, STONE_LIGHT)
    }
    k.cross(tx, 2.98, 1.0, 1.1)
  }
  // west front between the towers: stepped portal, rose window, gable
  k.box(0, y0, 1.02, 0.34, 1.02, 0.3, STONE)
  k.gable(0, 1.07, 1.02, 0.34, 0.3, 0.3, STONE_LIGHT)
  for (const [w, h, z, c] of [[0.3, 0.52, 1.17, STONE_LIGHT], [0.24, 0.46, 1.19, STONE_DARK], [0.18, 0.4, 1.21, STONE_LIGHT], [0.13, 0.34, 1.23, DOOR]] as const) k.arch(0, y0, z, w, h, c, { pointed: true, depth: 0.03 })
  for (const tx of [-0.36, 0.36]) {
    k.arch(tx, y0, 1.215, 0.22, 0.42, STONE_LIGHT, { pointed: true, depth: 0.03 })
    k.arch(tx, y0, 1.24, 0.13, 0.32, DOOR, { pointed: true, depth: 0.02 })
  }
  k.rose(0, 0.8, 1.175, 0.12, STONE_LIGHT)
  k.cross(0, 1.36, 1.02)

  // nave: high middle, low aisles, windows in both
  const z0 = 0.05
  const len = 1.6
  k.box(0, y0, z0, 0.5, 0.98, len, STONE)
  k.gable(0, 1.03, z0, 0.56, 0.4, len + 0.02, SLATE)
  k.box(0, 1.42, z0, 0.02, 0.025, len, GOLD, { shine: 0.6 })
  k.box(0, y0, z0, 0.98, 0.42, len, STONE)
  for (const s of [-1, 1]) {
    k.lean(s * 0.25, 0.47, z0, 0.27, 0.17, len + 0.02, SLATE, { ry: s > 0 ? 0 : Math.PI })
    k.box(s * 0.255, 1.0, z0, 0.03, 0.035, len, STONE_LIGHT)
    for (const z of [-0.62, -0.4, 0.22, 0.44, 0.66]) {
      k.at(s * 0.25, 0, z, (s * Math.PI) / 2, () => k.window(0, 0.68, 0, 0.11, 0.3, { pointed: true, frame: STONE_LIGHT }))
      k.at(s * 0.49, 0, z, (s * Math.PI) / 2, () => k.window(0, 0.13, 0, 0.1, 0.26, { pointed: true, frame: STONE_LIGHT }))
    }
    // flying buttresses: a pier with a pinnacle and an arch over the aisle roof
    for (const z of [-0.73, -0.51, 0.11, 0.33, 0.55, 0.77]) {
      k.box(s * 0.54, y0, z, 0.1, 0.62, 0.05, STONE_LIGHT)
      k.pyramid(s * 0.54, 0.67, z, 0.07, 0.17, 0.05, STONE_DARK)
      k.bar([s * 0.53, 0.64, z], [s * 0.26, 0.88, z], 0.035, STONE_LIGHT)
    }
  }
  // transept with gabled fronts
  k.box(0, y0, -0.09, 1.34, 0.98, 0.4, STONE)
  k.gable(0, 1.03, -0.09, 0.46, 0.4, 1.36, SLATE, { ry: Math.PI / 2 })
  for (const s of [-1, 1]) k.at(s * 0.67, 0, -0.09, (s * Math.PI) / 2, () => {
    k.gable(0, 1.03, 0.0, 0.44, 0.42, 0.05, STONE_LIGHT)
    k.arch(0, y0, 0, 0.16, 0.3, DOOR, { pointed: true, depth: 0.02 })
    k.rose(0, 0.74, 0.004, 0.13, STONE_LIGHT)
    for (const x of [-0.2, 0.2]) {
      k.box(x, y0, 0.0, 0.07, 1.0, 0.07, STONE_LIGHT)
      k.pyramid(x, 1.05, 0.0, 0.08, 0.2, 0.08, STONE_DARK)
    }
    k.cross(0, 1.44, 0.0, 0.8)
  })
  // the choir ends in a ring of chapels
  k.cyl(0, y0, -0.75, 0.25, 0.25, 0.98, STONE, { seg: 12 })
  k.cyl(0, 1.03, -0.75, 0, 0.29, 0.4, SLATE, { seg: 12 })
  k.cyl(0, y0, -0.75, 0.49, 0.49, 0.42, STONE, { seg: 14 })
  k.cyl(0, 0.47, -0.75, 0.25, 0.52, 0.17, SLATE, { seg: 14 })
  for (let i = -2; i <= 2; i++) k.at(0, 0, -0.75, Math.PI + i * 0.55, () => {
    k.window(0, 0.66, 0.245, 0.08, 0.3, { pointed: true, frame: STONE_LIGHT })
    k.cyl(0, y0, 0.46, 0.12, 0.12, 0.3, STONE_LIGHT, { seg: 8 })
    k.cyl(0, 0.35, 0.46, 0, 0.14, 0.14, SLATE, { seg: 8 })
    k.window(0, 0.12, 0.57, 0.06, 0.18, { pointed: true })
  })
  // the slender crossing tower
  k.cyl(0, 1.3, -0.09, 0.09, 0.1, 0.24, STONE_LIGHT, { seg: 8 })
  k.cyl(0, 1.54, -0.09, 0.004, 0.11, 0.72, COPPER, { seg: 8, shine: 0.3 })
  k.cross(0, 2.24, -0.09, 0.9)
  for (const [x, z] of [[-0.85, 0.75], [0.85, 0.75], [-0.85, 0.35], [0.85, 0.35]]) k.lamp(x, 0.02, z)
}

export function church(k: Kit) {
  const WALL = '#f1ebdc'
  const TRIM = '#d9b872'
  k.box(0, -0.12, 0, 1.6, 0.14, 2.0, '#8fa86c')
  k.box(0, 0.021, 0.8, 0.26, 0.008, 0.4, '#cfc4a6')
  // nave with a steep tiled roof and a round choir
  k.box(0, 0.02, -0.12, 0.62, 0.05, 1.12, STONE_DARK)
  k.box(0, 0.05, -0.12, 0.58, 0.5, 1.08, WALL)
  k.box(0, 0.53, -0.12, 0.63, 0.03, 1.12, TRIM)
  k.gable(0, 0.56, -0.12, 0.7, 0.42, 1.14, TILE)
  k.cyl(0, 0.05, -0.66, 0.23, 0.23, 0.42, WALL, { seg: 16 })
  k.cyl(0, 0.47, -0.66, 0, 0.27, 0.3, TILE, { seg: 16 })
  for (const s of [-1, 1]) {
    k.at(s * 0.29, 0, -0.12, (s * Math.PI) / 2, () => {
      for (const x of [-0.36, -0.12, 0.12, 0.36]) k.window(x, 0.17, 0, 0.09, 0.26, { frame: TRIM })
      for (const x of [-0.48, -0.24, 0, 0.24, 0.48]) k.box(x, 0.05, 0.005, 0.035, 0.48, 0.02, '#e2d8c2')
    })
    k.at(0, 0, -0.66, Math.PI + s * 0.7, () => k.window(0, 0.17, 0.226, 0.07, 0.2, { frame: TRIM }))
    // little dormers
    k.box(s * 0.2, 0.72, -0.2, 0.1, 0.07, 0.08, WALL)
    k.gable(s * 0.2, 0.79, -0.2, 0.1, 0.05, 0.12, TILE, { ry: Math.PI / 2 })
  }
  // vestry at the side
  k.box(0.38, 0.05, -0.45, 0.22, 0.24, 0.3, WALL)
  k.lean(0.28, 0.29, -0.45, 0.25, 0.14, 0.34, TILE)
  // tower with an onion dome
  k.box(0, 0.02, 0.56, 0.42, 0.06, 0.42, STONE_DARK)
  k.box(0, 0.05, 0.56, 0.36, 1.2, 0.36, WALL)
  corners(0.18, (x, z) => k.box(x, 0.05, 0.56 + z, 0.05, 1.2, 0.05, '#e2d8c2'))
  for (const y of [0.56, 0.9, 1.23]) k.box(0, y, 0.56, 0.42, 0.03, 0.42, TRIM)
  sides(k, 0, 0.56, (i) => {
    if (i !== 2) {
      k.window(0, 0.64, 0.18, 0.08, 0.18, { frame: TRIM })
      k.window(0, 0.96, 0.18, 0.11, 0.2, { frame: TRIM })
    }
  })
  k.arch(0, 0.05, 0.74, 0.2, 0.36, TRIM, { depth: 0.015 })
  k.arch(0, 0.05, 0.75, 0.15, 0.31, DOOR, { depth: 0.015 })
  k.box(0, 0.02, 0.8, 0.3, 0.03, 0.14, STONE_DARK)
  k.cyl(0, 1.26, 0.56, 0.17, 0.19, 0.2, WALL, { seg: 8, ry: Math.PI / 8 })
  sides(k, 0, 0.56, () => {
    k.disc(0, 1.36, 0.17, 0.062, TRIM)
    k.disc(0, 1.36, 0.176, 0.046, '#3d4c5b', { shine: 0.8, glow: LAMP, power: 1 })
  })
  k.turned(0, 1.46, 0.56, [[0.22, 0], [0.215, 0.03], [0.14, 0.09], [0.13, 0.13], [0.2, 0.22], [0.205, 0.29], [0.16, 0.39], [0.08, 0.48], [0.04, 0.55], [0.015, 0.68]], COPPER, { seg: 20, shine: 0.35 })
  k.ball(0, 2.15, 0.56, 0.028, GOLD, { shine: 0.9, seg: 8 })
  k.cross(0, 2.16, 0.56, 1.2)
  // the churchyard: wall, trees, graves
  for (const [x, z, w, d] of [[-0.78, 0, 0.04, 2.0], [0.78, 0, 0.04, 2.0], [0, -0.98, 1.6, 0.04], [-0.48, 0.98, 0.62, 0.04], [0.48, 0.98, 0.62, 0.04]]) {
    k.box(x, 0.02, z, w, 0.09, d, STONE)
    k.box(x, 0.11, z, w + 0.02, 0.014, d + 0.02, TILE)
  }
  k.tree(-0.55, 0.02, 0.62, 1.2)
  k.tree(0.56, 0.02, 0.4, 1)
  k.tree(-0.55, 0.02, -0.72, 0.9, '#74904b')
  for (const [x, z] of [[-0.6, 0.05], [-0.6, -0.15], [-0.48, -0.05], [0.6, 0.0], [0.6, -0.14]]) k.box(x, 0.02, z, 0.02, 0.08, 0.06, '#9a9fa8')
  for (const x of [-0.17, 0.17]) k.lamp(x, 0.02, 0.92)
}

/** Clock faces of the town hall (Pois3D adds the hands) */
export const HALL_CLOCK = { y: 1.62, z: 0.201, scale: 0.62 }

export function townHall(k: Kit) {
  const WALL = '#d8b98c'
  const TRIM = '#efe6d2'
  k.box(0, -0.12, 0.12, 2.6, 0.14, 2.0, PAVING)
  for (let i = 0; i < 6; i++) k.box(-1.05 + i * 0.42, 0.018, 0.72, 0.012, 0.006, 0.76, '#a7a193')
  k.box(0, 0.02, -0.15, 2.1, 0.05, 0.86, STONE_DARK)
  k.box(0, 0.06, -0.15, 2.04, 0.86, 0.78, WALL)
  for (const y of [0.32, 0.62, 0.9]) k.box(0, y, -0.15, 2.08, 0.03, 0.82, TRIM)
  k.gable(0, 0.93, -0.15, 0.88, 0.44, 2.04, TILE, { ry: Math.PI / 2 })
  const front = (z: number, ry: number) => k.at(0, 0, z, ry, () => {
    for (let i = 0; i < 12; i++) {
      const x = -0.92 + i * 0.1673
      if (ry === 0 && Math.abs(x) < 0.33) continue
      k.arch(x, 0.06, 0, 0.12, 0.23, TRIM)
      k.arch(x, 0.06, 0.004, 0.09, 0.2, '#3a2f28', { glow: LAMP, power: 0.9 })
      k.window(x, 0.38, 0, 0.075, 0.19, { frame: TRIM, lit: (i * 7) % 5 !== 0 })
      k.window(x, 0.68, 0, 0.075, 0.16, { square: true, frame: TRIM, lit: (i * 3) % 4 !== 1 })
    }
  })
  front(0.24, 0)
  front(-0.54, Math.PI)
  // stepped gables at both ends
  const steppedGable = (w: number, y: number, z: number, d: number) => {
    for (let i = 0; i < 5; i++) {
      k.box(0, y + i * 0.1, z, w * (1 - i * 0.2), 0.1, d, WALL)
      k.box(0, y + 0.095 + i * 0.1, z, w * (1 - i * 0.2) + 0.03, 0.016, d + 0.02, TRIM)
    }
  }
  for (const s of [-1, 1]) k.at(s * 1.02, 0, -0.15, (s * Math.PI) / 2, () => {
    steppedGable(0.8, 0.92, 0, 0.05)
    for (const y of [0.1, 0.39, 0.69]) for (const x of [-0.22, 0, 0.22]) k.window(x, y, 0, 0.08, 0.16, { square: true, frame: TRIM, lit: y !== 0.1 })
    k.window(0, 1.0, 0.026, 0.1, 0.18, { frame: TRIM })
  })
  // middle part with the portal, balcony and its own gable
  k.box(0, 0.06, 0.23, 0.66, 0.9, 0.14, WALL)
  k.at(0, 0, 0.27, 0, () => {
    steppedGable(0.66, 0.96, 0, 0.06)
    k.box(0, 0.92, 0, 0.7, 0.035, 0.1, TRIM)
  })
  k.at(0, 0, 0.3, 0, () => {
    k.arch(0, 0.06, 0, 0.24, 0.29, TRIM, { depth: 0.03 })
    k.arch(0, 0.06, 0.022, 0.18, 0.25, DOOR, { depth: 0.015 })
    for (const s of [-1, 1]) k.window(s * 0.22, 0.12, 0, 0.09, 0.15, { frame: TRIM })
    for (const x of [-0.21, 0, 0.21]) {
      k.window(x, 0.41, 0, 0.12, 0.2, { frame: TRIM })
      k.window(x, 0.69, 0, 0.12, 0.16, { square: true, frame: TRIM })
    }
    k.box(0, 0.355, 0.05, 0.56, 0.025, 0.12, TRIM)
    for (let i = 0; i < 9; i++) k.box(-0.26 + i * 0.065, 0.38, 0.1, 0.012, 0.05, 0.012, TRIM)
    k.box(0, 0.43, 0.1, 0.56, 0.014, 0.02, TRIM)
    for (let i = 0; i < 7; i++) k.ball(-0.24 + i * 0.08, 0.41, 0.118, 0.02, i % 2 ? '#d9584f' : '#6b9a52', { seg: 6 })
    k.disc(0, 1.12, 0.032, 0.07, GOLD, { shine: 0.8 })
    k.box(0, 0.03, 0.07, 0.5, 0.03, 0.2, STONE_LIGHT)
    k.box(0, 0.02, 0.1, 0.62, 0.02, 0.26, STONE_LIGHT)
  })
  // corner bays with pointed copper caps
  for (const x of [-1.0, 1.0]) {
    k.cyl(x, 0.24, 0.24, 0.12, 0.05, 0.1, TRIM, { seg: 8 })
    k.cyl(x, 0.34, 0.24, 0.12, 0.12, 0.66, WALL, { seg: 8 })
    for (let i = -1; i <= 1; i++) k.at(x, 0, 0.24, (i * Math.PI) / 4, () => [0.4, 0.7].forEach((y) => k.window(0, y, 0.112, 0.05, 0.17, { square: true, frame: TRIM })))
    k.cyl(x, 1.0, 0.24, 0.145, 0.145, 0.025, TRIM, { seg: 8 })
    k.cyl(x, 1.02, 0.24, 0, 0.15, 0.36, COPPER, { seg: 8, shine: 0.3 })
    k.ball(x, 1.39, 0.24, 0.016, GOLD, { shine: 0.9, seg: 6 })
  }
  // dormers
  for (const x of [-0.78, -0.52, 0.52, 0.78]) {
    k.box(x, 0.98, 0.12, 0.12, 0.14, 0.18, TRIM)
    k.gable(x, 1.12, 0.12, 0.15, 0.08, 0.2, TILE)
    k.window(x, 1.0, 0.211, 0.06, 0.09, { square: true })
  }
  // the tower
  k.box(0, 0.9, -0.15, 0.4, 0.98, 0.4, WALL)
  corners(0.2, (x, z) => k.box(x, 0.9, z - 0.15, 0.05, 0.98, 0.05, TRIM))
  k.box(0, 1.4, -0.15, 0.45, 0.025, 0.45, TRIM)
  sides(k, 0, -0.15, () => {
    k.at(0, HALL_CLOCK.y, HALL_CLOCK.z, 0, () => {
      k.disc(0, 0, 0.004, 0.225, GOLD, { shine: 0.8 })
      k.disc(0, 0, 0.012, 0.2, '#fbf6e4', { glow: '#ffedc4', power: 1.5 })
      for (let i = 0; i < 12; i++) k.add(new THREE.BoxGeometry(0.016, 0.04, 0.004), Math.sin((i * Math.PI) / 6) * 0.165, Math.cos((i * Math.PI) / 6) * 0.165, 0.02, '#22252b', { rz: (-i * Math.PI) / 6 })
    }, HALL_CLOCK.scale)
  })
  k.box(0, 1.86, -0.15, 0.52, 0.04, 0.52, TRIM)
  k.crenels([-0.24, -0.39], [0.24, -0.39], 1.9, 0.04, TRIM)
  k.crenels([-0.24, 0.09], [0.24, 0.09], 1.9, 0.04, TRIM)
  k.crenels([-0.24, -0.39], [-0.24, 0.09], 1.9, 0.04, TRIM)
  k.crenels([0.24, -0.39], [0.24, 0.09], 1.9, 0.04, TRIM)
  k.cyl(0, 1.9, -0.15, 0.15, 0.16, 0.3, WALL, { seg: 8, ry: Math.PI / 8 })
  for (let i = 0; i < 8; i++) k.at(0, 0, -0.15, (i * Math.PI) / 4, () => k.window(0, 1.95, 0.143, 0.06, 0.19, { frame: TRIM }))
  k.turned(0, 2.2, -0.15, [[0.19, 0], [0.18, 0.03], [0.12, 0.1], [0.15, 0.17], [0.14, 0.25], [0.07, 0.33], [0.06, 0.42], [0.075, 0.45], [0.03, 0.55], [0.008, 0.75]], COPPER, { seg: 16, shine: 0.35 })
  k.ball(0, 2.96, -0.15, 0.028, GOLD, { shine: 0.9, seg: 8 })
  // the market square: fountain, flags, lamps, trees
  k.cyl(-0.78, 0.02, 0.76, 0.2, 0.22, 0.07, STONE_LIGHT, { seg: 8 })
  k.cyl(-0.78, 0.08, 0.76, 0.17, 0.17, 0.014, '#5aa5c4', { seg: 16, shine: 0.9, glow: '#7fd0ff', power: 0.5 })
  k.turned(-0.78, 0.08, 0.76, [[0.03, 0], [0.025, 0.14], [0.08, 0.17], [0.02, 0.18], [0.015, 0.27]], STONE_LIGHT, { seg: 10 })
  for (const x of [-0.42, 0.42]) k.flag(x, 0.02, 0.62, 0.8, x < 0 ? '#c94f45' : '#4f82b5', 0.9)
  for (const x of [-1.12, -0.38, 0.38, 1.12]) k.lamp(x, 0.02, 1.02)
  k.tree(0.7, 0.02, 0.86, 1)
  k.tree(1.0, 0.02, 0.66, 0.9, '#6d9150')
}

export function cemetery(k: Kit) {
  const GRAVEL = '#cfc4a6'
  k.box(0, -0.12, 0, 2.5, 0.14, 2.3, '#7f9c60')
  k.box(0, 0.021, 0.18, 0.2, 0.008, 1.9, GRAVEL)
  k.box(0, 0.022, 0.12, 2.2, 0.008, 0.14, GRAVEL)
  k.cyl(0, 0.022, 0.12, 0.24, 0.24, 0.01, GRAVEL, { seg: 20 })
  // wall with a coping, wrought-iron gate between two pillars
  for (const [x, z, w, d] of [[0, -1.12, 2.46, 0.05], [-1.22, 0, 0.05, 2.28], [1.22, 0, 0.05, 2.28], [-0.72, 1.12, 1.02, 0.05], [0.72, 1.12, 1.02, 0.05]]) {
    k.box(x, 0.02, z, w, 0.12, d, STONE)
    k.box(x, 0.14, z, w + 0.02, 0.018, d + 0.03, STONE_DARK)
  }
  for (const x of [-0.18, 0.18]) {
    k.box(x, 0.02, 1.12, 0.08, 0.28, 0.08, STONE_LIGHT)
    k.pyramid(x, 0.3, 1.12, 0.11, 0.06, 0.11, STONE_DARK)
    k.lamp(x * 1.9, 0.02, 1.02)
  }
  for (let i = 0; i < 7; i++) k.box(-0.12 + i * 0.04, 0.03, 1.12, 0.007, 0.2 - Math.abs(i - 3) * 0.012, 0.007, DARK)
  k.hoop(0, 0.24, 1.12, 0.14, 0.008, DARK, { arc: Math.PI, seg: 14 })
  // graves in rows between hedges: stones, slabs and crosses, some with flowers and a candle
  const r = dice(12)
  for (const side of [-1, 1]) {
    for (let row = 0; row < 5; row++) {
      const z = -0.32 + row * 0.27 + (row >= 2 ? 0.06 : 0)
      if (Math.abs(z - 0.12) < 0.1) continue
      for (let c = 0; c < 6; c++) {
        const x = side * (0.24 + c * 0.155)
        const kind = r()
        const grey = ['#8f959d', '#a9a79f', '#6f757e', '#bdb6a6'][Math.floor(r() * 4)]
        k.box(x, 0.02, z + 0.06, 0.07, 0.012, 0.11, r() < 0.5 ? '#5f7f49' : '#8b7355')
        if (kind < 0.5) k.arch(x, 0.02, z - 0.012, 0.075, 0.1 + r() * 0.04, grey, { depth: 0.024 })
        else if (kind < 0.8) k.box(x, 0.02, z, 0.08, 0.08 + r() * 0.05, 0.024, grey)
        else {
          k.box(x, 0.02, z, 0.018, 0.15, 0.018, grey)
          k.box(x, 0.11, z, 0.07, 0.018, 0.018, grey)
        }
        if (r() < 0.55) k.ball(x + 0.012, 0.04, z + 0.07, 0.017, ['#d9584f', '#e8c04f', '#c77fb4', '#f1efe8'][Math.floor(r() * 4)], { seg: 6 })
        if (r() < 0.45) k.cyl(x - 0.022, 0.03, z + 0.09, 0.008, 0.009, 0.022, '#c8322b', { seg: 6, glow: '#ff5a2a', power: 3 })
      }
    }
    k.box(side * 1.12, 0.02, 0.1, 0.07, 0.12, 1.7, '#466b3c')
  }
  // chapel at the end of the path
  k.at(0, 0, -0.78, 0, () => {
    const WALL = '#ece5d3'
    k.box(0, 0.02, 0, 0.56, 0.04, 0.56, STONE_DARK)
    k.box(0, 0.05, 0, 0.48, 0.34, 0.48, WALL)
    k.gable(0, 0.39, 0, 0.58, 0.3, 0.56, SLATE)
    k.gable(0, 0.392, 0, 0.48, 0.25, 0.57, WALL)
    k.at(0, 0, 0.24, 0, () => {
      k.arch(0, 0.05, 0, 0.17, 0.27, STONE_LIGHT, { depth: 0.02 })
      k.arch(0, 0.05, 0.012, 0.12, 0.22, DOOR, { depth: 0.014 })
    })
    k.disc(0, 0.46, 0.287, 0.045, '#2b3846', { glow: '#ffb070', power: 1.4 })
    for (const s of [-1, 1]) k.at(s * 0.24, 0, 0, (s * Math.PI) / 2, () => [-0.12, 0.12].forEach((x) => k.window(x, 0.13, 0, 0.07, 0.18, { pointed: true, frame: STONE_LIGHT })))
    k.box(0, 0.62, 0.1, 0.1, 0.16, 0.1, WALL)
    k.pyramid(0, 0.78, 0.1, 0.13, 0.17, 0.13, SLATE)
    k.cross(0, 0.94, 0.1, 0.8)
  })
  // well in the middle of the paths, benches, old trees and cypresses
  k.cyl(0, 0.03, 0.12, 0.08, 0.09, 0.06, STONE_LIGHT, { seg: 10 })
  k.cyl(0, 0.085, 0.12, 0.065, 0.065, 0.008, '#5aa5c4', { seg: 12, shine: 0.9 })
  for (const s of [-1, 1]) {
    k.box(s * 0.33, 0.05, 0.03, 0.14, 0.012, 0.045, '#8a6b4d')
    k.cypress(s * 0.42, 0.02, -0.62, 1)
    k.cypress(s * 0.42, 0.02, -0.92, 1.15)
    k.tree(s * 0.92, 0.02, -0.82, 1.7, '#537a42')
    k.tree(s * 0.75, 0.02, 0.98, 1.1, '#6b8c47')
  }
}

export function castle(k: Kit) {
  const WALL = '#cfc3a8'
  const ROOF = '#a66a57'
  const g = 0.13 // level of the courtyard
  // meadow, moat, island
  k.ring([[1.74, 1.74, -0.12], [1.66, 1.66, 0.07], [1.5, 1.5, 0.07], [1.47, 1.47, 0.02]], 48, 2, () => ({ c: '#7f9c60' }))
  k.cyl(0, 0.02, 0, 1.49, 1.49, 0.022, '#4f8fa8', { seg: 48, shine: 0.6 })
  k.turned(0, -0.02, 0, [[1.3, 0], [1.24, 0.07], [1.19, 0.15], [0, 0.15]], '#8a8f6c', { seg: 22 })
  const h = 0.8
  const wallTop = 0.42
  // curtain walls with a walk and battlements
  sides(k, 0, 0, (i) => {
    k.box(0, g - 0.06, h, h * 2, wallTop + 0.06, 0.11, WALL)
    k.box(0, g + wallTop, h, h * 2, 0.025, 0.15, STONE_DARK)
    k.crenels([-h, h + 0.05], [h, h + 0.05], g + wallTop + 0.025, 0.055, WALL)
    for (let j = -2; j <= 2; j++) if (i || Math.abs(j) > 1) k.box(j * 0.27, g + 0.2, h + 0.056, 0.018, 0.1, 0.006, DARK)
  })
  // round corner towers of different height
  ;([[-h, -h, 0.92], [h, -h, 0.78], [-h, h, 0.72], [h, h, 0.86]] as const).forEach(([x, z, th]) => {
    k.cyl(x, g - 0.08, z, 0.165, 0.2, th + 0.08, WALL, { seg: 18 })
    k.turned(x, g + th - 0.05, z, [[0.165, 0], [0.205, 0.05], [0.205, 0.13], [0.17, 0.13]], STONE_DARK, { seg: 18 })
    k.cyl(x, g + th + 0.08, z, 0, 0.225, 0.42, ROOF, { seg: 18 })
    k.ball(x, g + th + 0.5, z, 0.015, GOLD, { shine: 0.9, seg: 6 })
    for (let i = 0; i < 6; i++) k.at(x, 0, z, (i / 6) * Math.PI * 2, () => {
      k.window(0, g + th - 0.24, 0.166, 0.03, 0.09)
      k.box(0, g + 0.25, 0.18, 0.014, 0.08, 0.012, DARK)
    })
  })
  // gate house: two half-round towers, portcullis, wooden bridge over the moat
  k.at(0, 0, h, 0, () => {
    k.box(0, g - 0.06, 0.02, 0.3, 0.72, 0.24, WALL)
    for (const s of [-1, 1]) {
      k.cyl(s * 0.2, g - 0.08, 0.08, 0.115, 0.13, 0.78, WALL, { seg: 14 })
      k.cyl(s * 0.2, g + 0.7, 0.08, 0.14, 0.12, 0.05, STONE_DARK, { seg: 14 })
      k.cyl(s * 0.2, g + 0.75, 0.08, 0, 0.155, 0.32, ROOF, { seg: 14 })
      k.at(s * 0.2, 0, 0.08, 0, () => k.window(0, g + 0.45, 0.118, 0.035, 0.11))
    }
    k.gable(0, g + 0.66, 0.02, 0.26, 0.16, 0.28, ROOF, { ry: Math.PI / 2 })
    k.arch(0, g - 0.02, 0.14, 0.2, 0.33, STONE_LIGHT, { depth: 0.015 })
    k.arch(0, g - 0.02, 0.152, 0.16, 0.29, '#2c241e', { depth: 0.008, glow: LAMP, power: 0.5 })
    for (let i = 0; i < 5; i++) k.box(-0.06 + i * 0.03, g + 0.1, 0.165, 0.007, 0.15, 0.006, '#4a4038')
    for (const y of [0.13, 0.19]) k.box(0, g + y, 0.166, 0.15, 0.007, 0.006, '#4a4038')
    k.box(0, g + 0.46, 0.145, 0.09, 0.11, 0.012, '#b8443b')
    k.box(0, 0.075, 0.46, 0.2, 0.025, 0.66, '#7d5d42')
    for (let i = 0; i < 9; i++) k.box(0, 0.1, 0.17 + i * 0.075, 0.2, 0.004, 0.01, '#5f4530')
    for (const s of [-1, 1]) {
      k.bar([s * 0.095, 0.16, 0.16], [s * 0.095, 0.16, 0.78], 0.012, '#5f4530')
      for (const z of [0.2, 0.4, 0.6, 0.78]) k.box(s * 0.095, -0.02, z, 0.02, 0.18, 0.02, '#5f4530')
      k.bar([s * 0.085, g + 0.36, 0.15], [s * 0.085, 0.1, 0.46], 0.008, DARK)
      k.lamp(s * 0.17, 0.07, 0.82)
    }
  })
  // the keep
  const kx = -0.34
  const kz = -0.36
  k.box(kx, g, kz, 0.44, 1.32, 0.44, STONE_LIGHT)
  corners(0.22, (x, z) => k.box(kx + x, g, kz + z, 0.06, 1.28, 0.06, WALL))
  k.box(kx, g + 1.3, kz, 0.54, 0.09, 0.54, STONE_DARK)
  for (const [a, b] of [[[-0.25, -0.25], [0.25, -0.25]], [[-0.25, 0.25], [0.25, 0.25]], [[-0.25, -0.25], [-0.25, 0.25]], [[0.25, -0.25], [0.25, 0.25]]] as [number, number][][]) k.crenels([kx + a[0], kz + a[1]], [kx + b[0], kz + b[1]], g + 1.39, 0.06, WALL)
  sides(k, kx, kz, (i) => {
    for (const y of [0.42, 0.74, 1.04]) k.window(i % 2 ? 0.05 : -0.05, g + y, 0.22, 0.055, 0.15, { frame: WALL, lit: (i + Math.round(y * 9)) % 3 !== 0 })
  })
  k.cyl(kx + 0.14, g + 1.36, kz - 0.14, 0.1, 0.11, 0.34, WALL, { seg: 12 })
  k.cyl(kx + 0.14, g + 1.7, kz - 0.14, 0, 0.14, 0.32, ROOF, { seg: 12 })
  k.flag(kx - 0.12, g + 1.39, kz + 0.12, 0.6, '#c94f45', 1.1)
  // the great hall and a chapel along the walls, a well and trees in the yard
  k.box(0.42, g, -0.22, 0.42, 0.56, 0.86, WALL)
  k.gable(0.42, g + 0.56, -0.22, 0.5, 0.34, 0.92, ROOF)
  k.gable(0.42, g + 0.562, -0.22, 0.42, 0.29, 0.93, WALL)
  k.at(0.21, 0, -0.22, -Math.PI / 2, () => {
    for (const x of [-0.3, -0.1, 0.1, 0.3]) k.window(x, g + 0.28, 0, 0.08, 0.2, { pointed: true, frame: STONE_LIGHT })
    k.arch(0.2, g, 0, 0.1, 0.18, DOOR)
  })
  k.at(0.42, 0, 0.246, 0, () => k.window(0, g + 0.3, 0, 0.13, 0.28, { pointed: true, frame: STONE_LIGHT }))
  k.box(0.42, g + 0.72, -0.45, 0.08, 0.26, 0.08, STONE_DARK)
  k.box(-0.5, g, 0.33, 0.26, 0.26, 0.4, STONE_LIGHT)
  k.gable(-0.5, g + 0.26, 0.33, 0.32, 0.2, 0.44, SLATE)
  k.at(-0.37, 0, 0.33, Math.PI / 2, () => [-0.1, 0.1].forEach((x) => k.window(x, g + 0.07, 0, 0.06, 0.15, { pointed: true })))
  k.cyl(-0.02, g, 0.2, 0.05, 0.055, 0.06, STONE_DARK, { seg: 10 })
  for (const s of [-1, 1]) k.box(-0.02 + s * 0.05, g, 0.2, 0.01, 0.17, 0.01, '#5f4530')
  k.pyramid(-0.02, g + 0.17, 0.2, 0.15, 0.07, 0.11, ROOF)
  k.tree(0.12, g, 0.48, 0.9)
  k.tree(-0.14, g, -0.1, 0.7, '#74904b')
  for (const [a, s] of [[0.5, 1], [1.1, 0.8], [2.2, 1.1], [2.9, 0.9], [3.9, 1], [4.6, 1.1], [5.5, 0.9]]) k.tree(Math.sin(a) * 1.58, 0.06, Math.cos(a) * 1.58, s, a > 3 ? '#537a42' : '#6b8c47')
}
