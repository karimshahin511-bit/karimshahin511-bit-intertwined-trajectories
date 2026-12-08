import * as THREE from 'three'

/** [position, r, g, b] stops, 0..255. Planet = our violet world; moon = the Pet's own light, from deep blue through pale to an amber rim. */
export type Ramp = ReadonlyArray<readonly [number, number, number, number]>
export const PLANET_RAMP: Ramp = [[0, 98, 96, 232], [0.35, 46, 44, 150], [1, 4, 4, 24]]
export const MOON_RAMP: Ramp = [[0, 8, 8, 14], [0.3, 14, 22, 52], [0.42, 40, 70, 130], [0.56, 130, 170, 215], [0.72, 200, 220, 245], [0.88, 232, 214, 200], [1, 247, 181, 92]]

export function rampTexture(ramp: Ramp, size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * 4)
  for (let i = 0; i < size; i++) {
    const u = i / (size - 1)
    let k = 1
    while (k < ramp.length - 1 && u > ramp[k][0]) k++
    const a = ramp[k - 1]
    const b = ramp[k]
    const p = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0] || 1)))
    data[i * 4] = a[1] + (b[1] - a[1]) * p
    data[i * 4 + 1] = a[2] + (b[2] - a[2]) * p
    data[i * 4 + 2] = a[3] + (b[3] - a[3]) * p
    data[i * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat)
  t.colorSpace = THREE.NoColorSpace
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.needsUpdate = true
  return t
}

const vert = /* glsl */ `
varying vec2 vP;
void main(){ vP = (uv - 0.5) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
/**
 * Planet / moon orb on a quad covering 1.32 x the ellipse. p is in ellipse units (1 = edge). `uMix` blends moon (0) into
 * planet (1): colour ramp, halo hue and the gradient extent (GlowLab orb()).
 */
const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform sampler2D uMoon; uniform sampler2D uPlanet;
uniform float uMix; uniform float uK; uniform float uAlpha; uniform float uRyPx; uniform float uGradPx;
uniform vec3 uHaloMoon; uniform vec3 uHaloPlanet;
void main(){
  vec2 p = vP * 1.32;
  float r = length(p);
  float mixv = uMix;
  // halo
  vec3 hc = mix(uHaloMoon, uHaloPlanet, mixv);
  float hr = mix(1.28, 1.16, mixv);
  float halo = smoothstep(0.88, 0.88 + (hr - 0.88) * 0.3, r) * (1.0 - smoothstep(0.88 + (hr - 0.88) * 0.3, hr, r));
  halo *= mix(0.55, 0.35, mixv) * uK;
  float body = 1.0 - smoothstep(0.985, 1.0, r);
  // vertical gradient: from the top edge down uGradPx px (moon: the whole diameter)
  float y = (p.y * -1.0 + 1.0) * uRyPx;
  float u = clamp(y / max(1.0, mix(uRyPx * 2.0, uGradPx, mixv)), 0.0, 1.0);
  vec3 cm = texture2D(uMoon, vec2(u, 0.5)).rgb;
  vec3 cp = texture2D(uPlanet, vec2(u, 0.5)).rgb;
  vec3 col = mix(cm, cp, mixv);
  // inner edge glow of the moon (warm rim, fades into the planet)
  float rim = smoothstep(0.7, 1.0, r) * (1.0 - mixv);
  col += uHaloMoon * rim * 0.55 * body;
  // bright top edge
  float top = smoothstep(0.045, 0.0, abs(r - 0.985)) * smoothstep(-0.2, 0.9, p.y) * 0.9;
  vec3 topc = mix(vec3(1.0, 0.93, 0.86), vec3(0.78, 0.77, 1.0), mixv);
  float a = (body * mix(0.7, 1.0, mixv) * min(1.0, uK) + halo * (1.0 - body)) * uAlpha;
  vec3 outc = col * body * mix(0.7, 1.0, mixv) * min(1.0, uK) + hc * halo * (1.0 - body) + topc * top * uK;
  a = clamp(a + top * uAlpha * uK, 0.0, 1.0);
  gl_FragColor = vec4(outc * uAlpha, a);
  #include <colorspace_fragment>
}
`
export function createRampOrbMaterial(moon: THREE.Texture, planet: THREE.Texture) {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uMoon: { value: moon },
      uPlanet: { value: planet },
      uMix: { value: 1 },
      uK: { value: 1 },
      uAlpha: { value: 1 },
      uRyPx: { value: 300 },
      uGradPx: { value: 280 },
      uHaloMoon: { value: new THREE.Color('#f7b55c') },
      uHaloPlanet: { value: new THREE.Color('#605cff') },
    },
  })
}
