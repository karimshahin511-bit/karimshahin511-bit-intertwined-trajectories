import { useEffect, useRef, useState } from 'react'
import { useJourney } from '../state/store'
import { GENESIS_COPY, GENESIS_STEPS, SCENE_META } from '../data/journey'
import { shapeBus, useGenesisHint, useShape } from '../scenes/00-genesis'
import { useReveal } from '../scenes/10-reveal'
import { nextSceneId, reflectionPending } from '../narrative/flow'
import { useStageMetrics } from '../engine/metrics'
import { Button } from './Button'
import { GraphNodes } from './GraphNodes'
import { Narrative } from './Narrative'
import { PauseOverlay, SettingsOverlay } from './Overlays'
import { RewindControl } from './RewindControl'
import { useRewind } from '../physics'
import { useFigmaY } from './useStageCss'
import { Ghost } from './Ghost'
import { setRelational } from '../engine/relational'
import { useGestureCaption } from '../characters/GestureCue'

function useHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const s = useJourney.getState()
      const k = e.key
      if (s.page) return // an information page handles its own keys (Escape closes it)
      if (k === 'Escape') {
        if (s.settingsOpen) s.setSettingsOpen(false)
        else if (s.phase === 'genesis') s.skipIntro()
        else if (s.phase === 'scene' || s.phase === 'graph' || s.phase === 'reveal') s.togglePause()
        return
      }
      if (s.paused || s.phase === 'landing' || s.phase === 'genesis') return
      const lower = k.toLowerCase()
      if (lower === 'g' && (s.phase === 'scene' || s.phase === 'reveal')) s.backToGraph()
      else if (lower === 'r' && s.phase === 'scene') s.againScene()
      else if (lower === 'r' && s.phase === 'reveal') s.restartJourney()
      else if (lower === 'n') {
        if (s.phase === 'scene') s.nextScene()
        else if (s.phase === 'graph') {
          const n = nextSceneId(s.completed, s.choice)
          if (n) s.enterScene(n)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function Header({ graph, onPage }: { graph?: boolean; onPage?: boolean }) {
  const exit = useJourney((s) => s.exitToLanding)
  const enterGraph = useJourney((s) => s.enterGraph)
  const openPage = useJourney((s) => s.openPage)
  const page = useJourney((s) => s.page)
  const here = page ?? (graph ? 'graph' : 'experience')
  if (page && !onPage) return null // the open page carries the header
  const item = (key: string, label: React.ReactNode, go: () => void) =>
    here === key ? (
      <span className="nav-here" aria-current="page" data-testid={`nav-${key}`}>{label}</span>
    ) : (
      <button type="button" onClick={go} data-testid={`nav-${key}`}>{label}</button>
    )
  return (
    <header className="header">
      <p className="brand">Intertwined Trajectories</p>
      <nav className="nav" aria-label="Primary">
        {item('experience', 'Experience', () => (page ? openPage(null) : exit()))}
        {item('graph', 'Graph', () => {
          openPage(null)
          if (!graph) enterGraph()
        })}
        {item('about', <>About<span className="nav-long"> the group</span></>, () => openPage('about'))}
        {item('process', 'Process', () => openPage('process'))}
      </nav>
    </header>
  )
}

/** Research behind the motion and the story (the four papers of the project's Visual Research Atlas). */
const RESEARCH = [
  'Heider & Simmel (1944): a story made of moving shapes',
  'Ratajska, Brown & Chabris (2020): social narratives from geometric animations',
  'Marañes, Gutierrez & Serrano (2024): immersion and attention',
  'Roberti, Turati & Actis-Grosso (2024): emotion encoded in a movement path',
]
const PROCESS_SLOTS: Array<{ title: string; body?: string[] }> = [
  { title: 'Storyboard' },
  { title: 'Team sketches' },
  { title: 'Research', body: RESEARCH },
  { title: 'UX principles (Headspace · Brilliant — dynamics only)' },
  { title: 'Character library (Pet · Partner)' },
  { title: 'Trajectory studies' },
  { title: 'Roadmap and deadlines' },
  { title: 'Third-party reference credits' },
]

/** Figma "D / About the group" and "D / Process": information pages over the experience, placeholders until supplied. */
function InfoPage({ page }: { page: 'about' | 'process' }) {
  const openPage = useJourney((s) => s.openPage)
  const phase = useJourney((s) => s.phase)
  const begin = useJourney((s) => s.begin)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openPage(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page, openPage])
  const start = () => {
    openPage(null)
    if (phase === 'landing') begin()
  }
  return (
    <div className="info-page" role="dialog" aria-modal="true" aria-labelledby="info-title" data-testid={`page-${page}`}>
      <Header onPage />
      <a className="skip-link" href="#info-title" onClick={(e) => (e.preventDefault(), heading.current?.focus())}>Skip to content</a>
      <main className="info-page__main">
        <h1 id="info-title" ref={heading} tabIndex={-1}>{page === 'about' ? 'About the group' : 'Process'}</h1>
        {page === 'about' ? (
          <>
            <p className="info-page__lead">Team, roles per Roadmap work area and course credit. Placeholder content until supplied by the team.</p>
            <ul className="info-cards info-cards--team">
              {[1, 2, 3, 4, 5].map((i) => (
                <li key={i} className="info-card">
                  <span className="info-card__avatar" aria-hidden="true" />
                  <strong>Member {i} — name</strong>
                  <span className="info-card__muted">Roadmap work area {i} — role</span>
                </li>
              ))}
            </ul>
            <p className="info-page__credit">Course · institution · year — credit placeholder</p>
          </>
        ) : (
          <>
            <p className="info-page__lead">How the experience was made. Each slot is a placeholder for a Roadmap deliverable.</p>
            <ul className="info-cards info-cards--process">
              {PROCESS_SLOTS.map((slot) => (
                <li key={slot.title} className={`info-card info-card--slot${slot.body ? ' is-filled' : ''}`}>
                  <strong>{slot.title}</strong>
                  {slot.body ? (
                    <ul className="info-card__list">{slot.body.map((b) => <li key={b}>{b}</li>)}</ul>
                  ) : (
                    <span className="info-card__muted">placeholder</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <Button kind="primary" onClick={start} data-testid="page-begin">{phase === 'landing' ? 'Begin the experience' : 'Back to the experience'}</Button>
      </main>
    </div>
  )
}

function Landing() {
  const begin = useJourney((s) => s.begin)
  const reduced = useJourney((s) => s.settings.reducedMotion)
  const setSetting = useJourney((s) => s.setSetting)
  const y = useFigmaY()
  return (
    <div className="layer" data-testid="landing-ui">
      <a className="skip-link" href="#begin" data-testid="skip-content">Skip to content</a>
      <Header />
      <h1 className="title" style={{ top: y(241) }}>Intertwined Trajectories</h1>
      <Button id="begin" kind="primary" className="center-x" style={{ top: y(648) }} onClick={begin} data-testid="begin" aria-label="Begin">Begin</Button>
      <Button className="corner corner--bl" aria-pressed={reduced} onClick={() => setSetting('reducedMotion', !reduced)} data-testid="reduce-motion" style={{ background: reduced ? 'rgba(255,255,255,0.22)' : undefined }}>Reduce motion</Button>
    </div>
  )
}

/** Focusable proxy of the shape editor: Tab walks the 8 anchors of the outline (leaving after the last), arrows move one. */
function ShapeEditor() {
  const ref = useRef<HTMLDivElement>(null)
  const anchor = useShape((s) => s.anchor)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const a = useShape.getState().anchor
    const d = e.shiftKey ? -1 : 1
    if (a + d < 0 || a + d > 7) return // leave the editor
    e.preventDefault()
    shapeBus.cycle(d)
  }
  return (
    <div
      ref={ref}
      className="shape-editor"
      role="group"
      tabIndex={0}
      aria-label="Shape editor. Tab selects an edge, arrow keys move it, Enter confirms."
      data-testid="shape-editor"
      data-anchor={anchor}
      onKeyDown={onKeyDown}
    >
      <span className="sr-only" aria-live="polite">{`Edge ${anchor + 1} of 8`}</span>
    </div>
  )
}

/** The Pet's own light: five colours of the project palette (amber is the Partner's, so it is not offered). */
export const PET_COLORS: Array<{ name: string; hex: string }> = [
  { name: 'Moon', hex: '#bdcccc' },
  { name: 'Sky', hex: '#8fb4ff' },
  { name: 'Mint', hex: '#7fe0d0' },
  { name: 'Lilac', hex: '#b9a3ff' },
  { name: 'Rose', hex: '#e699a6' },
]

/**
 * Personalisation in the shape step: a name (optional, 18 characters) and the colour of the Pet's own light. Done (or
 * Enter in the field) confirms shape, name and colour together. Both stay with the Pet for the whole journey.
 */
function PetIdentity() {
  const name = useJourney((s) => s.petName)
  const color = useJourney((s) => s.petColor)
  const setId = useJourney((s) => s.setPetIdentity)
  const [draft, setDraft] = useState(name)
  useEffect(() => () => useJourney.getState().setPetIdentity({ name: draftRef.current }), [])
  const draftRef = useRef(draft)
  draftRef.current = draft
  return (
    <div className="pet-identity" data-testid="pet-identity">
      <input
        type="text"
        className="pet-identity__name"
        placeholder="Name your light"
        aria-label="Name your light (optional)"
        maxLength={18}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => setId({ name: draft })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            setId({ name: draft })
            shapeBus.confirm()
          }
        }}
        data-testid="pet-name"
      />
      <div className="pet-identity__colors" role="radiogroup" aria-label="Colour of its light">
        {PET_COLORS.map((c, i) => {
          const on = (color ?? PET_COLORS[0].hex) === c.hex
          return (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.name}
              className={`pet-identity__swatch${on ? ' is-on' : ''}`}
              style={{ ['--c' as string]: c.hex }}
              onClick={() => setId({ color: i === 0 ? null : c.hex })}
              data-testid={`pet-color-${c.name.toLowerCase()}`}
            />
          )
        })}
      </div>
    </div>
  )
}

function Genesis() {
  const step = useJourney((s) => s.genesisStep)
  const skip = useJourney((s) => s.skipIntro)
  const hint = useGenesisHint((s) => s.hint)
  const line = useGenesisHint((s) => s.line)
  const y = useFigmaY()
  const id = GENESIS_STEPS[step]
  const copy = GENESIS_COPY[id]
  const showInstruction = !!copy.instruction && hint
  const text = line ?? copy.narrative
  return (
    <div className="layer" data-testid="genesis-ui" data-step={id}>
      <p className="narrative narrative--genesis" style={{ top: y(690) }} aria-live="polite" role="status" data-testid="narrative" key={text || id}>{text}</p>
      {copy.instruction && (
        <p className="instruction" style={{ top: y(781), opacity: showInstruction ? (id === '0c' ? 0.75 : 0.9) : 0 }} aria-hidden={!showInstruction} data-testid="instruction">
          {copy.instruction}
        </p>
      )}
      {hint && <Ghost step={id} />}
      {copy.sr && <p className="sr-only" data-testid="genesis-sr">{copy.sr}</p>}
      {id === 'shape' && <ShapeEditor />}
      {id === 'shape' && <PetIdentity />}
      {id === 'shape' ? (
        <div className="corner corner--br" data-testid="shape-controls">
          <Button kind="ghost" onClick={skip} data-testid="skip-intro" aria-label="Skip intro" style={{ opacity: 0.5 }}>Skip intro</Button>
          <Button kind="primary" onClick={() => shapeBus.confirm()} data-testid="shape-done" aria-label="Done shaping">Done</Button>
        </div>
      ) : (
        <Button kind="ghost" className="corner corner--br" onClick={skip} data-testid="skip-intro" aria-label="Skip intro" style={{ opacity: 0.5 }}>Skip intro</Button>
      )}
      <span className="sr-only" data-testid="genesis-step">{id}</span>
    </div>
  )
}

/** The Reflection: one explicit, minimal question. Two real buttons (44 px), keyboard accessible (Tab, Left / Right, Enter). */
function Reflection() {
  const choose = useJourney((s) => s.choose)
  const reduced = useJourney((s) => s.settings.reducedMotion)
  const yes = useRef<HTMLButtonElement>(null)
  const no = useRef<HTMLButtonElement>(null)
  // A key held from the scene before (Space held to restore the light in Withdrawal) must not answer the question: focus
  // lands on Yes, and releasing that Space (or Enter auto-repeating) would click it. A click caused by a key that went
  // down before the question appeared is ignored; fresh presses, pointer clicks and assistive-technology clicks count.
  const carried = useRef(false)
  useEffect(() => {
    yes.current?.focus({ preventScroll: true })
    const downSince = new Set<string>()
    const flag = () => {
      carried.current = true
      window.setTimeout(() => (carried.current = false), 0) // the click it causes is dispatched right after this event
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      if (!e.repeat) downSince.add(e.key)
      else if (!downSince.has(e.key)) flag()
    }
    const onUp = (e: KeyboardEvent) => {
      if ((e.key === 'Enter' || e.key === ' ') && !downSince.has(e.key)) flag()
      downSince.delete(e.key)
    }
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
    }
  }, [])
  const fresh = (e: React.MouseEvent) => e.detail > 0 || !carried.current
  const onYes = (e: React.MouseEvent) => {
    if (!fresh(e)) return
    choose('yes')
    // the partner trajectory opens on the graph; a beat later the first partner scene begins
    window.setTimeout(() => {
      const s = useJourney.getState()
      if (s.phase === 'graph' && s.choice === 'yes' && !s.paused) s.enterScene(7)
    }, reduced ? 300 : 1800)
  }
  return (
    <div className="reflection" role="group" aria-labelledby="reflection-q" data-testid="reflection">
      <p className="reflection__q" id="reflection-q" aria-live="polite">Open to a new connection?</p>
      <div className="reflection__choices">
        <Button
          ref={yes}
          kind="primary"
          onClick={onYes}
          data-testid="choice-yes"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault()
              no.current?.focus()
            }
          }}
        >
          Yes
        </Button>
        <Button
          ref={no}
          onClick={(e) => fresh(e) && choose('no')}
          data-testid="choice-no"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault()
              yes.current?.focus()
            }
          }}
        >
          No
        </Button>
      </div>
    </div>
  )
}

