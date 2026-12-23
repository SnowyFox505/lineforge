import { dice, Kit, LAMP, roundAt } from './poiKit'

/** The two stadiums: a football arena with a roof all round, and an athletics ground with one covered stand. */

const WHITE = '#eef0f3'
const CONCRETE = '#c3c7cd'
const DARK = '#262d36'
const LINE = '#f7faf6'

/** Grass in mown stripes with the lines of a football pitch; at night it lies in the floodlight. */
function pitch(k: Kit, w: number, d: number, y: number) {
  const n = 12
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? '#5aa04f' : '#4b9145'
    k.box(-w / 2 + ((i + 0.5) * w) / n, y - 0.02, 0, w / n, 0.02, d, c, { glow: c, power: 0.75 })
  }
  const t = 0.014
  const line = (x: number, z: number, lw: number, ld: number) => k.box(x, y, z, lw, 0.003, ld, LINE, { glow: LINE, power: 0.6 })
  const fw = w * 0.92
  const fd = d * 0.88
  for (const s of [-1, 1]) {
    line(0, (s * fd) / 2, fw, t)
    line((s * fw) / 2, 0, t, fd)
    // penalty and goal area
    for (const [deep, wide] of [[0.15, 0.56], [0.055, 0.28]]) {
      line(s * (fw / 2 - fw * deep), 0, t, fd * wide)
      for (const q of [-1, 1]) line(s * (fw / 2 - (fw * deep) / 2), (q * fd * wide) / 2, fw * deep, t)
    }
    // the goal: two posts, a bar and the net behind
    const gx = s * (fw / 2 + 0.005)
    for (const q of [-1, 1]) k.box(gx, y, q * 0.055, 0.01, 0.045, 0.01, '#fff', { glow: '#fff', power: 0.6 })
    k.box(gx, y + 0.04, 0, 0.01, 0.01, 0.12, '#fff', { glow: '#fff', power: 0.6 })
    k.box(gx + s * 0.035, y, 0, 0.004, 0.035, 0.11, '#dfe5e8')
  }
  line(0, 0, t, fd)
  k.ring([[0.128, 0.128, y + 0.003], [0.114, 0.114, y + 0.003]], 32, 2, () => ({ c: LINE, glow: LINE, power: 0.6 }))
}

/** Rows of seats as steps from the inner to the outer edge */
function steps(from: [number, number, number], to: [number, number, number], rows: number): [number, number, number][] {
  const p: [number, number, number][] = []
  for (let i = 0; i <= rows; i++) {
    const at = (j: number) => from[j] + ((to[j] - from[j]) * i) / rows
    if (i) p.push([at(0), at(1), p[p.length - 1][2]])
    p.push([at(0), at(1), at(2)])
  }
  return p
}

const SHIRTS = ['#f2f2f2', '#2c3440', '#e7c14b', '#4d86c4', '#d8a07c', '#8c95a1']

export function footballStadium(k: Kit, club: string) {
  // a little flatter than it is drawn below: the pitch shows from the side
  k.at(0, 0, 0, 0, () => arena(k, club), 1, 0.84)
}

