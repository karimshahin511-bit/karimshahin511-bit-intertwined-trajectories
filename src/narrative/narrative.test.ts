import { describe, expect, it } from 'vitest'
import { BEAT_ORDER, STORYBOARD, beatById, beatsOfScene, firstBeatOfScene } from './storyboard'
import { afterScene, arcComplete, nextSceneId, nodeState, reflectionPending } from './flow'
import { endState, startState } from './relationalBeats'
import { emitNarrative, narrativeLog, onNarrative, resetNarrativeLog } from './events'
import { petStateOf } from './compose'
import { petUrl } from './assetsFallback'
import { fitToRect, followLag, leaderProgress, makeSampler } from './trajectory'

describe('storyboard', () => {
  it('has the 15 beats of the brief, in order, with unique ids', () => {
    expect(STORYBOARD).toHaveLength(15)
    expect(new Set(BEAT_ORDER).size).toBe(15)
    expect(BEAT_ORDER.slice(0, 11)).toEqual(['prologue', 'crowd', 'curiosity', 'following', 'connection', 'blackhole', 'overthinking', 'rejection', 'darkness', 'withdrawal', 'reflection'])
  })
  it('maps every scene to its beats', () => {
    expect(beatsOfScene(2)).toEqual(['curiosity', 'following'])
    expect(beatsOfScene(3)).toEqual(['connection', 'blackhole'])
    expect(beatsOfScene(5)).toEqual(['rejection', 'darkness'])
    expect(beatsOfScene(1)).toEqual(['crowd'])
    expect(firstBeatOfScene(6)).toBe('withdrawal')
  })
  it('resolves the original Pet components to existing character files', () => {
    expect(petStateOf('overthinking')).toBe('agitated')
    expect(petStateOf('rejection')).toBe('rejected')
    expect(petStateOf('withdrawal')).toBe('withdrawn')
    expect(petStateOf('crowd')).toBeNull()
    expect(petUrl('hexagon')).toBe('/assets/characters/pet-withdrawn.svg')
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
  it('shared grows in Connection, is absorbed in the black hole, the other detaches', () => {
    expect(endState('connection').shared).toBeGreaterThan(startState('connection').shared)
    expect(endState('blackhole').absorb).toBe(1)
    expect(endState('blackhole').shared).toBe(0)
    expect(endState('blackhole').otherPresence).toBe(0)
  })
  it('individual fades in Darkness and returns in Withdrawal', () => {
    expect(endState('darkness').individual).toBeLessThanOrEqual(0.05)
    expect(endState('withdrawal').individual).toBe(1)
  })
  it('the NO branch never inherits the YES branch light', () => {
    expect(startState('ending-peaceful').shared).toBe(0)
    expect(startState('ending-peaceful').accentColor).not.toBe('#ffb559')
    expect(startState('partner-meeting').accentColor).toBe('#ffb559')
  })
  it('a beat start equals the previous beat on the same path (replays start there)', () => {
    expect(startState('following')).toEqual(endState('curiosity'))
    expect(startState('rejection')).toEqual(endState('overthinking'))
    expect(beatById('reflection').interaction).toBe('choice')
  })
})

describe('flow', () => {
  it('orders the scenes and sends Withdrawal to the Reflection', () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9].map(afterScene)).toEqual([3, 4, 5, 6, 'graph', 8, 9, 'reveal'])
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
  it('the leader is monotonic; the follower catches up exactly at the catch-up time', () => {
    let prev = -1
    for (let t = 0; t <= 6; t += 0.05) {
      const u = leaderProgress(t, 6)
      expect(u).toBeGreaterThanOrEqual(prev)
      prev = u
    }
    expect(leaderProgress(6, 6)).toBeCloseTo(1, 1)
    expect(followLag(0, 5.5)).toBeCloseTo(0.3)
    expect(followLag(5.5, 5.5)).toBe(0)
    expect(followLag(2, 5.5)).toBeLessThan(followLag(1, 5.5))
  })
})