function GraphUi() {
  const completed = useJourney((s) => s.completed)
  const choice = useJourney((s) => s.choice)
  const enterScene = useJourney((s) => s.enterScene)
  const restart = useJourney((s) => s.restartJourney)
  const openSettings = useJourney((s) => s.setSettingsOpen)
  const next = nextSceneId(completed, choice)
  const asking = reflectionPending(completed, choice)
  return (
    <div className="layer" data-testid="graph-ui" data-choice={choice ?? ''}>
      <Header graph />
      <GraphNodes />
      {asking && <Reflection />}
      <Button className="corner corner--bl" onClick={() => openSettings(true)} data-testid="graph-settings">Settings</Button>
      <div className="corner corner--br">
        {next ? (
          <Button kind="primary" onClick={() => enterScene(next)} data-testid="graph-continue">Continue</Button>
        ) : asking ? null : (
          <Button kind="primary" onClick={restart} data-testid="graph-again">Again</Button>
        )}
      </div>
    </div>
  )
}

function SceneUi() {
  const id = useJourney((s) => s.sceneId)
  const epoch = useJourney((s) => s.epoch)
  const settled = useJourney((s) => s.settled)
  const paused = useJourney((s) => s.paused)
  const idleAdvance = useJourney((s) => s.settings.idleAdvance)
  const { setPaused, backToGraph, nextScene, againScene } = useJourney.getState()
  const minDwellMs = id ? SCENE_META[id - 1].minDwellMs : 0
  const [dwellKey, setDwellKey] = useState('')
  const key = `${id}:${epoch}`
  const dwell = minDwellMs <= 0 || dwellKey === key

  useEffect(() => {
    if (!id || minDwellMs <= 0) return
    const t = window.setTimeout(() => setDwellKey(key), minDwellMs)
    return () => window.clearTimeout(t)
  }, [id, key, minDwellMs])

  const ready = settled && dwell
  useEffect(() => {
    if (!ready || !idleAdvance || paused) return
    const t = window.setTimeout(() => useJourney.getState().nextScene(), 12000)
    return () => window.clearTimeout(t)
  }, [ready, idleAdvance, paused])

  return (
    <div className="layer" data-testid="scene-ui" data-scene={id ?? ''}>
      <Narrative />
      <Button className="corner corner--tr" onClick={() => setPaused(true)} data-testid="pause" aria-label="Pause">Pause</Button>
      <div className="corner corner--bl dock" data-testid="scene-nav">
        <Button kind="ghost" onClick={backToGraph} data-testid="back-to-graph">Back to graph</Button>
        <RewindControl sceneKey={key} />
      </div>
      {ready && (
        <div className="corner corner--br" data-testid="scene-end-controls">
          <Button kind="ghost" onClick={againScene} data-testid="again">Again</Button>
          <Button kind="primary" onClick={nextScene} data-testid="continue">Continue</Button>
        </div>
      )}
    </div>
  )
}

