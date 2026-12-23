import { Kit, LAMP } from './poiKit'

/** Attractions: the parts of the Ferris wheel, the television tower and the glass dome. */

const STEEL = '#c9ced6'
const WHITE = '#eef0f3'
const CONCRETE = '#cfd1d3'

export const WHEEL = { hub: 1.42, r: 1.18, cabins: 18 }

/** Everything of the Ferris wheel that stands still */
export function wheelFrame(k: Kit, accent: string) {
  const { hub } = WHEEL
  k.box(0, -0.12, 0, 2.1, 0.15, 1.0, '#b9b6ad')
  k.box(0, 0.03, 0, 0.8, 0.06, 0.5, CONCRETE)
  for (const z of [-1, 1]) {
    for (const x of [-1, 1]) {
      k.bar([x * 0.62, 0.03, z * 0.36], [x * 0.03, hub, z * 0.15], 0.06, WHITE, { shine: 0.3 })
      k.cyl(x * 0.62, 0.03, z * 0.36, 0.06, 0.07, 0.05, '#8d949e')
    }
    k.bar([-0.36, hub * 0.42, z * 0.272], [0.36, hub * 0.42, z * 0.272], 0.03, WHITE, { shine: 0.3 })
    k.disc(0, hub, z * 0.18, 0.1, accent, { glow: accent, power: 1.4 })
  }
  k.cyl(0, hub - 0.2, 0, 0.055, 0.055, 0.4, '#7b828d', { rx: Math.PI / 2, shine: 0.6 })
  // boarding deck with rails and lamps, and the ticket booth
  k.box(0, 0.09, 0.0, 0.5, 0.02, 0.3, '#8a6b4d')
  for (const x of [-0.25, 0.25]) k.bar([x, 0.18, -0.15], [x, 0.18, 0.15], 0.012, STEEL)
  k.box(0.82, 0.03, 0.3, 0.26, 0.2, 0.2, accent)
  k.at(0.82, 0, 0.4, 0, () => k.window(0, 0.09, 0, 0.15, 0.08, { square: true }))
  k.pyramid(0.82, 0.23, 0.3, 0.34, 0.11, 0.28, WHITE)
  for (const x of [-0.95, -0.45, 0.45, 0.98]) k.lamp(x, 0.03, 0.44)
}

/** The turning part, around its axle at the origin */
export function wheelRim(k: Kit, accent: string) {
  const { r, cabins } = WHEEL
  for (const z of [-0.1, 0.1]) {
    k.hoop(0, 0, z, r, 0.017, WHITE, { seg: 72, shine: 0.3, glow: accent, power: 1.1 })
    k.hoop(0, 0, z, r * 0.9, 0.009, WHITE, { seg: 72, shine: 0.3 })
    for (let i = 0; i < cabins; i++) {
      const a = (i / cabins) * Math.PI * 2
      const b = ((i + 0.5) / cabins) * Math.PI * 2
      k.bar([0, 0, z * 1.4], [Math.cos(a) * r, Math.sin(a) * r, z], 0.007, STEEL, { shine: 0.6, glow: '#ffffff', power: 0.25 })
      // the zigzag between the two rings
      k.bar([Math.cos(a) * r, Math.sin(a) * r, z], [Math.cos(b) * r * 0.9, Math.sin(b) * r * 0.9, z], 0.006, STEEL)
      const n = ((i + 1) / cabins) * Math.PI * 2
      k.bar([Math.cos(b) * r * 0.9, Math.sin(b) * r * 0.9, z], [Math.cos(n) * r, Math.sin(n) * r, z], 0.006, STEEL)
      k.ball(Math.cos(b) * r, Math.sin(b) * r, z * 1.2, 0.016, '#fff', { glow: '#ffe7b0', power: 2.6, seg: 6 })
    }
  }
  for (let i = 0; i < cabins; i++) {
    const a = (i / cabins) * Math.PI * 2
    k.bar([Math.cos(a) * r, Math.sin(a) * r, -0.1], [Math.cos(a) * r, Math.sin(a) * r, 0.1], 0.014, STEEL, { shine: 0.6 })
  }
  k.cyl(0, -0.15, 0, 0.09, 0.09, 0.3, '#9aa1ab', { rx: Math.PI / 2, shine: 0.6 })
}

