import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useScene } from '../api'
import { SceneItems } from '../makeScene'
import type { SceneModule, SceneProps } from '../types'
import { ENDING_COPY, SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { usePhysics } from '../../physics'
import type { PartnerState, PetState } from '../../characters'

const POS_PET: PetState[] = ['neutral', 'curious', 'connected', 'uncertain', 'rejected', 'withdrawn', 'curious', 'connected', 'connected']
const POS_PARTNER: PartnerState[] = ['default', 'default', 'glance', 'default', 'pulse', 'default', 'quiet', 'pulse', 'default']
const meta = SCENE_META[8]

/** Scene 9 · Ending (Figma "Scene 8"). PLACEHOLDER: auto-plays the pos-0..end scrub every ~3s. */
function Ending(_props: SceneProps) {
  const api = useScene(9)
  usePhysics()
  const [step, setStep] = useState(0)
  const clock = useRef(0)
  const { narrate, complete, paused } = api

  useFrame((_, dt) => {
    if (paused) return
    clock.current += dt
    if (clock.current > 3.2 && step < 8) {
      clock.current = 0
      setStep((s) => s + 1)
    }
  })
  useEffect(() => {
    narrate(ENDING_COPY[Math.min(ENDING_COPY.length - 1, step)])
    if (step >= 8) complete()
  }, [step, narrate, complete])
  useEffect(() => {
    fieldState.energy = 0.4
    return () => {
      fieldState.energy = 0
    }
  }, [])

  const t = step / 8
  return (
    <SceneItems
      items={[
        { kind: 'pet', x: 360 + (648 - 360) * t, y: 380, size: 96, state: POS_PET[step] },
        { kind: 'partner', x: 1080 + (792 - 1080) * t, y: 380, size: 96, state: POS_PARTNER[step] },
      ]}
    />
  )
}

const mod: SceneModule = { id: 9, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Ending }
export default mod