function RevealUi() {
  const y = useFigmaY()
  const step = useReveal((s) => s.step)
  const setStep = useReveal((s) => s.set)
  const enterGraph = useJourney((s) => s.enterGraph)
  const restart = useJourney((s) => s.restartJourney)
  const choice = useJourney((s) => s.choice)
  const petName = useJourney((s) => s.petName)
  const completeAll = () => {
    const s = useJourney.getState()
    // the peaceful ending never walked the partner scenes
    for (let i = 1; i <= (s.choice === 'no' ? 6 : 9); i++) s.completeScene(i)
  }
  useEffect(completeAll, [])
  return (
    <div className="layer" data-testid="reveal-ui" data-step={step} data-ending={choice === 'no' ? 'peaceful' : 'positive'}>
      {choice === 'no' && step === 0 && <p className="narrative narrative--genesis" style={{ top: y(690) }} data-testid="narrative">{petName ? `${petName}. Its own light.` : 'Its own light.'}</p>}
      <Button className="corner corner--tr" onClick={() => useJourney.getState().setPaused(true)} data-testid="pause" aria-label="Pause">Pause</Button>
      {step < 2 ? (
        <Button kind="ghost" className="corner corner--br" onClick={() => setStep(step + 1)} data-testid="reveal-skip" style={{ opacity: 0.5 }}>Skip</Button>
      ) : (
        <div className="corner corner--br" data-testid="reveal-end-controls">
          <Button onClick={restart} data-testid="again">Again</Button>
          <Button kind="primary" onClick={enterGraph} data-testid="back-to-graph">Back to graph</Button>
        </div>
      )}
      <p className="sr-only" aria-live="polite" role="status">
        {step === 0 ? (choice === 'no' ? 'One light, its own.' : 'Two lights, each its own.') : step === 1 ? 'The view widens.' : 'The whole graph.'}
      </p>
    </div>
  )
}

