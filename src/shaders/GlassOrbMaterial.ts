import * as THREE from 'three'
import { OPTICS_GLSL, OPTICS_UNIFORMS_GLSL } from './optics.glsl'
import { opticsUniforms } from '../engine/optics/uniforms'

export interface GlassOrbUniforms {
  uTint: THREE.Color
  uRim: THREE.Color
  uHalo: THREE.Color
  uHaloAmount: number
  uOpacity: number
  uTime: number
  uMotion: number
}

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`

/**
 * Procedural Pet orb: dark glass sphere with inner gradient, fresnel rim, specular arc and soft halo.
 * Used as the instant fallback while the original SVG layers rasterise, and for tiny/LOD orbs.
 * The quad is expected to cover the art box (168px) of the sprite; the body occupies ~58% of it.
 */
const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
${OPTICS_UNIFORMS_GLSL}
${OPTICS_GLSL}
uniform vec3 uMutual; uniform vec3 uMutualCol;
uniform vec3 uTint; uniform vec3 uRim; uniform vec3 uHalo;
uniform float uHaloAmount; uniform float uOpacity; uniform float uTime; uniform float uMotion;
void main(){
  vec2 p = (vUv - 0.5) * 2.0;           // -1..1 over art box
  float R = 0.58;                         // body radius in art box units
  float r = length(p);
  float body = smoothstep(R, R - 0.012, r);
  float rn = clamp(r / R, 0.0, 1.0);
  // inner gradient: darker core, lighter near the lit edge (upper-left)
  vec2 light = normalize(vec2(-0.55, 0.65));
  float lit = dot(normalize(p + 1e-5), light) * 0.5 + 0.5;
  vec3 inner = mix(vec3(0.045,0.055,0.075), uTint, pow(rn, 2.2) * (0.35 + 0.65 * lit));
  // fresnel rim
  // Schlick Fresnel with the bevel-projected cosine (1 - rn): f0 = 0 reproduces the original rn^5 rim
  float fres = fresnelSchlick(1.0 - rn, 0.0);
  vec3 col = inner + uRim * fres * (0.35 + 0.5 * lit);
  // specular arc, top-left
  float ang = atan(p.y, p.x);
  float arc = smoothstep(0.05, 0.0, abs(rn - 0.86)) * smoothstep(0.9, 2.2, ang) * smoothstep(3.2, 2.4, ang);
  col += vec3(0.85, 0.92, 1.0) * arc * 0.55;
  // soft specular blob
  float blob = exp(-pow(length(p - vec2(-0.2, 0.26)) * 5.2, 2.0));
  col += vec3(0.8,0.88,1.0) * blob * 0.16;
  // dark outline
  float edge = smoothstep(R - 0.02, R, r) * body;
  col = mix(col, vec3(0.0), edge * 0.7);
  // halo
  float halo = exp(-pow((r - R*0.6) * 2.6, 2.0)) * uHaloAmount * (1.0 - body);
  halo *= 1.0 + 0.04 * sin(uTime * 1.57) * uMotion;
  // relational light: individual field, light shared with the other, heartbeat, mutual illumination on the facing side
  float ind = uRel.x;
  float shareK = uRel.y * uRel2.y;
  float face = smoothstep(0.0, 0.95, dot(normalize(p + 1e-5), normalize(uMutual.xy + 1e-5))) * uMutual.z;
  halo *= ind * (1.0 + 0.35 * shareK) * (1.0 + 0.5 * uRel2.w);
  vec3 haloC = lightMix(uHalo, lin2srgb(uAccentLin), 0.45 * shareK);
  haloC = lightMix(haloC, uMutualCol, face * 0.6);
  halo += 0.1 * face * exp(-pow((r - R) * 5.0, 2.0)) * (1.0 - body);
  col = lightAdd(col, uMutualCol, face * pow(rn, 3.0) * 0.5 * body);
  // Darkness: only the faint inner gradient in the Pet's own colour remains
  vec3 faintC = lin2srgb(uOwnLin * (0.55 + 0.45 * (1.0 - rn)));
  float faintA = body * (0.07 + 0.2 * (1.0 - rn));
  col = mix(faintC, col, ind);
  float bodyA = mix(faintA, body, ind);
  vec3 outCol = col * bodyA + haloC * halo;
  float a = clamp(bodyA + halo * 0.55, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(outCol, a);
  #include <colorspace_fragment>
}
`

export function createGlassOrbMaterial(): THREE.ShaderMaterial & { uniforms: { [K in keyof GlassOrbUniforms]: THREE.IUniform<GlassOrbUniforms[K]> } } {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uTint: { value: new THREE.Color('#a9c7e8') },
      uRim: { value: new THREE.Color('#bcd3ee') },
      uHalo: { value: new THREE.Color('#a9c7e8') },
      uHaloAmount: { value: 0.3 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uMutual: { value: new THREE.Vector3(0, 0, 0) },
      uMutualCol: { value: new THREE.Color('#ffffff') },
      ...opticsUniforms,
    },
  }) as never
}
