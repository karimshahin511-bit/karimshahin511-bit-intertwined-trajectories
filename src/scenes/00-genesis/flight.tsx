import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GlowPoints } from '../../graph/GlowPoints'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { postFx } from '../../engine/postfx'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { fieldState } from '../../engine/field'
import { RibbonGeometry, createTrajectoryLineMaterial, createFlareMaterial, createRampOrbMaterial, rampTexture, PLANET_RAMP, MOON_RAMP } from '../../shaders'
import { useJourney } from '../../state/store'
import { dbgB } from '../kit'
import { BASE, BEND_END, FLIGHT_H, FLIGHT_K, FLIGHT_W, T0, ZOOM_TARGET, buildFlight, flightToFigma, flightView, ioCub, oBack, oElastic, oExpo, pointAt, seg, iCub, type FlightView } from '../../motion/path'

/** What the flight asks of the shared genesis field (void ink, wake light colour / size), read by the director. */
export const flightFx = { active: false, ink: '#4a3fc0', lightCol: '#a8b0ff', voidOp: 0.2, lightOp: 0.15, lightSize: 300, cy: 450 }

/** Time the flight hands over to the next step (the moon has formed and settled). */
export const FLIGHT_END = 13.2
/** The moment of the moon: pressing / Enter jumps here. */
export const FLIGHT_MOON = 11.5
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const MAXPTS = 1500

/** Bloom swell of the flight (GlowLab bloomAmt, relative to its 0.8 baseline). */
export const flightBloom = (t: number): number => {
  const b = t < 6.9 ? lerp(0.95, 0.8, seg(t, 3, 5)) : t < 11.6 ? lerp(0.8, 1.25, seg(t, 6.9, 9.4)) : t < 14.6 ? lerp(1.25, 0.42, seg(t, 11.6, 12.5)) : lerp(0.42, 0.95, seg(t, 14.6, 16))
  return b / 0.8
}

/**
 * The opening flight (genesis 0d) and the Pet's birth out of the moon (first second of `shape`): the camera travels the
 * continuous GlowLab trajectory with its pre-integrated spring cameras. The path is our trajectory ribbon, the stars and the
 * head are glow points / flares, the planet and the moon are colour-ramp orbs in our palette, the bloom swells with the
 * flight. Reduced motion replaces the travel with two held frames and a cut.
 */
