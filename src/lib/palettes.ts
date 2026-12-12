/**
 * Color palettes for the 3D views (topographic map, Zero-G shapes, wave cloud).
 * Each palette is 5 color stops from low (troughs / inner layers) to high (crests / outer layers).
 * The shaders blend between the stops (uniform `uStops`), so adding a palette is just adding a row.
 * 'particle' is special: its stops are built live from the chosen particle color.
 */

export type TopoColorPalette =
  | 'spectrum'
  | 'cyber'
  | 'thermal'
  | 'particle'
  | 'aurora'
  | 'sunset'
  | 'ocean'
  | 'galaxy'
  | 'rainbow'
  | 'vapor'
  | 'candy'
  | 'forest'
  | 'lava'
  | 'ice'
  | 'gold'
  | 'toxic'

export interface PaletteDef {
  id: TopoColorPalette
  label: string
  stops: [string, string, string, string, string]
}

export const TOPO_PALETTES: ReadonlyArray<PaletteDef> = [
  { id: 'spectrum', label: 'Spectrum Topo', stops: ['#0d1f7a', '#1499f5', '#24f29e', '#fac41f', '#ff3a7a'] },
  { id: 'cyber', label: 'Cyber Neon', stops: ['#141452', '#1880a8', '#1aebff', '#8c94e3', '#ff3dc7'] },
  { id: 'thermal', label: 'Thermal Heat', stops: ['#1f0a24', '#ab1f38', '#e0661f', '#fab83a', '#fff0b8'] },
  { id: 'particle', label: 'Particle Sync', stops: ['#09090d', '#444444', '#888888', '#cccccc', '#ffffff'] },
  { id: 'aurora', label: 'Aurora', stops: ['#062a4a', '#0b8a5f', '#3cf0a0', '#9b6bff', '#ff8ae8'] },
  { id: 'sunset', label: 'Sunset', stops: ['#3a0f5c', '#a3237a', '#ff4f6d', '#ff9a3c', '#ffe066'] },
  { id: 'ocean', label: 'Deep Ocean', stops: ['#06275c', '#0560c2', '#00a6fb', '#6ff0ff', '#e8fbff'] },
  { id: 'galaxy', label: 'Galaxy', stops: ['#2a0a5e', '#6a1fb8', '#d0279e', '#4cc9f0', '#f8f7ff'] },
  { id: 'rainbow', label: 'Rainbow', stops: ['#ff4040', '#ffb300', '#3ddc5c', '#2e9bff', '#b44dff'] },
  { id: 'vapor', label: 'Vaporwave', stops: ['#5b2a9e', '#7597de', '#ff71ce', '#01cdfe', '#fffb96'] },
  { id: 'candy', label: 'Cotton Candy', stops: ['#ff6fb5', '#ffa3d1', '#c9a7ff', '#8fe3ff', '#a8ffcf'] },
  { id: 'forest', label: 'Forest', stops: ['#0c3a1c', '#1d7a43', '#2ecc71', '#b8e986', '#f4ffb0'] },
  { id: 'lava', label: 'Lava', stops: ['#4a0505', '#a10f0f', '#ff3d00', '#ff9100', '#ffe14d'] },
  { id: 'ice', label: 'Glacier', stops: ['#1a3a6b', '#3a7cc4', '#8fd0ff', '#d8f1ff', '#ffffff'] },
  { id: 'gold', label: 'Liquid Gold', stops: ['#4a2a05', '#9a6200', '#d9a520', '#ffd76a', '#fff6d8'] },
  { id: 'toxic', label: 'Toxic', stops: ['#163300', '#3f7a00', '#8cff00', '#d4ff4d', '#ffffb3'] },
]

export const isTopoPalette = (value: unknown): value is TopoColorPalette =>
  TOPO_PALETTES.some((p) => p.id === value)

export const paletteGradientCss = (p: PaletteDef, particleColor: string) =>
  p.id === 'particle'
    ? `linear-gradient(90deg, #09090d, ${particleColor}, #ffffff)`
    : `linear-gradient(90deg, ${p.stops.join(', ')})`

const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const STOP_CACHE = new Map<TopoColorPalette, Array<[number, number, number]>>()

/** Writes the palette's 5 stops (RGB 0–1) into `out` (15 floats). */
export function writePaletteStops(
  id: TopoColorPalette,
  base: { r: number; g: number; b: number },
  out: Array<{ set: (r: number, g: number, b: number) => unknown }>
): void {
  if (id === 'particle') {
    // Dark → particle color → bright tint of it
    const { r, g, b } = base
    out[0].set(r * 0.12, g * 0.12, b * 0.12 + 0.03)
    out[1].set(r * 0.55, g * 0.55, b * 0.55)
    out[2].set(r, g, b)
    out[3].set(r + (1 - r) * 0.45, g + (1 - g) * 0.45, b + (1 - b) * 0.45)
    out[4].set(r + (1 - r) * 0.85, g + (1 - g) * 0.85, b + (1 - b) * 0.85)
    return
  }
  let stops = STOP_CACHE.get(id)
  if (!stops) {
    const def = TOPO_PALETTES.find((p) => p.id === id) ?? TOPO_PALETTES[0]
    stops = def.stops.map(hexToRgb)
    STOP_CACHE.set(id, stops)
  }
  for (let i = 0; i < 5; i++) out[i].set(stops[i][0], stops[i][1], stops[i][2])
}
