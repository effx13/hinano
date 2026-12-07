export interface Vector {
  x: number
  y: number
  z: number
}

export interface Geometry {
  type: string
  index?: { count: number } | null
  attributes?: Record<string, { count: number; itemSize: number } | undefined>
}

export interface Material {
  type: string
  name: string
  uuid: string
  visible: boolean
  transparent: boolean
  opacity: number
  wireframe?: boolean
  color?: { getHexString(): string; set(value: string): void }
  map?: unknown
  needsUpdate: boolean
}

export interface Object3D {
  uuid: string
  name: string
  type: string
  visible: boolean
  frustumCulled: boolean
  castShadow: boolean
  receiveShadow: boolean
  children: Object3D[]
  position: Vector
  rotation: Vector
  scale: Vector
  geometry?: Geometry
  material?: Material | Material[]
}

export interface Renderer {
  info?: {
    render?: { calls: number; triangles: number; points: number; lines: number; frame: number }
    memory?: { geometries: number; textures: number }
    programs?: unknown[] | null
  }
  domElement?: { width: number; height: number }
  getPixelRatio?(): number
  outputColorSpace?: string
  toneMapping?: number
  shadowMap?: { enabled: boolean }
  isWebGPURenderer?: boolean
}

export interface Row {
  object: Object3D
  depth: number
  expandable: boolean
}

const MAX_ROWS = 3000

/**
 * Flattens a scene graph into the rows a tree view shows: every object whose ancestors are
 * all expanded. With a query, only objects whose name or type contains it are listed, at
 * depth 0, wherever they are.
 */
export function flatten(root: Object3D, expanded: ReadonlySet<string>, query = ''): Row[] {
  const rows: Row[] = []
  const needle = query.trim().toLowerCase()

  const walk = (object: Object3D, depth: number) => {
    if (rows.length >= MAX_ROWS) return
    const children = object.children ?? []
    if (needle) {
      if (`${object.name} ${object.type}`.toLowerCase().includes(needle)) {
        rows.push({ object, depth: 0, expandable: false })
      }
      children.forEach((child) => walk(child, depth + 1))
      return
    }
    rows.push({ object, depth, expandable: children.length > 0 })
    if (expanded.has(object.uuid)) children.forEach((child) => walk(child, depth + 1))
  }

  walk(root, 0)
  return rows
}

/** Counts every object under and including `root`. */
export function countObjects(root: Object3D): number {
  let count = 1
  for (const child of root.children ?? []) count += countObjects(child)
  return count
}

/** Vertices and triangles of a geometry, for the details view. */
export function geometryStats(geometry: Geometry): { vertices: number; triangles: number } {
  const vertices = geometry.attributes?.position?.count ?? 0
  const indexed = geometry.index?.count
  return { vertices, triangles: Math.floor((indexed ?? vertices) / 3) }
}

export const RAD_TO_DEG = 180 / Math.PI

/** Rounds for display without trailing noise such as `0.30000000000000004`. */
export function round(value: number, digits = 3): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
