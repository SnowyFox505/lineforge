import bed from './sounds/bed.m4a'
import enter from './sounds/enter.m4a'
import finale from './sounds/finale.m4a'
import forge from './sounds/forge.m4a'
import hit1 from './sounds/hit1.m4a'
import hit2 from './sounds/hit2.m4a'
import hit3 from './sounds/hit3.m4a'
import opening from './sounds/open.m4a'
import shut from './sounds/shut.m4a'
import { TOP_SPEED } from './motion'

/**
 * The sound of the update film (the files come from scripts/make-update-sounds.py). The picture gives the cues, so the two stay
 * together however long a step takes. Without sound (blocked, not loaded in time, old browser) the film runs silently.
 */
const FILES = { bed, enter, finale, forge, hit1, hit2, hit3, shut }
export type Cue = keyof typeof FILES

const LEVEL: Record<Cue, number> = { enter: 0.8, bed: 0.42, forge: 0.5, hit1: 0.9, hit2: 0.9, hit3: 0.9, finale: 1, shut: 0.85 }
/** the loops carry this much of their neighbouring rounds at both ends */
const MARGIN = 0.25
/** when the music starts, so that its beats meet the stations (2.33, 3.33 and 4.33 s) */
const MUSIC_AT = 0.33

const load = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`sound ${res.status}`)
  return res.arrayBuffer()
}

let files: Promise<[Cue, ArrayBuffer][]> | null = null
/** Fetches the files; the button asks for them early. */
export function loadSounds() {
  files ??= Promise.all((Object.keys(FILES) as Cue[]).map(async (k): Promise<[Cue, ArrayBuffer]> => [k, await load(FILES[k])]))
  files.catch(() => (files = null))
  return files
}

function makeContext(): AudioContext | null {
  try {
    // iPhone (iOS 16.4+): count as real playback, so the film is heard in silent mode too; music from other apps stops for it
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
    return new AudioContext()
  } catch {
    return null
  }
}

let ctx: AudioContext | null = null
/** Has to be called inside the tap itself: browsers only let a page make sound after one. */
export function wakeSound() {
  ctx ??= makeContext()
  void ctx?.resume().catch(() => undefined)
}

/** The limiter only guards the peaks; browsers make up about 3 dB behind it, which the level allows for. */
function output(c: AudioContext, level: number) {
  const out = c.createGain()
  out.gain.value = level
  const limiter = c.createDynamicsCompressor()
  limiter.threshold.value = -6
  limiter.knee.value = 4
  limiter.ratio.value = 12
  limiter.attack.value = 0.003
  limiter.release.value = 0.25
  out.connect(limiter).connect(c.destination)
  return out
}

export class FilmSound {
  private c: AudioContext
  private buffers: Map<Cue, AudioBuffer>
  private out: GainNode
  private duck: GainNode
  private music: GainNode
  private fire: GainNode
  private playing = false
  private level = { music: 0, fire: 0 }

  constructor(c: AudioContext, buffers: Map<Cue, AudioBuffer>) {
    this.c = c
    this.buffers = buffers
    this.out = output(c, 0.62)
    this.duck = c.createGain()
    this.duck.connect(this.out)
    this.music = c.createGain()
    this.fire = c.createGain()
    for (const g of [this.music, this.fire]) {
      g.gain.value = 0
      g.connect(this.duck)
    }
  }

  cue(name: Cue) {
    const src = this.c.createBufferSource()
    src.buffer = this.buffers.get(name) ?? null
    const g = this.c.createGain()
    g.gain.value = LEVEL[name]
    src.connect(g).connect(this.out)
    src.start()
    const now = this.c.currentTime
    if (name.startsWith('hit')) {
      // the hammer gets the room to itself for a moment
      this.duck.gain.cancelScheduledValues(now)
      this.duck.gain.setTargetAtTime(0.4, now, 0.008)
      this.duck.gain.setTargetAtTime(1, now + 0.08, 0.35)
    }
    if (name === 'finale') this.duck.gain.cancelScheduledValues(now).setTargetAtTime(0, now, 0.07)
  }

  private loop(name: Cue, to: GainNode, offset: number) {
    const src = this.c.createBufferSource()
    const b = this.buffers.get(name)
    if (!b) return
    src.buffer = b
    src.loop = true
    src.loopStart = MARGIN
    // the length of the round itself, not of the file: packing adds a little silence at its end
    src.loopEnd = MARGIN + (name === 'bed' ? 8 : 4)
    src.connect(to)
    src.start(0, MARGIN + offset)
  }

  /** every picture: `t` = seconds of film, `speed` of the head, `way` it has done (0..1) */
  follow(t: number, speed: number, way: number) {
    if (!this.playing) {
      if (t < MUSIC_AT) return
      this.playing = true
      this.loop('bed', this.music, t - MUSIC_AT)
      this.loop('forge', this.fire, 0)
    }
    this.set('music', this.music, LEVEL.bed * Math.min(1, t / 1.8) * (0.55 + 0.45 * way))
    this.set('fire', this.fire, LEVEL.forge * (t < 0.6 ? 0 : 0.25 + (0.75 * speed) / TOP_SPEED))
  }

  private set(k: 'music' | 'fire', g: GainNode, v: number) {
    if (Math.abs(v - this.level[k]) < 0.01) return
    this.level[k] = v
    g.gain.setTargetAtTime(v, this.c.currentTime, 0.06)
  }

  /** out within a fifth of a second: the page is about to go */
  fade() {
    this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.05)
  }
}

/** The sound of the film, or null when it cannot be had. */
export async function filmSound(): Promise<FilmSound | null> {
  const c = ctx
  if (!c) return null
  try {
    // decoding takes the data away, so it gets a copy
    const all = await Promise.all((await loadSounds()).map(async ([k, b]): Promise<[Cue, AudioBuffer]> => [k, await c.decodeAudioData(b.slice(0))]))
    return new FilmSound(c, new Map(all))
  } catch {
    return null
  }
}

/** The doors open after the reload. Some browsers want a new tap before a new page may make sound: then it stays silent. */
export async function openingSound(): Promise<(() => void) | null> {
  const c = makeContext()
  if (!c) return null
  try {
    const wait = new Promise((r) => setTimeout(r, 150))
    const [data] = await Promise.all([load(opening), Promise.race([c.resume(), wait])])
    const buffer = await c.decodeAudioData(data)
    if (c.state === 'running')
      return () => {
        const src = c.createBufferSource()
        src.buffer = buffer
        src.connect(output(c, 0.42))
        src.onended = () => void c.close()
        src.start()
      }
  } catch {
    // no sound, no harm
  }
  void c.close().catch(() => undefined)
  return null
}
