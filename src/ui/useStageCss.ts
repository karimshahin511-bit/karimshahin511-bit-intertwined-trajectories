import { useStageMetrics } from '../engine/metrics'

/** Figma y (px) -> CSS top in px for the current viewport (matches the canvas mapping). */
export function useFigmaY(): (y: number) => number {
  const m = useStageMetrics((s) => s.m)
  return (y) => m.height / 2 + (y - 450) * m.scale
}
