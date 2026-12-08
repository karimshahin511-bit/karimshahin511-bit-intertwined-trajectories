import { Atmosphere } from '../../engine/Atmosphere'
import { useEffect } from 'react'
import { Aura, GestureCue, Pet } from '../../characters'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { useJourney } from '../../state/store'

/** Landing (Figma 10:1185): void, breathing aura, touch ring, Pet. Click Pet / Enter -> genesis 0a. */
export function LandingWorld() {
  useEffect(() => {
    const begin = () => useJourney.getState().begin()
    let downInside = false
    const offG = subscribeGesture((e) => {
      const inside = Math.hypot(e.x - 720, e.y - 450) < 100
      if (e.type === 'down') downInside = inside
      else if (e.type === 'up' && downInside && inside && !e.moved) begin()
    })
    const offK = subscribeKeys((e) => {
      if (e.type === 'down' && e.key === 'Enter' && !e.repeat) begin()
    })
    return () => {
      offG()
      offK()
    }
  }, [])
  return (
    <>
      <Atmosphere light={0.05} size={420} voidOpacity={0.08} />
      <Aura x={720} y={450} size={320} radius={0.34} radiusOut={0.38} />
      <GestureCue gesture="tap" at={{ x: 720, y: 450 }} on size={240} />
      <Pet state="neutral" x={720} y={450} size={128} />
    </>
  )
}

export const LANDING = { id: 0, title: 'Landing', frame: '10:1185' } as const
