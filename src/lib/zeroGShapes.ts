/**
 * Zero-G container shapes.
 *
 * Every shape maps a point p (normalized units, roughly [-1.2, 1.2]^3, z is up) to
 * shape-fitted coordinates (u, v, w) in [-1, 1]^3. The existing cubic Chladni field
 * is then evaluated on (u, v, w), so its nodal surfaces bend to follow each container:
 * shells in a sphere, rings in a cylinder, slanted sheets in a pyramid, and so on.
 *
 * mapShape() also returns the Jacobian rows (∇u, ∇v, ∇w) so the CPU particle
 * physics can turn uvw-space gradients into real 3D forces (chain rule).
 * The GLSL version of the same maps lives in GLSL_SHAPE_MAP below; keep them in sync.
 */

export type ZeroGShape = 'cube' | 'sphere' | 'cylinder' | 'pyramid' | 'diamond' | 'torus'

export const ZERO_G_SHAPES: ReadonlyArray<{ id: ZeroGShape; label: string }> = [
  { id: 'cube', label: 'Cube' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'pyramid', label: 'Pyramid' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'torus', label: 'Torus' },
]

export const isZeroGShape = (value: unknown): value is ZeroGShape =>
  ZERO_G_SHAPES.some((s) => s.id === value)

export function shapeToInt(shape: ZeroGShape): number {
  switch (shape) {
    case 'sphere': return 1
    case 'cylinder': return 2
    case 'pyramid': return 3
    case 'diamond': return 4
    case 'torus': return 5
    default: return 0
  }
}

// Shape dimensions in normalized units (multiply by the cube half-size for world units)
export const SHAPE_DIMS = {
  sphereR: 1.06,
  cylR: 0.94,
  cylH: 0.96,
  pyrZ0: -0.86, // base height
  pyrZ1: 1.02, // apex height
  diaS: 1.2, // octahedron vertex distance
  torR: 0.68, // ring (major) radius
  torA: 0.34, // tube (minor) radius
} as const

const PYR_H = SHAPE_DIMS.pyrZ1 - SHAPE_DIMS.pyrZ0
const INV_PI = 1 / Math.PI

/** Which mapped axes (u=1, v=2, w=4) are walls of the container. */
export function boundedAxes(shape: ZeroGShape): number {
  switch (shape) {
    case 'sphere': return 4
    case 'cylinder': return 6
    case 'torus': return 4
    default: return 7 // cube, pyramid, diamond: all three
  }
}

/** Axis-aligned half-extents of each container, used for rejection sampling. */
export function shapeBounds(shape: ZeroGShape): [number, number, number] {
  const d = SHAPE_DIMS
  switch (shape) {
    case 'sphere': return [d.sphereR, d.sphereR, d.sphereR]
    case 'cylinder': return [d.cylR, d.cylR, d.cylH]
    case 'pyramid': return [1, 1, Math.max(-d.pyrZ0, d.pyrZ1)]
    case 'diamond': return [d.diaS, d.diaS, d.diaS]
    case 'torus': return [d.torR + d.torA, d.torR + d.torA, d.torA]
    default: return [1, 1, 1]
  }
}

/**
 * Maps p → (u, v, w) and writes:
 *   o[0..2] = u, v, w
 *   o[3..5] = ∇u,  o[6..8] = ∇v,  o[9..11] = ∇w
 */
