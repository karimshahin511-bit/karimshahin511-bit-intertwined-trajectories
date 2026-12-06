/** Shared, mutable graph view (read by DOM node buttons every frame). Symbol units -> screen. */
export interface GraphView {
  /** Symbol point that sits at the screen anchor. */
  fx: number
  fy: number
  /** Where that point appears, in Figma px. */
  ax: number
  ay: number
  /** Symbol -> design px scale (1.5 on the graph frame). */
  s: number
  /** 0..1 */
  opacity: number
}
export const graphView: GraphView = { fx: 262, fy: 330, ax: 776, ay: 519, s: 1.5, opacity: 1 }

export const GRAPH_ZOOM_MIN = 0.55
export const GRAPH_ZOOM_MAX = 2.4

/**
 * What the player did to the camera (Graph World direct manipulation). Offsets are relative to the resting
 * camera on the head node: `sx` horizontal pan in Figma px, `py` vertical pan in symbol units, `zoom` multiplies
 * the frame scale. Velocities carry inertia after release.
 */
export const graphNav = {
  sx: 0,
  py: 0,
  zoom: 1,
  vsx: 0,
  vpy: 0,
  dragging: false,
  /** Seconds (performance.now()/1000) of the last interaction. */
  last: -1e9,
}

export function resetGraphNav(): void {
  graphNav.sx = 0
  graphNav.py = 0
  graphNav.zoom = 1
  graphNav.vsx = 0
  graphNav.vpy = 0
  graphNav.dragging = false
  graphNav.last = -1e9
}

/** Zoom by `factor` keeping the symbol point under the screen position (X, Y in Figma px) fixed. Pure maths on the nav state. */
export function zoomAbout(nav: typeof graphNav, factor: number, X: number, Y: number, frameScale: number, originX: number, anchorY: number): void {
  const z = Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, nav.zoom * factor))
  if (z === nav.zoom) return
  const s1 = frameScale * nav.zoom
  const s2 = frameScale * z
  // symbol x under the pointer: X = originX + p.x*s + sx   =>   keep it after the scale change
  const px = (X - originX - nav.sx) / s1
  nav.sx = X - originX - px * s2
  // symbol y offset from the focus: (Y - anchorY)/s  (the focus row stays pinned to anchorY, so shift py)
  nav.py += (Y - anchorY) / s1 - (Y - anchorY) / s2
  nav.zoom = z
}
