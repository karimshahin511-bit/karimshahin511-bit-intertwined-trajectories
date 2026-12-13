import { useNarration } from '../scenes/api'

/**
 * One narrative line, announced politely (aria-live). Inter Medium 24 white@0.95 per Figma.
 * Owner review (2026-12-13): at mid-height the line ran over the characters; it now sits in the low band, just above
 * "Back to graph", where the camera never frames a character.
 */
export function Narrative() {
  const text = useNarration((s) => s.text)
  return (
    <>
      <div className="scrim" aria-hidden="true" />
      <p
        className="narrative"
        style={{ bottom: 'clamp(92px, 12vh, 124px)' }}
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
