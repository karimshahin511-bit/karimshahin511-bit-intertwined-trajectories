import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../shaders/TrajectoryLineMaterial'
import { paddedSvgTexture } from '../engine/textures'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import { useJourney } from '../state/store'
import { DUST, GRAPH_NODES, NODE0_FRACTION, PARTNER_LINE, PET_LINE, REGIONS, REGION_FILES, type Pt, type RegionName } from './data'
import { GlowPoints } from './GlowPoints'
import { graphView } from './view'
import { CONTRIBUTIONS } from '../narrative/graphContrib'
import { fractionAlong, GRAPH_NODES as NODES } from './data'
import { SCENE_AFFECT, arcFractions, shapeLine, type Stretch } from './affectLine'
import { dbgB } from '../debug'

/** Where the old relationship's stretch of the partner line ends (the Withdrawal node): it fades on a new connection. */
const OLD_RELATION_END = fractionAlong(PARTNER_LINE, GRAPH_NODES[5])

/** The stretch lived in scene s runs from its node to the next one (where the Pet goes after it). */
export function livedStretches(line: Pt[], completed: number[]): Stretch[] {
  const out: Stretch[] = []
  for (const sc of completed) {
    if (sc < 1 || sc > 8) continue
    const a = fractionAlong(line, NODES[sc - 1])
    const b = fractionAlong(line, NODES[sc])
    if (b > a) out.push({ a, b, affect: SCENE_AFFECT[sc] ?? 'neutral' })
  }
  return out
}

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

const REGION_PAD = 120

