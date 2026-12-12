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

export const GRAPH_ZOOM_MIN = 0.4
export const GRAPH_ZOOM_MAX = 2.4

/**
 * What the player did to the camera (Graph World direct manipulation). Offsets are relative to the resting camera on
 * the head node: `px` pans along time (symbol units), `sy` moves the chart up or down (Figma px), `zoom` multiplies the
 * frame scale. Velocities carry inertia after release.
 */
export const graphNav = {
  px: 0,
  sy: 0,
  zoom: 1,
  vpx: 0,
  vsy: 0,
  dragging: false,
  /** Seconds (performance.now()/1000) of the last interaction. */
  last: -1e9,
}

export function resetGraphNav(): void {
  graphNav.px = 0
  graphNav.sy = 0
  graphNav.zoom = 1
  graphNav.vpx = 0
  graphNav.vsy = 0
  graphNav.dragging = false
  graphNav.last = -1e9
}

/**
 * Zoom by `factor` keeping the symbol point under the screen position (X, Y in Figma px) fixed. The camera puts the
 * symbol column (head + px) at screen column anchorX and the level line (y = 0) at row anchorY + sy. Pure maths.
 */
export function zoomAbout(nav: typeof graphNav, factor: number, X: number, Y: number, frameScale: number, anchorX: number, anchorY: number): void {
  const z = Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, nav.zoom * factor))
  if (z === nav.zoom) return
  const s1 = frameScale * nav.zoom
  const s2 = frameScale * z
  // along time: X = anchorX + (p.x - focus) * s, focus = head + px  =>  keep p.x under X
  nav.px += (X - anchorX) / s1 - (X - anchorX) / s2
  // up and down: Y = anchorY + sy + p.y * s  =>  keep p.y under Y
  const py = (Y - anchorY - nav.sy) / s1
  nav.sy = Y - anchorY - py * s2
  nav.zoom = z
}