export function FlightLayer({ phase }: { phase: 'flight' | 'birth' }) {
  const flight = useMemo(() => buildFlight(), [])
  const ribbon = useMemo(() => new RibbonGeometry(MAXPTS), [])
  const ribbonMat = useMemo(() => createTrajectoryLineMaterial({ color: '#dbebff', glow: '#cfe3ff' }), [])
  const glows = useMemo(() => new GlowPoints(4, 0.9), [])
  const quad = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  const textures = useMemo(() => ({ moon: rampTexture(MOON_RAMP), planet: rampTexture(PLANET_RAMP) }), [])
  const planetMat = useMemo(() => createRampOrbMaterial(textures.moon, textures.planet), [textures])
  const moonMat = useMemo(() => createRampOrbMaterial(textures.moon, textures.planet), [textures])
  const flares = useMemo(
    () => ({
      base: createFlareMaterial(1, '#a8b0ff', '#ffffff'),
      head: createFlareMaterial(1, '#cfe3ff', '#ffffff'),
      moon: createFlareMaterial(1, '#f7b55c', '#fff2d6'),
      baseRing: createFlareMaterial(2, '#c8d0ff'),
      moonRing: createFlareMaterial(2, '#f7d9a0'),
      stars: STAR_IDS.map(() => createFlareMaterial(0, '#ffd9c2', '#fff6ec')),
      rings: STAR_IDS.map(() => createFlareMaterial(2, '#d2d4ff')),
    }),
    [],
  )
  const meshes = useRef<Record<string, THREE.Mesh | null>>({})
  const pts = useMemo(() => Array.from({ length: MAXPTS }, () => ({ x: 0, y: 0 })), [])
  const ws = useMemo(() => new Float32Array(MAXPTS), [])
  const clock = useRef({ t: 0, wall: 0, birth: 0, done: false, last: phase, lastPress: performance.now() })
  const tmp = useRef<[number, number]>([0, 0])

  useEffect(
    () => () => {
      ribbon.dispose()
      ribbonMat.dispose()
      glows.dispose()
      quad.dispose()
      textures.moon.dispose()
      textures.planet.dispose()
      planetMat.dispose()
      moonMat.dispose()
      Object.values(flares).flat().forEach((m) => m.dispose())
      flightFx.active = false
      postFx.bloom = 1
      fieldState.mood = 'neutral'
    },
    [ribbon, ribbonMat, glows, quad, textures, planetMat, moonMat, flares],
  )

  // pressing / Enter jumps to the moon (a second press hands over); a flight that is skipped never traps the player
  useEffect(() => {
    if (phase !== 'flight') return
    // Sequencing: the press that began the flight, or a quick double press, must not skip it. A first press jumps to the moon
    // only once the flight is under way (>= 2.5 s) and not within 0.7 s of the previous press; handing over needs the moon to have
    // formed and been seen for a moment (>= 1.2 s) and again a 0.7 s gap, so two fast presses never go from stars to Shape.
    const jump = () => {
      const c = clock.current
      if (useJourney.getState().paused) return
      const now = performance.now()
      if (now - c.lastPress < 700) return
      if (c.t < FLIGHT_MOON - 0.05) {
        if (c.t < 2.5) return
        c.lastPress = now
        c.t = FLIGHT_MOON
      } else if (c.t > FLIGHT_MOON + 1.2 && !c.done) {
        c.lastPress = now
        c.done = true
        useJourney.getState().advanceGenesis()
      }
    }
    const offG = subscribeGesture((e) => e.type === 'down' && jump())
    const offK = subscribeKeys((e) => e.type === 'down' && !e.repeat && (e.key === 'Enter' || e.key === 'Space' || e.key === 'ArrowRight') && jump())
    return () => {
      offG()
      offK()
    }
  }, [phase])

  useFrame((_, dtRaw) => {
    const st = getStage()
    const j = useJourney.getState()
    const reduced = j.settings.reducedMotion
    const c = clock.current
    const dt = j.paused ? 0 : Math.min(dtRaw, 0.1)
    if (c.last !== phase) {
      c.last = phase
      c.birth = 0
    }
    if (phase === 'birth') c.birth += dt
    c.wall += dt
    let t: number
    if (phase === 'birth') t = FLIGHT_END
    else if (reduced) {
      // two held frames and a cut: the constellation, then the moon
      t = c.wall < 1.5 ? 8.4 : 12.4
      if (c.wall > 3.0 && !c.done) {
        c.done = true
        j.advanceGenesis()
      }
    } else {
      c.t += dt
      t = c.t
      if (t >= FLIGHT_END && !c.done) {
        c.done = true
        j.advanceGenesis()
      }
    }
    // test hook (?test only): the flight's own clock, so tests wait on flight time instead of wall time
    if (phase === 'flight') dbgB('flight', { t: c.t, done: c.done })

    const view = flightView(flight, t, reduced)
    const sc = view.zoom * FLIGHT_K
    const P = (x: number, y: number) => {
      flightToFigma(x, y, view, tmp.current)
      const w = figmaToWorld(tmp.current[0], tmp.current[1], st)
      return w
    }
    const S = (x: number, y: number) => figmaToWorld(720 + (x - FLIGHT_W / 2) * FLIGHT_K, 450 + (y - FLIGHT_H / 2) * FLIGHT_K, st)
    const place = (key: string, x: number, y: number, size: number, alpha: number, mat: THREE.ShaderMaterial, rot = 0, aux?: number) => {
      const m = meshes.current[key]
      if (!m) return
      m.position.set(x, y, 0)
      m.scale.set(size, size, 1)
      m.rotation.z = rot
      mat.uniforms.uAlpha.value = alpha
      if (aux != null) mat.uniforms.uAux.value = aux
      m.visible = alpha > 0.004 && size > 0.5
    }

    // ---- planet under the path (the camera climbs away from it)
    {
      const m = meshes.current.planet
      if (m) {
        const on = t < 4.3 && phase === 'flight'
        const rise = oExpo(seg(t, 0, 1.8))
        const k = 0.55 + 0.45 * oQuart01(seg(t, 0.6, 2.2)) + 0.06 * Math.sin(t * 2.4)
        const w = P(513.5, 1676 + 720 * (1 - rise))
        m.visible = on
        m.position.set(w.x, w.y, 0)
        m.rotation.z = -view.rot
        m.scale.set(2 * 590 * sc * 1.32, 2 * 308 * sc * 1.32, 1)
        const u = planetMat.uniforms
        u.uMix.value = 1
        u.uK.value = Math.min(1.4, k)
        u.uAlpha.value = 1
        u.uRyPx.value = 308
        u.uGradPx.value = 300
      }
    }
    // ---- spark at the base: dot, ring, flare
    const sp = seg(t, 1.2, 1.55)
    const baseW = P(BASE[0], BASE[1])
    glows.set(0, baseW.x, -baseW.y, lerp(4, 44, sp) * 2 * sc, 0.9 * sp * (1 - seg(t, 1.6, 2.4)) * (phase === 'flight' ? 1 : 0), '#e8ecff')
    place('baseRing', baseW.x, baseW.y, 2 * (10 + 170 * oExpo(seg(t, 1.55, 2.5))) * sc * 1.0, (t > 1.55 && phase === 'flight' ? 0.5 : 0) * (1 - seg(t, 1.55, 2.5)), flares.baseRing, 0, 0.92)
    place('base', baseW.x, baseW.y, 2 * 300 * lerp(0.3, 1.3, oExpo(sp)) * (1 - 0.25 * seg(t, 2, 4)) * sc * 0.8, phase === 'flight' ? sp * 0.95 * (1 - seg(t, 3.2, 4.3)) : 0, flares.base)

    // ---- the line (a ribbon that becomes the comet), its head and glow
    const d = flight.head(t)
    const c0 = seg(t, 6.9, 9.4)
    const lineOn = t > T0 && t < 11.7 && phase === 'flight'
    const ret = seg(t, 10.7, 11.5)
    const LT = flight.lt
    const start = ret > 0 ? d - Math.min(d, LT * 2.6 * Math.pow(1 - ret, 2.2)) : 0
    if (lineOn) {
      const P2 = flight.path
      let n = 0
      const d0 = Math.max(start, 0)
      const put = (dd: number) => {
        const q = pointAt(P2, dd)
        const w = P(q[0], q[1])
        pts[n].x = w.x
        pts[n].y = w.y
        const tw = (() => {
          const u = cl(1 - (d - dd) / LT)
          return (1.4 + 19 * Math.pow(u, 2.3)) / ZOOM_TARGET
        })()
        const base = 3 * (0.3 + 0.7 * seg(dd, 0, 170))
        ws[n] = (lerp(base, tw, c0) / 2) * sc
        n++
      }
      put(d0)
      for (let i = 0; i < P2.l.length && n < MAXPTS - 2; i++) if (P2.l[i] > d0 && P2.l[i] < d) put(P2.l[i])
      put(d)
      ribbon.setPoints(pts, ws, n)
      ribbonMat.uniforms.uHalfWidth.value = 1
      ribbonMat.uniforms.uCoreFrac.value = 0.5
      ribbonMat.uniforms.uHaloAmount.value = 0.45
      ribbonMat.uniforms.uOpacity.value = 1
    } else {
      ribbon.setPoints(pts, ws, 0)
      ribbonMat.uniforms.uOpacity.value = 0
    }
    const hp = pointAt(flight.path, d)
    const hw = P(hp[0], hp[1])
    const hr = lerp(lerp(70, 40, seg(t, T0 + 0.1, T0 + 0.8)), lerp(28, 60, seg(t, 11, 11.5)) / ZOOM_TARGET, c0)
    glows.set(1, hw.x, -hw.y, hr * 2 * sc * 0.6, lineOn ? lerp(1, lerp(0.6, 1, seg(t, 11, 11.5)), c0) * 0.8 : 0, '#e6efff')
    const gl = seg(t, 9.6, 10.6)
    if (lineOn && gl > 0 && gl < 1) {
      const q = pointAt(flight.path, d - LT * (1 - ioCub(gl)))
      const gw = P(q[0], q[1])
      glows.set(2, gw.x, -gw.y, (38 / ZOOM_TARGET) * 2 * sc, 0.7 * Math.sin(gl * Math.PI), '#e6efff')
    } else glows.set(2, 0, 0, 0, 0, '#fff')
    place('head', hw.x, hw.y, 2 * 300 * lerp(0.35, ((0.5 + 0.5 * seg(t, 11, 11.5)) / ZOOM_TARGET) * 1.6, c0) * sc * 0.8, lineOn ? lerp(0.55, 0.9, c0) : 0, flares.head)

    // ---- stars ignite as the head passes through them
    STAR_IDS.forEach((i) => {
      const sx = flight.stars[i][0]
      const sy = flight.stars[i][1]
      const w = P(sx, sy)
      const stT = flight.starT[i]
      const p = seg(t, stT, stT + 0.75)
      const fa = 1 - seg(t, 7.6, 8.8)
      const on = t > T0 && t < 9.6 && p > 0 && phase === 'flight'
      const s = on ? oBack(p) * (1 + 0.07 * Math.sin(t * 5 + i * 1.7) * seg(t, stT + 0.8, stT + 1.2)) : 0
      place(`star${i}`, w.x, w.y, 2 * 52 * s * sc, on ? fa : 0, flares.stars[i], -(1 - oExpo(p)) * Math.PI * 0.75 - view.rot)
      const q = seg(t, stT, stT + 0.65)
      place(`ring${i}`, w.x, w.y, 2 * (8 + 70 * oExpo(q)) * sc * 1.15, on ? 0.55 * (1 - q) * fa : 0, flares.rings[i], 0, 0.87)
    })

    // ---- the moon: forms at the end of the line (elastic), then gives birth to the Pet
    {
      const m = meshes.current.moon
      const born = phase === 'birth' ? c.birth : 0
      const pm = seg(t, 11.55, 12.6)
      const r0 = lerp(9, 210, oElastic(pm))
      const fade = phase === 'birth' ? 1 - ioCub(cl((born * 1.4 * 1.0 - 0.15) / 1.15 / 1.0)) : 1
      const q = Math.sin(Math.PI * cl((born * 1.4) / 0.45))
      const r = r0 * (1 + 0.05 * q)
      if (m) {
        const mw = S(BEND_END[0], BEND_END[1])
        m.visible = t > 11.55 && fade > 0.003
        m.position.set(mw.x, mw.y, 0)
        const D = 2 * r * FLIGHT_K * 1.32
        m.scale.set(D, D * (phase === 'birth' ? 1 - 0.06 * q : 1), 1)
        const u = moonMat.uniforms
        u.uMix.value = 0
        u.uK.value = 1
        u.uAlpha.value = fade
        u.uRyPx.value = r
        u.uGradPx.value = 2 * r
        const rw = S(514, 485)
        place('moonRing', rw.x, rw.y, 2 * (20 + 380 * oExpo(seg(t, 11.55, 12.5))) * FLIGHT_K, phase === 'flight' ? 0.7 * (1 - seg(t, 11.55, 12.5)) : 0, flares.moonRing, 0, 0.93)
        const fw = S(514, 485 - r * 0.98)
        place('moonFlare', fw.x, fw.y, 2 * 300 * (0.9 * (1 - seg(t, 11.55, 12.6)) + 0.25) * FLIGHT_K * 0.8 * 0.6, t > 11.55 ? 0.8 * fade : 0, flares.moon)
      }
    }
    glows.commit(st.scale)

    // ---- bloom, field colours and mood follow the flight (planet indigo -> the Pet's own pale blue -> amber rim of the moon)
    const bloom = phase === 'birth' ? lerp(flightBloom(FLIGHT_END), 1, cl(c.birth / 1.6)) : flightBloom(t)
    postFx.bloom = reduced ? 1 : bloom
    const moonK = cl((t - 10.8) / 1.8)
    flightFx.active = true
    flightFx.ink = moonK > 0.01 ? '#3a4a8a' : '#4a3fc0'
    flightFx.lightCol = moonK > 0.4 ? '#f1d9ae' : t > T0 + 1 ? '#b8c8ff' : '#8f96ff'
    flightFx.voidOp = lerp(0.2, 0.1, cl(t / 6))
    flightFx.lightOp = lerp(0.1, 0.5, moonK) * (phase === 'birth' ? 1 - cl(c.birth / 1.6) * 0.6 : 1)
    flightFx.lightSize = lerp(500, 640, moonK)
    flightFx.cy = lerp(620, 450, cl((t - 2) / 8))
    fieldState.mood = moonK > 0.2 ? 'warm' : t > T0 ? 'curious' : 'neutral'
    fieldState.energy = lerp(0.1, 0.6, cl(t / 10))
    void (view as FlightView)
  })

  const set = (key: string) => (m: THREE.Mesh | null) => {
    meshes.current[key] = m
  }
  return (
    <>
      <mesh ref={set('planet')} geometry={quad} renderOrder={3} frustumCulled={false} visible={false}>
        <primitive object={planetMat} attach="material" />
      </mesh>
      <mesh ref={set('moon')} geometry={quad} renderOrder={6} frustumCulled={false} visible={false}>
        <primitive object={moonMat} attach="material" />
      </mesh>
      <mesh geometry={ribbon} renderOrder={5} frustumCulled={false}>
        <primitive object={ribbonMat} attach="material" />
      </mesh>
      <primitive object={glows.points} renderOrder={7} />
      {(['base', 'baseRing', 'head', 'moonRing', 'moonFlare'] as const).map((k) => (
        <mesh key={k} ref={set(k)} geometry={quad} renderOrder={8} frustumCulled={false} visible={false}>
          <primitive object={k === 'baseRing' ? flares.baseRing : k === 'moonRing' ? flares.moonRing : k === 'head' ? flares.head : k === 'moonFlare' ? flares.moon : flares.base} attach="material" />
        </mesh>
      ))}
      {STAR_IDS.map((i) => (
        <group key={i}>
          <mesh ref={set(`star${i}`)} geometry={quad} renderOrder={8.5} frustumCulled={false} visible={false}>
            <primitive object={flares.stars[i]} attach="material" />
          </mesh>
          <mesh ref={set(`ring${i}`)} geometry={quad} renderOrder={8.4} frustumCulled={false} visible={false}>
            <primitive object={flares.rings[i]} attach="material" />
          </mesh>
        </group>
      ))}
    </>
  )
}

const STAR_IDS = [0, 1, 2, 3, 4]
const oQuart01 = (p: number) => 1 - Math.pow(1 - p, 4)
void iCub