export function mapShape(shape: ZeroGShape, x: number, y: number, z: number, o: Float64Array): void {
  switch (shape) {
    case 'sphere': {
      const rho2 = x * x + y * y
      const rho = Math.sqrt(rho2) || 1e-6
      const r = Math.sqrt(rho2 + z * z) || 1e-6
      const R = SHAPE_DIMS.sphereR
      o[0] = Math.atan2(y, x) * INV_PI
      o[1] = 1 - 2 * Math.atan2(rho, z) * INV_PI
      o[2] = (2 * r) / R - 1
      const kU = INV_PI / Math.max(rho, 0.08) / rho // φ̂ / (π ρ), φ̂ = (-y, x, 0)/ρ
      o[3] = -y * kU; o[4] = x * kU; o[5] = 0
      // ∇v = -(2/π) θ̂ / r,  θ̂ = (z x/(r ρ), z y/(r ρ), -ρ/r)
      const kV = (-2 * INV_PI) / Math.max(r, 0.08) / r
      o[6] = ((z * x) / rho) * kV; o[7] = ((z * y) / rho) * kV; o[8] = -rho * kV
      const kW = 2 / R / r
      o[9] = x * kW; o[10] = y * kW; o[11] = z * kW
      return
    }
    case 'cylinder': {
      const rho = Math.sqrt(x * x + y * y) || 1e-6
      const { cylR, cylH } = SHAPE_DIMS
      o[0] = Math.atan2(y, x) * INV_PI
      o[1] = (2 * rho) / cylR - 1
      o[2] = z / cylH
      const kU = INV_PI / Math.max(rho, 0.08) / rho
      o[3] = -y * kU; o[4] = x * kU; o[5] = 0
      const kV = 2 / cylR / rho
      o[6] = x * kV; o[7] = y * kV; o[8] = 0
      o[9] = 0; o[10] = 0; o[11] = 1 / cylH
      return
    }
    case 'pyramid': {
      const { pyrZ0, pyrZ1 } = SHAPE_DIMS
      const h = Math.max((pyrZ1 - z) / PYR_H, 0.05)
      const invH = 1 / h
      o[0] = x * invH
      o[1] = y * invH
      o[2] = (2 * (z - pyrZ0)) / PYR_H - 1
      const kz = invH * invH / PYR_H
      o[3] = invH; o[4] = 0; o[5] = x * kz
      o[6] = 0; o[7] = invH; o[8] = y * kz
      o[9] = 0; o[10] = 0; o[11] = 2 / PYR_H
      return
    }
    case 'diamond': {
      const S = SHAPE_DIMS.diaS
      const sz = z >= 0 ? 1 : -1
      const h = Math.max(S - z * sz, 0.05)
      const invH = 1 / h
      o[0] = (x + y) * invH
      o[1] = (y - x) * invH
      o[2] = z / S
      const kz = sz * invH * invH
      o[3] = invH; o[4] = invH; o[5] = (x + y) * kz
      o[6] = -invH; o[7] = invH; o[8] = (y - x) * kz
      o[9] = 0; o[10] = 0; o[11] = 1 / S
      return
    }
    case 'torus': {
      const { torR, torA } = SHAPE_DIMS
      const rho = Math.sqrt(x * x + y * y) || 1e-6
      const dr = rho - torR
      const s = Math.sqrt(dr * dr + z * z) || 1e-6
      o[0] = Math.atan2(y, x) * INV_PI
      o[1] = Math.atan2(z, dr) * INV_PI
      o[2] = (2 * s) / torA - 1
      const kU = INV_PI / Math.max(rho, 0.08) / rho
      o[3] = -y * kU; o[4] = x * kU; o[5] = 0
      // ψ̂ = (-z/s) ρ̂ + (dr/s) ẑ ;  ∇v = ψ̂ / (π s)
      const kV = INV_PI / Math.max(s, 0.04) / s
      o[6] = ((-z * x) / rho) * kV; o[7] = ((-z * y) / rho) * kV; o[8] = dr * kV
      // ∇w = (2/a) ((dr/s) ρ̂ + (z/s) ẑ)
      const kW = 2 / torA / s
      o[9] = ((dr * x) / rho) * kW; o[10] = ((dr * y) / rho) * kW; o[11] = z * kW
      return
    }
    default: {
      o[0] = x; o[1] = y; o[2] = z
      o[3] = 1; o[4] = 0; o[5] = 0
      o[6] = 0; o[7] = 1; o[8] = 0
      o[9] = 0; o[10] = 0; o[11] = 1
    }
  }
}

/** True when p lies inside the container (mapped walls within `limit`). */
export function isInsideShape(shape: ZeroGShape, x: number, y: number, z: number, o: Float64Array, limit = 0.9): boolean {
  mapShape(shape, x, y, z, o)
  const axes = boundedAxes(shape)
  if (axes & 1 && Math.abs(o[0]) > limit) return false
  if (axes & 2 && Math.abs(o[1]) > limit) return false
  if (axes & 4 && Math.abs(o[2]) > limit) return false
  return true
}

/**
 * Writes a uniformly distributed point inside the container into out[offset..offset+2].
 * `rand` returns numbers in [0, 1) (Math.random, or a Halton sequence for even coverage).
 */
export function sampleInsideShape(
  shape: ZeroGShape,
  out: Float32Array,
  offset: number,
  scratch: Float64Array,
  rand: () => number = Math.random,
  limit = 0.88
): void {
  const [bx, by, bz] = shapeBounds(shape)
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = (rand() * 2 - 1) * bx
    const y = (rand() * 2 - 1) * by
    const z = (rand() * 2 - 1) * bz
    if (isInsideShape(shape, x, y, z, scratch, limit)) {
      out[offset] = x
      out[offset + 1] = y
      out[offset + 2] = z
      return
    }
  }
  // Fallback: a point known to be inside every shape
  out[offset] = shape === 'torus' ? SHAPE_DIMS.torR : 0
  out[offset + 1] = 0
  out[offset + 2] = shape === 'pyramid' ? -0.3 : 0
}

const f = (n: number) => n.toFixed(4)

/** GLSL twin of mapShape() (values only, no Jacobian). Needs `uniform int uShape;` and PI. */
export const GLSL_SHAPE_MAP = /* glsl */ `
  vec3 mapToShape(vec3 p) {
    if (uShape == 0) return p;
    float rho = max(length(p.xy), 1e-5);
    float phi = atan(p.y, p.x);
    if (uShape == 1) {
      return vec3(phi / PI, 1.0 - 2.0 * atan(rho, p.z) / PI, 2.0 * length(p) / ${f(SHAPE_DIMS.sphereR)} - 1.0);
    }
    if (uShape == 2) {
      return vec3(phi / PI, 2.0 * rho / ${f(SHAPE_DIMS.cylR)} - 1.0, p.z / ${f(SHAPE_DIMS.cylH)});
    }
    if (uShape == 3) {
      float h = max((${f(SHAPE_DIMS.pyrZ1)} - p.z) / ${f(PYR_H)}, 0.05);
      return vec3(p.x / h, p.y / h, 2.0 * (p.z - (${f(SHAPE_DIMS.pyrZ0)})) / ${f(PYR_H)} - 1.0);
    }
    if (uShape == 4) {
      float h = max(${f(SHAPE_DIMS.diaS)} - abs(p.z), 0.05);
      return vec3((p.x + p.y) / h, (p.y - p.x) / h, p.z / ${f(SHAPE_DIMS.diaS)});
    }
    float dr = rho - ${f(SHAPE_DIMS.torR)};
    return vec3(phi / PI, atan(p.z, dr) / PI, 2.0 * length(vec2(dr, p.z)) / ${f(SHAPE_DIMS.torA)} - 1.0);
  }
`
