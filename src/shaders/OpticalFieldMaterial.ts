import * as THREE from 'three'
import { NOISE_GLSL } from './common.glsl'
import { OPTICS_GLSL, OPTICS_UNIFORMS_GLSL } from './optics.glsl'
import { opticsUniforms } from '../engine/optics/uniforms'

export const FIELD_MODE = { void: 0, genesis: 1, poster: 2, prismatic: 3 } as const
export type FieldMode = keyof typeof FIELD_MODE
export const MAX_FIELD_CHARS = 4
export const MAX_FIELD_DENTS = 8
export const MAX_FIELD_RIPPLES = 4

const vert = /* glsl */ `
varying vec2 vWorld;
void main(){
  vWorld = (modelMatrix * vec4(position, 1.0)).xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/**
 * Full-screen reactive light field.
 *  - void:      #0a0a0c
 *  - genesis:   indigo radial void (#525cb8) + wake light around the Pet
 *  - poster:    the original Figma scene backdrop (video poster) with flow warp, pointer lens,
 *               chromatic split and character light bounce
 *  - prismatic: procedural blue / violet / amber band with chromatic soft blur (poster fallback)
 * All positions are world units (= design px, origin frame centre, y up).
 */
const frag = /* glsl */ `
precision highp float;
varying vec2 vWorld;
uniform float uTime; uniform float uMotion; uniform vec2 uView; uniform float uMode;
uniform sampler2D uPoster; uniform float uPosterReady; uniform float uSimple;
uniform sampler2D uPosterB; uniform float uBackMix;
${OPTICS_UNIFORMS_GLSL}
uniform vec2 uPointer; uniform float uPointerStrength;
uniform vec3 uChars[${MAX_FIELD_CHARS}]; uniform vec3 uCharCol[${MAX_FIELD_CHARS}];
uniform float uEnergy; uniform float uEmotion; uniform float uDim; uniform float uShadow; uniform float uOpacity;
uniform vec3 uVoid;
uniform vec2 uGenCentre; uniform float uGenVoid; uniform float uGenLight; uniform float uGenLightSize; uniform vec3 uGenInk; uniform vec3 uGenLightCol;
uniform vec2 uBandShift;
uniform vec2 uCharVel[${MAX_FIELD_CHARS}];
uniform vec4 uDents[${MAX_FIELD_DENTS}];
uniform vec4 uRipples[${MAX_FIELD_RIPPLES}];
uniform vec3 uMoodTint; uniform vec4 uMoodOpt; uniform float uTension; uniform float uRewind; uniform float uPointerVel;
${NOISE_GLSL}
${OPTICS_GLSL}

// background (poster / video frame) with an optional crossfade to a second background (a transition keeps both playing)
vec3 backAt(vec2 uv){
  vec3 a = texture2D(uPoster, uv).rgb;
  return uBackMix > 0.001 ? mix(a, texture2D(uPosterB, uv).rgb, uBackMix) : a;
}
float segDist(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1.0), 0.0, 1.0); return length(pa - ba * h); }

vec3 prismatic(vec2 p, float t){
  float x = p.x / 720.0;
  float spine = -40.0 + 70.0 * sin(x * 1.4 + 0.6) - 60.0 * x + 14.0 * sin(t * 0.18 + x * 3.0);
  spine += uBandShift.y;
  float d = (p.y - spine) / 190.0;
  float core = exp(-d * d * 1.6);
  float wide = exp(-d * d * 0.28);
  vec3 blue = vec3(0.56, 0.70, 1.00);
  vec3 violet = vec3(0.64, 0.52, 0.96);
  vec3 amber = vec3(1.00, 0.70, 0.40);
  float hueT = smoothstep(-0.9, 1.0, x + uBandShift.x);
  vec3 band = mix(mix(blue, violet, smoothstep(0.0, 0.5, hueT)), amber, smoothstep(0.45, 1.0, hueT));
  // chromatic fringe: slight vertical offset per channel
  float dr = (p.y - spine - 9.0) / 190.0; float db = (p.y - spine + 9.0) / 190.0;
  vec3 fringe = vec3(exp(-dr*dr*1.6), core, exp(-db*db*1.6));
  vec3 c = vec3(0.045, 0.05, 0.065) + band * (fringe * 0.78 + wide * 0.16);
  c += vec3(0.05, 0.045, 0.03) * (1.0 - smoothstep(-1.0, 0.2, x));
  return c;
}

