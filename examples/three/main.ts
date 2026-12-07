import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three'

const scene = new Scene()
scene.name = 'Garden'

const camera = new PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100)
camera.position.set(0, 2, 6)
camera.lookAt(0, 0, 0)

const renderer = new WebGLRenderer({ antialias: true })
renderer.setPixelRatio(devicePixelRatio)
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)

scene.add(new AmbientLight(0xffffff, 0.4))
const sun = new DirectionalLight(0xffffff, 1.5)
sun.name = 'sun'
sun.position.set(3, 5, 2)
scene.add(sun)

const planets = new Group()
planets.name = 'planets'
const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x3b82f6 }))
box.name = 'cube'
box.position.x = -1.2
const ball = new Mesh(
  new SphereGeometry(0.6, 24, 16),
  new MeshStandardMaterial({ color: 0xf59e0b }),
)
ball.name = 'ball'
ball.position.x = 1.2
planets.add(box, ball)
scene.add(planets)

renderer.setAnimationLoop((time) => {
  box.rotation.y = time / 1000
  renderer.render(scene, camera)
})

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})
