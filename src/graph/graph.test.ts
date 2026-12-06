import { describe, expect, it } from 'vitest'
import { GRAPH_ZOOM_MAX, GRAPH_ZOOM_MIN, graphNav, resetGraphNav, zoomAbout } from './view'
import { lightFromPixels } from './sceneLight'
import { FRAME_ORIGIN, FRAME_SCALE } from './data'
import { dentEnergy, dents, fieldPush, fieldRipple, resetFieldState, ripples } from '../engine/field'

const screenX = (px: number) => FRAME_ORIGIN.x + px * FRAME_SCALE * graphNav.zoom + graphNav.sx

describe('graph zoom', () => {
  it('keeps the symbol point under the pointer fixed', () => {
    resetGraphNav()
    const X = 900
    const sym = (X - FRAME_ORIGIN.x - graphNav.sx) / (FRAME_SCALE * graphNav.zoom)
    zoomAbout(graphNav, 1.6, X, 400, FRAME_SCALE, FRAME_ORIGIN.x, 519)
    expect(screenX(sym)).toBeCloseTo(X, 3)
  })
  it('is limited at both ends', () => {
    resetGraphNav()
    for (let i = 0; i < 40; i++) zoomAbout(graphNav, 1.5, 700, 500, FRAME_SCALE, FRAME_ORIGIN.x, 519)
    expect(graphNav.zoom).toBe(GRAPH_ZOOM_MAX)
    for (let i = 0; i < 80; i++) zoomAbout(graphNav, 0.6, 700, 500, FRAME_SCALE, FRAME_ORIGIN.x, 519)
    expect(graphNav.zoom).toBe(GRAPH_ZOOM_MIN)
  })
})

describe('scene light', () => {
  it('weights bright pixels: a blue band on a near-black ground reads blue', () => {
    const px: number[] = []
    for (let i = 0; i < 100; i++) px.push(8, 8, 10, 255)
    for (let i = 0; i < 10; i++) px.push(110, 150, 255, 255)
    const hex = lightFromPixels(px)
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(200)
    expect(g).toBeGreaterThan(r)
  })
})

describe('field micro-reactions', () => {
  it('ripples and pushes register immediately and are bounded', () => {
    resetFieldState()
    for (let i = 0; i < 9; i++) fieldRipple(720, 450, 0.5)
    expect(ripples.length).toBeLessThanOrEqual(4)
    fieldPush(700, 450, 800, 0, 1)
    fieldPush(710, 452, 800, 0, 1)
    expect(dents.length).toBe(1) // one continuous stroke is one coherent bend
    expect(dentEnergy()).toBeGreaterThan(0)
    for (let i = 0; i < 20; i++) fieldPush(100 + i * 70, 100 + i * 30, 900, 0, 1)
    expect(dents.length).toBeLessThanOrEqual(8)
    resetFieldState()
    expect(dents.length).toBe(0)
  })
})
