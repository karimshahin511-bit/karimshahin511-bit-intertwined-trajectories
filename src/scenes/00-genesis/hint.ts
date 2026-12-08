import { create } from 'zustand'

/** Idle-hint visibility and an optional narrative override for the DOM (written from the frame loop only on change). */
export const useGenesisHint = create<{ hint: boolean; line: string | null }>()(() => ({ hint: false, line: null }))
export const publishHint = (v: boolean) => {
  if (useGenesisHint.getState().hint !== v) useGenesisHint.setState({ hint: v })
}
export const setGenesisLine = (line: string | null) => {
  if (useGenesisHint.getState().line !== line) useGenesisHint.setState({ line })
}

/** Written by the crowd step: once the other entity is discovered the signifiers (hold hint) are gone. */
export const crowdFx = { discovered: false }
