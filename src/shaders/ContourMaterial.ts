import * as THREE from 'three'
import { OPTICS_GLSL, OPTICS_UNIFORMS_GLSL } from './optics.glsl'
import { opticsUniforms } from '../engine/optics/uniforms'

/**
 * Glass material for an arbitrary closed contour (port of GlassOrbMaterial). The mesh is a triangulated contour:
 * a centre vertex, an inner ring, the outline and an outer halo ring. `aRn` is the edge-distance coordinate
 * (0 centre, 1 on the outline, >1 in the halo) interpolated across the triangles, so the fresnel rim, the inner
 * gradient and the specular arc follow the outline of ANY shape. `aP` is the position in rest radii (y up).
 */
const vert = /* glsl */ `
attribute float aD; attribute vec2 aP;
varying float vD; varying vec2 vP; varying vec2 vWorld;
void main(){ vD = aD; vP = aP; vWorld = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

/**
 * The original Pet, rebuilt as a function of the distance to the outline (so it holds for ANY shape, with a rim of constant
 * thickness): halo disc under the body, the soft dark shade, the body's radial glass gradient, the diagonal highlight wash,
 * a hairline rim (bright top-left and bottom-right, quiet between), a black outer stroke and two thin sheen arcs.
 * Layers are composited premultiplied, in the order of pet-neutral.svg.
 */
const frag = /* glsl */ `
precision highp float;
varying float vD; varying vec2 vP; varying vec2 vWorld;
${OPTICS_UNIFORMS_GLSL}
${OPTICS_GLSL}
uniform vec3 uMutual; uniform vec3 uMutualCol;
uniform vec3 uTint; uniform vec3 uRim; uniform vec3 uHalo;
uniform float uHaloAmount; uniform float uOpacity; uniform float uTime; uniform float uMotion; uniform vec2 uLight;
vec4 over(vec4 top, vec4 bot){ return top + bot * (1.0 - top.a); }
vec4 layer(vec3 c, float a){ return vec4(c * a, a); }
void main(){
  float d = vD;
  float px = fwidth(d) + 1e-5;
  float cover = clamp(d / px + 0.5, 0.0, 1.0);
  // inward direction on screen -> outward normal; light from the upper left
  vec2 gr = vec2(dFdx(d), dFdy(d));
  vec2 nrm = -gr / (length(gr) + 1e-7);
  vec2 L = normalize(uLight);
  float facing = dot(nrm, L);
  // position along the lit diagonal (-1 lower right .. 1 upper left, unit circle)
  float s = dot(vP, L);

  // halo: the glow disc is larger than the body and blurred; outside the outline it falls away
  float out_ = max(0.0, -d);
  float g = 1.0 - smoothstep(0.0, 0.5, out_ + 0.0);
  float breath = 1.0 + 0.05 * sin(uTime * 1.57) * uMotion;
  // persistent relational light: the Pet's own field (individual), the light shared with the other, the heartbeat
  float ind = uRel.x;
  float shareK = uRel.y * uRel2.y;
  float hk = uHaloAmount * (0.17 / 0.3) * breath * ind * (1.0 + 0.35 * shareK) * (1.0 + 0.5 * uRel2.w);
  float haloA = d > 0.0 ? hk * 1.05 : hk * scatterHalo(out_);
  vec3 haloC = lightMix(uHalo, lin2srgb(uAccentLin), 0.45 * shareK);
  // mutual illumination: the facing side of the halo takes the other's colour
  float mFace = smoothstep(0.0, 0.95, dot(nrm, normalize(uMutual.xy + 1e-5))) * uMutual.z;
  haloA += d > 0.0 ? 0.0 : 0.12 * mFace * exp(-out_ * 3.0);
  haloC = lightMix(haloC, uMutualCol, mFace * 0.6);
  vec4 col = layer(haloC, haloA);
  // refraction of what is behind (Snell offset through the body thickness), tinted by Beer-Lambert absorption
  float inD0 = max(d, 0.0);
  if (uOptics.x > 0.001 && d > 0.0) {
    float sinI = 1.0 - clamp(inD0 / 0.5, 0.0, 1.0);
    float cosI = sqrt(max(0.0, 1.0 - sinI * sinI));
    float thick = 18.0 * (0.25 + 0.75 * cosI);
    vec2 off = -nrm * refractShift(cosI, 1.5, thick) * 0.5 * (1.0 - cosI);
    vec3 T = beerLambert(vec3(0.020, 0.014, 0.010), thick);
    vec3 seen = texture2D(uBackdrop, backdropUv(vWorld + off)).rgb * T;
    col = over(layer(seen, cover * uOptics.x * smoothstep(0.0, 0.1, inD0)), col);
  }

  float inD = max(d, 0.0);
  // shade: a soft dark disc, a little smaller than the body
  float shadeA = 0.3 * smoothstep(0.05, 0.2, inD);
  col = over(layer(vec3(0.02, 0.02, 0.04), shadeA), col);
  // body: dark at the centre, pale glass towards the edge
  float depth = clamp(inD / 0.5, 0.0, 1.0);
  vec3 bodyC = vec3(0.04, 0.05, 0.08);
  float t = 1.0 - depth;
  float k1 = smoothstep(0.0, 0.5, t);
  float k2 = smoothstep(0.5, 1.0, t);
  vec3 midC = vec3(0.50, 0.64, 0.80);
  vec3 edgeC = vec3(0.80, 0.90, 1.0);
  // body opacity = 1 - Beer-Lambert transmittance; the thickness profile is fitted to the original art (0.5 -> 0.2 -> 0.07)
  const float SIGMA = 0.7;
  float tauC = mix(1.0, 0.319, k1);
  float tauE = mix(tauC, 0.104, k2);
  float aC = 1.0 - exp(-SIGMA * tauC);
  vec3 cC = mix(bodyC, midC, k1 * 0.55);
  float aE = 1.0 - exp(-SIGMA * tauE);
  vec3 cE = mix(cC, edgeC, k2);
  col = over(layer(cE, aE * cover), col);
  // highlight wash from the upper left
  float wash = 0.3 * clamp((s - 0.1) / 0.9, 0.0, 1.0);
  col = over(layer(vec3(1.0), wash * cover * (1.0 - smoothstep(0.1, 0.62, inD))), col);
  col = over(layer(vec3(1.0), 0.07 * clamp((s - 0.0) / 1.0, 0.0, 1.0) * cover), col);
  // black outer stroke + hairline rim
  float stroke = (1.0 - smoothstep(0.0, max(px * 1.1, 0.02), inD)) * cover;
  col = over(layer(vec3(0.0), 0.85 * stroke), col);
  float rimW = max(px * 1.2, 0.012);
  float rim = (1.0 - smoothstep(rimW * 0.6, rimW * 1.6, inD)) * cover;
  float rimA = mix(0.12, 0.3, smoothstep(0.3, 0.9, facing * 0.5 + 0.5));
  rimA = max(rimA, 0.4 * smoothstep(0.4, 0.95, -facing));
  // Schlick Fresnel: the rim brightens a touch toward grazing angles (cosine from the bevel profile)
  float cosB = sqrt(max(0.0, 1.0 - pow(1.0 - clamp(inD / 0.12, 0.0, 1.0), 2.0)));
  rimA *= 1.0 + 0.25 * fresnelSchlick(cosB, 0.04);
  rimA *= mix(0.25, 1.0, ind);
  col = over(layer(mix(uRim, vec3(1.0), 0.4), rimA * rim), col);
  // sheen arcs just inside the rim, only where the edge faces the light (or away from it)
  float arc1 = (1.0 - smoothstep(0.0, max(px * 1.5, 0.034), abs(inD - 0.085))) * smoothstep(0.5, 0.85, facing) * step(0.0, d);
  col = over(layer(vec3(1.0), 0.2 * arc1), col);
  float arc2 = (1.0 - smoothstep(0.0, max(px * 1.5, 0.02), abs(inD - 0.085))) * smoothstep(0.62, 0.9, -facing) * step(0.0, d);
  col = over(layer(vec3(0.8, 0.9, 1.0), 0.32 * arc2), col);

  // mutual illumination: the other's light tints the facing side of the surface
  float mBand = cover * (rim + 0.6 * exp(-inD * 14.0)) * step(0.0, d);
  col = over(layer(uMutualCol, clamp(mFace * mBand * 0.5, 0.0, 1.0)), col);
  // Darkness: the individual light fades to a faint internal gradient in the Pet's own colour, and returns with it
  col = mix(faintInner(inD, cover), col, ind);
  float a = clamp(col.a, 0.0, 1.0) * uOpacity;
  vec3 rgb = col.rgb / max(col.a, 1e-4);
  gl_FragColor = vec4(rgb, a);
  #include <colorspace_fragment>
}
`

export function createContourMaterial() {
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
      uLight: { value: new THREE.Vector2(-0.55, 0.65) },
      /** Mutual illumination: (direction to the other in world space, amount 0..1). */
      uMutual: { value: new THREE.Vector3(0, 0, 0) },
      uMutualCol: { value: new THREE.Color('#ffffff') },
      ...opticsUniforms,
    },
  })
}

/** Eye: a glowing pill (separate mesh, rides the shape). Quad covers (2 * w, 2 * h); the pill is w x h in the middle. */
const eyeVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const eyeFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor; uniform float uOpacity; uniform vec2 uHalf; uniform float uQ; uniform float uAspectGlow;
void main(){
  // uv 0..1 over a square quad of half-size uQ; the pill (half sizes uHalf) sits in the middle
  vec2 q = (vUv - 0.5) * 2.0 * uQ;
  vec2 b = uHalf - vec2(min(uHalf.x, uHalf.y));
  vec2 d = abs(q) - b;
  float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - min(uHalf.x, uHalf.y);
  float px = fwidth(sdf) + 1e-4;
  float body = 1.0 - smoothstep(-px, px, sdf);
  // the original eyes carry a white drop shadow (blur 3.5 at 0.7): an even glow about one pill width wide
  float glow = exp(-max(sdf, 0.0) / (min(uHalf.x, uHalf.y) * 1.5)) * 0.4 * uAspectGlow;
  glow *= 1.0 - smoothstep(0.5, 1.0, length(q) / uQ);
  float a = clamp(body + glow, 0.0, 1.0) * uOpacity;
  vec3 c = mix(uColor, vec3(1.0), body * 0.35);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`
export function createEyeMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: eyeVert,
    fragmentShader: eyeFrag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color('#f4f8ff') },
      uOpacity: { value: 1 },
      uHalf: { value: new THREE.Vector2(0.5, 1) },
      uQ: { value: 2 },
      uAspectGlow: { value: 1 },
    },
  })
}
