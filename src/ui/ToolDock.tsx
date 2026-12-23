import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { OPERATORS, STATION_TYPES } from '../model/constants'
import { STREET_STYLES } from '../editor2d/streets'
import { branchIsBare } from '../model/lineKinds'
import { canServeOutside, outsideBlockers } from '../model/outside'
import { atMapEdge } from '../model/outsideEdge'
import StationHeightPicker from './StationHeightPicker'
import { stopsAt } from '../model/stops'
import { VEHICLE_MODELS, vehicleFor } from '../model/vehicles'
import { allowedKinds, namedWaters, WATER_LABEL } from '../model/waters'
import { BUILD_TYPES, stationTypeAt } from '../model/stationType'
import { effectiveTypes } from '../plan/glyphs'
import { poiModel, poiRadius, poiStations, poisServedBy, POI_MODELS, POI_RADIUS_MAX, POI_RADIUS_MIN, stationsInReach } from '../model/poi'
import type { OperatorId, PoiKind, Zone, ZoneKind } from '../model/types'
import { POPULATION_MAX, populationOf, populationStep } from '../model/population'
import { netFor } from '../sim/world'
import { maxTrains, roundTrip, trainCount } from '../view3d/trainSim'
import { useEditor } from '../store/editorStore'
import { groupOf } from '../store/editorStore'
import type { Tool, ToolGroup } from '../store/editorStore'
import { POI_STYLE } from '../editor2d/drawPoi'
import { ZONE_STYLE } from '../editor2d/zoneGfx'
import { useZoneLook } from '../editor2d/zoneLook'
import Icon from './Icon'
import type { IconName } from './Icon'
import { ColorPicker, CommitInput, Slider, spring, StationGlyph } from './primitives'

interface ToolDef {
  id: Tool
  label: string
  icon: IconName
  /** for tools that share a tool id (points of interest) */
  poi?: PoiKind
}

interface Toolbox {
  id: ToolGroup
  label: string
  icon: IconName
  tools: ToolDef[]
}

/** The tools are sorted into toolboxes so the dock stays tidy. */
const TOOLBOXES: Toolbox[] = [
  {
    id: 'terra',
    label: 'Terra­forming',
    icon: 'mountain',
    tools: [
      { id: 'water', label: 'Wasser', icon: 'drop' },
      { id: 'erase', label: 'Land', icon: 'leaf' },
      { id: 'waterName', label: 'Gewässer', icon: 'edit' },
      { id: 'forest', label: 'Wald', icon: 'tree' },
      { id: 'mountain', label: 'Gebirge', icon: 'mountain' },
    ],
  },
  {
    id: 'infra',
    label: 'Infra­struktur',
    icon: 'route',
    tools: [
      { id: 'line', label: 'Linie', icon: 'route' },
      { id: 'station', label: 'Station', icon: 'pin' },
      { id: 'link', label: 'Verbinden', icon: 'link' },
      { id: 'legSmooth', label: 'Glätten', icon: 'smooth' },
      { id: 'legRebuild', label: 'Abschnitt', icon: 'cut' },
    ],
  },
  {
    id: 'area',
    label: 'Gebiete',
    icon: 'layers',
    tools: [
      { id: 'city', label: 'Stadt', icon: 'city' },
      { id: 'suburb', label: 'Vorort', icon: 'house' },
      { id: 'airport', label: 'Flughafen', icon: 'plane' },
      { id: 'zoneErase', label: 'Radierer', icon: 'eraser' },
      { id: 'county', label: 'Landkreis', icon: 'map' },
    ],
  },
  {
    id: 'poi',
    label: 'Sehens­würdig­keiten',
    icon: 'star',
    tools: [
      { id: 'poi', label: 'Stadion', icon: 'stadium', poi: 'stadium' },
      { id: 'poi', label: 'Wahrzeichen', icon: 'arch', poi: 'landmark' },
      { id: 'poi', label: 'Attraktion', icon: 'star', poi: 'attraction' },
    ],
  },
]

