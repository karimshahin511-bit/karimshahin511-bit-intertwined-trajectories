import { useEffect } from 'react'
import { Aura, OtherFigure, Partner, Pet, SvgSprite, type OtherState, type OtherVariant, type PartnerState, type PetState } from '../characters'
import { SCENE_META } from '../data/journey'
import { usePhysics } from '../physics'
import type { StageVariant } from '../state/store'
import { useScene, usePlaceholderFlow, type SceneFlowTimers } from './api'
import type { SceneModule, SceneProps } from './types'
import { fieldState } from '../engine/field'

/** Declarative description of what is on screen for a stage variant (Figma px, centres). */
export type Item =
  | { kind: 'pet'; x: number; y: number; size: number; state: PetState; opacity?: number }
  | { kind: 'partner'; x: number; y: number; size: number; state: PartnerState; opacity?: number }
  | { kind: 'other'; x: number; y: number; h: number; variant?: OtherVariant; state?: OtherState; opacity?: number }
  | { kind: 'sprite'; url: string; x: number; y: number; w: number; h: number; opacity?: number }
  | { kind: 'aura'; x: number; y: number; size: number; opacity?: number }

export interface SceneSpec {
  id: number
  /** Items for each stage variant (fallback: start). */
  items: (stage: StageVariant) => Item[]
  /** stage -> narrative key in scenes.json (fallback: stage name, then first key). */
  narrativeKeys?: Partial<Record<StageVariant, string>>
  timers?: SceneFlowTimers
  /** Scene darkening for the reactive field (0..1) by stage. */
  dim?: (stage: StageVariant) => number
}

const meta = (id: number) => SCENE_META[id - 1]

/** Renders items with eased transitions. Items are keyed by index so a character keeps its identity across stages. */
export function SceneItems({ items }: { items: Item[] }) {
  return (
    <>
      {items.map((it, i) => {
        switch (it.kind) {
          case 'pet':
            return <Pet key={`pet${i}`} x={it.x} y={it.y} size={it.size} state={it.state} opacity={it.opacity} ease={5} />
          case 'partner':
            return <Partner key={`pa${i}`} x={it.x} y={it.y} size={it.size} state={it.state} opacity={it.opacity} ease={5} />
          case 'other':
            return <OtherFigure key={`ot${i}`} x={it.x} y={it.y} size={it.h} variant={it.variant} state={it.state} opacity={it.opacity} ease={5} />
          case 'sprite':
            return <SvgSprite key={`sp${i}`} url={it.url} x={it.x} y={it.y} w={it.w} h={it.h} opacity={it.opacity} />
          case 'aura':
            return <Aura key={`au${i}`} x={it.x} y={it.y} size={it.size} opacity={it.opacity} />
        }
      })}
    </>
  )
}

function narrativeFor(id: number, stage: StageVariant, keys: SceneSpec['narrativeKeys']): string | null {
  const n = meta(id).narrative
  const first = Object.keys(n)[0]
  const key = keys?.[stage] ?? (stage === 'start' ? first : stage)
  return n[key] ?? n[first] ?? null
}

/**
 * Builds a placeholder scene module from a declarative spec: correct composition + narrative +
 * start -> acting -> consequence -> settled timers. The Scenes agent replaces `Component` per scene
 * with real mechanics (see src/scenes/README.md) while keeping the SceneModule contract.
 */
export function makeScene(spec: SceneSpec): SceneModule {
  const m = meta(spec.id)
  function Component(_props: SceneProps) {
    const api = useScene(spec.id)
    usePhysics() // scenes own a PhysicsWorld via <PhysicsProvider>; placeholders do not need bodies
    usePlaceholderFlow(api, spec.timers)
    const { narrate, stage } = api
    useEffect(() => {
      narrate(narrativeFor(spec.id, stage, spec.narrativeKeys))
    }, [narrate, stage])
    useEffect(() => {
      fieldState.dim = spec.dim?.(stage) ?? 0
      fieldState.energy = stage === 'acting' ? 0.6 : stage === 'consequence' ? 0.8 : 0.2
      return () => {
        fieldState.dim = 0
        fieldState.energy = 0
      }
    }, [stage])
    return <SceneItems items={spec.items(stage)} />
  }
  return { id: m.id, title: m.title, figmaScene: m.figmaScene, minDwellMs: m.minDwellMs, Component }
}