/** Keep an overlay mounted for its short exit (140 ms ease-out, opacity + transform only); instant under reduced motion. */
function useOverlayPresence(kind: 'settings' | 'pause' | null, reduced: boolean) {
  // derived during render (no setState in an effect): the last open kind lingers until its exit timer says it is gone
  const [lastKind, setLastKind] = useState(kind)
  const [gone, setGone] = useState(true)
  if (kind && kind !== lastKind) setLastKind(kind)
  if (kind && gone) setGone(false)
  const lingering = !kind && !!lastKind && !gone && !reduced
  useEffect(() => {
    if (!lingering) return
    const id = window.setTimeout(() => setGone(true), 150)
    return () => window.clearTimeout(id)
  }, [lingering])
  if (kind) return { kind, closing: false }
  return lingering ? { kind: lastKind, closing: true } : { kind: null, closing: false }
}

const GESTURE_WORD = { tap: 'Tap', hold: 'Hold', drag: 'Drag', flick: 'Flick', circle: 'Circle', taps: 'Keep tapping' } as const

/** The word for the gesture the scene is asking for, under its animated cue (polite live region). */
function GestureCaption() {
  const g = useGestureCaption()
  const paused = useJourney((s) => s.paused)
  return (
    <p className={`gesture-caption${g && !paused ? ' gesture-caption--on' : ''}`} aria-live="polite" data-testid="gesture-caption">
      {g ? GESTURE_WORD[g] : ''}
    </p>
  )
}

