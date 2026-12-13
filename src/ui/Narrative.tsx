import { useNarration } from '../scenes/api'

/**
 * One narrative line, announced politely (aria-live). Inter Medium 24 white@0.95 per Figma.
 * Soft neon noir (owner style brief, 2026-12-13): the line is centred near the top, large and light, fading in from a
 * soft blur; the characters keep the middle of the frame.
 */
export function Narrative() {
  const text = useNarration((s) => s.text)
  return (
    <>
      <div className="scrim" aria-hidden="true" />
      <p
        className="narrative"
        style={{ top: 'clamp(72px, 11vh, 120px)' }}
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
