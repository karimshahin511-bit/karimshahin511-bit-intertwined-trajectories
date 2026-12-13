import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../shaders/TrajectoryLineMaterial'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import { useJourney } from '../state/store'
import { DUST, GRAPH_NODES, PET_LINE, type Pt, type RegionName } from './data'
import { GlowPoints } from './GlowPoints'
import { graphView } from './view'
import { MEETINGS, NEW_PARTNER_PTS, OLD_DRIFT_FRACTION, OLD_OTHER_PTS, PET_JOURNEY, partnerSplit } from './journeyPath'
import { SCENE_LIGHT } from '../narrative/graphContrib'
import { dbgB } from '../debug'


export interface GraphParams {
  /** Which regions are lit ('reached') or previewed ('next'). */
  reached: RegionName[]
  next: RegionName | null
  /** Visible part of the Pet line, as arc-length fraction [start, end]. */
  petStart: number
  petEnd: number
  partnerOpacity: number
  lineOpacity: number
  dustOpacity: number
  regionOpacity: number
  /** Nodes: scene ids completed, and the scene that is next. */
  completed: number[]
  nextScene: number | null
  nodeOpacity: number
  /** Heads (symbol units). */
  pet: { pt: Pt | null; opacity: number }
  other: { pt: Pt | null; opacity: number; color: string; core: string }
  /** Extra faint emphasis on the head glow. */
  headBoost: number
  /** Revealed part of the Partner line (arc-length fraction, 0..1). */
  partnerEnd: number
  /** 0..1 faint full-length roadmap of both lines (the part not yet reached). */
  ghost: number
  /** Scene ids that are still locked (their nodes are dimmed). */
  locked: number[]
  /** The scene whose stretch is being drawn right now (its emotion lights up once the line has arrived). */
  growing: number | null
}

export function defaultGraphParams(): GraphParams {
  return {
    reached: [],
    next: 'Encounter',
    petStart: 0,
    petEnd: 1,
    partnerOpacity: 1,
    lineOpacity: 1,
    dustOpacity: 1,
    regionOpacity: 1,
    completed: [],
    nextScene: 1,
    nodeOpacity: 1,
    pet: { pt: null, opacity: 1 },
    other: { pt: null, opacity: 1, color: '#7a70d6', core: '#e5e0ff' },
    headBoost: 1,
    partnerEnd: 1,
    ghost: 0,
    locked: [],
    growing: null,
  }
}

/** Mutable UI state shared with the DOM node buttons (hover/focus feedback). */
export const graphUi = {
  hover: -1,
  focus: -1,
  /** Node the pointer is magnetically drawn to (within reach, no button hover needed), or -1. */
  near: -1,
  /** Per-node magnetic pull toward the pointer, Figma px (eased by the DOM layer). */
  pull: GRAPH_NODES.map(() => ({ x: 0, y: 0 })),
  /** Per-node scene light colour (loaded from the poster on hover / when visited). */
  light: GRAPH_NODES.map(() => null as string | null),
  /** Where the Pet's head rests (symbol units), for its name tag. */
  head: null as Pt | null,
}
/** The node the hover / focus / magnet currently points at. */
export const hotNode = () => (graphUi.hover >= 0 ? graphUi.hover : graphUi.focus >= 0 ? graphUi.focus : graphUi.near)

const flip = (pts: Pt[]): Pt[] => pts.map((p) => ({ x: p.x, y: -p.y }))

/**
 * Graph World: the emotional chart of the two trajectories (journeyPath.ts), nodes, dust, heads and the lights the two
 * form where they meet, drawn in symbol space and positioned by `graphView` (anchor + scale). Everything animates from
 * the mutable `params` ref so genesis / graph / reveal can drive it without re-rendering.
 */
/** Haze lights per episode (the scene's own light behind its part of the path). */
const WASH_PTS = 5
/** Points of the player's own outline drawn at the Pet's head (every 7th vertex of the 56-point contour). */
const SHAPE_PTS = 8

