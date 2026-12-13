import { describe, expect, it } from 'vitest'
import { GENESIS_STEPS } from '../data/journey'
import { BEAT_CUE, GENESIS_CUE, bedsFor } from './director'
import { SOUNDS, SOUND_BY_ID } from './library'

/** the encoded files in public/ (paths only, nothing is loaded) */
const FILES = Object.keys(import.meta.glob('/public/assets/sound/*.mp3')).map((f) => f.split('/').pop())

const st = (o: Partial<Parameters<typeof bedsFor>[0]>) => ({ phase: 'graph', genesisStep: 0, completed: [], choice: null, ...o }) as Parameters<typeof bedsFor>[0]

describe('sound director', () => {
  it('every sound the director or a scene names exists in the library, with its file', () => {
    for (const s of SOUNDS) expect(FILES, s.id).toContain(`${s.id}.mp3`)
    for (const id of [...Object.values(GENESIS_CUE), ...Object.values(BEAT_CUE)]) expect(SOUND_BY_ID[id!], id).toBeTruthy()
  })

  it('landing: the city; after Begin the base runs under everything', () => {
    expect(bedsFor(st({ phase: 'landing' }), null)).toMatchObject({ base: null, scene: 'city' })
    expect(bedsFor(st({ phase: 'genesis', genesisStep: GENESIS_STEPS.indexOf('crowd') }), null)).toMatchObject({ base: 'base', scene: 'crowd' })
    expect(bedsFor(st({ phase: 'genesis', genesisStep: GENESIS_STEPS.indexOf('zoom') }), null).scene).toBe('void')
  })

  it('each lived beat has its own bed, and the dark adds a heartbeat', () => {
    expect(bedsFor(st({ phase: 'scene' }), 'overthinking')).toMatchObject({ scene: 'tension', extra: 'overwhelm' })
    expect(bedsFor(st({ phase: 'scene' }), 'jealousy').scene).toBe('party')
    expect(bedsFor(st({ phase: 'scene' }), 'darkness')).toMatchObject({ scene: 'empty-room', extra: 'heartbeat' })
    expect(bedsFor(st({ phase: 'scene' }), 'ending-positive').scene).toBe('water')
  })

  it('the Reflection question waits with courage; after the answer the graph is quiet again', () => {
    expect(bedsFor(st({ completed: [1, 2, 3, 4, 5, 6] }), null)).toMatchObject({ scene: 'courage', extra: 'waiting-clock' })
    expect(bedsFor(st({ completed: [1, 2, 3, 4, 5, 6], choice: 'yes' }), null).scene).toBe('void')
  })
})

describe('only emotional sound', () => {
  it('realistic recordings are replaced by a feeling or by silence, and stand-ins exist', async () => {
    const { feel, EMOTIONAL, SOUND_BY_ID } = await import('./library')
    expect(feel('restaurant')).toBe('turns-warm')
    expect(feel('party')).toBe('tension')
    expect(feel('clock')).toBeNull()
    expect(feel('heartbeat')).toBe('heartbeat')
    for (const v of Object.values(EMOTIONAL)) if (v) expect(SOUND_BY_ID[v], v).toBeTruthy()
  })
})