function arena(k: Kit, club: string) {
  const E = 3
  const SEG = 144
  const r = dice(77)
  k.ring([[2.08, 1.76, -0.12], [2.08, 1.76, 0.02], [1.8, 1.45, 0.021]], 72, E, () => ({ c: '#b9b6ad' }))
  k.ring([[1.14, 0.8, 0.03], [0, 0, 0.03]], 48, E, () => ({ c: '#3f7d3d', glow: '#3f7d3d', power: 0.55 }))
  pitch(k, 1.72, 1.08, 0.05)

  // two tiers of seats: gangways between the blocks, spectators sprinkled over them
  const aisle = (s: number) => s % 12 === 0
  const seat = (row: number, s: number) => {
    if (row % 2 === 0) return { c: '#8d939c', glow: '#8d939c', power: 0.12 }
    if (aisle(s)) return { c: '#d5d8dc', glow: '#d5d8dc', power: 0.2 }
    const q = r()
    const c = q < 0.62 ? club : q < 0.72 ? '#ffffff' : SHIRTS[Math.floor(r() * SHIRTS.length)]
    return { c, glow: c, power: 0.28 }
  }
  k.ring([[1.14, 0.8, 0.02], [1.14, 0.8, 0.1]], SEG, E, (_, s) => (s % 24 < 12 ? { c: club, glow: club, power: 0.9 } : { c: '#f3f5f8', glow: '#f3f5f8', power: 0.7 }))
  k.ring(steps([1.14, 0.8, 0.1], [1.42, 1.08, 0.33], 7), SEG, E, seat)
  // the boxes between the tiers: a band of lit glass
  k.ring([[1.42, 1.08, 0.33], [1.42, 1.08, 0.36], [1.42, 1.08, 0.44], [1.4, 1.06, 0.47]], SEG, E, (row, s) => (row === 1 && s % 6 ? { c: '#3a4756', shine: 0.8, glow: LAMP, power: 0.9 } : { c: WHITE }))
  k.ring(steps([1.4, 1.06, 0.47], [1.78, 1.44, 0.92], 10), SEG, E, seat)
  k.ring([[1.78, 1.44, 0.92], [1.78, 1.44, 1.02], [1.86, 1.52, 1.02]], 72, E, () => ({ c: CONCRETE }))

  // outside: open ground floor with entrances, above it a skin of cushions that glows in the club colour at night
  k.ring([[1.84, 1.5, 0.02], [1.84, 1.5, 0.2]], 72, E, (_, s) => (s % 6 === 0 ? { c: CONCRETE } : { c: DARK, shine: 0.7, glow: LAMP, power: s % 3 ? 0.9 : 0.4 }))
  const skin: [number, number, number][] = [[1.84, 1.5, 0.2], [1.92, 1.58, 0.24], [1.965, 1.625, 0.42], [1.98, 1.64, 0.6], [1.965, 1.625, 0.78], [1.93, 1.59, 0.96], [1.88, 1.54, 1.04]]
  k.ring(skin, SEG / 2, E, (row, s) => {
    if (row === 0) return { c: CONCRETE, glow: LAMP, power: 0.5 }
    const red = (s + row * 2) % 9 < 2
    return { c: red ? club : (s + row) % 2 ? '#f1f3f6' : '#dce1e8', shine: 0.35, glow: club, power: red ? 1.3 : 0.75 }
  })
  for (let s = 0; s < 36; s++) {
    const a = (s / 36) * Math.PI * 2 + 0.03
    const [x, z] = roundAt(1.86, 1.52, a, E)
    k.box(x, 0.02, z, 0.035, 0.2, 0.035, '#e9ebee')
  }

  // the roof: white membrane, a rim of glass at the inner edge, girders on top, floodlights underneath
  k.ring([[1.9, 1.56, 1.03], [1.64, 1.3, 1.15], [1.45, 1.11, 1.17]], 72, E, (_, s) => ({ c: s % 2 ? '#f6f7f9' : '#e6eaef', shine: 0.2, glow: '#ffffff', power: 0.12 }))
  k.ring([[1.45, 1.11, 1.17], [1.36, 1.02, 1.165]], 72, E, () => ({ c: '#a9c6d8', shine: 0.8, glow: '#cfe6ff', power: 0.35 }))
  k.ring([[1.36, 1.02, 1.165], [1.36, 1.02, 1.125], [1.45, 1.11, 1.12], [1.88, 1.54, 0.99]], 72, E, (row, s) => (row === 0 ? { c: '#8f97a3', shine: 0.5 } : row === 1 && s % 2 ? { c: '#ffffff', glow: '#fff4dc', power: 2.6 } : { c: '#aab1bb' }))
  for (let s = 0; s < 36; s++) {
    const a = (s / 36) * Math.PI * 2 + 0.05
    const [ax, az] = roundAt(1.88, 1.54, a, E)
    const [bx, bz] = roundAt(1.64, 1.3, a, E)
    const [cx, cz] = roundAt(1.37, 1.03, a, E)
    k.bar([ax, 1.05, az], [bx, 1.2, bz], 0.018, '#c5cbd4', { shine: 0.5 })
    k.bar([bx, 1.2, bz], [cx, 1.18, cz], 0.018, '#c5cbd4', { shine: 0.5 })
  }
  // two video walls and the flags of the forecourt
  for (const s of [-1, 1]) {
    k.box(s * 1.34, 0.86, 0, 0.03, 0.22, 0.5, '#1a2028')
    k.box(s * 1.32, 0.88, 0, 0.012, 0.18, 0.46, '#28425e', { shine: 0.6, glow: '#7fc4ff', power: 1.6 })
  }
  for (let i = 0; i < 8; i++) k.flag(-1.05 + i * 0.3, 0.02, 1.68, 0.42, i % 2 ? '#ffffff' : club, 0.7)
}

