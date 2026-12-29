import { RollingWheel } from './RollingWheel'
import { createPortal, Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as T from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
gsap.registerPlugin(ScrollTrigger)
const V = T.Vector3
const bend = (d: number) => 10 * Math.sin(d / 36) - 0.17 * d
const path = new T.CatmullRomCurve3(
  Array.from({ length: 100 }, (_, i) => new V(bend(i * 4 - 40), 0, 40 - i * 4)),
)
function at(d: number, x = 0, h = 0) {
  const p = path.getPoint((d + 40) / 396)
  return p.add(new V(x, h, 0))
}
// Parameter d tracks the road's longitudinal axis. Integrate the curved lane once
// so reverse scroll and replay sample exactly the same wheel orientation.
function carPoint(d: number) {
  return at(d, 2.55 + 0.25 * T.MathUtils.smoothstep(d, 12, 15), 0.018)
}
const arc = [0]
for (let i = 1; i <= 1500; i++)
  arc.push(arc[i - 1] + carPoint(i / 100).distanceTo(carPoint((i - 1) / 100)))
function laneDistance(d: number) {
  const i = Math.min(Math.floor(d * 100), 1499)
  return T.MathUtils.lerp(arc[i], arc[i + 1], d * 100 - i)
}
type Motion = { paused: boolean; replay: number; onEnd: (v: boolean) => void }
function world() {
  const root = new T.Group()
  let seed = 912
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const basic = (color: string) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })
  const paint = (color: string) =>
    new T.MeshStandardMaterial({ color, roughness: 0.64, metalness: 0.19, side: T.DoubleSide })
  function add(parent: T.Object3D, g: T.BufferGeometry, m: T.Material, p = new V()) {
    const mesh = new T.Mesh(g, m)
    mesh.position.copy(p)
    parent.add(mesh)
    return mesh
  }
  function box(p: T.Object3D, size: number[], pos: number[], color: string, lit = false) {
    return add(p, new T.BoxGeometry(...size), lit ? basic(color) : paint(color), new V(...pos))
  }
  function strip(x: number, width: number, y: number, color: string, from = -36, to = 320) {
    const v: number[] = [],
      idx: number[] = []
    for (let d = from, i = 0; d <= to; d += 1, i += 2) {
      for (const dx of [-width / 2, width / 2]) v.push(...at(d, x + dx, y).toArray())
      if (i) idx.push(i - 2, i - 1, i, i, i - 1, i + 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    g.setIndex(idx)
    return add(root, g, basic(color))
  }
  function batch(size: number[], color: string, points: T.Vector3[], angle = false) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(...size), basic(color), points.length)
    points.forEach((p, i) =>
      mesh.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationY(angle ? -Math.atan((bend(-p.z + 1) - bend(-p.z - 1)) / 2) : 0)
          .setPosition(p),
      ),
    )
    root.add(mesh)
    return mesh
  }
  const range = (n: number, step: number, x: number, y: number) =>
    Array.from({ length: n }, (_, i) => at(i * step - 28, x, y))
  const sky = new T.Mesh(
    new T.SphereGeometry(450, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;void main(){
 vec3 dir=normalize(v);float h=max(dir.y,0.);
 vec3 sky=mix(vec3(.98,.57,.34),vec3(.36,.45,.57),smoothstep(-.04,.105,h));
 sky=mix(sky,vec3(.065,.16,.265),smoothstep(.08,.32,h));
 sky=mix(sky,vec3(.016,.044,.09),smoothstep(.25,.62,h));
 float a=distance(dir,normalize(vec3(.17,.067,-1.)));
 sky+=vec3(.46,.28,.10)*exp(-a*7.)+vec3(.52,.56,.4)*(1.-smoothstep(.024,.026,a));
 gl_FragColor=vec4(sky,1.);}`,
    }),
  )
  root.add(sky)
  box(root, [620, 0.1, 640], [0, -1.45, -100], '#496a82', true)
  batch(
    [1.8, 0.025, 0.045],
    '#e9af89',
    Array.from({ length: 640 }, () => new V(7 + rand() * 48, -1.38, -rand() * 160)),
  )
  for (let i = 0; i < 50; i++) {
    const mountain = add(
      root,
      new T.ConeGeometry(20 + rand() * 38, 4 + rand() * 16, 7),
      basic(i % 2 ? '#34465b' : '#465364'),
      new V(rand() * 420 - 210, -3, -145 - rand() * 60),
    )
    mountain.scale.x = 1.9
  }
  root.add(new T.HemisphereLight('#e2efff', '#8d7567', 1.75))
  const light = new T.DirectionalLight('#ffd19a', 2.4)
  light.position.set(7, 6, -8)
  root.add(light)
  strip(-4.5, 21, -0.04, '#26323d')
  for (const x of [-13.7, -5.1, -4.2, 4.65]) strip(x, 0.105, 0.006, x === -4.2 ? '#dc9c54' : '#c6c8c7')
  for (const x of [-9.3, 0.3]) batch([0.125, 0.012, 2.9], '#cfcebf', range(58, 6, x, 0.012), true)
  for (const x of [-4.65, 5]) {
    strip(x, 0.54, 0.32, '#6e7582')
    strip(x, 0.57, 0.27, '#394c5d')
    batch([0.16, 0.56, 0.18], '#33404b', range(155, 2, x, 0.16))
    batch([0.26, 0.085, 0.26], '#ffb547', range(77, 4, x, 0.41))
  }
  for (const x of [-3.99, 4.45]) batch([0.12, 0.037, 0.3], '#ffcb73', range(94, 3, x, 0.024))
  for (const x of [-1.75, 2.8]) strip(x, 0.75, 0.003, '#293643')
  const glowCanvas = document.createElement('canvas')
  glowCanvas.width = glowCanvas.height = 96
  const ctx = glowCanvas.getContext('2d')!,
    gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  gradient.addColorStop(0, '#ffefc0')
  gradient.addColorStop(0.13, '#ffb75099')
  gradient.addColorStop(1, '#ffab5200')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 96, 96)
  const tex = new T.CanvasTexture(glowCanvas)
  const halo = new T.SpriteMaterial({ map: tex, blending: T.AdditiveBlending, depthWrite: false })
  for (let i = 0; i < 14; i++) {
    const p = at(i * 17 - 10, -4.6)
    box(root, [0.09, 6, 0.09], [p.x, 3, p.z], '#172635', true)
    box(root, [2.1, 0.08, 0.12], [p.x + 1, 6, p.z], '#27394b', true)
    box(root, [0.92, 0.08, 0.28], [p.x + 1.6, 5.92, p.z], '#ffda86', true)
    const lamp = new T.Sprite(halo)
    lamp.scale.setScalar(3.3)
    lamp.position.copy(p).add(new V(1.6, 5.9, 0))
    root.add(lamp)
  }
  const car = new T.Group()
  root.add(car)
  const dark = '#101921'
  function hull(rows: number[][], color: string) {
    const v: number[] = [],
      idx: number[] = []
    rows.forEach(([z, w, base, top], i) => {
      const ps = [
        [-w, base],
        [-w, top - 0.105],
        [-w * 0.78, top],
        [w * 0.78, top],
        [w, top - 0.105],
        [w, base],
      ]
      for (const [x, y] of ps) v.push(x, y, z)
      if (i)
        for (let k = 0; k < 6; k++) {
          const a = (i - 1) * 6 + k,
            b = (i - 1) * 6 + ((k + 1) % 6)
          idx.push(a, b, a + 6, b + 6, a + 6, b)
        }
    })
    for (const i of [0, rows.length - 1])
      for (let k = 1; k < 5; k++) idx.push(i * 6, i * 6 + k, i * 6 + k + 1)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(car, g, paint(color))
  }
  hull(
    [
      [-2, 0.8, 0.24, 0.71],
      [-1.65, 0.94, 0.2, 0.91],
      [-0.6, 0.96, 0.2, 0.965],
      [1.56, 0.99, 0.21, 1.05],
      [2, 0.9, 0.29, 0.94],
    ],
    '#b7cbd8',
  )
  hull(
    [
      [-1.21, 0.84, 0.86, 0.98],
      [-0.42, 0.76, 0.9, 1.47],
      [0.55, 0.77, 0.9, 1.49],
      [1.48, 0.85, 0.94, 1.07],
    ],
    '#182f42',
  )
  box(car, [1.47, 0.055, 1.07], [0, 1.485, 0.06], '#adc6d7')
  box(car, [1.79, 0.16, 0.07], [0, 0.79, 2.01], dark)
  box(car, [1.69, 0.028, 0.08], [0, 0.83, 2.035], '#f74738', true)
  box(car, [1.74, 0.2, 0.12], [0, 0.32, 1.99], dark)
  box(car, [0.47, 0.13, 0.045], [0, 0.565, 2.018], '#ffe5a8', true)
  box(car, [1.77, 0.045, 0.23], [0, 1.075, 1.48], '#507089')
  box(car, [1.78, 0.035, 0.09], [0, 1.056, 1.59], dark)
  box(car, [0.37, 0.026, 0.03], [0, 1.082, 1.6], '#ff473e', true)
  box(car, [1.45, 0.024, 0.026], [0, 0.69, 2.05], '#607987')
  box(car, [0.22, 0.055, 0.03], [0, 0.779, 2.08], '#bac7ce')
  box(car, [1.06, 0.035, 0.74], [0, 1.505, 0.06], '#1c3443')

  for (const side of [-1, 1]) {
    box(car, [0.43, 0.075, 0.08], [0.65 * side, 0.805, 2.06], '#ff3021', true)
    box(car, [0.065, 0.135, 0.09], [0.825 * side, 0.75, 2.045], '#ff513a', true)
    box(car, [0.21, 0.11, 0.19], [0.986 * side, 1.056, -0.78], dark)
    box(car, [0.045, 0.52, 0.075], [0.782 * side, 1.195, 0.15], dark)
    box(car, [0.04, 0.14, 3.1], [0.956 * side, 0.26, 0], dark)
    for (const z of [-0.38, 0.86]) box(car, [0.04, 0.035, 0.23], [0.97 * side, 0.815, z], dark)
    box(car, [0.28, 0.054, 0.06], [0.66 * side, 0.407, 2.061], '#f23422', true)
    for (const z of [-1.26, 1.25]) {
      const rim = add(
        car,
        new T.TorusGeometry(0.382, 0.033, 8, 36, Math.PI),
        paint('#27303a'),
        new V(0.976 * side, 0.36, z),
      )
      rim.rotation.y = Math.PI / 2
    }
  }
  const shadow = add(
    car,
    new T.CircleGeometry(1, 48),
    new T.MeshBasicMaterial({ color: '#060b10', transparent: true, opacity: 0.82 }),
    new V(0, 0.035, 0),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(1.38, 2.53, 1)
  const ring = add(root, new T.RingGeometry(3.1, 3.19, 48), basic('#55d6c2'), at(15, 2.8, 0.12))
  ring.rotation.x = -Math.PI / 2
  const pin = add(root, new T.SphereGeometry(0.42, 20, 12), basic('#ffb547'), at(15, 2.8, 2.8))
  const tip = add(pin, new T.ConeGeometry(0.34, 0.85, 16), basic('#ffb547'), new V(0, -0.44, 0))
  tip.rotation.z = Math.PI
  const lines = [strip(2.65, 0.25, 0.08, '#55d6c2', -19, 15), strip(-7, 0.2, 0.08, '#ffb547', 5, 56)]
  const turn = new T.CatmullRomCurve3([
    at(5, -7, 0.13),
    at(1, -6, 0.13),
    at(1, -2, 0.13),
    at(6, 0.4, 0.13),
    at(15, 2.35, 0.13),
  ])
  lines.push(add(root, new T.TubeGeometry(turn, 40, 0.105, 8, false), basic('#ffb547')))
  return { root, car, ring, pin, lines, tex }
}
function Drive({ paused, replay, onEnd }: Motion) {
  const scene = useMemo(world, [])
  const { camera, invalidate, size, gl } = useThree()
  const progress = useRef(0)
  const travel = useRef(0)
  const distance = useRef(0)
  const steering = useRef(0)
  useEffect(() => {
    travel.current = 0
    invalidate()
  }, [replay, invalidate])
  // Demand rendering stops scheduling frames while paused. Wake it on resume.
  useEffect(() => {
    if (!paused) invalidate()
  }, [paused, invalidate])
  useEffect(() => {
    const trigger = ScrollTrigger.create({
      trigger: '.story',
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (t) => {
        progress.current = t.progress
        invalidate()
      },
    })
    const lose = (e: Event) => {
      e.preventDefault()
      window.dispatchEvent(new Event('dd-fallback'))
    }
    gl.domElement.addEventListener('webglcontextlost', lose)
    return () => {
      trigger.kill()
      gl.domElement.removeEventListener('webglcontextlost', lose)
      scene.tex.dispose()
      scene.root.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Sprite) {
          o.geometry?.dispose()
          o.material.dispose()
        }
      })
    }
  }, [gl, scene, invalidate])
  useFrame((_, dt) => {
    const p = progress.current
    const rise = T.MathUtils.smoothstep(p, 0.07, 0.5)
    const high = T.MathUtils.smoothstep(p, 0.54, 1)
    if (!paused && rise < 1 && travel.current < 14) {
      travel.current = Math.min(14, travel.current + Math.min(dt, 0.05) * 1.35)
      if (travel.current < 14) invalidate()
      else onEnd(true)
    }
    const d = T.MathUtils.lerp(travel.current, 15, rise)
    const { car, ring, pin, lines } = scene
    car.position.copy(carPoint(d))
    distance.current = laneDistance(d)
    const heading = (s: number) => -Math.atan2(carPoint(s + 0.01).x - carPoint(s - 0.01).x, 0.02)
    car.rotation.y = heading(d)
    steering.current = Math.atan(2.51 * (heading(d + 0.5) - heading(d - 0.5)))
    ring.visible = pin.visible = rise > 0.75
    lines.forEach((m) => (m.visible = high > 0.04))
    camera.position.copy(at(d - 7.55 + 6 * rise, -1.15 + 3.35 * rise, 2.26 + 15 * rise + 23 * high))
    camera.lookAt(at(d + 3.5 - 3 * rise, 2.05, 0.99))
    const cam = camera as T.PerspectiveCamera
    cam.setViewOffset(
      size.width,
      size.height,
      -size.width * (size.width < 780 ? -0.07 : 0.145),
      size.height * (size.width < 780 ? 0.02 : -0.035),
      size.width,
      size.height,
    )
  }, -1)
  return (
    <>
      <primitive object={scene.root} />
      {createPortal(
        [-1, 1].flatMap((side) =>
          [-1.26, 1.25].map((z) => (
            <RollingWheel
              key={side + ':' + z}
              side={side}
              hub={[side * 0.934, 0.36, z]}
              distance={distance}
              radius={0.36}
              steering={z < 0 ? steering : undefined}
            />
          )),
        ),
        scene.car,
      )}
    </>
  )
}
export default function Scene(props: Motion) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.45]}
      camera={{ fov: 49, near: 0.1, far: 600 }}
      gl={{ antialias: true, alpha: false, toneMapping: T.NoToneMapping, preserveDrawingBuffer: false }}
      fallback={<span />}
    >
      <fog attach="fog" args={['#a58178', 38, 210]} />
      <Drive {...props} />
    </Canvas>
  )
}
