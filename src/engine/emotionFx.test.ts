import { describe, expect, it } from 'vitest'
import { CUE_KICK, EMOTION, emotionFx, kick, stepEmotionFx } from './emotionFx'
import { SOUND_BY_ID } from '../sound/library'
import { fieldState } from './field'

describe('emotion fx (soft neon noir)', () => {
  it('kicks decay on their own: shake, flash and bloom fade within a couple of seconds', () => {
    kick({ shake: 10, flash: 0.4, color: 'love', bloom: 0.8 })
    expect(emotionFx.flashColor).toEqual([...EMOTION.love])
    for (let i = 0; i < 40; i++) stepEmotionFx(0.05, false)
    expect(emotionFx.shake).toBeLessThan(0.5)
    expect(emotionFx.flash).toBeLessThan(0.04)
    expect(emotionFx.bloomKick).toBeLessThan(0.15)
  })
  it('reduced motion: no shake offset and no spin, colour still follows the mood', () => {
    kick({ shake: 20, spin: 4 })
    fieldState.mood = 'warm'
    for (let i = 0; i < 30; i++) stepEmotionFx(0.05, true)
    expect(emotionFx.offset.map(Math.abs)).toEqual([0, 0])
    expect(Math.abs(emotionFx.angle)).toBe(0)
    expect(emotionFx.tint[0]).toBeGreaterThan(0.95) // toward pink #ff7ab2
    expect(emotionFx.tint[1]).toBeLessThan(0.7)
    fieldState.mood = 'neutral'
  })
  it('every cue that kicks the frame is a real sound of the library', () => {
    for (const id of Object.keys(CUE_KICK)) expect(SOUND_BY_ID[id], id).toBeTruthy()
  })
})
