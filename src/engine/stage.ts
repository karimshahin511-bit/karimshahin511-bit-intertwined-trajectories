/**
 * Figma-space <-> world-space mapping.
 *
 * Design space: 1440x900 Figma frame, origin top-left, y down.
 * World space (three): 1 unit = 1 design px, origin = frame centre, y up.
 * The orthographic camera zoom (= `scale`) converts design px to CSS px.
 *
 * Wide viewports (aspect >= 1.6) fit the frame height and reveal extra width;
 * landscape-ish ones fit frame width; portrait (mobile) fits a central 800px
 * column and horizontally compresses layout offsets so side-placed characters
 * stay on screen.
 */
import { FRAME } from '../data/journey'

export interface StageMetrics {
  /** Canvas size in CSS px. */
  width: number
  height: number
  /** CSS px per design px (orthographic zoom). */
  scale: number
  /** Visible extent in design px. */
  visW: number
  visH: number
  /** Horizontal compression of layout offsets from the frame centre (1 = none). */
  compress: number
  portrait: boolean
}

export const PORTRAIT_COLUMN = 800
export const PORTRAIT_COMPRESS = 0.5

export function computeStage(width: number, height: number): StageMetrics {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const aspect = w / h
  let scale: number
  let compress = 1
  let portrait = false
  if (aspect >= FRAME.w / FRAME.h) {
    scale = h / FRAME.h
  } else if (aspect >= 1) {
    scale = w / FRAME.w
  } else {
    scale = w / PORTRAIT_COLUMN
    compress = PORTRAIT_COMPRESS
    portrait = true
  }
  return { width: w, height: h, scale, visW: w / scale, visH: h / scale, compress, portrait }
}

export const DEFAULT_STAGE: StageMetrics = computeStage(FRAME.w, FRAME.h)

export interface WorldPoint {
  x: number
  y: number
}

/** Figma px (frame coordinates) -> world units. */
export function figmaToWorld(x: number, y: number, m: StageMetrics = DEFAULT_STAGE): WorldPoint {
  return { x: (x - FRAME.w / 2) * m.compress, y: FRAME.h / 2 - y }
}

/** Normalised frame coords (x/1440, y/900) -> world units. */
export function normToWorld(nx: number, ny: number, m: StageMetrics = DEFAULT_STAGE): WorldPoint {
  return figmaToWorld(nx * FRAME.w, ny * FRAME.h, m)
}

export function worldToFigma(wx: number, wy: number, m: StageMetrics = DEFAULT_STAGE): WorldPoint {
  return { x: wx / m.compress + FRAME.w / 2, y: FRAME.h / 2 - wy }
}

/**
 * The live camera on top of the stage fit: an extra zoom (emotional framing x heartbeat) and the world point the camera
 * centres on. Written once per frame by the engine host; identity everywhere else (tests, server).
 */
export interface CameraView {
  zoom: number
  x: number
  y: number
}
export const liveView: CameraView = { zoom: 1, x: 0, y: 0 }

/** CSS px inside the canvas -> Figma px (follows the live camera, so input lands where things are drawn). */
export function screenToFigma(px: number, py: number, m: StageMetrics, v: CameraView = liveView): WorldPoint {
  const k = m.scale * v.zoom
  const wx = (px - m.width / 2) / k + v.x
  const wy = -(py - m.height / 2) / k + v.y
  return worldToFigma(wx, wy, m)
}

/** World units -> CSS px inside the canvas. */
/** Figma px -> screen px, through the live camera (debug and tests: where a character is on screen). */
export function figmaToScreen(x: number, y: number, m: StageMetrics, v: CameraView = liveView): WorldPoint {
  const w = figmaToWorld(x, y, m)
  const p = worldToScreen(w.x, w.y, m, v)
  return { x: Math.round(p.x), y: Math.round(p.y) }
}

export function worldToScreen(wx: number, wy: number, m: StageMetrics, v: CameraView = liveView): WorldPoint {
  const k = m.scale * v.zoom
  return { x: m.width / 2 + (wx - v.x) * k, y: m.height / 2 - (wy - v.y) * k }
}

/** Figma-space size to world size (sizes are not compressed). */
export const figmaSize = (px: number): number => px

/** Centre of a Figma rect [x,y,w,h] in Figma px. */
export function rectCentre(r: readonly [number, number, number, number]): WorldPoint {
  return { x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 }
}
