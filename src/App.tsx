import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { RevealWorld } from './scenes/10-reveal'
import { Host } from './engine/Host'
import { useJourney } from './state/store'
import { LandingWorld } from './scenes/00-landing'
import { GenesisWorld } from './scenes/00-genesis'
import { GraphScreen } from './graph/GraphScreen'
import { Ui } from './ui/Ui'
import { Curtain } from './ui/Curtain'
import { GENESIS_STEPS } from './data/journey'
import { startSoundDirector } from './sound/director'
import { startEmotionFx } from './engine/emotionFx'
import { loadScene, preloadScenes } from './scenes'

let readySceneHost: typeof import('./scenes/SceneHost').SceneHost | undefined
const loadSceneHost = () =>
  import('./scenes/SceneHost').then((m) => {
    readySceneHost = m.SceneHost
    return { default: m.SceneHost }
  })
const LazySceneHost = lazy(loadSceneHost)

function World({ worldKey, shown }: { worldKey: string; shown: string }) {
  if (worldKey === 'landing') return <LandingWorld />
  if (worldKey === 'genesis') return <GenesisWorld />
  if (worldKey === 'graph') return <GraphScreen />
  if (worldKey === 'reveal') return <RevealWorld />
  const [, id, epoch] = shown.split(':')
  const SceneHost = readySceneHost ?? LazySceneHost
  return <SceneHost id={Number(id)} epoch={Number(epoch)} />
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
    const smooth = (p.phase === 'landing' && phase === 'genesis') || (p.phase === 'genesis' && phase === 'graph' && p.genesisStep === GENESIS_STEPS.length - 1)
    if (smooth) {
      setShown(key)
      return
    }
    setVeil(true)
    const half = reduced ? 100 : 260
    // A scene's code is awaited behind the veil, so the scene mounts fully ready (no Suspense gap in which the
    // first input could be lost). Never blocks forever: a failed fetch still lets the dissolve finish.
    let live = true
    const loaded = phase === 'scene' ? Promise.all([loadSceneHost(), loadScene(sceneId)]).catch(() => undefined) : Promise.resolve()
    const t1 = window.setTimeout(() => {
      void loaded.then(() => {
        if (!live) return
        setShown(key)
        setVeil(false)
      })
    }, half)
    return () => {
      live = false
      window.clearTimeout(t1)
    }
  }, [key, phase, genesisStep, reduced, shown, sceneId])
  return { shown, veil }
}

export default function App() {
  const { shown, veil } = useDissolvedKey()
  useEffect(() => startSoundDirector(), [])
  useEffect(() => startEmotionFx(), [])
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadSceneHost()
      preloadScenes()
    }, 300)
    return () => window.clearTimeout(t)
  }, [])
  const worldKey = shown.startsWith('scene') ? 'scene' : shown.startsWith('landing') ? 'landing' : shown
  return (
    <>
      <Host>
        <Suspense fallback={null}>
          <World key={shown} worldKey={worldKey} shown={shown} />
        </Suspense>
      </Host>
      <Curtain on={veil} />
      <Ui />
    </>
  )
}