void main(){
  vec2 p = vWorld;
  float t = uTime;
  vec3 col = uVoid;

  if (uMode > 0.5 && uMode < 1.5) {
    float d = length(p - uGenCentre);
    float ink = 1.0 - smoothstep(300.0, 700.0, d);
    col = mix(uVoid, uGenInk, clamp(uGenVoid * 1.43 * ink, 0.0, 1.0));
    float sig = max(1.0, uGenLightSize * 0.255);
    float l = exp(-pow(d / sig, 3.0)) * uGenLight / 0.95;
    col += uGenLightCol * l;
    col += vec3(0.01) * (fbm(p * 0.01 + t * 0.03 * uMotion) - 0.5) * uGenLight;
  } else if (uMode > 1.5) {
    vec2 uv;
    float va = uView.x / uView.y; float ta = 16.0 / 9.0;
    vec2 q = p / uView;
    uv = va > ta ? vec2(q.x, q.y * ta / va) : vec2(q.x * va / ta, q.y);
    uv += 0.5;
    float m = uMotion;
    vec2 w = vec2(fbm(p * 0.0016 + t * 0.05), fbm(p * 0.0016 + 31.7 - t * 0.04)) - 0.5;
    uv += w * 0.016 * m * (0.6 + uEnergy);
    vec2 dp = p - uPointer;
    float f = exp(-dot(dp, dp) / (2.0 * 280.0 * 280.0));
    uv -= normalize(dp + 1e-3) * f * 0.0055 * uPointerStrength * m;
    vec2 uv0 = uv;
    float nearC = 0.0;
    // characters bend the light toward (or, when wary, away from) themselves, shear it along their velocity and swirl it
    for (int i = 0; i < ${MAX_FIELD_CHARS}; i++) {
      float s = uChars[i].z;
      if (s > 0.001) {
        vec2 dc = p - uChars[i].xy;
        float g = exp(-dot(dc, dc) / (2.0 * 230.0 * 230.0));
        uv -= normalize(dc + 1e-3) * g * s * 0.010 * uMoodOpt.x * m;
        uv -= uCharVel[i] * g * s * 0.014 * m;
        uv += vec2(-dc.y, dc.x) / (length(dc) + 40.0) * g * s * uMoodOpt.y * 0.010 * sin(t * 0.9 + float(i)) * m;
        nearC += g * s;
      }
    }
    // tension: the whole field shivers
    uv += (vec2(fbm(p * 0.004 + t * 0.42), fbm(p * 0.004 + 17.0 - t * 0.36)) - 0.5) * uTension * 0.014 * m;
    // sculpted dents (the player pushed the light)
    float dentGlow = 0.0;
    for (int i = 0; i < ${MAX_FIELD_DENTS}; i++) {
      vec4 dn = uDents[i];
      if (abs(dn.z) + abs(dn.w) > 0.001) {
        vec2 dd = p - dn.xy;
        float g = exp(-dot(dd, dd) / (2.0 * 190.0 * 190.0));
        uv -= dn.zw * g * 0.05 * m;
        dentGlow += g * length(dn.zw);
      }
    }
    // ripples (a micro-reaction to every input)
    for (int i = 0; i < ${MAX_FIELD_RIPPLES}; i++) {
      vec4 rp = uRipples[i];
      if (rp.w > 0.001) {
        vec2 dr2 = p - rp.xy;
        float dl = length(dr2);
        float ring = exp(-pow((dl - (rp.z * 520.0 + 18.0)) / 48.0, 2.0)) * (1.0 - rp.z) * (1.0 - rp.z) * rp.w;
        uv -= dr2 / (dl + 1.0) * ring * 0.011 * m;
      }
    }
    vec3 c;
    if (uMode < 2.5 && uPosterReady > 0.5) {
      float ca = (0.0016 * (0.4 + uEnergy * 1.6) + uMoodOpt.z + uTension * 0.0028 + nearC * 0.0014 + uPointerVel * 0.0012 + uRewind * 0.0034) * m;
      vec2 dir = normalize(p + 1e-3);
      vec2 o = dir * ca * vec2(1.0, va);
      c = vec3(backAt(uv + o).r, backAt(uv).g, backAt(uv - o).b);
      // simpler backdrop (group review 2026-12-13): the place dissolves into a soft, low-detail wash of its own light,
      // like a shallow depth of field: the characters stay sharp, the world behind them is only colour and mood
      if (uSimple > 0.001) {
        vec3 bl = backAt(uv);
        for (int k = 0; k < 8; k++) {
          float a = float(k) * 0.7853982;
          bl += backAt(uv + vec2(cos(a), sin(a) * va) * 0.045);
        }
        bl /= 9.0;
        float lb = dot(bl, vec3(0.299, 0.587, 0.114));
        bl = mix(vec3(lb), bl, 0.6) * 0.72;
        c = mix(c, bl, uSimple);
      }
    } else {
      c = prismatic(p - (uv - uv0) * 1440.0, t);
    }
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.78 + 0.45 * uEmotion);
    c += vec3(0.05, 0.025, 0.0) * uEmotion;
    c += uMoodTint * (0.55 + uEnergy) * (0.5 + nearC);
    c += vec3(0.55, 0.62, 0.9) * dentGlow * 0.045;
    c = mix(c, vec3(l) * vec3(0.78, 0.95, 1.22), uRewind * 0.5);
    // night (group review 2026-12-12): the backdrop steps back so the characters lead. Its dim wash sinks toward black,
    // its bright lights stay but quieter; the characters' own light (added below) is untouched.
    float lumN = dot(c, vec3(0.299, 0.587, 0.114));
    c *= mix(1.0 - 0.92 * uShadow, 1.0 - 0.62 * uShadow, smoothstep(0.2, 0.7, lumN));
    // a pool of attention around the characters: the backdrop is darker the further it is from them
    float dmin = 1e6;
    for (int i = 0; i < ${MAX_FIELD_CHARS}; i++) {
      if (uChars[i].z > 0.001) dmin = min(dmin, length(p - uChars[i].xy));
    }
    float focus = dmin > 1e5 ? 1.0 : exp(-dmin * dmin / (2.0 * 430.0 * 430.0));
    c *= mix(1.0 - 0.5 * uSimple, 1.0, focus);
    col = c;
  }

  for (int i = 0; i < ${MAX_FIELD_CHARS}; i++) {
    float s = uChars[i].z;
    if (s > 0.001) {
      float d = length(p - uChars[i].xy);
      float g = exp(-d * d / (2.0 * 150.0 * 150.0));
      col += uCharCol[i] * g * s * 0.16 * (0.7 + uEnergy * 0.8) * uMoodOpt.w;
    }
  }
  // relational light, shared between the characters: a gradient that spreads between each pair, in the mix of their two colours
  // (mixed in linear light, one tone curve). The black hole absorbs it (absorb -> 0 light), the heartbeat breathes it.
  float shareK = uRel.y * uRel2.y * (1.0 - uRel2.x);
  if (shareK > 0.002) {
    for (int i = 0; i < ${MAX_FIELD_CHARS}; i++) {
      for (int j = 0; j < ${MAX_FIELD_CHARS}; j++) {
        if (j > i && uChars[i].z > 0.001 && uChars[j].z > 0.001) {
          float d = segDist(p, uChars[i].xy, uChars[j].xy);
          float sig = 70.0 + 70.0 * uRel.y;
          float g = exp(-d * d / (2.0 * sig * sig));
          vec3 mc = lightMix(uCharCol[i], uCharCol[j], 0.5);
          col = lightAdd(col, mc, g * shareK * 0.22 * min(uChars[i].z, uChars[j].z) * (1.0 + 0.5 * uRel2.w));
        }
      }
    }
  }
  // ripple rings + pointer glow add light in every mode
  for (int i = 0; i < ${MAX_FIELD_RIPPLES}; i++) {
    vec4 rp = uRipples[i];
    if (rp.w > 0.001) {
      float dl = length(p - rp.xy);
      float ring = exp(-pow((dl - (rp.z * 520.0 + 18.0)) / 34.0, 2.0)) * (1.0 - rp.z) * (1.0 - rp.z) * rp.w;
      col += vec3(0.62, 0.72, 1.0) * ring * 0.16;
    }
  }
  vec2 dpg = p - uPointer;
  col += vec3(0.55, 0.66, 1.0) * exp(-dot(dpg, dpg) / (2.0 * 130.0 * 130.0)) * uPointerStrength * 0.045 * uMotion;
  col *= 1.0 - max(uDim, uOptics.y);
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}
`

export function createOpticalFieldMaterial() {
  const chars = Array.from({ length: MAX_FIELD_CHARS }, () => new THREE.Vector3(0, 0, 0))
  const cols = Array.from({ length: MAX_FIELD_CHARS }, () => new THREE.Color('#ffffff'))
  const blank = new THREE.DataTexture(new Uint8Array([10, 10, 12, 255]), 1, 1)
  blank.needsUpdate = true
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uView: { value: new THREE.Vector2(1440, 900) },
      uMode: { value: FIELD_MODE.void },
      uPoster: { value: blank },
      uPosterReady: { value: 0 },
      uSimple: { value: 1 },
      uPosterB: { value: blank },
      uBackMix: { value: 0 },
      ...opticsUniforms,
      uPointer: { value: new THREE.Vector2(0, 0) },
      uPointerStrength: { value: 0 },
      uChars: { value: chars },
      uCharCol: { value: cols },
      uEnergy: { value: 0 },
      uEmotion: { value: 0.4 },
      uDim: { value: 0 },
      uShadow: { value: 0 },
      uOpacity: { value: 1 },
      uVoid: { value: new THREE.Color('#0a0a0c') },
      uGenCentre: { value: new THREE.Vector2(0, 0) },
      uGenVoid: { value: 0.12 },
      uGenLight: { value: 0.15 },
      uGenLightSize: { value: 260 },
      uGenInk: { value: new THREE.Color('#525cb8') },
      uGenLightCol: { value: new THREE.Color().setRGB(0.74, 0.8, 0.8) },
      uBandShift: { value: new THREE.Vector2(0, 0) },
      uCharVel: { value: Array.from({ length: MAX_FIELD_CHARS }, () => new THREE.Vector2(0, 0)) },
      uDents: { value: Array.from({ length: MAX_FIELD_DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uRipples: { value: Array.from({ length: MAX_FIELD_RIPPLES }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uMoodTint: { value: new THREE.Color(0, 0, 0) },
      uMoodOpt: { value: new THREE.Vector4(1, 0, 0, 1) },
      uTension: { value: 0 },
      uRewind: { value: 0 },
      uPointerVel: { value: 0 },
    },
  })
}
export type OpticalFieldMaterial = ReturnType<typeof createOpticalFieldMaterial>