/** One gondola, hanging from the origin */
export function gondola(k: Kit, color: string) {
  k.box(0, -0.05, 0, 0.012, 0.05, 0.16, STEEL)
  k.box(0, -0.06, 0, 0.14, 0.016, 0.17, color)
  k.box(0, -0.12, 0, 0.125, 0.06, 0.15, '#2b3846', { shine: 0.8, glow: LAMP, power: 1.1 })
  k.box(0, -0.17, 0, 0.14, 0.05, 0.17, color)
}

export function tvTower(k: Kit) {
  // the foot: a flat hall with folded roofs
  k.cyl(0, -0.12, 0, 0.88, 0.88, 0.14, '#b9b6ad', { seg: 32 })
  k.cyl(0, 0.02, 0, 0.5, 0.5, 0.16, '#33404d', { seg: 24, shine: 0.7, glow: LAMP, power: 0.8 })
  k.cyl(0, 0.18, 0, 0.56, 0.56, 0.03, WHITE, { seg: 24 })
  for (let i = 0; i < 6; i++) k.at(0, 0, 0, (i / 6) * Math.PI * 2, () => {
    k.box(0, 0.02, 0.6, 0.3, 0.13, 0.22, '#33404d', { shine: 0.7, glow: LAMP, power: 0.8 })
    k.gable(0, 0.15, 0.58, 0.4, 0.13, 0.34, '#e4e6e9')
  })
  // the shaft gets slimmer in a curve
  k.turned(0, 0.02, 0, [[0.2, 0], [0.155, 0.35], [0.125, 0.9], [0.1, 1.8], [0.085, 2.9], [0.078, 3.45]], '#dcdee0', { seg: 20 })
  for (let i = 0; i < 9; i++) k.box(0, 0.7 + i * 0.3, 0.112 - i * 0.0042, 0.02, 0.05, 0.012, '#2b3846', { glow: LAMP, power: 1 })
  // the ball: steel facets, two bands of windows
  k.ball(0, 3.62, 0, 0.36, '#b8bfc9', { seg: 20, shine: 0.9 })
  k.cyl(0, 3.55, 0, 0.366, 0.366, 0.05, '#25303c', { seg: 40, shine: 0.8, glow: LAMP, power: 1.4 })
  k.cyl(0, 3.66, 0, 0.36, 0.366, 0.045, '#25303c', { seg: 40, shine: 0.8, glow: LAMP, power: 1.4 })
  k.cyl(0, 3.61, 0, 0.38, 0.38, 0.018, '#8f97a3', { seg: 40, shine: 0.6 })
  k.cyl(0, 3.26, 0, 0.13, 0.085, 0.07, '#aab1bb', { shine: 0.5 })
  // above it the platform and the antenna
  k.turned(0, 3.95, 0, [[0.09, 0], [0.09, 0.08], [0.14, 0.1], [0.14, 0.15], [0.07, 0.17], [0.06, 0.4]], '#cfd4da', { seg: 16, shine: 0.3 })
  for (let i = 0; i < 7; i++) k.cyl(0, 4.35 + i * 0.17, 0, 0.034 - i * 0.004, 0.038 - i * 0.004, 0.17, i % 2 ? '#f6f6f6' : '#d63a34', { seg: 10 })
  k.ball(0, 5.55, 0, 0.022, '#ff3a30', { glow: '#ff2a20', power: 4, seg: 8 })
  for (const s of [-1, 1]) k.ball(s * 0.385, 3.62, 0, 0.018, '#ff3a30', { glow: '#ff2a20', power: 3, seg: 8 })
  for (let i = 0; i < 6; i++) k.at(0, 0, 0, (i / 6) * Math.PI * 2 + 0.5, () => k.tree(0, 0.02, 0.76, 0.7))
}

export const DOME = { r: 0.98, base: 0.24, side: 0.3 }

