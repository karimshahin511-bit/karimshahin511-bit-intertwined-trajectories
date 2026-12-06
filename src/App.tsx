import { useEffect, useRef, useState } from 'react'
import { Host } from './engine/Host'
import { useJourney } from './state/store'
import { LandingWorld } from './scenes/00-landing'
import { GenesisWorld } from './scenes/00-genesis'
import { GraphScreen } from './graph/GraphScreen'
import { SceneHost } from './scenes/SceneHost'
import { RevealWorld } from './scenes/10-reveal'
import { Ui } from './ui/Ui'
import { Curtain } from './ui/Curtain'

function World({ worldKey }: { worldKey: string }) {
  if (worldKey === 'landing') return <LandingWorld />
  if (worldKey === 'genesis') return <GenesisWorld />
  if (worldKey === 'graph') return <GraphScreen />
  if (worldKey === 'reveal') return <RevealWorld />
  return <SceneHost />
}

/**
 * Which world is mounted lags the store by half a dissolve when the change should dissolve
 * (graph <-> scene, scene -> scene, skip intro, reveal); landing -> genesis -> graph via the
 * genesis timeline cuts directly (smart-animate in Figma, the shared Pet/graph persists).
 */
function useDissolvedKey(): { shown: string; veil: boolean } {
  const phase = useJourney((s) => s.phase)
  const sceneId = useJourney((s) => s.sceneId)
  const epoch = useJourney((s) => s.epoch)
  const genesisStep = useJourney((s) => s.genesisStep)
  const reduced = useJourney((s) => s.settings.reducedMotion)
  const key = phase === 'scene' ? `scene:${sceneId}:${epoch}` : phase === 'landing' ? `landing:${epoch}` : phase
  const [shown, setShown] = useState(key)
  const [veil, setVeil] = useState(false)
  const prev = useRef({ key, phase, genesisStep })

  useEffect(() => {
    const p = prev.current
    prev.current = { key, phase, genesisStep }
    if (key === shown) return
    const smooth = (p.phase === 'landing' && phase === 'genesis') || (p.phase === 'genesis' && phase === 'graph' && p.genesisStep === 7)
    if (smooth) {
      setShown(key)
      return
    }
    setVeil(true)
    const half = reduced ? 100 : 260
    const t1 = window.setTimeout(() => {
      setShown(key)
      setVeil(false)
    }, half)
    return () => window.clearTimeout(t1)
  }, [key, phase, genesisStep, reduced, shown])
  return { shown, veil }
}

export default function App() {
  const { shown, veil } = useDissolvedKey()
  const worldKey = shown.startsWith('scene') ? 'scene' : shown.startsWith('landing') ? 'landing' : shown
  return (
    <>
      <Host>
        <World key={shown} worldKey={worldKey} />
      </Host>
      <Curtain on={veil} />
      <Ui />
    </>
  )
}
