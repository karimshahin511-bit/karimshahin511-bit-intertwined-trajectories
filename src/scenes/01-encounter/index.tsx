import { useEffect, useMemo } from 'react'
import { OtherFigure, Pet, RopeTrail, useDraggableBody, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { createBody, usePhysics } from '../../physics'
import { useScene, usePlaceholderFlow } from '../api'
import { fieldState } from '../../engine/field'
import type { SceneModule, SceneProps } from '../types'

const meta = SCENE_META[0]

/**
 * Scene 1 · Encounter (Figma "Scene 2") — the REFERENCE implementation of the scene contract:
 * physics bodies (spring home + draggable fling + magnetic pull toward the Other), stage variants via
 * useScene(), narrative via narrate(), completion via complete(). Mechanics beyond this are PLACEHOLDER.
 */
function Encounter(_props: SceneProps) {
  const api = useScene(1)
  const world = usePhysics()
  const { stage, narrate } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 432, y: 359, radius: 96, stiffness: 14, damping: 7 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 1288, y: 314, radius: 60, stiffness: 10, damping: 6, pinned: false })), [world])
  usePlaceholderFlow(api, { idleToActing: 15, actingToConsequence: 6, consequenceToSettled: 2.5 })

  // weak magnetic pull between the two lights (attracts once acting)
  const field = useMemo(() => world.addField({ a: pet, b: other, strength: 0, softening: 80, maxForce: 600 }), [world, pet, other])
  useEffect(() => {
    field.strength = stage === 'acting' || stage === 'consequence' ? 9e6 : 0
  }, [stage, field])

  useEffect(() => {
    const homes: Record<string, { pet: [number, number]; other: [number, number] }> = {
      start: { pet: [432, 359], other: [1288, 314] },
      acting: { pet: [432, 359], other: [835, 274] },
      consequence: { pet: [432, 308], other: [1080, 380] },
      alt: { pet: [216, 359], other: [1288, 314] },
    }
    const h = homes[stage] ?? homes.start
    pet.target = { x: h.pet[0], y: h.pet[1] }
    other.target = { x: h.other[0], y: h.other[1] }
    // the Other is a distant presence: only the field nudges it, its spring leashes it home
    other.stiffness = stage === 'start' ? 10 : 3
  }, [stage, pet, other])

  useEffect(() => {
    narrate(meta.narrative[stage === 'alt' ? 'alt' : stage] ?? meta.narrative.start)
    fieldState.energy = stage === 'start' ? 0.2 : 0.7
  }, [stage, narrate])

  useDraggableBody(world, pet, {
    radius: 110,
    onMove: (dx) => {
      if (dx > 140 && api.stage === 'start') api.setStage('acting')
      if (dx < -140 && api.stage === 'start') api.setStage('alt')
    },
  })

  const petState: PetState = stage === 'consequence' ? 'curious' : 'neutral'
  const otherSize = stage === 'start' || stage === 'alt' ? 96 : 192
  return (
    <>
      <RopeTrail body={pet} />
      <Pet body={pet} size={192} state={petState} />
      <OtherFigure body={other} size={otherSize} ease={5} variant="other-rejects-pet" state={stage === 'alt' ? 'turning-away' : 'present'} />
    </>
  )
}

const mod: SceneModule = { id: 1, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Encounter }
export default mod
