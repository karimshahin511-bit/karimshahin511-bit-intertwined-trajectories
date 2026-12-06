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
