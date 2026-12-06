import { useNarration } from '../scenes/api'

/** One narrative line, announced politely (aria-live). Inter Medium 24 white@0.95 per Figma. */
export function Narrative() {
  const text = useNarration((s) => s.text)
  return (
    <>
      <div className="scrim" aria-hidden="true" />
      <p
        className="narrative"
        style={{ bottom: 'clamp(104px, 31.7vh, 290px)' }}
        aria-live="polite"
        role="status"
        data-testid="narrative"
        key={text ?? 'none'}
      >
        {text}
      </p>
    </>
  )
}
