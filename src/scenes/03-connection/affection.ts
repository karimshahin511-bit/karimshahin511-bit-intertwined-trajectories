/**
 * Affection as light intensity (faculty review 2026-12-10): closeness alone does not say affection, the way two lights
 * shine together does. Each light has a level (1 = its ordinary brightness) and the pair has an alignment (0..1: how far
 * their colours meet). Three outcomes, all driven by how the player holds on:
 *  - balanced: a steady hold raises both lights TOGETHER to the same level, and their colours align;
 *  - overshadowing: pulling too hard makes the Pet blaze while the Other's light shrinks;
 *  - merging too much: holding on tight for too long (a long, hard braid) dims BOTH lights.
 * Pure and deterministic; the scene smooths the result over time.
 */
export interface AffectionInput {
  /** How bonded this step is (the scene's GLOW table, 0..1). */
  bond: number
  /** 0..1 how hard the player pulls (the weave tension). */
  tension: number
  /** Half-twists woven so far (how tightly and how long they have held). */
  braid: number
}
export interface AffectionLight {
  pet: number
  other: number
  /** 0..1 how far the two colours meet. */
  align: number
  /** 0..1 how much one light overshadows the other. */
  overshadow: number
  /** 0..1 how much the merge dims them. */
  smother: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** Tension above which the pull overshadows the Other, and where it is total. */
export const OVERSHADOW_FROM = 0.55
export const OVERSHADOW_FULL = 0.9
/** Braid (half-twists) above which merging starts to dim both lights, and where it is total. */
export const SMOTHER_FROM = 10
export const SMOTHER_FULL = 18

export function affectionLight({ bond, tension, braid }: AffectionInput): AffectionLight {
  const b = clamp01(bond)
  const overshadow = clamp01((tension - OVERSHADOW_FROM) / (OVERSHADOW_FULL - OVERSHADOW_FROM))
  const smother = clamp01((braid - SMOTHER_FROM) / (SMOTHER_FULL - SMOTHER_FROM))
  // balanced: both rise together with the bond
  const shared = 0.75 + 0.6 * b
  const dim = 1 - 0.6 * smother
  return {
    pet: (shared + 0.55 * overshadow) * dim,
    other: shared * (1 - 0.65 * overshadow) * dim,
    align: b * (1 - overshadow) * (1 - smother),
    overshadow,
    smother,
  }
}
