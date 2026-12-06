import { create } from 'zustand'
import { DEFAULT_STAGE, type StageMetrics } from './stage'

/** Latest stage metrics, published by <StageRig/> so DOM overlays and the canvas agree. */
export const useStageMetrics = create<{ m: StageMetrics; set(m: StageMetrics): void }>()((set) => ({
  m: DEFAULT_STAGE,
  set: (m) => set({ m }),
}))

export const getStage = (): StageMetrics => useStageMetrics.getState().m
