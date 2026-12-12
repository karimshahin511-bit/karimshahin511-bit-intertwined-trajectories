import { useEffect, useRef, type ReactNode } from 'react'
import { useJourney } from '../state/store'
import { Button } from './Button'

function useDialogFocus(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = ref.current
    const focusables = () => [...(root?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
    focusables()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !root) return
      const f = focusables()
      if (!f.length) return
      const first = f[0]
      const last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.({ preventScroll: true })
    }
  }, [ref])
}

function Dialog({ label, wide, children, testId, closing }: { label: string; wide?: boolean; children: ReactNode; testId: string; closing?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref)
  return (
    <div className="backdrop hit" data-testid={`${testId}-backdrop`} data-closing={closing ? true : undefined} inert={closing}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} className={`sheet${wide ? ' sheet--wide' : ''}`} data-testid={testId}>
        {children}
      </div>
    </div>
  )
}

export function PauseOverlay({ closing }: { closing?: boolean }) {
  const s = useJourney.getState
  const phase = useJourney((x) => x.phase)
  const setPaused = useJourney((x) => x.setPaused)
  const inScene = phase === 'scene'
  return (
    <Dialog label="Paused" testId="pause-overlay" closing={closing}>
      <h2>Paused</h2>
      <div className="stack">
        <Button kind="primary" onClick={() => setPaused(false)} data-testid="resume">Resume</Button>
        <Button onClick={() => s().setSettingsOpen(true)} data-testid="open-settings">Settings</Button>
      </div>
      <div className="stack stack--leave" role="group" aria-label="Leave this moment">
        {inScene && <Button kind="ghost" onClick={() => { s().againScene() }} data-testid="pause-again">Again</Button>}
        {inScene && <Button kind="ghost" onClick={() => s().nextScene()} data-testid="skip-scene">Skip scene</Button>}
        {phase !== 'graph' && <Button kind="ghost" onClick={() => s().backToGraph()} data-testid="pause-graph">Back to graph</Button>}
        <Button kind="ghost" onClick={() => s().exitToLanding()} data-testid="exit">Exit</Button>
      </div>
    </Dialog>
  )
}

export function SettingsOverlay({ closing }: { closing?: boolean }) {
  const settings = useJourney((x) => x.settings)
  const setSetting = useJourney((x) => x.setSetting)
  const close = useJourney((x) => x.setSettingsOpen)
  const row = (key: 'sound' | 'idleAdvance' | 'graphLabels', label: string, note: string) => (
    <button type="button" role="switch" aria-checked={settings[key]} className="setting" onClick={() => setSetting(key, !settings[key])} data-testid={`setting-${key}`}>
      {label} — <b>{settings[key] ? 'on' : 'off'}</b>
      {note}
    </button>
  )
  return (
    <Dialog label="Settings" wide testId="settings-overlay" closing={closing}>
      <div className="sheet-row">
        <h2>Settings</h2>
        <Button onClick={() => close(false)} data-testid="close-settings">Close</Button>
      </div>
      <Button
        role="switch"
        aria-checked={settings.reducedMotion}
        aria-pressed={settings.reducedMotion}
        onClick={() => setSetting('reducedMotion', !settings.reducedMotion)}
        data-testid="setting-reducedMotion"
        style={{ background: settings.reducedMotion ? 'rgba(255,255,255,0.22)' : undefined }}
      >
        Reduce motion
      </Button>
      <div style={{ marginTop: 8 }}>
        {row('sound', 'Sound', '')}
        {row('idleAdvance', 'Auto continue', settings.idleAdvance ? '. The story moves on by itself: scene, graph, next scene.' : '. Press Continue to move on.')}
        {row('graphLabels', 'Graph labels', '')}
        <p className="keys">Keys — N continue · R again · G graph · Z hold to rewind · Esc pause</p>
      </div>
    </Dialog>
  )
}
