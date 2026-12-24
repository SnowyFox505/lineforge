/**
 * Making way for the followed train (pure, no three.js): a house, a tree or a landmark that hides the train sinks into the ground as
 * a whole and comes back when the train has passed; the roof of a station opens like louvres above the train.
 */

/** Something that can stand in the way: its ground plan (a turned rectangle) and how high it reaches (world units) */
export interface Thing {
  x: number
  z: number
  /** direction of the long side */
  ax: number
  az: number
  /** half length along (ax, az), half width across */
  hl: number
  hw: number
  /** height of its foot and its top */
  base: number
  top: number
}

type V3 = { x: number; y: number; z: number }
/** The camera and both ends of the train */
export interface Sight {
  eye: V3
  head: V3
  tail: V3
}

/** What the followed train needs right now: null = nothing has to make way. Written by FollowCam every frame. */
export const giveWay: { sight: Sight | null; /** the same a moment later: what will be in the way starts to sink before it hides the train */ soon: Sight | null; /** something has finished moving: the shadows are out of date */ moved: boolean } = { sight: null, soon: null, moved: false }

/** Room to spare round the line of sight, and round the camera itself */
const MARGIN = 0.06
const EYE_ROOM = 0.7
/** What has sunk stays down until it is this much further out of the way: no jumping up and down */
export const SLACK = 0.35
/** Seconds to sink or to come back, and how far ahead FollowCam looks (`soon`) */
const TIME = 0.55
export const LEAD = 0.6

const U = [0, 0, 0]
const V = [0, 0, 0]

/** Does `t` stand between the camera and the train (or so close to the camera that it fills the picture)? */
export function inWay(t: Thing, s: Sight, slack = 0): boolean {
  // camera and train in the frame of the thing
  const put = (i: number, p: V3) => {
    const dx = p.x - t.x
    const dz = p.z - t.z
    U[i] = dx * t.ax + dz * t.az
    V[i] = -dx * t.az + dz * t.ax
  }
  put(0, s.eye)
  put(1, s.head)
  put(2, s.tail)
  const m = MARGIN + slack
  if (t.top > s.eye.y - 0.5 && Math.hypot(Math.max(0, Math.abs(U[0]) - t.hl), Math.max(0, Math.abs(V[0]) - t.hw)) < EYE_ROOM + slack) return true
  // separating axes: the sides of the rectangle, then those of the triangle camera - head - tail
  if (Math.min(U[0], U[1], U[2]) > t.hl + m || Math.max(U[0], U[1], U[2]) < -t.hl - m) return false
  if (Math.min(V[0], V[1], V[2]) > t.hw + m || Math.max(V[0], V[1], V[2]) < -t.hw - m) return false
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3
    let nx = V[j] - V[i]
    let nz = U[i] - U[j]
    const l = Math.hypot(nx, nz)
    if (l < 1e-6) continue
    nx /= l
    nz /= l
    const d0 = U[i] * nx + V[i] * nz
    const k = (i + 2) % 3
    const d1 = U[k] * nx + V[k] * nz
    const reach = t.hl * Math.abs(nx) + t.hw * Math.abs(nz) + m
    if (Math.min(d0, d1) > reach || Math.max(d0, d1) < -reach) return false
  }
  // seen from high up the line of sight passes over it: compare at its far side, where the line is lowest
  const mx = (U[1] + U[2]) / 2 - U[0]
  const mz = (V[1] + V[2]) / 2 - V[0]
  const far = Math.hypot(mx, mz)
  if (far < 1e-6) return true
  const along = (-U[0] * mx - V[0] * mz + t.hl * Math.abs(mx) + t.hw * Math.abs(mz)) / (far * far)
  const y = s.eye.y + ((s.head.y + s.tail.y) / 2 - s.eye.y) * Math.min(1, Math.max(0, along))
  return t.top > y - slack * 0.5
}

/** Keeps for a list of things how far each of them has sunk (0 = stands, 1 = gone). */
export class Dips {
  things: Thing[]
  /** progress in time and the eased value */
  private t: Float32Array
  readonly value: Float32Array
  /** the things that moved in the last step */
  readonly changed: number[] = []
  private busy = false

  constructor(things: Thing[]) {
    this.things = things
    this.t = new Float32Array(things.length)
    this.value = new Float32Array(things.length)
  }

  step(dt: number, sight: Sight | null, soon: Sight | null = null): void {
    this.changed.length = 0
    if (!sight && !this.busy) return
    this.busy = false
    for (let i = 0; i < this.things.length; i++) {
      const was = this.t[i]
      const slack = was > 0 ? SLACK : 0
      const goal = (sight && inWay(this.things[i], sight, slack)) || (soon && inWay(this.things[i], soon, slack)) ? 1 : 0
      if (was > 0 || goal) this.busy = true
      if (was === goal) continue
      const now = goal > was ? Math.min(1, was + dt / TIME) : Math.max(0, was - dt / TIME)
      this.t[i] = now
      this.value[i] = now * now * (3 - 2 * now)
      this.changed.push(i)
      if (now === goal) giveWay.moved = true
    }
  }
}
