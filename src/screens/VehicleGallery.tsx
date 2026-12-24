import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LINE_COLORS, OPERATORS } from '../model/constants'
import type { OperatorId } from '../model/types'
import Icon from '../ui/Icon'
import { spring } from '../ui/primitives'
import { useTheme } from '../ui/theme'
import { FLEET, SHOW_ORDER, vehicleTitle } from '../view3d/showroom'
import Showroom3D from '../view3d/Showroom3D'
import type { Insets, ShowView } from '../view3d/Showroom3D'
import { useVehicleThumbs } from '../view3d/vehicleThumbs'

const SHORT: Record<OperatorId, string> = { sbahn: 'S-Bahn', ubahn: 'U-Bahn', tram: 'Tram', regional: 'Regio', fernverkehr: 'Fern' }
const VIEWS: { id: ShowView; label: string }[] = [
  { id: 'ganz', label: 'Ganz' },
  { id: 'front', label: 'Front' },
  { id: 'seite', label: 'Seite' },
  { id: 'heck', label: 'Heck' },
]
/** The tour: how long every view of a vehicle is shown (ms) */
const TOUR: [view: ShowView, ms: number, ride: boolean][] = [
  ['ganz', 4000, false],
  ['front', 3400, true],
  ['seite', 5200, true],
]

const TOP = Math.max(...FLEET.map((v) => v.speed))