/** The colour the player gave the Pet's light tints its own aura in every scene. */
function usePetColor() {
  const color = useJourney((s) => s.petColor)
  useEffect(() => {
    setRelational({ ownColor: color ?? PET_COLORS[0].hex })
  }, [color])
}

/** DOM overlay: all essential controls. Everything is a real button (44px target, focus ring). */
export function Ui() {
  const phase = useJourney((s) => s.phase)
  const paused = useJourney((s) => s.paused)
  const settingsOpen = useJourney((s) => s.settingsOpen)
  const reduced = useJourney((s) => s.settings.reducedMotion)
  const m = useStageMetrics((s) => s.m)
  const rewinding = useRewind((s) => s.active)
  const page = useJourney((s) => s.page)
  const overlay = useOverlayPresence(settingsOpen ? 'settings' : paused && !page ? 'pause' : null, reduced)
  useHotkeys()
  usePetColor()
  return (
    <div className="ui" data-testid="ui" data-phase={phase} data-reduced={reduced} data-rewinding={rewinding} style={{ ['--s' as string]: m.scale }}>
      {phase === 'landing' && <Landing />}
      {phase === 'genesis' && <Genesis />}
      {phase === 'graph' && <GraphUi />}
      {phase === 'scene' && <SceneUi />}
      {phase === 'reveal' && <RevealUi />}
      {(phase === 'scene' || phase === 'genesis' || phase === 'landing' || phase === 'reveal') && <GestureCaption />}
      {page && <InfoPage page={page} />}
      {overlay.kind === 'settings' ? <SettingsOverlay closing={overlay.closing} /> : overlay.kind === 'pause' ? <PauseOverlay closing={overlay.closing} /> : null}
    </div>
  )
}