export function LineBadge({ name, color, operator, active }: { name: string; color: string; operator: OperatorId; active?: boolean }) {
  return (
    <span
      className="inline-flex min-w-[2.4rem] items-center justify-center px-2.5 py-1 text-sm font-bold text-[#fff]"
      style={{
        background: color,
        borderRadius: Math.min(OPERATORS[operator].badgeRadius, 14),
        boxShadow: active ? `0 0 0 2px #0b0f15, 0 0 0 4px #fff, 0 6px 18px -4px ${color}` : `0 6px 16px -6px ${color}`,
        textShadow: '0 1px 2px rgba(0,0,0,0.35)',
      }}
    >
      {name}
    </span>
  )
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold transition-all active:scale-95 ${
        active ? 'border-accent/70 bg-accent/15 text-white' : 'border-white/8 bg-white/5 text-white/80'
      }`}
    >
      {children}
    </button>
  )
}

function StationCard() {
  const id = useEditor((s) => s.selectedStationId)
  const st = useEditor((s) => (id ? s.doc.stations[id] : undefined))
  const update = useEditor((s) => s.updateStation)
  const remove = useEditor((s) => s.removeStation)
  const select = useEditor((s) => s.selectStation)
  const doc = useEditor((s) => s.doc)
  const setMain = useEditor((s) => s.setMainStation)
  const setOutside = useEditor((s) => s.setStationOutside)
  if (!st) return null
  const blockers = outsideBlockers(doc, st.id)
  const nearby = poisServedBy(doc, st)
  // two lines at one stop make it an interchange by themselves; the airport follows from the grounds
  const effective = effectiveTypes(doc)[st.id] ?? st.type
  const isMain = st.type === 'hauptbahnhof'
  const canBeMain = st.type !== 'tramstop' && st.type !== 'airport'
  return (
    <motion.div
      key={st.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="card mb-2 rounded-2xl p-3"
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="eyebrow shrink-0">Station</span>
        <CommitInput value={st.name} onCommit={(name) => update(st.id, { name })} className="min-w-0 flex-1 !py-2" />
        {canBeMain && (
          <button
            className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition-all active:scale-95 ${isMain ? 'border-accent/70 bg-accent/15 text-white' : 'border-white/8 bg-white/5 text-white/80'}`}
            onClick={() => setMain(st.id)}
            aria-pressed={isMain}
          >
            {isMain ? 'Hauptbahnhof ✓' : 'Zum Hbf machen'}
          </button>
        )}
        <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300" onClick={() => remove(st.id)} aria-label="Station löschen">
          <Icon name="trash" size={18} />
        </button>
        <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl" onClick={() => select(null)} aria-label="Auswahl aufheben">
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {BUILD_TYPES.map((t) => {
          // every station that is not a tram stop is a rail stop (the main station and the airport are rail stops too)
          const active = t === 'tramstop' ? st.type === 'tramstop' : st.type !== 'tramstop'
          return (
            <Chip key={t} active={active} onClick={() => !active && update(st.id, { type: stationTypeAt(doc, st.x, st.y, t) })}>
              <StationGlyph type={t === 'standard' ? effective : t} size={22} />
              {STATION_TYPES[t].label}
            </Chip>
          )
        })}
      </div>
      {st.type !== 'tramstop' && effective !== 'standard' && (
        <p className="mt-1 text-xs text-white/55">
          {STATION_TYPES[effective].label}: {STATION_TYPES[effective].hint}
        </p>
      )}
      {st.type !== 'tramstop' && <StationHeightPicker doc={doc} id={st.id} className="mt-2" />}
      {st.type !== 'tramstop' && (st.outside || atMapEdge(doc, st)) && (
        <div className="mt-2 flex items-center gap-2">
          <Chip active={!!st.outside} onClick={() => (st.outside || !blockers.length) && setOutside(st.id, !st.outside)}>
            <Icon name="arrow" size={16} />
            {st.outside ? 'Verbindung nach außerhalb ✓' : 'Verbindung nach außerhalb'}
          </Chip>
          {st.outside && <CommitInput value={st.outside} onCommit={(outside) => update(st.id, { outside: outside.trim() || st.outside })} className="min-w-0 flex-1 !py-2" />}
        </div>
      )}
      {st.type !== 'tramstop' && (st.outside || blockers.length > 0) && (
        <p className={`mt-1 text-xs ${blockers.length ? 'text-amber-300' : 'text-white/55'}`}>
          {blockers.length
            ? `Nur Regional- und Fernverkehr fahren nach außen. Hier halten noch ${blockers.map((l) => l.name).join(', ')}.`
            : 'Hier verlässt die Linie die Karte: Die Züge fahren in die weite Welt. Nur Regional- und Fernverkehr können diese Station bedienen.'}
        </p>
      )}
      {nearby.length > 0 && (
        <p className="mt-2 text-xs text-white/55">
          Ziel für {nearby.map((p) => `${POI_STYLE[p.kind].label} „${p.name}“`).join(', ')}
        </p>
      )}
    </motion.div>
  )
}

