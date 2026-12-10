import * as THREE from 'three'
import { OPTICS_GLSL, OPTICS_UNIFORMS_GLSL } from './optics.glsl'
import { opticsUniforms } from '../engine/optics/uniforms'

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`

/**
 * Aura / halo: radial gradient fill (colour@fill -> 0) with an optional thin outline ring,
 * matching components/aura-breath-*.svg (fill #a8c7e8@0.35->0, stroke #a9c7e8@0.5).
 * `uRadius` is in quad units (0..0.5 of the quad); `uRing` toggles the stroke.
 */
const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
${OPTICS_UNIFORMS_GLSL}
${OPTICS_GLSL}
uniform float uPetAura; uniform float uAccentRing;
uniform vec3 uColor; uniform float uFill; uniform float uRingAlpha; uniform float uRadius; uniform float uOpacity;
uniform float uStroke; uniform float uSoft;
void main(){
  float r = length(vUv - 0.5);
  float x = r / uRadius;
  float fill = (1.0 - smoothstep(0.0, 1.0, x)) * uFill;
  fill *= 1.0 - smoothstep(1.0, 1.0 + max(uSoft, 0.001), x);
  // faculty review (2026-12-10): no outlines; the aura's edge is a soft rim of light, not a hairline
  float ring = exp(-pow((r - uRadius) / (uRadius * 0.07 + uStroke), 2.0)) * uRingAlpha * 0.45;
  // The Pet's ORIGINAL aura follows its individual light (faint in Darkness), swells a little with the heartbeat and takes
  // some of the shared light; the accent is a thin ring of the OTHER's colour just outside it (uAccentRing = ring radius scale).
  float shareK = uRel.y * uRel2.y;
  float own = mix(1.0, uRel.x, uPetAura);
  float k = own * (1.0 + uPetAura * 0.5 * uRel2.w);
  vec3 col = lightMix(uColor, lin2srgb(uAccentLin), uPetAura * 0.4 * shareK);
  float a = clamp(fill + ring, 0.0, 1.0) * uOpacity * k;
  if (uAccentRing > 0.0) {
    float rr = uRadius * uAccentRing;
    float acc = uRel.z;
    float ar = exp(-pow((r - rr) / (uRadius * 0.05 + uStroke), 2.0)) * 0.4;
    float ag = exp(-pow((r - rr) / (uRadius * 0.16), 2.0)) * 0.22;
    col = lin2srgb(uAccentLin);
    a = clamp(ar + ag, 0.0, 1.0) * acc * uOpacity * (1.0 + 0.4 * uRel2.w) * (1.0 - smoothstep(0.5, 0.5 + 0.02, r));
  }
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`

/** The Pet's original aura colours (#a8c7e8 / #a9c7e8 and its pale variants) follow the Pet's relational light automatically. */
function petLike(color: string): boolean {
  const n = parseInt(color.replace('#', '').slice(0, 6), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return Math.abs(r - 0xa9) < 28 && Math.abs(g - 0xc7) < 28 && Math.abs(b - 0xe8) < 28
}

export function createAuraMaterial(color = '#a9c7e8') {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uFill: { value: 0.35 },
      uRingAlpha: { value: 0.5 },
      uRadius: { value: 0.34 },
      uOpacity: { value: 1 },
      uStroke: { value: 0.003 },
      uSoft: { value: 0.3 },
      uPetAura: { value: petLike(color) ? 1 : 0 },
      uAccentRing: { value: 0 },
      ...opticsUniforms,
    },
  })
}
export type AuraMaterial = ReturnType<typeof createAuraMaterial>
