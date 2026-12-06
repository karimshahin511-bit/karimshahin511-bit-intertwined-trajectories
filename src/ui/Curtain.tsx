/** Void dissolve used between worlds (Figma DISSOLVE .2-.6s). */
export function Curtain({ on }: { on: boolean }) {
  return <div className={`curtain${on ? ' curtain--on' : ''}`} aria-hidden="true" data-testid="curtain" />
}