/** Link two stations (a tram stop next to a station) into one interchange without merging them. */
function LinkPanel() {
  const doc = useEditor((s) => s.doc)
  const first = useEditor((s) => s.selectedStationId)
  const toggle = useEditor((s) => s.toggleLink)
  const links = doc.links ?? []
  return (
    <div className="space-y-2">
      <p className="text-sm text-white/55">
        {first && doc.stations[first]
          ? `Tippe jetzt die Station an, die mit „${doc.stations[first].name}“ verbunden werden soll.`
          : 'Tippe zwei Stationen nacheinander an, zum Beispiel eine Tram-Haltestelle neben einer Station. Sie bleiben getrennte Stationen, gelten aber als ein Umstieg und teilen sich den Namen. Nochmal verbinden löst die Verbindung.'}
      </p>
      {links.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {links.map(([a, b]) => (
            <Chip key={`${a}-${b}`} onClick={() => toggle(a, b)}>
              <Icon name="link" size={16} />
              {doc.stations[a]?.name} ↔ {doc.stations[b]?.name}
              <Icon name="close" size={14} />
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}

function Counter({ label, onLess, onMore, children }: { label: string; onLess?: () => void; onMore?: () => void; children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center rounded-xl bg-white/6 text-sm font-bold" role="group" aria-label={label}>
      <button className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={!onLess} onClick={onLess} aria-label={`${label}: weniger`}>
        −
      </button>
      {children}
      <button className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={!onMore} onClick={onMore} aria-label={`${label}: mehr`}>
        +
      </button>
    </div>
  )
}

/** How many trains run on the line, and how often one comes because of that. */
function TrainsRow({ lineId }: { lineId: string }) {
  const doc = useEditor((s) => s.doc)
  const updateLine = useEditor((s) => s.updateLine)
  const line = doc.lines[lineId]
  const ln = useMemo(() => netFor(doc).lines.find((l) => l.line.id === lineId), [doc, lineId])
  if (!line || !ln || ln.stops.length < 2) return null
  const count = trainCount(ln)
  const max = maxTrains(ln.stops.length, !!line.loop)
  const every = Math.max(1, Math.round(roundTrip(ln) / count))
  return (
    <div>
      <div className="eyebrow mb-1">Züge</div>
      <div className="flex items-center gap-2">
        <Counter label="Züge auf der Linie" onLess={count > 1 ? () => updateLine(lineId, { trains: count - 1 }) : undefined} onMore={count < max ? () => updateLine(lineId, { trains: count + 1 }) : undefined}>
          <span className="w-6 text-center tabular-nums">{count}</span>
        </Counter>
        <p className="min-w-0 flex-1 text-xs leading-snug text-white/50">
          Takt: etwa alle {every} Minuten Spielzeit.{count >= max ? ' Mehr Züge passen nicht auf die Strecke.' : ''}
        </p>
        <Chip active={!line.trains} onClick={() => updateLine(lineId, { trains: undefined })}>
          Automatisch
        </Chip>
      </div>
    </div>
  )
}

/** Inhabitants of a district or suburb: estimated from its area until the player sets a number. */
function PopulationRow({ zone }: { zone: Zone }) {
  const doc = useEditor((s) => s.doc)
  const set = useEditor((s) => s.setZonePopulation)
  const n = populationOf(doc, zone)
  const total = (doc.zones ?? []).reduce((sum, z) => sum + populationOf(doc, z), 0)
  return (
    <div>
      <div className="eyebrow mb-1">Einwohner von {zone.name}</div>
      <div className="flex items-center gap-2">
        <Counter label="Einwohner" onLess={n > 0 ? () => set(zone.id, n - populationStep(n - 1)) : undefined} onMore={n < POPULATION_MAX ? () => set(zone.id, n + populationStep(n)) : undefined}>
          <CommitInput value={n.toLocaleString('de-DE')} onCommit={(v) => /\d/.test(v) && set(zone.id, Number(v.replace(/\D/g, '')))} className="w-24 !py-1.5 text-center tabular-nums" />
        </Counter>
        <p className="min-w-0 flex-1 text-xs leading-snug text-white/50">{zone.population === undefined ? 'Aus der Fläche geschätzt.' : 'Von dir festgelegt.'}</p>
        {zone.population !== undefined && (
          <Chip onClick={() => set(zone.id, undefined)}>Schätzen</Chip>
        )}
      </div>
      <p className="mt-1 text-xs text-white/50">Ganze Stadt: {total.toLocaleString('de-DE')} Einwohner.</p>
    </div>
  )
}

function LinePanel() {
  const doc = useEditor((s) => s.doc)
  const activeId = useEditor((s) => s.activeLineId)
  const setActive = useEditor((s) => s.setActiveLine)
  const addLine = useEditor((s) => s.addLine)
  const updateLine = useEditor((s) => s.updateLine)
  const removeLine = useEditor((s) => s.removeLine)
  const popFromLine = useEditor((s) => s.popFromLine)
  const resetRoute = useEditor((s) => s.resetRoute)
  const removeWaypoint = useEditor((s) => s.removeWaypoint)
  const selectedWp = useEditor((s) => s.selectedWaypoint)
  const lineMode = useEditor((s) => s.lineMode)
  const setLineMode = useEditor((s) => s.setLineMode)
  const smoothActive = useEditor((s) => s.smoothActive)
  const lastLeg = useEditor((s) => s.lastLeg)
  const toggleRing = useEditor((s) => s.toggleRing)
  const toggleExpress = useEditor((s) => s.toggleExpress)
  const branchPick = useEditor((s) => s.branchPick)
  const branchFrom = useEditor((s) => s.branchFrom)
  const setBranchPick = useEditor((s) => s.setBranchPick)
  const flipBranchOf = useEditor((s) => s.flipBranchOf)
  const setOutside = useEditor((s) => s.setStationOutside)
  const [note, setNote] = useState<{ id: string; text: string } | null>(null)
  const active = activeId ? doc.lines[activeId] : undefined
  const lines = Object.values(doc.lines)

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="eyebrow">Neue Linie</span>
          <div className="flex rounded-xl bg-white/6 p-0.5 text-xs font-semibold" role="group" aria-label="So baust du">
            {(
              [
                ['draw', 'Zeichnen'],
                ['connect', 'Stationen verbinden'],
              ] as const
            ).map(([m, label]) => (
              <button key={m} onClick={() => setLineMode(m)} className={`rounded-[10px] px-2.5 py-1.5 transition-colors ${lineMode === m ? 'bg-white/90 text-[color:var(--bg)]' : 'text-white/60'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {(Object.keys(OPERATORS) as OperatorId[]).map((op) => (
            <Chip key={op} onClick={() => addLine(op)}>
              <Icon name="plus" size={16} />
              {OPERATORS[op].label}
            </Chip>
          ))}
        </div>
      </div>

      {lines.length > 0 ? (
        <div>
          <div className="eyebrow mb-2">Deine Linien</div>
          <div className="-mx-1 flex gap-3 overflow-x-auto px-2 py-2">
            {lines.map((l) => (
              <button key={l.id} onClick={() => setActive(l.id)} className="shrink-0 transition-transform active:scale-90">
                <LineBadge name={l.name} color={l.color} operator={l.operator} active={activeId === l.id} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-white/50">
          {lineMode === 'draw' ? 'Lege eine Linie an, dann ziehe die Strecke mit dem Finger über die Karte.' : 'Lege eine Linie an, dann tippe die Stationen der Reihe nach an.'}
        </p>
      )}

      <AnimatePresence>
        {active && (
          <motion.div
            key={active.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="card space-y-3 rounded-2xl p-3"
          >
            <div className="flex items-center gap-2">
              <CommitInput value={active.name} onCommit={(name) => updateLine(active.id, { name })} className="w-24 !py-2" />
              <span className="min-w-0 flex-1 truncate text-xs text-white/50">
                {OPERATORS[active.operator].label} · {active.stations.length} Stationen
              </span>
              <button className="btn-soft grid h-10 w-10 place-items-center rounded-xl" onClick={() => popFromLine(active.id)} aria-label="Letzte Station entfernen">
                <Icon name="undo" size={18} />
              </button>
              <button className="btn-soft grid h-10 w-10 place-items-center rounded-xl text-red-300" onClick={() => removeLine(active.id)} aria-label="Linie löschen">
                <Icon name="trash" size={18} />
              </button>
            </div>
            <ColorPicker value={active.color} onChange={(color) => updateLine(active.id, { color })} />
            {active.stations.length >= 2 && <TrainsRow lineId={active.id} />}
            {(VEHICLE_MODELS[active.operator]?.length ?? 0) > 1 && (
              <div>
                <div className="eyebrow mb-1">Zug</div>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {VEHICLE_MODELS[active.operator].map((v, i) => (
                    <Chip key={v.model} active={vehicleFor(active.operator, active.vehicle).model === v.model} onClick={() => updateLine(active.id, { vehicle: i === 0 ? undefined : v.model })}>
                      {v.label ?? v.model}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            <div className="border-t border-white/8 pt-3">
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                <Chip
                  active={!!active.loop}
                  onClick={() => {
                    const problem = toggleRing(active.id)
                    setNote(problem ? { id: active.id, text: problem } : null)
                  }}
                >
                  <Icon name="refresh" size={16} />
                  Ring
                </Chip>
                <Chip
                  active={!!active.express}
                  onClick={() => {
                    const problem = toggleExpress(active.id)
                    setNote(problem ? { id: active.id, text: problem } : null)
                  }}
                >
                  <Icon name="arrow" size={16} />
                  Express
                </Chip>
                <Chip
                  active={branchPick === active.id}
                  onClick={() => {
                    if (active.branch || active.loop || active.stations.length < 2) {
                      setNote({ id: active.id, text: active.branch ? 'Von einem Ausläufer zweigt kein weiterer ab: Wähle die Hauptlinie.' : active.loop ? 'Von einem Ring zweigt kein Ausläufer ab.' : 'Ein Ausläufer braucht eine Linie mit mindestens zwei Stationen.' })
                      return
                    }
                    setNote(null)
                    setBranchPick(branchPick === active.id ? null : active.id)
                  }}
                >
                  <Icon name="route" size={16} />
                  Ausläufer
                </Chip>
                {/* an end of the line that touches the edge of the map can be a connection to the outside world */}
                {!active.loop &&
                  [...new Set([active.stations[0], active.stations[active.stations.length - 1]])]
                    .filter((sid) => doc.stations[sid] && doc.stations[sid].type !== 'tramstop' && atMapEdge(doc, doc.stations[sid]))
                    .map((sid) => {
                      const edge = doc.stations[sid]
                      return (
                        <Chip
                          key={sid}
                          active={!!edge.outside}
                          onClick={() => {
                            if (!edge.outside && !canServeOutside(active.operator)) {
                              setNote({ id: active.id, text: 'Nur Regional- und Fernverkehr fahren nach außerhalb der Karte.' })
                              return
                            }
                            if (!edge.outside && outsideBlockers(doc, sid).length) {
                              setNote({ id: active.id, text: `An dieser Station halten auch ${outsideBlockers(doc, sid).map((l) => l.name).join(', ')}. Die dürfen die Karte nicht verlassen.` })
                              return
                            }
                            setNote(null)
                            setOutside(sid, !edge.outside)
                          }}
                        >
                          <Icon name="arrow" size={16} />
                          {edge.outside ? `Nach außerhalb ✓ ${edge.name}` : `Verbindung nach außerhalb: ${edge.name}`}
                        </Chip>
                      )
                    })}
              </div>
              {branchPick === active.id && (
                <p className="mt-1 text-xs leading-snug text-accent">
                  {branchFrom
                    ? `Beginn: ${doc.stations[branchFrom]?.name ?? '?'}. Tippe jetzt die Station, an der der Ausläufer von ${active.name} abzweigt. Bis dorthin fährt er auf derselben Strecke.`
                    : `Tippe auf der Karte die Station, an der der Ausläufer beginnt (eine Station von ${active.name}).`}
                </p>
              )}
              {note?.id === active.id && <p className="mt-1 text-xs leading-snug text-amber-300">{note.text}</p>}
              {active.loop && <p className="mt-1 text-xs leading-snug text-white/50">Ringlinie: Die Züge fahren im Kreis. Eine Strecke herausnehmen (Werkzeug „Abschnitt“) öffnet den Ring wieder.</p>}
              {active.express && <p className="mt-1 text-xs leading-snug text-white/50">Express: hält nur an den Endstationen und an Umsteigebahnhöfen und fährt schneller. Unten legst du fest, wo sie sonst noch hält.</p>}
              {active.branch && doc.lines[active.branch.parent] && (
                <div className="mt-2 flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-xs leading-snug text-white/50">
                    {active.branch.from
                      ? `Ausläufer von ${doc.lines[active.branch.parent].name}: fährt von ${doc.stations[active.branch.from]?.name ?? '?'} bis ${doc.stations[active.branch.at]?.name ?? '?'} auf derselben Strecke und zweigt dort ab. Ziehe von dort weiter oder lass ihn dort enden.`
                      : `Ausläufer von ${doc.lines[active.branch.parent].name}: kommt von ${doc.stations[active.stations[0]]?.name ?? '?'} und zweigt an ${doc.stations[active.branch.at]?.name ?? '?'} ab. Ziehe von dort weiter.`}
                  </p>
                  {!active.branch.from && branchIsBare(doc, active) && (
                    <button className="btn-soft shrink-0 rounded-xl px-3 py-2 text-xs" onClick={() => flipBranchOf(active.id)}>
                      Andere Seite
                    </button>
                  )}
                </div>
              )}
            </div>
            {active.stations.length >= 3 && (
              <div className="border-t border-white/8 pt-3">
                <div className="eyebrow mb-1">Hält an</div>
                <p className="mb-2 text-xs leading-snug text-white/50">Tippe eine Station an, um sie auszulassen: Die Linie fährt dort auf einem Gleis ohne Bahnsteig durch.</p>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {active.stations.map((sid, i) => {
                    const st = doc.stations[sid]
                    if (!st) return null
                    const end = i === 0 || i === active.stations.length - 1
                    const stops = stopsAt(active, sid)
                    return (
                      <button
                        key={`${sid}-${i}`}
                        disabled={end}
                        onClick={() => {
                          const passes = new Set(active.passes ?? [])
                          if (stops) passes.add(sid)
                          else passes.delete(sid)
                          updateLine(active.id, { passes: [...passes] })
                        }}
                        className={`flex shrink-0 items-center gap-1.5 rounded-2xl border px-3 py-2 text-sm font-semibold transition-all active:scale-95 disabled:opacity-60 ${
                          stops ? 'border-accent/70 bg-accent/15 text-white' : 'border-white/8 bg-white/5 text-white/45 line-through'
                        }`}
                        aria-pressed={stops}
                        title={end ? 'Endstationen halten immer' : stops ? 'Hält hier: tippen zum Durchfahren' : 'Fährt durch: tippen zum Halten'}
                      >
                        <span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: active.color, background: stops ? active.color : 'transparent' }} />
                        {st.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div className="flex items-center gap-2 border-t border-white/8 pt-3">
              <p className="min-w-0 flex-1 text-xs leading-snug text-white/50">
                {lineMode === 'draw'
                  ? 'Ziehe von einem Ende der Linie aus weiter. Tippe auf die Linie für eine Station, ziehe die Rauten, um die Kurve zu formen.'
                  : 'Tippe die Stationen der Reihe nach an. Tippe ins Freie für einen Punkt, durch den die Linie führt, ziehen verschiebt ihn.'}
              </p>
              {selectedWp && selectedWp.lineId === active.id && (
                <button className="btn-soft shrink-0 rounded-xl px-3 py-2 text-xs text-red-300" onClick={() => removeWaypoint(selectedWp.lineId, selectedWp.k, selectedWp.j)}>
                  Wegpunkt weg
                </button>
              )}
              {lineMode === 'draw' && active.stations.length >= 2 && (
                <button
                  className="btn-soft shrink-0 rounded-xl px-3 py-2 text-xs"
                  onClick={() => smoothActive()}
                  title={lastLeg && lastLeg.lineId === active.id ? 'Rundet den zuletzt gezeichneten Abschnitt ab (mehrmals tippen: noch runder)' : 'Rundet die ganze Linie ab'}
                >
                  Glätten
                </button>
              )}
              {(active.operator === 'tram' && active.stations.length >= 2) || (active.via ?? []).some((v) => v.length > 0) ? (
                <button
                  className="btn-soft shrink-0 rounded-xl px-3 py-2 text-xs"
                  onClick={() => resetRoute(active.id)}
                  title={active.operator === 'tram' ? 'Legt die ganze Straßenbahn auf die Straßen der Stadt' : 'Verlegt die ganze Linie automatisch'}
                >
                  {active.operator === 'tram' ? 'Auf Straßen legen' : 'Automatisch'}
                </button>
              ) : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Tool 'legRebuild': a stretch of a line is chosen on the map, then it is laid again or removed. */
function LegPanel() {
  const doc = useEditor((s) => s.doc)
  const sel = useEditor((s) => s.selectedLeg)
  const rebuild = useEditor((s) => s.rebuildLegAt)
  const remove = useEditor((s) => s.removeLegAt)
  const line = sel ? doc.lines[sel.lineId] : undefined
  const a = line ? doc.stations[line.stations[sel!.leg]] : undefined
  const b = line ? doc.stations[line.stations[sel!.leg + 1]] : undefined
  if (!sel || !line || !a || !b) {
    return (
      <div>
        <div className="eyebrow mb-1">Abschnitt neu bauen oder löschen</div>
        <p className="text-xs leading-snug text-white/50">Tippe auf eine Strecke zwischen zwei Stationen, um sie zu wählen.</p>
      </div>
    )
  }
  const only = line.stations.length < 3
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: line.color }} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
          {line.name}: {a.name} → {b.name}
        </span>
      </div>
      <div className="flex gap-2">
        <button className="btn-soft flex-1 rounded-xl px-3 py-2 text-xs" onClick={() => rebuild(sel.lineId, sel.leg)}>
          Neu verlegen
        </button>
        <button
          className="btn-soft flex-1 rounded-xl px-3 py-2 text-xs text-red-300 disabled:opacity-40"
          disabled={only}
          title={only ? 'Die Linie hat nur diesen Abschnitt: lösche stattdessen die Linie' : 'Nimmt den Abschnitt heraus: am Ende wird die Linie kürzer, in der Mitte wird sie geteilt'}
          onClick={() => remove(sel.lineId, sel.leg)}
        >
          Abschnitt entfernen
        </button>
      </div>
      <p className="text-xs leading-snug text-white/50">„Neu verlegen“ wirft die Kurve weg und baut die Strecke zwischen den beiden Stationen neu. Die Stationen bleiben immer auf der Karte.</p>
    </div>
  )
}

const ZONE_LABEL: Record<ZoneKind, { single: string; add: string; hint: string }> = {
  city: { single: 'Bezirk', add: 'Neuer Bezirk', hint: 'Male die Stadt und teile sie in benannte Bezirke.' },
  suburb: { single: 'Vorort', add: 'Neuer Vorort', hint: 'Zeigt, wo die Vororte liegen.' },
  airport: { single: 'Flughafen', add: 'Neuer Flughafen', hint: 'Ein Flughafen braucht eine große Fläche.' },
  forest: { single: 'Wald', add: 'Neuer Wald', hint: 'Male Wälder auf das Land. Du kannst sie benennen.' },
  mountain: { single: 'Gebirge', add: 'Neues Gebirge', hint: 'Male Gebirge auf das Land. Gleise führen durch Täler.' },
}

const ZONE_PLURAL: Record<ZoneKind, string> = { city: 'Bezirke', suburb: 'Vororte', airport: 'Flughäfen', forest: 'Wälder', mountain: 'Gebirge' }

/** How areas are made: with a brush, or by drawing the outline of the area (it is filled when the finger lifts). */
function AreaModeSwitch() {
  const mode = useEditor((s) => s.areaMode)
  const setMode = useEditor((s) => s.setAreaMode)
  return (
    <div className="flex rounded-xl bg-white/6 p-0.5 text-xs font-semibold" role="group" aria-label="So malst du">
      {(
        [
          ['brush', 'Pinsel'],
          ['outline', 'Umriss zeichnen'],
        ] as const
      ).map(([m, label]) => (
        <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={`rounded-[10px] px-2.5 py-1.5 transition-colors ${mode === m ? 'bg-white/90 text-[color:var(--bg)]' : 'text-white/60'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** The brush size, or the hint for drawing an outline, depending on how areas are made right now. */
function AreaBrush({ label }: { label: string }) {
  const mode = useEditor((s) => s.areaMode)
  const brush = useEditor((s) => s.brush)
  const setBrush = useEditor((s) => s.setBrush)
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <AreaModeSwitch />
      </div>
      {mode === 'brush' ? (
        <>
          <div className="mb-1 flex justify-end">
            <span className="text-sm font-bold tabular-nums">{brush}</span>
          </div>
          <Slider value={brush} min={2} max={24} onChange={setBrush} />
        </>
      ) : (
        <p className="text-xs leading-snug text-white/55">Ziehe mit dem Finger oder Stift den Umriss rund um die Fläche. Beim Loslassen wird der Umriss geschlossen und alles darin gefüllt.</p>
      )}
    </div>
  )
}

/** Paint areas: brush or outline, the zones of this kind (named) and how to add, rename and delete them. */
function ZonePanel({ kind }: { kind: ZoneKind }) {
  const doc = useEditor((s) => s.doc)
  const active = useEditor((s) => s.activeZone[kind])
  const setActive = useEditor((s) => s.setActiveZone)
  const addZone = useEditor((s) => s.addZone)
  const renameZone = useEditor((s) => s.renameZone)
  const rerollZone = useEditor((s) => s.rerollZoneName)
  const removeZone = useEditor((s) => s.removeZone)
  const setStreet = useEditor((s) => s.setZoneStreet)
  const rerollStreet = useEditor((s) => s.rerollZoneStreet)
  const pick = useEditor((s) => s.pickZone)
  const setPick = useEditor((s) => s.setPickZone)
  const weight = useZoneLook((s) => s.weight)
  const setWeight = useZoneLook((s) => s.setWeight)
  // the picker is only on while this panel is open
  useEffect(() => () => setPick(false), [setPick])
  const zones = (doc.zones ?? []).filter((z) => z.kind === kind)
  const current = zones.find((z) => z.id === active)
  const L = ZONE_LABEL[kind]
  const style = ZONE_STYLE[kind]
  return (
    <div className="space-y-3">
      <AreaBrush label={L.hint} />
      <div className="flex flex-wrap items-center gap-2">
        <Chip active={pick} onClick={() => setPick(!pick)}>
          <Icon name="pipette" size={16} />
          {pick ? 'Tippe auf eine Fläche' : 'Fläche wählen'}
        </Chip>
        <Chip active={weight === 'light'} onClick={() => setWeight(weight === 'light' ? 'strong' : 'light')}>
          Leichte Flächen
        </Chip>
      </div>
      <div>
        <div className="eyebrow mb-2">{ZONE_PLURAL[kind]}</div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Chip onClick={() => addZone(kind)}>
            <Icon name="plus" size={16} />
            {L.add}
          </Chip>
          {zones.map((z) => (
            <Chip key={z.id} active={z.id === active} onClick={() => setActive(kind, z.id)}>
              <span className="h-3 w-3 rounded-full" style={{ background: style.fill }} />
              {z.name}
            </Chip>
          ))}
        </div>
      </div>
      {current && (
        <div className="card flex items-center gap-2 rounded-2xl p-2">
          <span className="eyebrow shrink-0 pl-1">Name</span>
          <CommitInput value={current.name} onCommit={(name) => renameZone(current.id, name)} className="min-w-0 flex-1 !py-2" />
          {kind !== 'airport' && (
            <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl" onClick={() => rerollZone(current.id)} aria-label="Neuen Namen würfeln">
              <Icon name="refresh" size={18} />
            </button>
          )}
          <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300" onClick={() => removeZone(current.id)} aria-label={`${L.single} löschen`}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      )}
      {current && (kind === 'city' || kind === 'suburb') && doc.mode !== 'normal' && <PopulationRow zone={current} />}
      {current && (kind === 'city' || kind === 'suburb') && (
        <div>
          <div className="eyebrow mb-2">Straßenbild von {current.name}</div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {STREET_STYLES.map((st) => (
              <Chip key={st.id} active={(current.street?.style ?? 'gewachsen') === st.id} onClick={() => setStreet(current.id, { style: st.id })}>
                {st.label}
              </Chip>
            ))}
            <Chip onClick={() => rerollStreet(current.id)}>
              <Icon name="refresh" size={16} />
              Anderes Muster
            </Chip>
          </div>
          <p className="mt-1 text-xs leading-snug text-white/50">{STREET_STYLES.find((st) => st.id === (current.street?.style ?? 'gewachsen'))?.hint}. Jede Stadt kann ihr eigenes Straßenbild haben.</p>
        </div>
      )}
    </div>
  )
}

/** Counties (Landkreise): paint them on the map, name them, give them a colour, or let the game divide the land. */
function CountyPanel() {
  const doc = useEditor((s) => s.doc)
  const brush = useEditor((s) => s.brush)
  const setBrush = useEditor((s) => s.setBrush)
  const active = useEditor((s) => s.activeCounty)
  const setActive = useEditor((s) => s.setActiveCounty)
  const erase = useEditor((s) => s.countyErase)
  const setErase = useEditor((s) => s.setCountyErase)
  const add = useEditor((s) => s.addCounty)
  const rename = useEditor((s) => s.renameCounty)
  const recolor = useEditor((s) => s.recolorCounty)
  const reroll = useEditor((s) => s.rerollCountyName)
  const remove = useEditor((s) => s.removeCounty)
  const divide = useEditor((s) => s.divideCounties)
  const [parts, setParts] = useState(4)
  const counties = doc.counties ?? []
  const current = counties.find((c) => c.id === active)
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="eyebrow">Landkreise malen: ein Landkreis fasst mehrere Städte zusammen</span>
          <span className="text-sm font-bold tabular-nums">{brush}</span>
        </div>
        <Slider value={brush} min={2} max={24} onChange={setBrush} />
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Chip onClick={() => add()}>
          <Icon name="plus" size={16} />
          Neuer Landkreis
        </Chip>
        {counties.map((c) => (
          <Chip
            key={c.id}
            active={!erase && c.id === active}
            onClick={() => {
              setErase(false)
              setActive(c.id)
            }}
          >
            <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
            {c.name}
          </Chip>
        ))}
        <Chip active={erase} onClick={() => setErase(!erase)}>
          <Icon name="eraser" size={16} />
          Radierer
        </Chip>
      </div>
      {current && !erase && (
        <div className="card space-y-2 rounded-2xl p-2">
          <div className="flex items-center gap-2">
            <span className="eyebrow shrink-0 pl-1">Name</span>
            <CommitInput value={current.name} onCommit={(name) => rename(current.id, name)} className="min-w-0 flex-1 !py-2" />
            <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl" onClick={() => reroll(current.id)} aria-label="Neuen Namen würfeln">
              <Icon name="refresh" size={18} />
            </button>
            <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300" onClick={() => remove(current.id)} aria-label="Landkreis löschen">
              <Icon name="trash" size={18} />
            </button>
          </div>
          <ColorPicker value={current.color} onChange={(c) => recolor(current.id, c)} />
        </div>
      )}
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-xs leading-snug text-white/50">Oder lass das Spiel das Land in gleich große Landkreise teilen (ersetzt die bisherigen).</span>
        <div className="flex items-center rounded-xl bg-white/6 text-sm font-bold">
          <button className="grid h-9 w-9 place-items-center" onClick={() => setParts((n) => Math.max(2, n - 1))} aria-label="Weniger Landkreise">
            −
          </button>
          <span className="w-6 text-center tabular-nums">{parts}</span>
          <button className="grid h-9 w-9 place-items-center" onClick={() => setParts((n) => Math.min(12, n + 1))} aria-label="Mehr Landkreise">
            +
          </button>
        </div>
        <button className="btn-soft shrink-0 rounded-xl px-3 py-2 text-xs" onClick={() => divide(parts)}>
          Einteilen
        </button>
      </div>
    </div>
  )
}

/** Name the bodies of water: tap a lake, river or sea; kind, name and a new random name can be changed here. */
function WaterPanel() {
  const doc = useEditor((s) => s.doc)
  const id = useEditor((s) => s.selectedWaterId)
  const setKind = useEditor((s) => s.setWaterKind)
  const reroll = useEditor((s) => s.rerollWaterName)
  const rename = useEditor((s) => s.renameWater)
  const remove = useEditor((s) => s.removeWaterName)
  const named = namedWaters(doc).find((n) => n.water.id === id)
  if (!named) {
    return <p className="text-sm text-white/55">Tippe auf einen See, Fluss, Kanal oder das Meer. Das Spiel erkennt, was es ist, und gibt ihm einen Namen. Du kannst beides ändern.</p>
  }
  const { water, body } = named
  const kinds = allowedKinds(doc, body)
  return (
    <div className="card space-y-2 rounded-2xl p-3">
      <div className="flex items-center gap-2">
        <CommitInput value={water.name} onCommit={(name) => rename(water.id, name)} className="min-w-0 flex-1 !py-2" />
        <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl" onClick={() => reroll(water.id)} aria-label="Neuen Namen würfeln">
          <Icon name="refresh" size={18} />
        </button>
        <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300" onClick={() => remove(water.id)} aria-label="Namen entfernen">
          <Icon name="trash" size={18} />
        </button>
      </div>
      {kinds.length > 1 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {kinds.map((k) => (
            <Chip key={k} active={water.kind === k} onClick={() => setKind(water.id, k)}>
              {WATER_LABEL[k]}
            </Chip>
          ))}
        </div>
      )}
      <p className="text-xs text-white/45">
        {WATER_LABEL[water.kind]} · {body.area} Felder
      </p>
    </div>
  )
}

/** Points of interest: place markers; the selected one can be renamed, changed or deleted. */
function PoiPanel() {
  const doc = useEditor((s) => s.doc)
  const poiKind = useEditor((s) => s.poiKind)
  const selectedId = useEditor((s) => s.selectedPoiId)
  const updatePoi = useEditor((s) => s.updatePoi)
  const removePoi = useEditor((s) => s.removePoi)
  const selectPoi = useEditor((s) => s.selectPoi)
  const poi = (doc.pois ?? []).find((p) => p.id === selectedId)
  return (
    <div className="space-y-3">
      <p className="text-sm text-white/55">
        {poi ? `${POI_STYLE[poi.kind].hint} Zum Verschieben ziehen.` : `Tippe auf die Karte, um ${POI_STYLE[poiKind].label === 'Attraktion' ? 'eine' : 'ein'} ${POI_STYLE[poiKind].label} zu setzen. ${POI_STYLE[poiKind].hint}`}
      </p>
      {poi && (
        <div className="card space-y-2 rounded-2xl p-3">
          <div className="flex items-center gap-2">
            <CommitInput value={poi.name} onCommit={(name) => updatePoi(poi.id, { name })} className="min-w-0 flex-1 !py-2" />
            <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-300" onClick={() => removePoi(poi.id)} aria-label="Löschen">
              <Icon name="trash" size={18} />
            </button>
            <button className="btn-soft grid h-10 w-10 shrink-0 place-items-center rounded-xl" onClick={() => selectPoi(null)} aria-label="Auswahl aufheben">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {(Object.keys(POI_STYLE) as PoiKind[]).map((k) => (
              <Chip key={k} active={poi.kind === k} onClick={() => updatePoi(poi.id, { kind: k, radius: undefined, model: undefined })}>
                <span className="h-3 w-3 rounded-full" style={{ background: POI_STYLE[k].color }} />
                {POI_STYLE[k].label}
              </Chip>
            ))}
          </div>
          <div>
            <div className="eyebrow mb-1">Aussehen in 3D</div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {POI_MODELS[poi.kind].map((m) => (
                <Chip key={m.id} active={poiModel(poi) === m.id} onClick={() => updatePoi(poi.id, { model: m.id })}>
                  {m.label}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="eyebrow">Einzugsgebiet · Radius</span>
              <span className="text-sm font-bold tabular-nums">{poiRadius(poi)}</span>
            </div>
            <Slider value={poiRadius(poi)} min={POI_RADIUS_MIN} max={POI_RADIUS_MAX} onChange={(radius) => updatePoi(poi.id, { radius })} />
            {(() => {
              const inReach = stationsInReach(doc, poi)
              const serving = new Set(poiStations(doc, poi).map((s) => s.id))
              if (!inReach.length) return <p className="mt-1 text-xs text-white/50">Keine Station im Kreis. Setze eine Station hinein, damit die Leute hierher fahren.</p>
              return (
                <div className="mt-2">
                  <div className="eyebrow mb-1">Hier steigen die Leute aus</div>
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                    {inReach.map((s) => (
                      <Chip
                        key={s.id}
                        active={serving.has(s.id)}
                        onClick={() => {
                          const now = new Set(serving)
                          if (now.has(s.id)) now.delete(s.id)
                          else now.add(s.id)
                          updatePoi(poi.id, { stations: [...now] })
                        }}
                      >
                        {s.name}
                      </Chip>
                    ))}
                  </div>
                  <p className="text-xs text-white/50">Nur diese Stationen gelten als Ziel. Ohne Auswahl ist es die nächste Station: Wer zum Rathaus fährt, will nicht automatisch zum Zoo daneben.</p>
                </div>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}

/** While the menu is put away: the chosen tool as a symbol at the bottom left. A tap brings the menu back. */
export function ToolBadge({ onOpen }: { onOpen: () => void }) {
  const tool = useEditor((s) => s.tool)
  const poiKind = useEditor((s) => s.poiKind)
  const def = TOOLBOXES.flatMap((b) => b.tools).find((t) => t.id === tool && (!t.poi || t.poi === poiKind))
  const label = `Gewählt: ${def?.label ?? 'Bewegen'}. Menü einblenden`
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={spring}
      onClick={onOpen}
      aria-label={label}
      title={label}
      className="btn-primary pointer-events-auto grid h-12 w-12 place-items-center self-start rounded-full text-accent-ink active:scale-90"
    >
      <Icon name={def?.icon ?? 'move'} size={22} />
    </motion.button>
  )
}

/** `onFold` puts the menu away; a button at the top right of the screen brings it back */
export default function ToolDock({ onFold }: { onFold: () => void }) {
  const tool = useEditor((s) => s.tool)
  const setTool = useEditor((s) => s.setTool)
  const poiKind = useEditor((s) => s.poiKind)
  const setPoiKind = useEditor((s) => s.setPoiKind)
  const brush = useEditor((s) => s.brush)
  const setBrush = useEditor((s) => s.setBrush)
  const stationType = useEditor((s) => s.stationType)
  const setStationType = useEditor((s) => s.setStationType)
  const requestFit = useEditor((s) => s.requestFit)
  const hasSelection = useEditor((s) => s.selectedStationId !== null)
  const group = groupOf(tool)
  const box = TOOLBOXES.find((b) => b.id === group)
  const isActive = (t: ToolDef) => tool === t.id && (!t.poi || poiKind === t.poi)
  const pick = (t: ToolDef) => {
    if (t.poi) setPoiKind(t.poi)
    setTool(t.id)
  }
  const openBox = (b: Toolbox) => {
    if (group === b.id) return setTool('pan') // tap the open toolbox again to close it
    pick(b.tools[0])
  }

  const showContext = tool !== 'pan' || hasSelection

  return (
    <motion.div layout transition={spring} className="glass pointer-events-auto relative mx-auto w-full max-w-xl rounded-[28px] p-2" style={{ borderRadius: 28 }}>
      <AnimatePresence initial={false}>
        {showContext && (
          <motion.div key="ctx" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="max-h-[32vh] overflow-y-auto px-2 pb-3 pt-2">
              {(tool === 'pan' || tool === 'station') && (
                <AnimatePresence mode="popLayout">
                  <StationCard />
                </AnimatePresence>
              )}
              {(tool === 'water' || tool === 'erase') && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">{tool === 'water' ? 'Wasser malen' : 'Land malen'} · Pinsel</span>
                    <span className="text-sm font-bold tabular-nums">{brush}</span>
                  </div>
                  <Slider value={brush} min={2} max={14} onChange={setBrush} />
                </div>
              )}
              {tool === 'station' && (
                <div>
                  <div className="eyebrow mb-2">Tippe auf die Karte, um zu bauen</div>
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                    {BUILD_TYPES.map((t) => (
                      <Chip key={t} active={stationType === t} onClick={() => setStationType(t)}>
                        <StationGlyph type={t} size={22} />
                        {STATION_TYPES[t].label}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              {tool === 'waterName' && <WaterPanel />}
              {tool === 'link' && <LinkPanel />}
              {tool === 'line' && <LinePanel />}
              {tool === 'legSmooth' && (
                <div>
                  <div className="eyebrow mb-1">Abschnitt glätten</div>
                  <p className="text-xs leading-snug text-white/50">Tippe auf eine Strecke zwischen zwei Stationen: Sie wird runder. Noch einmal tippen glättet weiter, zurück geht mit Rückgängig.</p>
                </div>
              )}
              {tool === 'legRebuild' && <LegPanel />}
              {(tool === 'city' || tool === 'suburb' || tool === 'airport' || tool === 'forest' || tool === 'mountain') && <ZonePanel kind={tool} />}
              {tool === 'zoneErase' && <AreaBrush label="Gebiete wegradieren" />}
              {tool === 'county' && <CountyPanel />}
              {tool === 'poi' && <PoiPanel />}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* tools of the open toolbox */}
      <AnimatePresence initial={false}>
        {box && (
          <motion.div key={box.id} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="mb-1 flex gap-1 overflow-x-auto px-0.5 pt-1">
              {box.tools.map((t) => {
                const active = isActive(t)
                return (
                  <button
                    key={t.label}
                    onClick={() => pick(t)}
                    className={`relative flex shrink-0 items-center gap-2 rounded-2xl px-3.5 py-2 text-[13px] font-semibold transition-colors ${active ? 'text-accent-ink' : 'bg-white/5 text-white/80'}`}
                  >
                    {active && <motion.span layoutId="toolPill" className="btn-primary absolute inset-0 rounded-2xl" transition={spring} />}
                    <span className="relative">
                      <Icon name={t.icon} size={18} />
                    </span>
                    <span className="relative">{t.label}</span>
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* toolboxes */}
      <div className="flex items-stretch gap-1">
        <button
          onClick={() => setTool('pan')}
          className={`relative flex w-12 shrink-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 text-[9px] font-semibold transition-colors ${group === 'move' ? 'text-accent-ink' : 'text-white/70'}`}
        >
          {group === 'move' && <motion.span layoutId="boxPill" className="btn-primary absolute inset-0 rounded-2xl" transition={spring} />}
          <span className="relative">
            <Icon name="move" size={20} />
          </span>
          <span className="relative leading-none">Bewegen</span>
        </button>
        <div className="flex min-w-0 flex-1 gap-1">
          {TOOLBOXES.map((b) => {
            const active = group === b.id
            return (
              <button
                key={b.id}
                onClick={() => openBox(b)}
                className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[9px] font-semibold transition-colors ${active ? 'text-accent-ink' : 'text-white/70'}`}
              >
                {active && <motion.span layoutId="boxPill" className="btn-primary absolute inset-0 rounded-2xl" transition={spring} />}
                <span className="relative">
                  <Icon name={b.icon} size={20} />
                </span>
                <span className="relative w-full text-center leading-[1.1]" style={{ hyphens: 'manual' }} lang="de">{b.label}</span>
              </button>
            )
          })}
        </div>
      </div>
      <motion.button
        layoutId="dockFold"
        transition={spring}
        onClick={onFold}
        aria-label="Menü ausblenden"
        title="Menü ausblenden"
        className="glass absolute -top-14 left-1 grid h-11 w-11 place-items-center rounded-full active:scale-90"
      >
        <Icon name="foldDown" size={20} />
      </motion.button>
      <button
        onClick={requestFit}
        aria-label="Karte zentrieren"
        className="glass absolute -top-14 right-1 grid h-11 w-11 place-items-center rounded-full transition-transform active:scale-90"
      >
        <Icon name="fit" size={20} />
      </button>
    </motion.div>
  )
}
