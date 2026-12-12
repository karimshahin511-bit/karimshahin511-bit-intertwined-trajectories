import graph from '../data/figma/graph.json'
import { sampleCubics } from '../shaders/TrajectoryLineMaterial'
import { JOURNEY_BOUNDS, NODE_POINTS, PARTNER_JOURNEY, PET_JOURNEY } from './journeyPath'

/** The Graph World is drawn at 1.5x (symbol units -> Figma px), like the original graph frame. */
export const FRAME_SCALE = 1.5
/** The original Figma graph frame (vertical symbol, 450 x 3050) is drawn at (382.5, 24). */
export const FRAME_ORIGIN = { x: 382.5, y: 24 }
/** Bounds of the emotional chart (journeyPath.ts): time runs along x, feeling along y (up = light). */
export const SYMBOL = JOURNEY_BOUNDS

export interface Pt {
  x: number
  y: number
}

const cubic = (l: { path: { start: number[]; cubicSegments: number[][][] } }): Pt[] =>
  sampleCubics(l.path.start as [number, number], l.path.cubicSegments as unknown as [number, number][][], 24)

/** The original Figma trajectories (vertical): still the authored, irregular path the Other leads in Curiosity. */
export const FIGMA_PET_LINE: Pt[] = cubic(graph.lines.petLine as never)
export const FIGMA_PARTNER_LINE: Pt[] = cubic(graph.lines.partnerLine as never)

/** The Graph World lines: the emotional chart of the group sketch (journeyPath.ts). */
export const PET_LINE: Pt[] = PET_JOURNEY.pts
export const PARTNER_LINE: Pt[] = PARTNER_JOURNEY.pts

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
/** Node positions on the original Figma graph (for the scenes that still use its authored lines). */
export const FIGMA_NODES: Pt[] = labels.map((_, i) => (i < 7 ? sym[i] : i === 7 ? fromFrame(493.5, 4194) : fromFrame(817.5, 4392)))

export const GRAPH_NODES: GraphNode[] = labels.map((label, i) => {
  const p = NODE_POINTS[i]
  return { scene: i + 1, label, x: p.x, y: p.y, region: regionOf[i] }
})

/** Arc-length fraction of node i (0..8) on the Pet's or the Partner's line (exact: the lines are built through them). */
export function nodeFraction(line: 'pet' | 'partner', i: number): number {
  const j = Math.max(0, Math.min(8, i))
  const J = line === 'pet' ? PET_JOURNEY : PARTNER_JOURNEY
  return cumOf(J.pts)[J.nodeIdx[j]] / cumOf(J.pts)[J.pts.length - 1]
}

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

export const NODE0_FRACTION = nodeFraction('pet', 0)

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
/** Faint dust over the chart (seeded, so it is the same every visit), in the palette of the original graph's dust. */
const DUST_COLOURS = Array.from(new Set((graph.dust.particles as Array<{ fill: string }>).map((d) => d.fill)))
export const DUST: Dust[] = (() => {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const b = JOURNEY_BOUNDS
  return Array.from({ length: 90 }, () => ({
    x: b.x0 - 80 + rnd() * (b.w + 160),
    y: b.y0 - 140 + rnd() * (b.h + 280),
    r: 0.6 + rnd() * 1.6,
    color: DUST_COLOURS[Math.floor(rnd() * DUST_COLOURS.length)] ?? '#ffffff',
    alpha: 0.2 + rnd() * 0.5,
  }))
})()

/** Head position (symbol units) for n completed scenes: the node of the next scene. */
export function headPoint(n: number): Pt {
  const node = GRAPH_NODES[Math.max(0, Math.min(GRAPH_NODES.length - 1, n))]
  return { x: node.x, y: node.y }
}

export const REGION_PALETTE = graph.regions.palette
