import type { SceneModule } from './types'
import s1 from './01-encounter'
import s2 from './02-curiosity'
import s3 from './03-connection'
import s4 from './04-uncertainty'
import s5 from './05-rejection'
import s6 from './06-withdrawal'
import s7 from './07-real-meeting'
import s8 from './08-shared-moments'
import s9 from './09-ending'

/** Scene registry in prototype order; index = id - 1. Add real mechanics inside each module. */
export const SCENES: SceneModule[] = [s1, s2, s3, s4, s5, s6, s7, s8, s9]
export const sceneById = (id: number | null): SceneModule | null => (id == null ? null : (SCENES[id - 1] ?? null))
export type { SceneModule, SceneProps } from './types'
