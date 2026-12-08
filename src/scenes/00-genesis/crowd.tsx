import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Crowd, CROWD_N } from '../../motion/crowd'
import { createCrowdMaterial } from '../../shaders'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { FLIGHT_K } from '../../motion/path'

/**
 * Instanced crowd renderer: one InstancedMesh, CROWD_N bodies, positions from the pure Crowd simulation. `ts` (time scale)
 * is the "fast" factor in the shader: 1 = light capsules streaking past, ~0.07 (held) = dim glass silhouettes with eyes.
 */
export function CrowdLayer({ crowd, tsRef, petR, centre, opacityRef }: { crowd: Crowd; tsRef: { current: number }; petR: { current: number }; centre: { x: number; y: number }; opacityRef: { current: number } }) {
  const mat = useMemo(() => createCrowdMaterial(), [])
  const { mesh, iPos, iData } = useMemo(() => {
    const geo = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1)
    geo.index = quad.index
    geo.setAttribute('position', quad.getAttribute('position'))
    geo.setAttribute('uv', quad.getAttribute('uv'))
    const iPos = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_N * 2), 2).setUsage(THREE.DynamicDrawUsage)
    const iData = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_N * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iPos', iPos)
    geo.setAttribute('iData', iData)
    geo.instanceCount = CROWD_N
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 6
    return { mesh, iPos, iData }
  }, [mat])
  useEffect(
    () => () => {
      mesh.geometry.dispose()
      mat.dispose()
    },
    [mesh, mat],
  )
  const p = useMemo<[number, number]>(() => [0, 0], [])
  useFrame(({ clock }) => {
    const st = getStage()
    // on a narrow screen the whole picture is half size: the bodies are drawn larger so they still read
    const size = st.portrait ? 1.7 : 1
    let i = 0
    for (const q of crowd.walkers) {
      crowd.position(q, petR.current / FLIGHT_K, p)
      const w = figmaToWorld(centre.x + p[0] * FLIGHT_K, centre.y + p[1] * FLIGHT_K, st)
      iPos.setXY(i, w.x, w.y)
      // alive fades in as a walker enters the picture and out as it leaves
      const edge = Math.min(1, Math.max(0, 1 - Math.abs(q.a) / 1250))
      iData.setXYZW(i, q.ph, q.s, q.on ? Math.min(1, edge * 3) : 0, FLIGHT_K * size)
      i++
    }
    iPos.needsUpdate = true
    iData.needsUpdate = true
    mat.uniforms.uFast.value = tsRef.current
    mat.uniforms.uTime.value = clock.elapsedTime
    mat.uniforms.uOpacity.value = opacityRef.current
  })
  return <primitive object={mesh} />
}
