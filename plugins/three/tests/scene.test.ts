import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { countObjects, flatten, geometryStats } from '../src/scene'
import type { Object3D } from '../src/scene'

function sample() {
  const scene = new Scene()
  const group = new Group()
  group.name = 'cars'
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  mesh.name = 'wheel'
  group.add(mesh)
  scene.add(group, new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
  return { scene: scene as unknown as Object3D, group, mesh }
}

describe('scene graph', () => {
  it('lists children of expanded objects only', () => {
    const { scene, group } = sample()
    const collapsed = flatten(scene, new Set([scene.uuid]))
    expect(collapsed.map((row) => [row.object.type, row.depth, row.expandable])).toEqual([
      ['Scene', 0, true],
      ['Group', 1, true],
      ['Mesh', 1, false],
    ])
    expect(flatten(scene, new Set([scene.uuid, group.uuid]))).toHaveLength(4)
  })

  it('finds objects anywhere by name or type', () => {
    const { scene } = sample()
    expect(flatten(scene, new Set(), 'wheel').map((row) => row.object.name)).toEqual(['wheel'])
    expect(flatten(scene, new Set(), 'mesh')).toHaveLength(2)
  })

  it('counts objects and triangles', () => {
    const { scene, mesh } = sample()
    expect(countObjects(scene)).toBe(4)
    expect(geometryStats(mesh.geometry as never)).toEqual({ vertices: 24, triangles: 12 })
  })
})
