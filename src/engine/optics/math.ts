/**
 * Pure optical math (CPU mirror of the GLSL chunk in src/shaders/optics.glsl.ts). Physically INFORMED, artistic where stated:
 * Schlick Fresnel, Snell refraction offset, Beer-Lambert transmittance, inverse-square softened proximity, and the
 * sRGB <-> linear light mixing used because the canvas runs with colour management OFF (raw legacy sRGB end to end).
 */

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a || 1e-9))
  return t * t * (3 - 2 * t)
}

/** Schlick's approximation of the Fresnel reflectance. cosTheta = dot(normal, view), f0 = reflectance at normal incidence. */
export function fresnelSchlick(cosTheta: number, f0 = 0.04): number {
  const m = 1 - clamp01(cosTheta)
  const m2 = m * m
  return f0 + (1 - f0) * m2 * m2 * m
}

/** Snell's law: sin(theta_t) = n1 / n2 * sin(theta_i). Returns the refracted angle (rad) or NaN on total internal reflection. */
export function snellAngle(thetaI: number, n1 = 1, n2 = 1.5): number {
  const s = (n1 / n2) * Math.sin(thetaI)
  return Math.abs(s) > 1 ? NaN : Math.asin(s)
}

/**
 * Lateral displacement of the ray leaving a slab of `thickness` after refraction (what is seen behind shifts by this much):
 * thickness * (tan(theta_i) - tan(theta_t)). Capped so grazing angles stay bounded (artistic limit).
 */
export function refractOffset(cosI: number, thickness: number, ior = 1.5, cap = 2): number {
  const c = clamp01(cosI)
  const thetaI = Math.acos(c)
  const thetaT = snellAngle(thetaI, 1, ior)
  if (Number.isNaN(thetaT)) return cap * thickness
  const d = thickness * (Math.tan(thetaI) - Math.tan(thetaT))
  return Math.min(d, cap * thickness)
}

/** Beer-Lambert transmittance through `thickness` with absorption coefficient `sigma`: T = exp(-sigma * thickness). */
export function beerLambert(sigma: number, thickness: number): number {
  return Math.exp(-sigma * Math.max(0, thickness))
}

/** Thickness of a lens-like body from the normalised depth inside the outline (0 at the rim, 1 at the deepest point). */
export function lensThickness(depth01: number): number {
  const d = clamp01(depth01)
  return Math.sqrt(Math.max(0, 1 - (1 - d) * (1 - d)))
}

/** Scattering-inspired halo: a narrow forward lobe plus a faint wide tail (two-lobe approximation of multiple scattering). */
export function scatterHalo(distOut: number, tail = 0.1, reach = 0.6): number {
  const d = Math.max(0, distOut)
  return Math.exp(-d * 4.2) + tail * Math.exp(-d * 1.1) * (1 - smoothstep(0, reach, d))
}

/** Inverse-square falloff softened at close range so two lights never blow up when they overlap. */
export function inverseSquareSoft(distance: number, soft = 120): number {
  const r = distance / soft
  return 1 / (1 + r * r)
}

/**
 * Light one entity receives from another, 0..1: `otherStrength` * softened inverse-square, with a smooth cut at `reach`.
 * Exposed per character as `lightReceived` (the motion engineer maps it to a subtle surface deformation).
 */
export function lightReceived(distance: number, otherStrength = 1, soft = 120, reach = 560): number {
  const cut = 1 - smoothstep(reach * 0.6, reach, distance)
  return clamp01(otherStrength * inverseSquareSoft(distance, soft) * cut * 1.6)
}

/* ------------------------------------------------------------------ colour (sRGB <-> linear), one tone curve */

export const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
export const linearToSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)

export type RGB = [number, number, number]

/** Parse '#rrggbb' (or '#rgb') to 0..1 sRGB. */
export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Mix two sRGB colours in linear light (the right way to blend light). */
export function mixLinear(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t)
  return [0, 1, 2].map((i) => linearToSrgb(srgbToLinear(a[i]) * (1 - k) + srgbToLinear(b[i]) * k)) as RGB
}

/** The one tone curve: identity up to the knee, then an exponential shoulder asymptoting at 1 (C1 continuous). */
export const TONE_KNEE = 0.8
export function toneCurve(x: number, knee = TONE_KNEE): number {
  if (x <= knee) return x
  return knee + (1 - knee) * (1 - Math.exp(-(x - knee) / (1 - knee)))
}
