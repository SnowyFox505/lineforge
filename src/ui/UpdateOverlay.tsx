import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { flushUploads } from '../cloud/sync'
import { APP_VERSION } from '../version'
import { REDUCED_MOTION } from './netCanvas'
import { shutDoors } from './update/doors'
import { ENTER_TIME, holeAt } from './update/motion'
import { filmSound } from './update/sound'
import type { FilmSound } from './update/sound'
import type { UpdateFilm } from './update/scene'
import { clearAppCaches, fetchLatestVersion, loadFilm } from './updates'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const STEPS = ['sucht die neue Version', 'leert den Speicher', 'sichert die Städte', 'startet neu']

/**
 * The update: the camera dives through the pressed button into the 3D world, a line is forged from step to step while the offline
 * copy is cleared and the last cities go to the cloud, then a train takes us along. Its doors shut, the app reloads behind them and
 * opens them again (`update/doors.ts`).
 */
export default function UpdateOverlay({ button }: { button: HTMLElement }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const rimRef = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)

  useEffect(() => {
    const root = rootRef.current
    const rim = rimRef.current
    const app = document.getElementById('root')?.firstElementChild as HTMLElement | null
    if (!root || !rim || !app) return
    let alive = true
    let raf = 0
    let film: UpdateFilm | null = null
    let sound: FilmSound | null = null
    let version = APP_VERSION
    let stage = 0
    const css = getComputedStyle(document.documentElement)
    const accent = css.getPropertyValue('--accent').trim() || '#c4f03a'
    const icon = button.querySelector('svg')
    const { x, y, width: w, height: h } = button.getBoundingClientRect()
    const rect = { x, y, w, h }
    const iconRect = (icon ?? button).getBoundingClientRect()
    const middle = { x: iconRect.x + iconRect.width / 2, y: iconRect.y + iconRect.height / 2 }
    // the arrows start to turn at once, so the button answers even while the film is still loading
    const spin = icon?.animate([{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: 700, iterations: Infinity })

    const go = (n: number) => {
      stage = n
      if (film) film.stage = n
      if (alive) setStep(n)
    }
    let workDone = () => {}
    const work = new Promise<void>((r) => (workDone = r))
    let leaving = false
    const leave = async () => {
      if (leaving) return
      leaving = true
      sound?.cue('shut')
      await shutDoors(version, accent)
      await work
      // a moment of riding along in the closed train
      await sleep(sound ? 800 : 350)
      sound?.fade()
      if (sound) await sleep(200)
      if (alive) location.reload()
    }

    let stop = () => {}
    const play = (f: UpdateFilm, canvas: HTMLCanvasElement) => {
      let W = 0
      let H = 0
      const resize = () => {
        W = window.innerWidth
        H = window.innerHeight
        f.resize(W, H)
      }
      resize()
      window.addEventListener('resize', resize)
      stop = () => window.removeEventListener('resize', resize)
      let last = -1
      let t = 0
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame)
        // the first picture takes longer (textures, shaders): the clock starts after it
        const dt = last < 0 ? 0 : Math.min(0.05, (now - last) / 1000)
        last = now
        t += dt
        const enter = Math.min(1, t / ENTER_TIME)
        if (enter < 1) {
          const h = holeAt(t, rect, middle, W, H)
          root.style.clipPath = `inset(${h.y}px ${W - h.x - h.w}px ${H - h.y - h.h}px ${h.x}px round ${h.r}px)`
          // the small hole shows the whole world in miniature
          const size = Math.min(1, Math.max(0.42, h.w / W, h.h / H))
          canvas.style.transform = `translate(${h.cx - W / 2}px, ${h.cy - H / 2}px) scale(${size})`
          // the menu flies past the camera
          const bx = rect.x + rect.w / 2
          const by = rect.y + rect.h / 2
          app.style.transformOrigin = `${bx}px ${by}px`
          app.style.transform = `translate(${h.cx - bx}px, ${h.cy - by}px) scale(${h.zoom})`
          rim.style.cssText = `display:block;left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px;border-radius:${h.r}px;border-width:${1.5 + Math.min(14, h.zoom)}px`
        } else if (app.style.visibility !== 'hidden') {
          root.style.clipPath = 'none'
          canvas.style.transform = 'none'
          app.style.visibility = 'hidden' // nobody sees it any more: no need to paint it
          app.style.transform = ''
          rim.style.display = 'none'
          spin?.cancel()
        }
        const board = f.frame(dt, enter)
        if (f.way < 1) sound?.follow(t, f.speed, f.way)
        if (board > 0.72) void leave()
      }
      raf = requestAnimationFrame(frame)
    }

    ;(async () => {
      const listen = Promise.race([filmSound(), sleep(1500).then(() => null)])
      // the film has to be here before the offline copy goes; without it (no WebGL, chunk gone) the doors do the job alone
      if (!REDUCED_MOTION()) {
        try {
          const { UpdateFilm } = await loadFilm()
          if (!alive) return
          const canvas = document.createElement('canvas')
          canvas.className = 'absolute inset-0 h-full w-full'
          root.appendChild(canvas)
          film = new UpdateFilm(canvas, { accent, family: css.getPropertyValue('--font-sans').trim() || 'system-ui, sans-serif' })
          film.stage = stage
          sound = await listen
          if (!alive) return
          film.onCue = (c) => sound?.cue(c)
          play(film, canvas)
          sound?.cue('enter')
        } catch (e) {
          console.warn('update film not available', e)
        }
      }
      if (!film) {
        sound = await listen
        void leave()
      }

      const latest = await Promise.race([fetchLatestVersion(), sleep(800).then(() => null)])
      version = latest ?? APP_VERSION
      film?.setVersion(version)
      go(1)
      try {
        await clearAppCaches()
      } catch {
        // clearing is best effort: the reload below still fetches the newest version
      }
      go(2)
      // a city that is still on its way to the cloud goes first (but never hold the update up for long)
      await Promise.race([flushUploads().catch(() => undefined), sleep(6000)])
      go(3)
      workDone()
    })()

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      stop()
      spin?.cancel()
      film?.dispose()
      root.replaceChildren()
      app.style.transform = app.style.transformOrigin = app.style.visibility = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return createPortal(
    <>
      <div className="fixed inset-0 z-[60]" />
      <div ref={rootRef} className="fixed inset-0 z-[61] overflow-hidden bg-[#111a44]" style={{ clipPath: 'inset(50%)' }} aria-hidden />
      <div ref={rimRef} className="pointer-events-none fixed z-[62] border-solid border-accent" style={{ display: 'none' }} aria-hidden />
      <span className="sr-only" role="status" aria-live="polite">{`LineForge wird aktualisiert: ${STEPS[step]}`}</span>
    </>,
    document.body,
  )
}
