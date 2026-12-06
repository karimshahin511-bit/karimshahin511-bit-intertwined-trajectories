import * as THREE from 'three'

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`

/**
 * Aura / halo: radial gradient fill (colour@fill -> 0) with an optional thin outline ring,
 * matching components/aura-breath-*.svg (fill #a8c7e8@0.35->0, stroke #a9c7e8@0.5).
 * `uRadius` is in quad units (0..0.5 of the quad); `uRing` toggles the stroke.
 */
const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor; uniform float uFill; uniform float uRingAlpha; uniform float uRadius; uniform float uOpacity;
uniform float uStroke; uniform float uSoft;
void main(){
  float r = length(vUv - 0.5);
  float x = r / uRadius;
  float fill = (1.0 - smoothstep(0.0, 1.0, x)) * uFill;
  fill *= 1.0 - smoothstep(1.0, 1.0 + max(uSoft, 0.001), x);
  float ring = (1.0 - smoothstep(0.0, uStroke, abs(r - uRadius))) * uRingAlpha;
  float a = clamp(fill + ring, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`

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
    },
  })
}
export type AuraMaterial = ReturnType<typeof createAuraMaterial>
