import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CharacterSprite, OtherFigure, PET_STATES, type CharacterHandle, type CharacterLook } from '../../characters'
import { getStage } from '../../engine/metrics'
import { relational } from '../../engine/relational'
import { useJourney } from '../../state/store'
import { GlowLayer, dbgB, type Put } from '../kit'

/**
 * SOCIAL COMPARISON (post-rejection beat, non-interactive). While the protagonist's environment collapses, the original
 * Other is glimpsed in a peripheral corner, moving in coordination with another entity, their luminous fields interacting.
 * It is the Pet's subjective perception of exclusion, not a statement that the Other is happier with someone else.
 *
 * Owned by the optical & motion work; mounted and driven by the Rejection scene (the narrative work).
 * Contract (Figma px, 1440 x 900 frame):
 *  - `progress()` 0..1: 0 = not shown; it rises over the beat (appear, coordinate, recede) and returns to 0 when it ends;
 *  - `corner`: where the pair is glimpsed (default: top-right periphery);
 *  - `petAt()`: the protagonist's position, so gaze / light can lead the eye from the Pet to the corner and back.
 * Renders nothing when progress is 0. Reduced motion: the pair crossfades in place, no travelling motion.
 *
 * What is seen:
 *  - the ORIGINAL Other (the violet figure, its own art and motion) with ANOTHER light creature of the Pet's kind (group
 *    review 2026-12-12: not a strange light, a rival the Pet recognises): the Pet's own body art, glowing in a palette
 *    colour that is not the Pet's, happy, smaller than the Pet and kept soft (a perception, not a fact);
 *  - coordinated, contingent motion: they turn about one point opposite each other, and what starts as two loose rhythms
 *    locks into one (phase-locked drift; after Heider & Simmel and Roberti et al. 2024, coordinated contingent motion reads
 *    as affiliation: a design hypothesis, not a claimed effect);
 *  - their fields overlap and merge into one small shared glow, the way the shared light grew in Connection;
 *  - steady, symmetric and slow: their calm is the contrast with the Pet's unstable shape and fading light;
 *  - a faint lead of the Pet's own light travels from the Pet toward the corner first, so the eye follows; then the pair
 *    recedes into the corner and fades as the beat ends.
 */
export interface SocialComparisonProps {
  progress: () => number
  corner?: { x: number; y: number }
  petAt?: () => { x: number; y: number }
}

const DEFAULT_CORNER = { x: 1205, y: 190 }
/** The Other's frame height here: well under the Pet's (192 in Rejection). */
const OTHER_SIZE = 118
/** Half the distance between the two (Figma px); the ellipse they turn on is seen slightly from above, like Connection's loop. */
const ORBIT_R = 62
const ORBIT_ASPECT = 0.62
/** Angular speed of their shared turn (rad/s): slow and steady. */
const ORBIT_W = 0.42
const LEAD_BEADS = 7
/** Palette candidates for the other light (Pet colour choices that read clearly against the violet): never the Pet's own. */
const ENTITY_COLOURS = ['#7fe0d0', '#e699a6', '#8fb4ff']
const OTHER_GLOW = '#7a70d6'
/** The rival's frame size: a little smaller than the Other here, well under the Pet. */
const RIVAL_SIZE = 96
const SHARED = '#bfe6e0'

const smooth = (u: number) => {
  const x = Math.min(1, Math.max(0, u))
  return x * x * (3 - 2 * x)
}

export function SocialComparison({ progress, corner = DEFAULT_CORNER, petAt }: SocialComparisonProps) {
  const [on, setOn] = useState(false)
  const onRef = useRef(false)
  useFrame(() => {
    const now = progress() > 0
    if (now !== onRef.current) {
      onRef.current = now
      setOn(now)
    }
  })
  return on ? <Pair progress={progress} corner={corner} petAt={petAt} /> : null
}

