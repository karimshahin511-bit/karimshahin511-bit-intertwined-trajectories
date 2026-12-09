import graph from '../data/figma/graph.json'
import { sampleCubics } from '../shaders/TrajectoryLineMaterial'

/** Symbol space: 450 x 3050 user units (graph.json). On the graph frame it is drawn at 1.5x at (382.5, 24). */
export const SYMBOL = { w: 450, h: 3050 }
export const FRAME_SCALE = 1.5
export const FRAME_ORIGIN = { x: 382.5, y: 24 }

export interface Pt {
  x: number
  y: number
}

const cubic = (l: { path: { start: number[]; cubicSegments: number[][][] } }): Pt[] =>
  sampleCubics(l.path.start as [number, number], l.path.cubicSegments as unknown as [number, number][][], 24)

export const PET_LINE: Pt[] = cubic(graph.lines.petLine as never)
export const PARTNER_LINE: Pt[] = cubic(graph.lines.partnerLine as never)

export interface GraphNode {
  /** Scene id (1..9) entered by this node. */
  scene: number
  label: string
  /** Symbol coordinates. */
  x: number
  y: number
  region: RegionName | null
}

export type RegionName = 'Encounter' | 'Attraction' | 'Connection' | 'Instability' | 'Separation' | 'Equilibrium'

const labels = ['Encounter', 'Curiosity', 'Connection', 'Uncertainty', 'Rejection', 'Withdrawal', 'Real meeting', 'Shared moments', 'Ending']
const regionOf: Array<RegionName | null> = ['Encounter', 'Attraction', 'Connection', 'Instability', 'Separation', null, 'Equilibrium', null, null]

const sym = graph.nodes as Array<{ x: number; y: number }>
// Shared moments / Ending hotspots exist only on the graph frame; convert frame -> symbol.
const fromFrame = (fx: number, fy: number): Pt => ({ x: (fx - FRAME_ORIGIN.x) / FRAME_SCALE, y: (fy - FRAME_ORIGIN.y) / FRAME_SCALE })
const shared = fromFrame(493.5, 4194)
const ending = fromFrame(817.5, 4392)

export const GRAPH_NODES: GraphNode[] = labels.map((label, i) => {
  const p = i < 7 ? sym[i] : i === 7 ? shared : ending
  return { scene: i + 1, label, x: p.x, y: p.y, region: regionOf[i] }
})

/** Index into a polyline (by arc length fraction) closest to a symbol point. */
export function fractionAlong(line: Pt[], p: Pt): number {
  let best = 0
  let bestD = Infinity
  let total = 0
  const cum = [0]
  for (let i = 1; i < line.length; i++) {
    total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)
    cum.push(total)
  }
  for (let i = 0; i < line.length; i++) {
    const d = Math.hypot(line[i].x - p.x, line[i].y - p.y)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return total > 0 ? cum[best] / total : 0
}

/** The point at an arc-length fraction (0..1) along a polyline. */
export function pointAt(line: Pt[], f: number): Pt {
  const cum = cumOf(line)
  const total = cum[cum.length - 1]
  const d = Math.min(1, Math.max(0, f)) * total
  let i = 1
  while (i < line.length - 1 && cum[i] < d) i++
  const seg = cum[i] - cum[i - 1]
  const u = seg > 0 ? (d - cum[i - 1]) / seg : 0
  return { x: line[i - 1].x + (line[i].x - line[i - 1].x) * u, y: line[i - 1].y + (line[i].y - line[i - 1].y) * u }
}
const cums = new WeakMap<Pt[], number[]>()
function cumOf(line: Pt[]): number[] {
  let c = cums.get(line)
  if (!c) {
    c = [0]
    for (let i = 1; i < line.length; i++) c.push(c[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y))
    cums.set(line, c)
  }
  return c
}

export const NODE0_FRACTION = fractionAlong(PET_LINE, GRAPH_NODES[0])

export const REGION_FILES: Record<RegionName, string> = {
  Encounter: '/assets/graph/region-encounter.svg',
  Attraction: '/assets/graph/region-attraction.svg',
  Connection: '/assets/graph/region-connection.svg',
  Instability: '/assets/graph/region-instability.svg',
  Separation: '/assets/graph/region-separation.svg',
  Equilibrium: '/assets/graph/region-equilibrium.svg',
}
export const REGIONS: RegionName[] = ['Encounter', 'Attraction', 'Connection', 'Instability', 'Separation', 'Equilibrium']

/** Region state after n scenes are complete (graph.json statesAfterScene). */
export function regionsAfter(n: number): { reached: RegionName[]; next: RegionName | null } {
  const table: Array<{ reached: RegionName[]; next: RegionName | null }> = [
    { reached: [], next: 'Encounter' },
    { reached: ['Encounter'], next: 'Attraction' },
    { reached: ['Encounter', 'Attraction'], next: 'Connection' },
    { reached: ['Encounter', 'Attraction', 'Connection'], next: 'Instability' },
    { reached: ['Encounter', 'Attraction', 'Connection', 'Instability'], next: 'Separation' },
    { reached: ['Encounter', 'Attraction', 'Connection', 'Instability', 'Separation'], next: null },
    { reached: ['Encounter', 'Attraction', 'Connection', 'Instability', 'Separation'], next: 'Equilibrium' },
    { reached: [...REGIONS], next: null },
    { reached: [...REGIONS], next: null },
    { reached: [...REGIONS], next: null },
  ]
  return table[Math.max(0, Math.min(9, n))]
}

export interface Dust {
  x: number
  y: number
  r: number
  color: string
  alpha: number
}
export const DUST: Dust[] = (graph.dust.particles as Array<{ x: number; y: number; r: number; fill: string; opacity: number }>).map((d) => ({
  x: d.x, y: d.y, r: d.r, color: d.fill, alpha: d.opacity,
}))

/** Head position (symbol units) for n completed scenes: the node of the next scene. */
export function headPoint(n: number): Pt {
  const node = GRAPH_NODES[Math.max(0, Math.min(GRAPH_NODES.length - 1, n))]
  return { x: node.x, y: node.y }
}

export const REGION_PALETTE = graph.regions.palette
