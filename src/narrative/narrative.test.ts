import { describe, expect, it } from 'vitest'
import { BEAT_ORDER, STORYBOARD, beatById, beatsOfScene, firstBeatOfScene } from './storyboard'
import { afterScene, arcComplete, nextSceneId, nodeState, reflectionPending } from './flow'
import { endState, startState } from './relationalBeats'
import { emitNarrative, narrativeLog, onNarrative, resetNarrativeLog } from './events'
import { petStateOf } from './compose'
import { background, petComponent } from './assets'
import { fitToRect, makeSampler } from './trajectory'

describe('storyboard', () => {
  it('has the 17 beats of the brief (with the revised unanswered convergence and social comparison), in order, with unique ids', () => {
    expect(STORYBOARD).toHaveLength(17)
    expect(new Set(BEAT_ORDER).size).toBe(17)
    expect(BEAT_ORDER.slice(0, 13)).toEqual(['prologue', 'crowd', 'curiosity', 'following', 'connection', 'blackhole', 'overthinking', 'convergence', 'rejection', 'jealousy', 'darkness', 'withdrawal', 'reflection'])
  })
  it('maps every scene to its beats', () => {
    expect(beatsOfScene(2)).toEqual(['curiosity', 'following'])
    expect(beatsOfScene(3)).toEqual(['connection', 'blackhole'])
    expect(beatsOfScene(5)).toEqual(['convergence', 'rejection', 'jealousy', 'darkness'])
    expect(firstBeatOfScene(5)).toBe('convergence')
    expect(beatsOfScene(1)).toEqual(['crowd'])
    expect(firstBeatOfScene(6)).toBe('withdrawal')
  })
  it('resolves the original Pet components to existing character files', () => {
    expect(petStateOf('overthinking')).toBe('agitated')
    expect(petStateOf('convergence')).toBe('agitated')
    expect(petStateOf('rejection')).toBe('rejected')
    expect(petStateOf('jealousy')).toBe('rejected')
    expect(petStateOf('withdrawal')).toBe('withdrawn')
    expect(petStateOf('crowd')).toBeNull()
    expect(petComponent('hexagon')).toBe('/assets/characters/pet-withdrawn.svg')
  })
})

describe('relational light per beat', () => {
  it('accent appears in Curiosity and persists until Rejection', () => {
    expect(startState('curiosity').accent).toBe(0)
    expect(endState('curiosity').accent).toBeGreaterThan(0.2)
    expect(startState('connection').accent).toBeGreaterThan(0.2)
    expect(startState('overthinking').accent).toBeGreaterThan(0.2)
    expect(endState('rejection').accent).toBe(0)
  })
  it('the common light is built in Connection, dimmed (not put out) by the black hole, the other detaches', () => {
    expect(endState('connection').shared).toBeGreaterThan(startState('connection').shared)
    expect(endState('blackhole').absorb).toBe(1)
    expect(endState('blackhole').shared).toBeLessThan(endState('connection').shared)
    expect(endState('blackhole').shared).toBeGreaterThan(0)
    expect(endState('blackhole').otherPresence).toBe(0)
  })
  it('the common light lasts through the doubt and goes out with the rejection; a new connection builds a new one', () => {
    expect(endState('overthinking').shared).toBeGreaterThan(0)
    expect(endState('convergence').shared).toBeGreaterThan(0)
    expect(endState('rejection').shared).toBe(0)
    expect(startState('partner-meeting').shared).toBe(0)
    expect(endState('partner-meeting').shared).toBeGreaterThan(0)
    expect(endState('ending-positive').shared).toBeGreaterThan(endState('partner-moments').shared)
  })
  it('individual fades in Darkness and returns in Withdrawal', () => {
    expect(endState('darkness').individual).toBeLessThanOrEqual(0.05)
    expect(startState('withdrawal').individual).toBeLessThanOrEqual(0.05)
    expect(endState('reflection').individual).toBe(1)
  })
  it('the NO branch never inherits the YES branch light', () => {
    expect(startState('ending-peaceful').shared).toBe(0)
    expect(startState('ending-peaceful').accentColor).not.toBe('#ffb559')
    expect(startState('partner-meeting').accentColor).toBe('#ffb559')
  })
  it('a beat start equals the previous beat on the same path (replays start there)', () => {
    expect(startState('following')).toEqual(endState('curiosity'))
    expect(startState('convergence')).toEqual(endState('overthinking'))
    expect(startState('rejection')).toEqual(endState('convergence'))
    expect(startState('jealousy')).toEqual(endState('rejection'))
    expect(startState('darkness')).toEqual(endState('jealousy'))
    expect(beatById('reflection').interaction).toBe('choice')
  })
})