export function athleticsStadium(k: Kit, club: string) {
  const E = 2.5
  const r = dice(31)
  // grass bank with three rows of steps, open to the sky
  k.ring([[2.0, 1.62, -0.12], [2.0, 1.62, 0.0], [1.82, 1.36, 0.17], [1.74, 1.28, 0.17]], 80, E, () => ({ c: '#7a9a5b' }))
  k.ring(steps([1.56, 1.08, 0.04], [1.74, 1.28, 0.17], 4), 120, E, (row, s) => (row % 2 === 0 ? { c: '#9a9c98' } : s % 10 === 0 ? { c: '#d9d9d3' } : r() < 0.2 ? { c: SHIRTS[Math.floor(r() * SHIRTS.length)] } : { c: '#c2c2bb' }))
  // the red track with its lanes and the field inside
  k.ring([[1.56, 1.08, 0.03], [1.12, 0.66, 0.03]], 80, E, () => ({ c: '#b4573f', glow: '#b4573f', power: 0.45 }))
  for (let i = 1; i < 7; i++) {
    const w = 1.12 + i * 0.063
    const d = 0.66 + i * 0.06
    k.ring([[w, d, 0.034], [w + 0.008, d + 0.008, 0.034]], 80, E, () => ({ c: '#f0dfd6', glow: '#f0dfd6', power: 0.35 }))
  }
  k.ring([[1.12, 0.66, 0.034], [0, 0, 0.034]], 60, E, () => ({ c: '#6a9f55', glow: '#6a9f55', power: 0.5 }))
  pitch(k, 1.42, 0.82, 0.054)
  // long jump pit, high jump mat, throwing cage
  k.box(-0.93, 0.03, 0.1, 0.09, 0.014, 0.26, '#dcc893')
  k.box(0.93, 0.03, -0.12, 0.13, 0.05, 0.2, '#3d79c2')
  k.cyl(0.93, 0.034, 0.22, 0.05, 0.05, 0.008, '#c9c9c4')

  // the main stand: seats, a glass back wall and a roof on slanted posts
  k.at(0, 0, -1.02, 0, () => {
    const rows = 9
    for (let i = 0; i < rows; i++) {
      const z = -i * 0.055
      const y = 0.07 + i * 0.045
      k.box(0, 0, z - 0.028, 2.3, y, 0.056, '#a4a8ae')
      const n = 58
      for (let s = 0; s < n; s++) {
        if (s % 10 === 9) continue
        const q = r()
        const c = q < 0.7 ? club : q < 0.8 ? '#ffffff' : SHIRTS[Math.floor(r() * SHIRTS.length)]
        k.box(-1.13 + (s * 2.26) / (n - 1), y, z - 0.034, 0.03, 0.022, 0.026, c, { glow: c, power: 0.25 })
      }
    }
    k.box(0, 0, -0.56, 2.36, 0.62, 0.07, WHITE)
    for (let i = 0; i < 14; i++) k.at(-1.04 + i * 0.16, 0, -0.597, Math.PI, () => {
      k.window(0, 0.34, 0, 0.12, 0.17, { square: true })
      k.window(0, 0.06, 0, 0.12, 0.17, { square: true, lit: i % 3 !== 1 })
    })
    for (const s of [-1, 1]) k.box(s * 1.17, 0, -0.27, 0.03, 0.42, 0.6, WHITE)
    for (let i = 0; i < 9; i++) {
      const x = -1.12 + i * 0.28
      k.bar([x, 0.55, -0.56], [x, 0.9, -0.5], 0.024, '#7f8894', { shine: 0.5 })
      k.bar([x, 0.9, -0.5], [x, 0.83, 0.1], 0.02, '#7f8894', { shine: 0.5 })
      k.bar([x, 0.62, -0.56], [x, 0.84, -0.1], 0.014, '#7f8894', { shine: 0.5 })
    }
    k.prism([[-0.62, 0.86], [0.12, 0.78], [0.12, 0.8], [-0.62, 0.885]], 0, 0, 0, 2.44, '#f4f6f8', { ry: -Math.PI / 2, shine: 0.25 })
    for (let i = 0; i < 12; i++) k.box(-1.05 + i * 0.19, 0.768, 0.07, 0.09, 0.012, 0.03, '#fff', { glow: '#fff4dc', power: 2.4 })
  })
  // score board and four floodlight masts
  for (const s of [-1, 1]) k.box(1.72, 0.1, s * 0.16, 0.025, 0.24, 0.025, '#6b737e')
  k.box(1.72, 0.32, 0, 0.05, 0.26, 0.52, '#1d242c')
  k.box(1.69, 0.345, 0, 0.012, 0.21, 0.47, '#2b3b2f', { glow: '#ffd76a', power: 1.2 })
  for (const [x, z] of [[-1.5, 1.2], [1.5, 1.2], [-1.5, -1.2], [1.5, -1.2]]) {
    k.cyl(x, 0, z, 0.018, 0.032, 1.5, '#aab1ba', { shine: 0.5, seg: 8 })
    k.at(x, 1.5, z, Math.atan2(-x, -z), () => {
      k.box(0, 0, 0, 0.3, 0.17, 0.025, '#8a929d', { rx: 0.35 })
      for (let i = 0; i < 8; i++) k.box(-0.105 + (i % 4) * 0.07, 0.03 + Math.floor(i / 4) * 0.075, 0.02, 0.05, 0.05, 0.02, '#fffbe9', { glow: '#fff3d0', power: 3, rx: 0.35 })
    })
  }
}