export function domeFrame(k: Kit) {
  const { r, base, side } = DOME
  k.cyl(0, -0.12, 0, 1.5, 1.5, 0.14, '#bdbab0', { seg: 40 })
  k.cyl(0, 0.02, 0, r + 0.04, r + 0.08, base - 0.02, '#e6e1d4', { seg: 48 })
  k.cyl(0, base - 0.02, 0, r + 0.07, r + 0.07, 0.03, '#f6f3ea', { seg: 48 })
  for (let i = 0; i < 32; i++) if (i % 8 !== 0) k.at(0, 0, 0, (i / 32) * Math.PI * 2, () => k.window(0, 0.06, r + 0.056, 0.1, 0.13, { frame: '#f6f3ea' }))
  // the steel net of the dome: meridians and parallels
  for (let i = 0; i < 12; i++) k.hoop(0, base, 0, r + 0.004, i % 3 ? 0.007 : 0.014, WHITE, { arc: Math.PI, ry: (i * Math.PI) / 12, seg: 36, shine: 0.4 })
  for (const h of [0.2, 0.42, 0.63, 0.81, 0.94]) k.hoop(0, base + h * r, 0, r * Math.sqrt(1 - h * h) + 0.004, 0.007, WHITE, { rx: Math.PI / 2, seg: 48, shine: 0.4 })
  // the lantern on top
  k.cyl(0, base + r - 0.02, 0, 0.13, 0.15, 0.1, '#33404d', { shine: 0.8, glow: LAMP, power: 1.6 })
  k.turned(0, base + r + 0.08, 0, [[0.17, 0], [0.13, 0.05], [0.05, 0.1], [0.012, 0.13], [0.008, 0.3]], '#6fa595', { shine: 0.4 })
  // the portal in front
  k.box(0, 0.02, r + 0.12, 0.62, 0.42, 0.32, '#efeade')
  k.gable(0, 0.44, r + 0.12, 0.7, 0.18, 0.38, '#6fa595', { shine: 0.3 })
  k.at(0, 0, r + 0.283, 0, () => {
    k.arch(0, 0.02, 0, 0.2, 0.36, '#2b3846', { glow: LAMP, power: 1.5, shine: 0.6 })
    for (const s of [-1, 1]) {
      k.window(s * 0.2, 0.08, 0, 0.09, 0.24, { frame: '#fff' })
      k.cyl(s * 0.12, 0.02, 0.05, 0.02, 0.024, 0.4, '#fbf8ef', { seg: 12 })
    }
    k.box(0, -0.02, 0.09, 0.5, 0.05, 0.16, '#d5d1c5')
  })
  // low glasshouses on both sides
  for (const s of [-1, 1]) {
    k.box(s * (r + 0.2), 0.02, 0, 0.44, 0.1, side * 2 + 0.04, '#e6e1d4')
    for (const x of [0.02, 0.2, 0.4]) k.hoop(s * (r + x), 0.12, 0, side, 0.009, WHITE, { arc: Math.PI, ry: Math.PI / 2, seg: 20, shine: 0.4 })
    k.bar([s * r, 0.12 + side, 0], [s * (r + 0.41), 0.12 + side, 0], 0.014, WHITE)
  }
  // plants inside: palms and bushes
  k.cyl(0, 0.24, 0, r - 0.05, r - 0.05, 0.025, '#7f9c60', { seg: 32 })
  const palm = (x: number, z: number, h: number) => {
    k.cyl(x, 0.25, z, 0.018, 0.028, h, '#7a5d42', { seg: 6 })
    for (let i = 0; i < 7; i++) k.at(x, 0.25 + h, z, (i / 7) * Math.PI * 2, () => {
      k.box(0, 0.015, 0.085, 0.05, 0.008, 0.18, '#4f8a45', { rx: 0.35 })
      k.box(0, -0.05, 0.2, 0.035, 0.008, 0.1, '#4f8a45', { rx: 0.95 })
    })
  }
  palm(0, 0, 0.6)
  palm(0.42, 0.25, 0.4)
  palm(-0.4, 0.3, 0.46)
  palm(-0.25, -0.45, 0.4)
  palm(0.35, -0.38, 0.5)
  for (let i = 0; i < 14; i++) k.ball(Math.cos(i * 2.4) * (0.3 + (i % 5) * 0.11), 0.27, Math.sin(i * 2.4) * (0.3 + (i % 5) * 0.11), 0.07 + (i % 3) * 0.02, i % 2 ? '#5d9450' : '#79a955', { seg: 7 })
  for (const [x, z] of [[-1.05, 0.95], [1.05, 0.95], [-1.05, -0.9], [1.05, -0.9]]) k.tree(x, 0.02, z, 0.9)
}