describe('revised beats inside scene 5 (one graph node)', () => {
  it('unanswered convergence recalls the shared light, keeps the accent, never opens the black hole', () => {
    const b = beatById('convergence')
    expect(b.host).toEqual({ kind: 'scene', id: 5 })
    expect(b.graph).toBe('node-5')
    expect(b.interaction).toBe('drag')
    expect(endState('convergence').shared).toBeGreaterThan(startState('convergence').shared)
    expect(endState('convergence').accent).toBeGreaterThan(0.2)
    expect(endState('convergence').absorb).toBe(0)
    expect(endState('convergence').otherPresence).toBeGreaterThan(0)
  })
  it('the point of convergence is gone once the rejection begins; the shared light never leaks into Darkness', () => {
    expect(endState('rejection').shared).toBe(0)
    expect(endState('rejection').otherPresence).toBe(0)
    expect(endState('jealousy').shared).toBe(0)
    expect(endState('darkness').shared).toBe(0)
    expect(startState('withdrawal').shared).toBe(0)
  })
  it('social comparison is non-interactive, between rejection and Darkness, and dims the own light on the way down', () => {
    const b = beatById('jealousy')
    expect(b.interaction).toBe('auto')
    expect(b.graph).toBe('node-5')
    expect(BEAT_ORDER.indexOf('jealousy')).toBe(BEAT_ORDER.indexOf('rejection') + 1)
    expect(BEAT_ORDER.indexOf('darkness')).toBe(BEAT_ORDER.indexOf('jealousy') + 1)
    expect(endState('jealousy').individual).toBeLessThan(endState('rejection').individual)
    expect(endState('jealousy').individual).toBeGreaterThan(endState('darkness').individual)
    expect(endState('jealousy').absorb).toBe(0)
  })
  it('every beat of scene 5 keeps the black hole out (absorb 0) and opens on the rejection background', () => {
    for (const id of beatsOfScene(5)) expect(endState(id).absorb).toBe(0)
    expect(background('convergence')?.poster).toBe(background('rejection')?.poster)
    expect(background('jealousy')?.poster).toBe(background('rejection')?.poster)
  })
})

describe('flow', () => {
  it('returns to Graph World after every scene (the Reflection after Withdrawal) and the Ending to the reveal', () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9].map(afterScene)).toEqual(['graph', 'graph', 'graph', 'graph', 'graph', 'graph', 'graph', 'reveal'])
  })
  it('locks, offers and completes nodes', () => {
    expect(nodeState(1, [], null)).toBe('available')
    expect(nodeState(2, [], null)).toBe('locked')
    expect(nodeState(2, [1], null)).toBe('available')
    expect(nodeState(2, [1, 2], null)).toBe('completed')
    expect(nodeState(7, [1, 2, 3, 4, 5, 6], null)).toBe('locked')
    expect(nodeState(7, [1, 2, 3, 4, 5, 6], 'no')).toBe('locked')
    expect(nodeState(7, [1, 2, 3, 4, 5, 6], 'yes')).toBe('available')
    expect(nodeState(8, [1, 2, 3, 4, 5, 6], 'yes')).toBe('locked')
  })
  it('asks the question once Withdrawal is done, until it is answered', () => {
    expect(reflectionPending([1, 2, 3, 4, 5], null)).toBe(false)
    expect(reflectionPending([1, 2, 3, 4, 5, 6], null)).toBe(true)
    expect(reflectionPending([1, 2, 3, 4, 5, 6], 'yes')).toBe(false)
    expect(nextSceneId([1, 2, 3, 4, 5, 6], null)).toBeNull()
    expect(nextSceneId([1, 2, 3, 4, 5, 6], 'yes')).toBe(7)
    expect(nextSceneId([1, 2, 3, 4, 5, 6], 'no')).toBeNull()
    expect(arcComplete([1, 2, 3, 4, 5, 6])).toBe(true)
  })
})

describe('narrative events', () => {
  it('emits typed events to listeners and the log, thinning hold-progress', () => {
    resetNarrativeLog()
    const seen: string[] = []
    const off = onNarrative((e) => seen.push(e.type))
    emitNarrative({ type: 'beat-enter', beat: 'crowd', replay: false })
    emitNarrative({ type: 'hold-start', beat: 'darkness', target: 'darkness-triangle' })
    for (let i = 0; i < 100; i++) emitNarrative({ type: 'hold-progress', beat: 'darkness', target: 'darkness-triangle', progress: i / 1000 })
    emitNarrative({ type: 'choice', question: 'open-to-new-connection', value: 'yes' })
    off()
    expect(seen.filter((t) => t === 'hold-progress').length).toBe(1)
    expect(narrativeLog.map((e) => e.type)).toEqual(['beat-enter', 'hold-start', 'hold-progress', 'choice'])
  })
})

describe('trajectory sampling', () => {
  it('samples by arc length on an uneven polyline', () => {
    const s = makeSampler([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }])
    expect(s.length).toBe(40)
    expect(s.at(0.25)).toMatchObject({ x: 10, y: 0 })
    expect(s.at(0.5).y).toBeCloseTo(10)
  })
  it('fits into a rect', () => {
    const p = fitToRect([{ x: 5, y: 5 }, { x: 9, y: 7 }], { x: 100, y: 200, w: 400, h: 100 })
    expect(p[0]).toEqual({ x: 100, y: 200 })
    expect(p[1]).toEqual({ x: 500, y: 300 })
  })
})
