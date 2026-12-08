import * as THREE from 'three'
import { OPTICS_GLSL, OPTICS_UNIFORMS_GLSL } from './optics.glsl'
import { opticsUniforms } from '../engine/optics/uniforms'

export interface SpriteLightUniforms {
  /** 1 for the Pet (its individual light fades in Darkness), 0 for others. */
  uSelf: THREE.IUniform<number>
  /** (direction to the other in the sprite's local frame, amount 0..1). */
  uMutual: THREE.IUniform<THREE.Vector3>
  uMutualCol: THREE.IUniform<THREE.Color>
  /** 1 / texture size (alpha-edge normals for the facing-side light). */
  uTexel: THREE.IUniform<THREE.Vector2>
}

/**
 * Patches a textured MeshBasicMaterial (the original SVG art) with the relational light, without replacing the art:
 *  - Pet: `individual` -> 0 fades the art to a faint internal gradient (the art's own light/dark structure, recoloured with
 *    the Pet's own colour, halo gone); it returns as `individual` rises.
 *  - mutual illumination: the facing side (from the alpha edge normal) takes the other's colour, mixed in linear light.
 * At defaults (individual 1, no neighbour) the output is bit-identical to the unpatched material.
 */
export function patchSpriteLight(mat: THREE.MeshBasicMaterial, self: boolean): SpriteLightUniforms {
  const light: SpriteLightUniforms = {
    uSelf: { value: self ? 1 : 0 },
    uMutual: { value: new THREE.Vector3() },
    uMutualCol: { value: new THREE.Color('#ffffff') },
    uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
  }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, opticsUniforms, light)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `${OPTICS_UNIFORMS_GLSL}\n${OPTICS_GLSL}\nuniform float uSelf; uniform vec3 uMutual; uniform vec3 uMutualCol; uniform vec2 uTexel;\nvoid main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
{
  float ind = mix(1.0, uRel.x, uSelf);
  if (uMutual.z > 0.002) {
    vec2 tx = uTexel * 2.0;
    float aR = texture2D(map, vMapUv + vec2(tx.x, 0.0)).a;
    float aL = texture2D(map, vMapUv - vec2(tx.x, 0.0)).a;
    float aU = texture2D(map, vMapUv + vec2(0.0, tx.y)).a;
    float aD = texture2D(map, vMapUv - vec2(0.0, tx.y)).a;
    vec2 g = vec2(aR - aL, aU - aD);
    float gl = length(g);
    float facing = smoothstep(0.0, 0.9, dot(-g / (gl + 1e-4), normalize(uMutual.xy + 1e-5)));
    float edge = clamp(gl * 1.6, 0.0, 1.0);
    float k = facing * edge * uMutual.z * 0.6;
    diffuseColor.rgb = lightAdd(diffuseColor.rgb, uMutualCol, k);
    diffuseColor.a = max(diffuseColor.a, k * 0.5 * opacity);
  }
  if (ind < 0.999) {
    float tA = texture2D(map, vMapUv).a;
    float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 faintC = lin2srgb(uOwnLin) * (0.35 + 0.65 * luma);
    diffuseColor.rgb = mix(faintC, diffuseColor.rgb, ind);
    diffuseColor.a *= mix(smoothstep(0.45, 0.95, tA) * 0.3 / max(tA, 0.05), 1.0, ind);
  }
}
#endif`,
      )
  }
  mat.customProgramCacheKey = () => 'spritelight'
  return light
}
