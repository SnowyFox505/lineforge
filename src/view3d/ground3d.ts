import { buildTerrainPaths, drawAirport, landTextureOf } from '../editor2d/terrainRender'
import { streetPaths } from '../editor2d/streets'
import { buildZoneGfx } from '../editor2d/zoneGfx'
import type { ZoneGfx } from '../editor2d/zoneGfx'
import type { CityDoc } from '../model/types'

/** Natural colours of the 3D ground (the 2D map keeps its own, darker ones) */
const GRASS = { lo: [92, 118, 70], hi: [116, 142, 86], warm: [146, 156, 100] }
const COLORS = { city: '#a8a598', suburb: '#87a068', airport: '#8c949b', forest: '#587d44', mountain: '#7f8a62', walk: '#c4c0b5', road: '#6a6f76', lane: '#c9bfa6', mark: '#eceae4', sand: '#c9bd95', bed: '#5f9490' }

/** Street widths in cells: [pavement, roadway] */
const WIDTH = { avenue: [0.98, 0.7], major: [0.78, 0.52], border: [0.6, 0.38], minor: [0.46, 0.27] }

/** Texture size: sharp enough for street level, small enough for the memory of a phone */
function resolution(size: number): number {
  const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  return phone ? Math.min(3072, size * 24) : Math.min(4096, size * 32)
}

function drawTown(c: CanvasRenderingContext2D, kind: 'city' | 'suburb', layer: ZoneGfx['layers'][number], zones: ZoneGfx, size: number, s: number) {
  c.fillStyle = COLORS[kind]
  c.fill(layer.paths.water)
  for (const sl of zones.streets) {
    if (sl.kind !== kind) continue
    const p = streetPaths(kind, size, sl.look, zones.frame)
    c.save()
    c.clip(sl.paths.water)
    // footpaths first, then all pavements, then all roadways: crossings stay open
    for (const pass of [0, 1, 2]) {
      c.strokeStyle = pass === 0 ? COLORS.lane : pass === 1 ? COLORS.walk : COLORS.road
      for (const patch of p.patches) {
        c.save()
        c.clip(patch.clip)
        if (pass === 0) {
          c.lineWidth = 0.14
          c.stroke(patch.fine)
        } else {
          c.lineWidth = WIDTH.minor[pass - 1]
          c.stroke(patch.minor)
          c.lineWidth = WIDTH.major[pass - 1]
          c.stroke(patch.major)
        }
        c.restore()
        if (pass) {
          c.lineWidth = WIDTH.border[pass - 1]
          c.stroke(patch.outline)
        }
      }
      if (pass) {
        c.lineWidth = WIDTH.avenue[pass - 1]
        c.stroke(p.avenues)
      }
    }
    if (s >= 12) {
      // the line down the middle of the avenues
      c.strokeStyle = COLORS.mark
      c.lineWidth = 0.035
      c.setLineDash([0.3, 0.3])
      c.stroke(p.avenues)
      c.setLineDash([])
    }
    c.restore()
  }
}

/** Paints the ground of the 3D view: meadows, towns with real streets, airport, beaches and river beds. */
export function paintGround(doc: CityDoc): HTMLCanvasElement {
  const { size } = doc
  const res = resolution(size)
  const s = res / size
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = res
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(landTextureOf(GRASS.lo, GRASS.hi, GRASS.warm), 0, 0, res, res)
  ctx.setTransform(s, 0, 0, s, 0, 0)
  const zones = buildZoneGfx(doc)
  for (const layer of zones?.layers ?? []) {
    if (!zones) break
    if ((layer.kind === 'city' || layer.kind === 'suburb') && zones.soft) {
      // a town is painted on its own canvas, so all of it can fade out into the grass
      const town = document.createElement('canvas')
      town.width = town.height = res
      const c = town.getContext('2d')!
      c.setTransform(s, 0, 0, s, 0, 0)
      drawTown(c, layer.kind, layer, zones, size, s)
      c.globalCompositeOperation = 'destination-in'
      c.imageSmoothingQuality = 'high'
      c.drawImage(zones.soft, 0, 0, size, size)
      ctx.drawImage(town, 0, 0, size, size)
      town.width = 0 // give the memory back at once (phones)
      continue
    }
    ctx.fillStyle = COLORS[layer.kind]
    ctx.fill(layer.paths.water)
    if (layer.kind === 'airport') {
      ctx.save()
      ctx.clip(layer.paths.water)
      drawAirport(ctx, zones, s)
      ctx.restore()
    } else {
      // forests and mountains begin softly
      ctx.strokeStyle = COLORS[layer.kind]
      for (const [w, a] of [[1.6, 0.25], [0.8, 0.35]]) {
        ctx.globalAlpha = a
        ctx.lineWidth = w
        ctx.stroke(layer.paths.coast)
      }
      ctx.globalAlpha = 1
    }
  }
  const paths = buildTerrainPaths(doc.terrain, size)
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = COLORS.sand
  for (const [w, a] of [[1.7, 0.3], [1.0, 0.6]]) {
    ctx.globalAlpha = a
    ctx.lineWidth = w
    ctx.stroke(paths.coast)
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = COLORS.bed
  ctx.fill(paths.water)
  ctx.globalAlpha = 0.5
  ctx.strokeStyle = COLORS.sand
  ctx.lineWidth = 0.8
  ctx.stroke(paths.coast)
  return canvas
}