export function GraphWorld({ params }: { params: MutableRefObject<GraphParams> }) {
  const root = useRef<THREE.Group>(null)
  const gl = useThree((s) => s.gl)

  const petGeo = useMemo(() => {
    const g = new RibbonGeometry(PET_LINE.length)
    g.setPoints(flip(PET_LINE))
    return g
  }, [])
  // two people, two lines: the first person's ends at the rejection and drifts away; the new partner's is its own
  const oldGeo = useMemo(() => {
    const g = new RibbonGeometry(OLD_OTHER_PTS.length)
    g.setPoints(flip(OLD_OTHER_PTS))
    return g
  }, [])
  const partnerGeo = useMemo(() => {
    const g = new RibbonGeometry(NEW_PARTNER_PTS.length)
    g.setPoints(flip(NEW_PARTNER_PTS))
    return g
  }, [])
  const petMat = useMemo(() => createTrajectoryLineMaterial({ color: '#dbebff', glow: '#cfe3ff' }), [])
  // one colour per character: the first person violet (as their light), the new partner rose (as theirs)
  const oldMat = useMemo(() => createTrajectoryLineMaterial({ color: '#a79cf2', glow: '#7a70d6' }), [])
  const partnerMat = useMemo(() => createTrajectoryLineMaterial({ color: '#f59ab4', glow: '#ff7fa3' }), [])
  // the faint full-length roadmap (locked part) and the light each completed beat adds along the lines
  const ghostPet = useMemo(() => createTrajectoryLineMaterial({ color: '#8a9bbf', glow: '#6d7fa6' }), [])
  const ghostPartner = useMemo(() => createTrajectoryLineMaterial({ color: '#a57a8a', glow: '#8a5d6d' }), [])
  const ghostOld = useMemo(() => createTrajectoryLineMaterial({ color: '#8580b0', glow: '#6a6496' }), [])
  // the soft, blurred light around each line (the look of the whole experience: light seen through a haze)
  const petBloom = useMemo(() => createTrajectoryLineMaterial({ color: '#9cc3ff', glow: '#9cc3ff' }), [])
  const partnerBloom = useMemo(() => createTrajectoryLineMaterial({ color: '#ff9fbb', glow: '#ff7fa3' }), [])
  const oldBloom = useMemo(() => createTrajectoryLineMaterial({ color: '#9a8ff0', glow: '#7a70d6' }), [])
  // lines that begin or end on their own fade gently in and out (never cut off): the first person's line fades out
  // over its drift, the new partner's fades in from nothing, and every line fades in from the far left
  useEffect(() => {
    for (const m of [petMat, petBloom, ghostPet]) m.uniforms.uFadeIn.value = 0.04
    for (const m of [oldMat, oldBloom, ghostOld]) {
      m.uniforms.uFadeIn.value = 0.06
      m.uniforms.uFadeOut.value = OLD_DRIFT_FRACTION
    }
    for (const m of [partnerMat, partnerBloom, ghostPartner]) m.uniforms.uFadeIn.value = 0.3
  }, [petMat, petBloom, ghostPet, oldMat, oldBloom, ghostOld, partnerMat, partnerBloom, ghostPartner])
  // each episode is lit by its own scene's light: a soft haze behind its part of the path (the line keeps its colour)
  const washes = useMemo(() => new GlowPoints(8 * WASH_PTS, 1), [])
  const washAlpha = useRef<number[]>(Array.from({ length: 8 }, () => 0))
  const dust = useMemo(() => new GlowPoints(DUST.length, 0.5), [])
  const halos = useMemo(() => new GlowPoints(GRAPH_NODES.length + 2 + SHAPE_PTS, 1), [])
  const cores = useMemo(() => new GlowPoints(GRAPH_NODES.length + 2 + SHAPE_PTS, 0.18), [])
  // each lived node is a small four-point star (the GlowLab look)
  const stars = useMemo(() => new GlowPoints(GRAPH_NODES.length, 1, true), [])
  // the lights the two form where they meet (group sketch): halo in the episode's light, a warm white heart
  const meetHalo = useMemo(() => new GlowPoints(MEETINGS.length * 2, 1), [])
  const meetAlpha = useRef<number[]>(MEETINGS.map(() => 0))
  const nodeAlpha = useRef<number[]>(GRAPH_NODES.map(() => 0.5))
  const time = useRef(0)
  const fadeOld = useRef(0)

  useEffect(
    () => () => {
      petGeo.dispose()
      partnerGeo.dispose()
      petMat.dispose()
      partnerMat.dispose()
      dust.dispose()
      halos.dispose()
      cores.dispose()
      meetHalo.dispose()
      ghostPet.dispose()
      ghostPartner.dispose()
      petBloom.dispose()
      partnerBloom.dispose()
      oldGeo.dispose()
      oldMat.dispose()
      ghostOld.dispose()
      oldBloom.dispose()
      washes.dispose()
      stars.dispose()
    },
    [petGeo, partnerGeo, petMat, partnerMat, dust, halos, cores, meetHalo, ghostPet, ghostPartner, petBloom, partnerBloom, washes, oldGeo, oldMat, ghostOld, oldBloom, stars],
  )

  useFrame((_, dt) => {
    const g = root.current
    if (!g) return
    const pr = params.current
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    if (!useJourney.getState().paused) time.current += dt
    const t = time.current
    const v = graphView
    const a = figmaToWorld(v.ax, v.ay, st)
    g.position.set(a.x - v.s * v.fx, a.y + v.s * v.fy, 0)
    g.scale.set(v.s, v.s, 1)
    g.visible = v.opacity > 0.003
    const px = v.s * st.scale * gl.getPixelRatio()
    // keep hairlines >= ~1.6 css px at pull-back zoom levels
    const half = Math.max(9, 3.2 / (v.s * st.scale))
    const coreFrac = Math.min(0.5, Math.max(0.1, Math.max(0.85, 1.2 / (v.s * st.scale)) / half))
    // as the player opens to a new connection the first person's line steps back to a faint memory
    const newConn = useJourney.getState().choice === 'yes' && pr.completed.includes(6)
    fadeOld.current += ((newConn ? 0.75 : 0) - fadeOld.current) * (1 - Math.exp(-(reduced ? 20 : 0.8) * dt))
    dbgB('oldLineFade', { k: fadeOld.current })
    for (const [m, op] of [[petMat, 1], [partnerMat, pr.partnerOpacity], [oldMat, pr.partnerOpacity * (1 - fadeOld.current)]] as const) {
      m.uniforms.uHalfWidth.value = half
      m.uniforms.uCoreFrac.value = coreFrac
      m.uniforms.uOpacity.value = op * pr.lineOpacity * v.opacity
      m.uniforms.uTime.value = t
      m.uniforms.uShimmer.value = 0
      m.uniforms.uHaloAmount.value = 0.7
      // simple light (group review): a soft line, brightest at the head like a shooting star's trail, the older light dimmer
      m.uniforms.uTail.value = 1
      m.uniforms.uTailLen.value = 0.14
      m.uniforms.uHeadGlow.value = 0.5
      m.uniforms.uFringe.value = 0.55
    }
    petMat.uniforms.uProgress.value = pr.petEnd
    petMat.uniforms.uStart.value = pr.petStart
    const split = partnerSplit(pr.partnerEnd)
    partnerMat.uniforms.uProgress.value = split.neo
    partnerMat.uniforms.uStart.value = 0
    oldMat.uniforms.uProgress.value = split.old
    oldMat.uniforms.uStart.value = 0
    for (const [m, src] of [[petBloom, petMat], [partnerBloom, partnerMat], [oldBloom, oldMat]] as const) {
      const u = m.uniforms
      u.uHalfWidth.value = half * 3
      u.uCoreFrac.value = 0.02
      u.uHaloAmount.value = 0.35
      u.uOpacity.value = src.uniforms.uOpacity.value
      u.uProgress.value = src.uniforms.uProgress.value
      u.uStart.value = src.uniforms.uStart.value
      u.uTail.value = 1
      u.uTailLen.value = 0.14
      u.uTime.value = t
    }
    // the light of each lived episode, a haze behind its part of the path
    for (let sc = 1; sc <= 8; sc++) {
      const lived = pr.completed.includes(sc) && pr.growing !== sc ? 1 : 0
      washAlpha.current[sc - 1] += (lived - washAlpha.current[sc - 1]) * (1 - Math.exp(-(reduced ? 20 : 1.4) * dt))
      const al = washAlpha.current[sc - 1] * v.opacity * pr.lineOpacity
      const i0 = PET_JOURNEY.nodeIdx[sc - 1]
      const i1 = PET_JOURNEY.nodeIdx[sc]
      const light = SCENE_LIGHT[sc]
      for (let k = 0; k < WASH_PTS; k++) {
        const q = PET_JOURNEY.pts[Math.round(i0 + ((k + 0.5) / WASH_PTS) * (i1 - i0))]
        const br = reduced ? 1 : 1 + 0.08 * Math.sin(t * 0.7 + sc * 1.9 + k)
        washes.set((sc - 1) * WASH_PTS + k, q.x, q.y, 140 * br, al * 0.07, light.glow)
      }
    }
    washes.commit(px)
    // roadmap ghost (the lines not yet reached) and the contributions of completed beats
    for (const [m, op] of [[ghostPet, pr.ghost], [ghostPartner, pr.ghost * 0.8], [ghostOld, pr.ghost * 0.6 * (1 - fadeOld.current)]] as const) {
      m.uniforms.uHalfWidth.value = half * 0.8
      m.uniforms.uCoreFrac.value = coreFrac
      m.uniforms.uOpacity.value = op * v.opacity
      m.uniforms.uTime.value = t
      m.uniforms.uShimmer.value = 0
      m.uniforms.uHaloAmount.value = 0.2
      m.uniforms.uProgress.value = 1
      m.uniforms.uStart.value = 0
    }
    // dust
    for (let i = 0; i < DUST.length; i++) {
      const d = DUST[i]
      const dr = reduced ? 0 : Math.sin(t * 0.25 + i * 1.7) * 2.2
      const dd = reduced ? 0 : Math.cos(t * 0.21 + i * 2.3) * 2.2
      dust.set(i, d.x + dr, d.y + dd, d.r * 2.2, d.alpha * pr.dustOpacity * v.opacity * 1.6, d.color)
    }
    dust.commit(px)

    // nodes
    const pulse = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(t * 2.2)
    GRAPH_NODES.forEach((n, i) => {
      const done = pr.completed.includes(n.scene)
      const isNext = pr.nextScene === n.scene
      const hot = hotNode() === i
      const locked = pr.locked.includes(n.scene)
      const target = (done ? 1 : isNext ? 0.75 + 0.25 * pulse : locked ? 0.18 : 0.5) * pr.nodeOpacity * v.opacity
      nodeAlpha.current[i] += (target - nodeAlpha.current[i]) * (1 - Math.exp(-8 * dt))
      const al = nodeAlpha.current[i]
      const pull = graphUi.pull[i]
      const nx = n.x + pull.x / v.s
      const ny = n.y + pull.y / v.s
      // lived nodes are white (one colour per character on the chart); the hovered one swells in its scene light
      const tint = hot && graphUi.light[i] ? graphUi.light[i]! : '#ffffff'
      const swell = done ? 1.35 : 1
      halos.set(i, nx, ny, (hot ? 34 : isNext ? 18 + 4 * pulse : 18) * swell, al * (hot ? 0.95 : done ? 0.72 : 0.5), tint)
      cores.set(i, nx, ny, hot ? 6.8 : 4.5, Math.min(1, al * 0.95 + (hot ? 0.2 : 0)), done ? '#ffffff' : '#ffffff')
      stars.set(i, nx, ny, (hot ? 44 : done ? 34 : 24) * (reduced ? 1 : 1 + 0.06 * Math.sin(t * 1.3 + i)), al * (done || hot ? 0.95 : 0.5), '#ffffff')
    })
    // heads
    const hi = GRAPH_NODES.length
    const pet = pr.pet
    const oth = pr.other
    const b = pr.headBoost
    if (pet.pt) {
      halos.set(hi, pet.pt.x, pet.pt.y, 82 * b, pet.opacity * 0.7 * v.opacity, useJourney.getState().petColor ?? '#bfd9ff')
      cores.set(hi, pet.pt.x, pet.pt.y, 11, pet.opacity * v.opacity, '#ffffff')
    } else {
      halos.set(hi, 0, 0, 0, 0, '#fff')
      cores.set(hi, 0, 0, 0, 0, '#fff')
    }
    if (oth.pt) {
      halos.set(hi + 1, oth.pt.x, oth.pt.y, 82 * b, oth.opacity * 0.75 * v.opacity, oth.color)
      cores.set(hi + 1, oth.pt.x, oth.pt.y, 11, oth.opacity * v.opacity, oth.core)
    } else {
      halos.set(hi + 1, 0, 0, 0, 0, '#fff')
      cores.set(hi + 1, 0, 0, 0, 0, '#fff')
    }
    // the player's own shape: a ring of small lights around the Pet head (an elastic Pet stays itself in the graph)
    const shape = useJourney.getState().petShape
    const so = hi + 2
    for (let k = 0; k < SHAPE_PTS; k++) {
      if (shape && pet.pt) {
        const vi = k * 7
        const sc = 16
        halos.set(so + k, pet.pt.x + shape[vi * 2] * sc, pet.pt.y - shape[vi * 2 + 1] * sc, 7, pet.opacity * 0.5 * v.opacity, '#bfd9ff')
        cores.set(so + k, pet.pt.x + shape[vi * 2] * sc, pet.pt.y - shape[vi * 2 + 1] * sc, 2.6, pet.opacity * 0.9 * v.opacity, '#ffffff')
      } else {
        halos.set(so + k, 0, 0, 0, 0, '#fff')
        cores.set(so + k, 0, 0, 0, 0, '#fff')
      }
    }
    halos.commit(px)
    cores.commit(px)
    stars.commit(px)

    // a light where they meet (one warm light, the same every time): formed once the node is lived; the old relationship's lights fade with its line
    MEETINGS.forEach((i, k) => {
      const n = GRAPH_NODES[i]
      const lived = pr.completed.includes(i) && pr.growing !== i
      meetAlpha.current[k] += ((lived ? 1 : 0) - meetAlpha.current[k]) * (1 - Math.exp(-(reduced ? 20 : 1.6) * dt))
      const al = meetAlpha.current[k] * (i <= 5 ? 1 - fadeOld.current : 1) * v.opacity * pr.lineOpacity
      const breathe = reduced ? 1 : 1 + 0.12 * Math.sin(t * 1.6 + k * 1.3)
      meetHalo.set(k * 2, n.x, n.y, 96 * breathe * (0.4 + 0.6 * meetAlpha.current[k]), al * 0.5, '#ffc98a')
      meetHalo.set(k * 2 + 1, n.x, n.y, 30 * breathe, al * 0.9, '#fff1d6')
    })
    meetHalo.commit(px)
    dbgB('graphMeet', MEETINGS.map((i, k) => [i, +meetAlpha.current[k].toFixed(2)]))
  })

  return (
    <group ref={root}>
      <primitive object={washes.points} renderOrder={2} />
      <mesh geometry={oldGeo} renderOrder={2} frustumCulled={false}>
        <primitive object={oldBloom} attach="material" />
      </mesh>
      <mesh geometry={partnerGeo} renderOrder={2} frustumCulled={false}>
        <primitive object={partnerBloom} attach="material" />
      </mesh>
      <mesh geometry={petGeo} renderOrder={2} frustumCulled={false}>
        <primitive object={petBloom} attach="material" />
      </mesh>
      <primitive object={dust.points} renderOrder={3} />
      <primitive object={meetHalo.points} renderOrder={3} />
      <mesh geometry={oldGeo} renderOrder={3} frustumCulled={false}>
        <primitive object={ghostOld} attach="material" />
      </mesh>
      <mesh geometry={partnerGeo} renderOrder={3} frustumCulled={false}>
        <primitive object={ghostPartner} attach="material" />
      </mesh>
      <mesh geometry={petGeo} renderOrder={3} frustumCulled={false}>
        <primitive object={ghostPet} attach="material" />
      </mesh>
      <mesh geometry={oldGeo} renderOrder={4} frustumCulled={false}>
        <primitive object={oldMat} attach="material" />
      </mesh>
      <mesh geometry={partnerGeo} renderOrder={4} frustumCulled={false}>
        <primitive object={partnerMat} attach="material" />
      </mesh>
      <mesh geometry={petGeo} renderOrder={5} frustumCulled={false}>
        <primitive object={petMat} attach="material" />
      </mesh>
      {/* group review (2026-12-12): one colour per character keeps the chart readable; the episodes' own lights are no longer drawn on the lines */}
      <primitive object={halos.points} renderOrder={6} />
      <primitive object={cores.points} renderOrder={7} />
      <primitive object={stars.points} renderOrder={7} />
    </group>
  )
}
