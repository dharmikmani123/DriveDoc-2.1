import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { rollAngle } from './rolling.mjs'

type Props = {
  hub: [number, number, number]
  distance: { readonly current: number }
  radius: number
  steering?: { readonly current: number }
  sign?: 1 | -1
  side: number
}
// Use a hub-centred wheel model with its axle parallel to local X.
// Place all fixed mesh rotations INSIDE this component. Avoid mirroring the pivot.
export function RollingWheel({ hub, distance, radius, steering, sign = -1, side }: Props) {
  const steer = useRef<Group>(null),
    axle = useRef<Group>(null)
  useFrame(() => {
    if (steer.current) steer.current.rotation.y = steering?.current ?? 0
    if (axle.current) axle.current.rotation.x = rollAngle(distance.current, radius, sign)
  })
  return (
    <group position={hub} ref={steer}>
      <mesh position={[side * 0.131, 0.03, 0.151]}>
        <boxGeometry args={[0.025, 0.135, 0.065]} />
        <meshStandardMaterial color="#ed9225" />
      </mesh>
      <group ref={axle}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius, radius, 0.235, 48]} />
          <meshStandardMaterial color="#11151c" />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.234, 0.234, 0.244, 36]} />
          <meshStandardMaterial color="#323944" />
        </mesh>
        <group position={[side * 0.14, 0, 0]}>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.225, 0.014, 8, 36]} />
            <meshStandardMaterial color="#9aa9bc" />
          </mesh>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} rotation={[(i * Math.PI) / 5, 0, 0]}>
              <boxGeometry args={[0.015, 0.425, 0.023]} />
              <meshStandardMaterial color="#bbc8d5" />
            </mesh>
          ))}
          <mesh position={[side * 0.01, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.055, 0.055, 0.028, 18]} />
            <meshStandardMaterial color="#394757" />
          </mesh>
          <mesh position={[side * 0.01, 0.206, 0.057]}>
            <sphereGeometry args={[0.017, 10, 8]} />
            <meshBasicMaterial color="#ffb547" />
          </mesh>
        </group>
      </group>
    </group>
  )
}
