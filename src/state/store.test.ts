import { beforeEach, describe, expect, it } from 'vitest'
import { initialState, stepLock, useJourney, snapshot, graphHeadIndex, LAST_GENESIS, GENESIS_START } from './store'
import { GENESIS_STEPS, genesisIndex } from '../data/journey'
import { endState, startState } from '../narrative/relationalBeats'

const st = () => useJourney.getState()
beforeEach(() => {
  stepLock.ms = 0 // the real lock (a step ignores advances for a beat) is covered below
  useJourney.setState({ ...initialState(), settings: { ...initialState().settings, reducedMotion: false } })
})

describe('journey store', () => {
  it('starts on landing', () => {
    expect(st().phase).toBe('landing')
    expect(st().completed).toEqual([])
  })

  it('begin -> genesis flight (0d), advance through 0h into the graph', () => {
    st().begin()
    expect(st().phase).toBe('genesis')
    expect(st().genesisStep).toBe(GENESIS_START)
    for (let i = GENESIS_START; i < LAST_GENESIS; i++) st().advanceGenesis()
    expect(st().genesisStep).toBe(LAST_GENESIS)
    st().advanceGenesis()
    expect(st().phase).toBe('graph')
  })

  it('genesis order: awakening, flight, shape -> zoom -> crowd (no look / time steps), then the graph reveal steps', () => {
    expect(GENESIS_STEPS.slice(0, 4)).toEqual(['0a', '0b', '0c', '0d'])
    expect(GENESIS_STEPS.slice(4, 7)).toEqual(['shape', 'zoom', 'crowd'])
    expect(GENESIS_STEPS.slice(7)).toEqual(['0e', '0f', '0g', '0h'])
    expect(genesisIndex('crowd')).toBe(6)
  })

  it('the Pet shape persists through navigation and to the landing page; null = the original round Pet', () => {
    expect(st().petShape).toBeNull()
    st().setPetShape([1, 0, 0, 1, -1, 0, 0, -1])
    st().begin()
    st().skipIntro()
    st().enterScene(2)
    expect(st().petShape).toHaveLength(8)
    st().exitToLanding()
    expect(st().petShape).toHaveLength(8)
    st().setPetShape(null)
    expect(st().petShape).toBeNull()
    st().setPetShape([])
    expect(st().petShape).toBeNull()
  })

  it('skipIntro jumps to graph and back() restores genesis', () => {
    st().begin()
    st().setGenesisStep(3)
    st().skipIntro()
    expect(st().phase).toBe('graph')
    st().back()
    expect(st().phase).toBe('genesis')
    expect(st().genesisStep).toBe(3)
  })

  it('enterScene sets start variant, resets settled, bumps epoch', () => {
    st().enterGraph()
    const e = st().epoch
    st().enterScene(2)
    expect(st().phase).toBe('scene')
    expect(st().sceneId).toBe(2)
    expect(st().stage[2]).toBe('start')
    expect(st().epoch).toBe(e + 1)
    expect(st().settled).toBe(false)
  })

  it('stage variants are per scene', () => {
    st().enterScene(2)
    st().setStage(2, 'acting')
    st().enterScene(3)
    expect(st().stage[2]).toBe('acting')
    expect(st().stage[3]).toBe('start')
  })

  it('completeScene marks settled and is idempotent', () => {
    st().enterScene(2)
    st().completeScene(2)
    st().completeScene(2)
    expect(st().completed).toEqual([2])
    expect(st().settled).toBe(true)
  })

  it('nextScene returns to Graph World (the trajectory grows there); Withdrawal leads to the Reflection, the Ending to the reveal', () => {
    st().enterScene(2)
    st().nextScene()
    expect(st().phase).toBe('graph')
    expect(st().sceneId).toBe(null)
    expect(st().completed).toContain(2)
    st().enterScene(6)
    st().nextScene()
    expect(st().phase).toBe('graph')
    st().enterScene(9)
    st().nextScene()
    expect(st().phase).toBe('reveal')
  })

  it('keeps the name and colour the player gave the Pet (trimmed, 18 characters at most), also after Experience', () => {
    st().setPetIdentity({ name: '  Mira   the  first light of all ', color: '#8fb4ff' })
    expect(st().petName).toBe('Mira the first lig')
    expect(st().petColor).toBe('#8fb4ff')
    st().setPetIdentity({ color: null })
    expect(st().petName).toBe('Mira the first lig')
    expect(st().petColor).toBe(null)
    st().setPetIdentity({ name: 'Mira', color: '#7fe0d0' })
    st().exitToLanding()
    expect(st().petName).toBe('Mira')
    expect(st().petColor).toBe('#7fe0d0')
  })

  it('entering scene 1 replays the crowd beat of the genesis', () => {
    st().enterGraph()
    st().enterScene(1)
    expect(st().phase).toBe('genesis')
    expect(GENESIS_STEPS[st().genesisStep]).toBe('crowd')
  })

  it('Reflection: Yes keeps the partner trajectory open, No goes to the peaceful ending; neither is undone by a replay', () => {
    st().enterScene(6)
    st().completeScene(6)
    expect(st().choice).toBeNull()
    st().choose('yes')
    expect(st().choice).toBe('yes')
    expect(st().phase).not.toBe('reveal')
    st().choose('no')
    expect(st().phase).toBe('reveal')
    expect(st().choice).toBe('no')
    // replaying an earlier scene keeps the answer and does not rewrite its committed light
    st().enterGraph()
    st().completeScene(2)
    const before = st().lightAfter[2]
    st().enterScene(2)
    expect(st().replay).toBe(true)
    st().completeScene(2)
    expect(st().lightAfter[2]).toBe(before)
    expect(st().choice).toBe('no')
    st().restartJourney()
    expect(st().choice).toBeNull()
    expect(st().completed).toEqual([])
  })

  it('againScene remounts without leaving the scene', () => {
    st().enterScene(4)
    st().setStage(4, 'consequence')
    st().completeScene(4)
    const e = st().epoch
    st().againScene()
    expect(st().sceneId).toBe(4)
    expect(st().stage[4]).toBe('start')
    expect(st().settled).toBe(false)
    expect(st().epoch).toBe(e + 1)
    expect(st().completed).toContain(4)
  })

  it('back() pops history; no-op when empty', () => {
    const before = snapshot(st())
    st().back()
    expect(snapshot(st())).toEqual(before)
    st().enterGraph()
    st().enterScene(5)
    st().backToGraph()
    st().back()
    expect(st().phase).toBe('scene')
    expect(st().sceneId).toBe(5)
  })

  it('pause only applies in interactive phases and closing pause closes settings', () => {
    st().setPaused(true)
    expect(st().paused).toBe(false)
    st().enterScene(2)
    st().setPaused(true)
    expect(st().paused).toBe(true)
    st().setSettingsOpen(true)
    st().setPaused(false)
    expect(st().settingsOpen).toBe(false)
  })

  it('settings toggles', () => {
    st().setSetting('reducedMotion', true)
    expect(st().settings.reducedMotion).toBe(true)
    st().setSetting('graphLabels', true)
    expect(st().settings.graphLabels).toBe(true)
  })

  it('restartJourney clears progress; exitToLanding keeps settings', () => {
    st().enterScene(1)
    st().completeScene(1)
    st().setSetting('sound', true)
    st().restartJourney()
    expect(st().completed).toEqual([])
    expect(st().phase).toBe('graph')
    st().exitToLanding()
    expect(st().phase).toBe('landing')
    expect(st().settings.sound).toBe(true)
  })

  it('graphHeadIndex follows completion count, capped', () => {
    expect(graphHeadIndex([])).toBe(0)
    expect(graphHeadIndex([1, 2, 3])).toBe(3)
    expect(graphHeadIndex([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(8)
  })

  it('a step that has just begun ignores an advance (a double press never skips two steps)', () => {
    stepLock.ms = 450
    st().begin()
    st().setGenesisStep(genesisIndex('0d'))
    st().advanceGenesis()
    expect(GENESIS_STEPS[st().genesisStep]).toBe('0d')
  })

  it('scene 5 opens on the unanswered convergence: one graph node, its light starts where Overthinking left it', () => {
    expect(st().lightBefore(5)).toEqual(startState('convergence'))
    expect(st().lightBefore(5)).toEqual(endState('overthinking'))
    expect(st().lightBefore(5).absorb).toBe(0)
    st().enterScene(5)
    expect(st().sceneId).toBe(5)
    st().completeScene(5)
    expect(st().completed).toEqual([5])
    expect(st().lightBefore(6)).toEqual(st().lightAfter[5])
  })
})