/** Showroom for the vehicle models: every train drives onto the stage, can be looked at from all sides and painted. */
export default function VehicleGallery({ onClose }: { onClose: () => void }) {
  // the address can pick what to show: #fahrzeuge?k=sbahn&m=481&view=ganz|front|seite|heck&c=ff8a00&show=1&ride=1 (handy for screenshots)
  const [q] = useState(() => new URLSearchParams(location.hash.split('?')[1] ?? ''))
  const [at, setAt] = useState(() => Math.max(0, FLEET.findIndex((v) => (!q.get('k') || v.kind === q.get('k')) && (!q.get('m') || v.model === q.get('m')))))
  const [colour, setColour] = useState<string | null>(q.get('c') ? `#${q.get('c')}` : null)
  const [view, setView] = useState<ShowView>(VIEWS.find((v) => v.id === q.get('view'))?.id ?? 'ganz')
  const [shot, setShot] = useState(0)
  const [tour, setTour] = useState<number | null>(q.get('show') ? 0 : null)
  const [ride, setRide] = useState(!!q.get('ride'))
  const scheme = useTheme((s) => s.scheme)
  const accent = useTheme((s) => s.accent)
  const [dark, setDark] = useState(scheme === 'dark')
  const still = useReducedMotion() ?? false

  const spec = FLEET[at]
  const title = vehicleTitle(spec)
  const family = useMemo(() => FLEET.filter((v) => v.kind === spec.kind), [spec.kind])
  const thumbs = useVehicleThumbs(family)

  const go = useCallback((to: number) => {
    setAt((to + FLEET.length) % FLEET.length)
    setColour(null)
  }, [])
  const look = (v: ShowView) => {
    setView(v)
    setShot((n) => n + 1)
  }

  // the tour walks through the views of a vehicle, then calls the next one
  useEffect(() => {
    if (tour === null) return
    const [v, ms, moving] = TOUR[tour]
    setView(v)
    setRide(moving)
    const t = window.setTimeout(() => {
      if (tour === TOUR.length - 1) go(at + 1)
      setTour((tour + 1) % TOUR.length)
    }, ms)
    return () => window.clearTimeout(t)
  }, [tour, at, go])
  const endTour = () => {
    setTour(null)
    setRide(false)
    look('ganz')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(at + 1)
      else if (e.key === 'ArrowLeft') go(at - 1)
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [at, go, onClose])

  // what the panel covers: the camera keeps the train in the rest of the picture
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const insets = useRef<Insets>({ top: 70, right: 0, bottom: 300 })
  const touring = tour !== null
  useEffect(() => {
    const measure = () => {
      if (!root.current) return
      // sizes, not places: the panel may still be sliding in
      const p = panel.current
      if (touring || !p) insets.current = { top: 40, right: 0, bottom: 90 }
      else if (p.offsetWidth < root.current.offsetWidth * 0.55) insets.current = { top: 20, right: p.offsetWidth + 24, bottom: 20 }
      else insets.current = { top: 64, right: 0, bottom: p.offsetHeight + 24 }
    }
    measure()
    const o = new ResizeObserver(measure)
    if (root.current) o.observe(root.current)
    if (panel.current) o.observe(panel.current)
    return () => o.disconnect()
  }, [touring])

  // the chosen picture is always in sight
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
  }, [at, still, touring])

  const round = 'glass grid h-11 w-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90'
  return (
    <div ref={root} className="absolute inset-0 select-none overflow-hidden">
      <Showroom3D spec={spec} paint={colour ?? spec.livery} accent={accent} view={view} shot={shot} dark={dark} ride={ride && !still} insets={insets} still={still} />

      {!touring && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 px-4 pt-[calc(14px+var(--safe-top))] [&>*]:pointer-events-auto">
          <button onClick={onClose} aria-label="Zurück" className={round}>
            <Icon name="back" size={20} />
          </button>
          <button onClick={() => setDark((d) => !d)} aria-label={dark ? 'Licht an' : 'Licht aus'} title={dark ? 'Licht an' : 'Licht aus'} className={`${round} gal-shift ml-auto`}>
            <Icon name={dark ? 'sun' : 'moon'} size={20} />
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {touring ? (
          <motion.button
            key="tour"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={endTour}
            aria-label="Vorführung beenden"
            className={`absolute inset-0 flex items-end justify-between gap-4 px-6 pb-[calc(26px+var(--safe-bottom))] text-left ${dark ? 'text-[#fff]' : 'text-[#131922]'}`}
          >
            <span>
              <span className="block text-sm font-semibold opacity-60">{[OPERATORS[spec.kind].label, title.place].filter(Boolean).join(' · ')}</span>
              <span className="block text-3xl font-bold tracking-tight">{title.name}</span>
            </span>
            <span className="pb-1 text-sm font-semibold opacity-60">Tippen zum Beenden</span>
          </motion.button>
        ) : (
          <motion.div
            key="panel"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={spring}
            className="gal-panel absolute inset-x-3 bottom-[calc(12px+var(--safe-bottom))] mx-auto flex max-w-3xl flex-col gap-2.5"
          >
            <div ref={panel} className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="glass flex rounded-full p-1" role="group" aria-label="Blickwinkel">
                  {VIEWS.map((v) => (
                    <button key={v.id} onClick={() => look(v.id)} aria-pressed={view === v.id} className={`relative rounded-full px-3 py-2 text-[13px] font-semibold transition-colors ${view === v.id ? 'text-accent-ink' : 'text-white/70'}`}>
                      {view === v.id && <motion.span layoutId="galView" className="btn-primary absolute inset-0 rounded-full" transition={spring} />}
                      <span className="relative">{v.label}</span>
                    </button>
                  ))}
                </div>
                {!still && (
                  <button onClick={() => setRide((r) => !r)} aria-pressed={ride} aria-label={ride ? 'Anhalten' : 'Losfahren'} title={ride ? 'Anhalten' : 'Losfahren'} className={`${ride ? 'btn-primary grid h-11 w-11 shrink-0 place-items-center rounded-full text-accent-ink active:scale-90' : round} ml-auto`}>
                    <Icon name={ride ? 'pause' : 'train'} size={20} />
                  </button>
                )}
                <button onClick={() => setTour(0)} aria-label="Vorführung starten" title="Vorführung starten" className={round}>
                  <Icon name="play" size={19} />
                </button>
              </div>

              <div className="glass rounded-[28px] p-3">
                <div className="flex items-center gap-2">
                  <button onClick={() => go(at - 1)} aria-label="Voriges Fahrzeug" className="btn-soft grid h-11 w-11 shrink-0 place-items-center rounded-full active:scale-90">
                    <Icon name="back" size={19} />
                  </button>
                  <div className="min-w-0 flex-1 text-center" aria-live="polite">
                    <p className="truncate text-xl font-bold leading-tight tracking-tight">{title.name}</p>
                    <p className="truncate text-xs text-white/55">{[title.place, `${spec.lens.length} Wagen`, spec.doubleDeck && 'Doppelstock', `Tempo ${spec.speed.toLocaleString('de-DE')}/${TOP}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button onClick={() => go(at + 1)} aria-label="Nächstes Fahrzeug" className="btn-soft grid h-11 w-11 shrink-0 rotate-180 place-items-center rounded-full active:scale-90">
                    <Icon name="back" size={19} />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-5 gap-1 rounded-2xl bg-white/5 p-1" role="group" aria-label="Fahrzeugart">
                  {SHOW_ORDER.map((k) => (
                    <button key={k} onClick={() => k !== spec.kind && go(FLEET.findIndex((v) => v.kind === k))} aria-pressed={k === spec.kind} className={`relative rounded-xl py-2 text-[13px] font-semibold transition-colors ${k === spec.kind ? 'text-accent-ink' : 'text-white/70'}`}>
                      {k === spec.kind && <motion.span layoutId="galKind" className="btn-primary absolute inset-0 rounded-xl" transition={spring} />}
                      <span className="relative">{SHORT[k]}</span>
                    </button>
                  ))}
                </div>

                <div ref={strip} className="gal-strip [scrollbar-width:none] -mx-3 mt-3 flex gap-2 overflow-x-auto px-3">
                  {family.map((v) => {
                    const on = v === spec
                    const t = vehicleTitle(v)
                    return (
                      <button
                        key={t.name}
                        onClick={() => go(FLEET.indexOf(v))}
                        aria-pressed={on}
                        className={`w-[116px] shrink-0 overflow-hidden rounded-2xl border pb-1.5 pt-1 text-center transition-colors ${on ? 'border-accent/80 bg-accent/15' : 'border-white/8 bg-white/5'}`}
                      >
                        <span className="block h-[42px]">{thumbs.get(v) && <img src={thumbs.get(v)} alt="" draggable={false} className="h-full w-full object-cover" />}</span>
                        <span className={`block truncate px-1.5 text-[11px] font-semibold ${on ? 'text-white' : 'text-white/65'}`}>{t.name}</span>
                      </button>
                    )
                  })}
                </div>

                <div className="gal-colours [scrollbar-width:none] -mx-3 mt-3 flex items-center gap-2 overflow-x-auto px-3 py-0.5" role="group" aria-label="Farbe">
                  <button onClick={() => setColour(null)} aria-pressed={!colour} className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full border-2 pl-1.5 pr-3 text-xs font-semibold ${colour ? 'border-transparent bg-white/8 text-white/70' : 'border-white bg-white/8 text-white'}`}>
                    <span className="h-4 w-4 rounded-full" style={{ background: spec.livery }} />
                    Original
                  </button>
                  {LINE_COLORS.map((c) => (
                    <button key={c} onClick={() => setColour(c)} aria-pressed={colour === c} aria-label={`Farbe ${c}`} className={`h-8 w-8 shrink-0 rounded-full border-2 transition-transform active:scale-90 ${colour === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} />
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