function Pair({ progress, corner, petAt }: Required<Pick<SocialComparisonProps, 'progress' | 'corner'>> & Pick<SocialComparisonProps, 'petAt'>) {
  const otherRef = useRef<CharacterHandle>(null)
  const rivalRef = useRef<CharacterHandle>(null)
  const drive = useRef({ x: corner.x, y: corner.y, size: OTHER_SIZE, opacity: 0 })
  const rival = useRef({ x: corner.x, y: corner.y, size: RIVAL_SIZE, opacity: 0 })
  const S = useRef({ t: 0, vis: 0, lock: 0, recede: 0, lead: 0, ex: corner.x, ey: corner.y, cx: corner.x, cy: corner.y, ox: corner.x, oy: corner.y })
  const [entityColour] = useState(() => {
    const own = (useJourney.getState().petColor ?? relational.ownColor).toLowerCase()
    return ENTITY_COLOURS.find((c) => c !== own) ?? ENTITY_COLOURS[0]
  })
  // the rival: the Pet's own kind, content (its connected art), in its own colour
  const [rivalLook] = useState<CharacterLook>(() => ({ ...PET_STATES.connected, glow: entityColour, energy: 0.75 }))

  useFrame((_, dtRaw) => {
    const s = S.current
    const st = useJourney.getState()
    const reduced = st.settings.reducedMotion
    const dt = st.paused ? 0 : Math.min(dtRaw, 0.05)
    s.t += dt
    const p = Math.min(1, Math.max(0, progress()))
    // appear 0-0.22, together 0.22-0.68, recede 0.68-1 (and gone at 1: the beat hands over to Darkness)
    const appear = smooth(p / 0.22)
    s.recede = smooth((p - 0.68) / 0.32)
    s.vis = appear * (1 - s.recede)
    s.lock = smooth((p - 0.1) / 0.45)
    s.lead = p
    const cx = 1 / Math.max(0.2, getStage().compress)
    // the centre they turn about: steady, drifting a little further into the corner as they recede
    const back = reduced ? 0 : s.recede
    s.cx = corner.x + 46 * back
    s.cy = corner.y - 28 * back + (reduced ? 0 : 5 * Math.sin(s.t * 0.5))
    const r = ORBIT_R * (1 - 0.25 * back)
    // phase-locked: the other light's phase starts loose (its own rhythm) and settles exactly opposite (one rhythm)
    const th = reduced ? 0.35 : 0.35 + ORBIT_W * s.t
    const loose = reduced ? 0 : (1 - s.lock) * 0.8 * Math.sin(s.t * 0.9 + 1.3)
    const th2 = th + Math.PI + loose
    s.ox = s.cx + Math.cos(th) * r * cx
    s.oy = s.cy + Math.sin(th) * r * ORBIT_ASPECT
    s.ex = s.cx + Math.cos(th2) * r * cx
    s.ey = s.cy + Math.sin(th2) * r * ORBIT_ASPECT
    const d = drive.current
    d.x = s.ox
    d.y = s.oy
    d.size = OTHER_SIZE * (1 - 0.18 * back)
    d.opacity = 0.62 * s.vis
    const rv = rival.current
    rv.x = s.ex
    rv.y = s.ey
    rv.size = RIVAL_SIZE * (1 - 0.18 * back)
    rv.opacity = 0.95 * s.vis
    // the two look at each other, never toward the Pet
    otherRef.current?.lookAt({ x: s.ex, y: s.ey })
    rivalRef.current?.lookAt({ x: s.ox, y: s.oy })
    dbgB('jealousPair', { vis: s.vis, other: [Math.round(s.ox), Math.round(s.oy)], rival: [Math.round(s.ex), Math.round(s.ey)] })
  })

  const fill = (put: Put) => {
    const s = S.current
    if (s.vis <= 0.003 && s.lead <= 0) return
    const reduced = useJourney.getState().settings.reducedMotion
    // each one's own field, overlapping, and the small light they share between them (it grows as their rhythms lock)
    put(s.ox, s.oy, 250, 0.26 * s.vis, OTHER_GLOW)
    put(s.ex, s.ey, 230, 0.26 * s.vis, entityColour)
    put((s.ox + s.ex) / 2, (s.oy + s.ey) / 2, 280, 0.22 * s.vis * s.lock, SHARED)
    // the rival's own glow around its body
    put(s.ex, s.ey, 190, 0.46 * s.vis, entityColour)
    // defocus: a soft violet veil over the Other, so its edges are not crisp
    put(s.ox, s.oy - 6, 150, 0.16 * s.vis, OTHER_GLOW)
    // the lead: a faint wave of the Pet's own light that travels from the Pet toward the corner (0.04 - 0.4), then is gone
    const pet = petAt?.()
    if (pet) {
      const u = (s.lead - 0.04) / 0.36
      if (u > 0 && u < 1.3) {
        const own = useJourney.getState().petColor ?? relational.ownColor
        for (let k = 0; k < LEAD_BEADS; k++) {
          const f = (k + 1) / (LEAD_BEADS + 1)
          // reduced motion: the whole lead crossfades in and out in place
          const a = reduced ? Math.sin(Math.PI * Math.min(1, u)) : Math.exp(-(((u - f) / 0.16) ** 2))
          const x = pet.x + (s.cx - pet.x) * f * 0.92
          const y = pet.y + (s.cy - pet.y) * f * 0.92
          put(x, y, 40 - 12 * f, 0.42 * a * (1 - 0.4 * f), own)
        }
      }
    }
  }

  return (
    <>
      <OtherFigure drive={drive} size={OTHER_SIZE} variant="other-rejects-pet" state="present" opacity={0.6} handleRef={otherRef} renderOrder={6} />
      <CharacterSprite look={rivalLook} kind="partner" stateKey="connected" size={RIVAL_SIZE} drive={rival} handleRef={rivalRef} renderOrder={6} />
      <GlowLayer count={5 + LEAD_BEADS} fill={fill} renderOrder={7} additive />
    </>
  )
}