function RegionLayer({ name, params }: { name: RegionName; params: MutableRefObject<GraphParams> }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }), [])
  const mesh = useRef<THREE.Mesh>(null)
  const alpha = useRef(0)
  const dims = useRef({ w: 450, h: 3050 })
  useEffect(() => {
    let alive = true
    paddedSvgTexture(REGION_FILES[name], 0.5, REGION_PAD, ['Rim'])
      .then((p) => {
        if (!alive) return
        dims.current = { w: p.w, h: p.h }
        mat.map = p.tex
        mat.needsUpdate = true
        if (mesh.current) {
          mesh.current.scale.set(p.w + REGION_PAD * 2, p.h + REGION_PAD * 2, 1)
          mesh.current.position.set(p.w / 2, -p.h / 2, 0)
        }
      })
      .catch((e) => console.warn('[graph] region', name, e))
    return () => {
      alive = false
    }
  }, [name, mat])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((_, dt) => {
    const pr = params.current
    // faculty review (2026-12-10): the timeline's colours were too bright; regions are a quiet wash of light, no rim
    const target = (pr.reached.includes(name) ? 0.55 : pr.next === name ? 0.14 : 0) * pr.regionOpacity
    alpha.current += (target - alpha.current) * (1 - Math.exp(-3 * dt))
    mat.opacity = mat.map ? alpha.current : 0
    if (mesh.current) mesh.current.visible = mat.opacity > 0.003
  })
  return (
    <mesh ref={mesh} renderOrder={1} visible={false}>
      <planeGeometry args={[1, 1]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

function FacetsLayer({ params }: { params: MutableRefObject<GraphParams> }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }), [])
  const mesh = useRef<THREE.Mesh>(null)
  useEffect(() => {
    let alive = true
    paddedSvgTexture('/assets/graph/facets.svg', 1, 40).then((p) => {
      if (!alive) return
      mat.map = p.tex
      mat.needsUpdate = true
      mesh.current?.scale.set(p.w + 80, p.h + 80, 1)
      mesh.current?.position.set(p.w / 2, -p.h / 2, 0)
    })
    return () => {
      alive = false
    }
  }, [mat])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((_, dt) => {
    const on = params.current.reached.includes('Instability') ? params.current.regionOpacity * 0.45 : 0
    mat.opacity += (on - mat.opacity) * (1 - Math.exp(-3 * dt))
    if (mesh.current) mesh.current.visible = !!mat.map && mat.opacity > 0.003
  })
  return (
    <mesh ref={mesh} renderOrder={2} visible={false}>
      <planeGeometry args={[1, 1]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

/**
 * Graph World: two intertwined trajectories, region teardrops, nodes, dust and heads, drawn in
 * symbol space (450x3050) and positioned by `graphView` (anchor + scale). Everything animates from
 * the mutable `params` ref so genesis / graph / reveal can drive it without re-rendering.
 */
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
  const partnerGeo = useMemo(() => {
    const g = new RibbonGeometry(PARTNER_LINE.length)
    g.setPoints(flip(PARTNER_LINE))
    return g
  }, [])
  // the lived stretches are drawn as their emotion's path (affectLine.ts); redrawn only when the story moves on
  const shaped = useMemo(() => {
    const mk = (line: Pt[]) => ({ line, frac: arcFractions(line), out: line.map((p) => ({ ...p })), key: '' })
    return { pet: mk(PET_LINE), partner: mk(PARTNER_LINE) }
  }, [])
  const petMat = useMemo(() => createTrajectoryLineMaterial({ color: '#dbebff', glow: '#cfe3ff' }), [])
  const partnerMat = useMemo(() => createTrajectoryLineMaterial({ color: '#f7b55c', glow: '#ffad45' }), [])
  // the faint full-length roadmap (locked part) and the light each completed beat adds along the lines
  const ghostPet = useMemo(() => createTrajectoryLineMaterial({ color: '#8a9bbf', glow: '#6d7fa6' }), [])
  const ghostPartner = useMemo(() => createTrajectoryLineMaterial({ color: '#a58a6a', glow: '#8a6d4a' }), [])
  const contribs = useMemo(
    () =>
      CONTRIBUTIONS.map((c) => {
        const line = c.line === 'pet' ? PET_LINE : PARTNER_LINE
        const a = fractionAlong(line, NODES[c.from])
        const b = fractionAlong(line, NODES[c.to])
        return { c, a: Math.min(a, b), b: Math.max(a, b), mat: createTrajectoryLineMaterial({ color: c.color, glow: c.glow }), alpha: 0 }
      }),
    [],
  )
  const dust = useMemo(() => new GlowPoints(DUST.length, 0.5), [])
  const halos = useMemo(() => new GlowPoints(GRAPH_NODES.length + 2 + SHAPE_PTS, 1), [])
  const cores = useMemo(() => new GlowPoints(GRAPH_NODES.length + 2 + SHAPE_PTS, 0.18), [])
  const nodeAlpha = useRef<number[]>(GRAPH_NODES.map(() => 0.5))
  const time = useRef(0)

  useEffect(
    () => () => {
      petGeo.dispose()
      partnerGeo.dispose()
      petMat.dispose()
      partnerMat.dispose()
      dust.dispose()
      halos.dispose()
      cores.dispose()
      ghostPet.dispose()
      ghostPartner.dispose()
      contribs.forEach((q) => q.mat.dispose())
    },
    [petGeo, partnerGeo, petMat, partnerMat, dust, halos, cores, ghostPet, ghostPartner, contribs],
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
    for (const [m, op] of [[petMat, 1], [partnerMat, pr.partnerOpacity]] as const) {
      m.uniforms.uHalfWidth.value = half
      m.uniforms.uCoreFrac.value = coreFrac
      m.uniforms.uOpacity.value = op * pr.lineOpacity * v.opacity
      m.uniforms.uTime.value = t
      m.uniforms.uShimmer.value = reduced ? 0 : 0.5
      m.uniforms.uHaloAmount.value = 0.55
    }
    {
      const key = pr.completed.join(',')
      for (const [k, geo] of [['pet', petGeo], ['partner', partnerGeo]] as const) {
        const S = shaped[k]
        if (S.key === key) continue
        S.key = key
        shapeLine(S.line, S.frac, livedStretches(S.line, pr.completed), S.out)
        // the shaped line keeps the base line's parameter (see RibbonGeometry.setPoints)
        geo.setPoints(flip(S.out), undefined, S.out.length, S.frac)
      }
    }
    petMat.uniforms.uProgress.value = pr.petEnd
    petMat.uniforms.uStart.value = pr.petStart
    partnerMat.uniforms.uProgress.value = pr.partnerEnd
    partnerMat.uniforms.uStart.value = 0
    // Faculty review (2026-12-10): as the player opens to a new connection, the line of the old relationship (up to the
    // rejection) fades; the new one carries on from Recovery
    {
      const newConn = useJourney.getState().choice === 'yes' && pr.completed.includes(6)
      const u = partnerMat.uniforms
      u.uFadeTo.value = OLD_RELATION_END
      u.uFadeK.value += ((newConn ? 0.82 : 0) - u.uFadeK.value) * (1 - Math.exp(-(reduced ? 20 : 0.8) * dt))
      dbgB('oldLineFade', { k: u.uFadeK.value })
    }
    // roadmap ghost (the lines not yet reached) and the contributions of completed beats
    for (const [m, op] of [[ghostPet, pr.ghost], [ghostPartner, pr.ghost * 0.8]] as const) {
      m.uniforms.uHalfWidth.value = half * 0.8
      m.uniforms.uCoreFrac.value = coreFrac
      m.uniforms.uOpacity.value = op * v.opacity
      m.uniforms.uTime.value = t
      m.uniforms.uShimmer.value = 0
      m.uniforms.uHaloAmount.value = 0.2
      m.uniforms.uProgress.value = 1
      m.uniforms.uStart.value = 0
    }
    for (const q of contribs) {
      const on = pr.completed.includes(q.c.scene) && pr.growing !== q.c.scene ? 1 : 0
      q.alpha += (on - q.alpha) * (1 - Math.exp(-(reduced ? 20 : 2.4) * dt))
      const m = q.mat
      m.uniforms.uHalfWidth.value = half * q.c.width
      m.uniforms.uCoreFrac.value = Math.min(0.5, coreFrac * 0.8)
      // quieter than before (faculty review: the timeline's colours were too bright); the old relationship's light
      // fades with its line
      m.uniforms.uOpacity.value = q.alpha * q.c.opacity * v.opacity * 0.6
      m.uniforms.uTime.value = t
      m.uniforms.uShimmer.value = reduced ? 0 : 0.25
      m.uniforms.uHaloAmount.value = 0.45
      m.uniforms.uFadeTo.value = OLD_RELATION_END
      m.uniforms.uFadeK.value = q.c.line === 'partner' ? partnerMat.uniforms.uFadeK.value : 0
      m.uniforms.uStart.value = q.a
      // revealed progressively along the stretch as it fades in (chronological: the line fills as the beat is remembered)
      m.uniforms.uProgress.value = q.a + (q.b - q.a) * Math.min(1, q.alpha * 1.05)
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
      // visited scenes glow in their own light; the hovered one swells
      const tint = (done || hot) && graphUi.light[i] ? graphUi.light[i]! : '#ffffff'
      const swell = done ? 1.35 : 1
      halos.set(i, nx, ny, (hot ? 34 : isNext ? 18 + 4 * pulse : 18) * swell, al * (hot ? 0.95 : done ? 0.72 : 0.5), tint)
      cores.set(i, nx, ny, hot ? 6.8 : 4.5, Math.min(1, al * 0.95 + (hot ? 0.2 : 0)), done ? '#ffffff' : '#ffffff')
    })
    // heads
    const hi = GRAPH_NODES.length
    const pet = pr.pet
    const oth = pr.other
    const b = pr.headBoost
    if (pet.pt) {
      halos.set(hi, pet.pt.x, pet.pt.y, 44 * b, pet.opacity * 0.8 * v.opacity, useJourney.getState().petColor ?? '#bfd9ff')
      cores.set(hi, pet.pt.x, pet.pt.y, 11, pet.opacity * v.opacity, '#ffffff')
    } else {
      halos.set(hi, 0, 0, 0, 0, '#fff')
      cores.set(hi, 0, 0, 0, 0, '#fff')
    }
    if (oth.pt) {
      halos.set(hi + 1, oth.pt.x, oth.pt.y, 44 * b, oth.opacity * 0.85 * v.opacity, oth.color)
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
  })

  void NODE0_FRACTION
  return (
    <group ref={root}>
      {REGIONS.map((r) => (
        <RegionLayer key={r} name={r} params={params} />
      ))}
      <FacetsLayer params={params} />
      <primitive object={dust.points} renderOrder={3} />
      <mesh geometry={partnerGeo} renderOrder={3} frustumCulled={false}>
        <primitive object={ghostPartner} attach="material" />
      </mesh>
      <mesh geometry={petGeo} renderOrder={3} frustumCulled={false}>
        <primitive object={ghostPet} attach="material" />
      </mesh>
      <mesh geometry={partnerGeo} renderOrder={4} frustumCulled={false}>
        <primitive object={partnerMat} attach="material" />
      </mesh>
      <mesh geometry={petGeo} renderOrder={5} frustumCulled={false}>
        <primitive object={petMat} attach="material" />
      </mesh>
      {contribs.map((q, i) => (
        <mesh key={i} geometry={q.c.line === 'pet' ? petGeo : partnerGeo} renderOrder={5} frustumCulled={false}>
          <primitive object={q.mat} attach="material" />
        </mesh>
      ))}
      <primitive object={halos.points} renderOrder={6} />
      <primitive object={cores.points} renderOrder={7} />
    </group>
  )
}
