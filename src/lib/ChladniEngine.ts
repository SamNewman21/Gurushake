export type WavePropagationMode = 'static' | 'traveling' | 'standing' | 'directional' | 'interference';

/**
 * Computes an automatic 3rd-axis harmonic mode (L) from frequency and (N, M)
 * so every resonant frequency produces a distinct 3D zero-gravity structure
 * inside the holographic cube even when (N, M) are held constant.
 */
export function computeAutoModeL(n: number, m: number, frequency: number): number {
  const safeFreq = Math.max(25, frequency || 100);
  const freqOctaveTerm = Math.log2(safeFreq / 35) * 0.82;
  const rawL = 1.15 + freqOctaveTerm + 0.32 * ((n + m) * 0.5);
  const stepped = Math.round(rawL * 4) / 4;
  return Math.max(1, Math.min(20, stepped));
}

/**
 * ChladniEngine implements the wave physics for Gurushake:
 * - 2D Chladni plate standing wave equations + 3D traveling wave elevation
 * - 3D Zero-Gravity Cubic Cavity acoustic standing waves + analytical 3D Gor'kov gradients
 *
 * Performance optimization: Uses an L1-cache-resident 1D trigonometric lookup table (LUT)
 * across [-1, 1] with power-of-2 stride 8 (64 KB total), eliminating ~30M Math.sin/Math.cos
 * calls per second at high particle counts in both 2D and 3D Zero-G modes.
 */
const LUT_SIZE = 2048;
const LUT_MAX_INDEX = LUT_SIZE - 1;
const LUT_HALF = LUT_MAX_INDEX * 0.5;

export class ChladniEngine {
  private n: number = 0;
  private m: number = 0;
  private l: number = 0;
  private c: number = 0.90; // Soft symmetry breaking prevents diagonal corner trapping

  // Interleaved 1D LUT (stride 8):
  // [cos(n*pi*u), sin(n*pi*u), cos(m*pi*u), sin(m*pi*u), cos(l*pi*u), sin(l*pi*u), 0, 0]
  private trigLut = new Float32Array(LUT_SIZE * 8);
  private nPi: number = 0;
  private mPi: number = 0;
  private lPi: number = 0;
  private cMPi: number = 0;
  private cNPi: number = 0;

  // Preallocated result objects to eliminate GC allocations in 60-120fps particle loops
  private result = { f: 0, intensity: 0, dx: 0, dy: 0 };
  private result3D = { f: 0, intensity: 0, dx: 0, dy: 0, dz: 0 };

  constructor(n: number = 2, m: number = 3, l: number = 2.5) {
    this.setModes(n, m, l);
  }

  public getModes(): { n: number; m: number; l: number } {
    return { n: this.n, m: this.m, l: this.l };
  }

  public setModes(n: number, m: number, l: number = this.l || 2.5) {
    if (this.n === n && this.m === m && this.l === l && this.nPi !== 0) return;
    this.n = n;
    this.m = m;
    this.l = l;
    this.nPi = n * Math.PI;
    this.mPi = m * Math.PI;
    this.lPi = l * Math.PI;
    this.cMPi = this.c * this.mPi;
    this.cNPi = this.c * this.nPi;

    const lut = this.trigLut;
    for (let i = 0; i < LUT_SIZE; i++) {
      const u = (i / LUT_HALF) - 1.0;
      const nu = this.nPi * u;
      const mu = this.mPi * u;
      const lu = this.lPi * u;
      const idx = i << 3;
      lut[idx] = Math.cos(nu);
      lut[idx + 1] = Math.sin(nu);
      lut[idx + 2] = Math.cos(mu);
      lut[idx + 3] = Math.sin(mu);
      lut[idx + 4] = Math.cos(lu);
      lut[idx + 5] = Math.sin(lu);
    }
  }

  /**
   * Evaluates the 2D wave field f(x, y) and its exact analytical gradient.
   * f(x, y) = 0 defines the smooth nodal lines where sand comes to rest.
   * dx and dy point away from f = 0 (gradient of 0.5 * f^2), so -dx, -dy push toward f = 0.
   */
  public getFieldAndGradient(x: number, y: number): { f: number; intensity: number; dx: number; dy: number } {
    let ix = ((x + 1.0) * LUT_HALF) | 0;
    let iy = ((y + 1.0) * LUT_HALF) | 0;
    if (ix < 0) ix = 0;
    else if (ix > LUT_MAX_INDEX) ix = LUT_MAX_INDEX;
    if (iy < 0) iy = 0;
    else if (iy > LUT_MAX_INDEX) iy = LUT_MAX_INDEX;

    const lut = this.trigLut;
    const xBase = ix << 3;
    const yBase = iy << 3;

    const cosNX = lut[xBase];
    const sinNX = lut[xBase + 1];
    const cosMX = lut[xBase + 2];
    const sinMX = lut[xBase + 3];

    const cosNY = lut[yBase];
    const sinNY = lut[yBase + 1];
    const cosMY = lut[yBase + 2];
    const sinMY = lut[yBase + 3];

    // Wave amplitude f(x, y)
    const f = cosNX * cosMY - this.c * cosMX * cosNY;

    // Exact analytical partial derivatives
    const dfdx = -this.nPi * sinNX * cosMY + this.cMPi * sinMX * cosNY;
    const dfdy = -this.mPi * cosNX * sinMY + this.cNPi * cosMX * sinNY;

    // Gradient descent on 0.5 * f^2: -dx, -dy point directly toward nearest nodal line (f = 0)
    const res = this.result;
    res.f = f;
    res.intensity = f < 0 ? -f : f;
    res.dx = f * dfdx;
    res.dy = f * dfdy;
    return res;
  }

  /**
   * Evaluates the 3D Zero-Gravity Cubic Cavity acoustic standing wave F(x, y, z)
   * and its exact 3D analytical gradient for (x, y, z) in [-1, 1]^3.
   *
   * Combines:
   *  - Volumetric 3D Chladni coupling: cos(n*pi*x)*cos(m*pi*y)*cos(l*pi*z) - c*cos(m*pi*x)*cos(n*pi*y)*cos(l*pi*z)
   *  - 3-Axis Orthogonal Acoustic Trap (tri-wall standing transducers):
   *    cos(n*pi*x)*cos(l*pi*z) - 0.85*cos(m*pi*y)*cos(l*pi*z) + 0.65*cos(n*pi*x)*cos(m*pi*y)
   * so F(x, y, z) = 0 forms rich, interconnected 3D holographic nodal shells and chambers for all (n, m, l),
   * even when n = m = l.
   */
  public getFieldAndGradient3D(
    x: number,
    y: number,
    z: number
  ): { f: number; intensity: number; dx: number; dy: number; dz: number } {
    let ix = ((x + 1.0) * LUT_HALF) | 0;
    let iy = ((y + 1.0) * LUT_HALF) | 0;
    let iz = ((z + 1.0) * LUT_HALF) | 0;
    if (ix < 0) ix = 0;
    else if (ix > LUT_MAX_INDEX) ix = LUT_MAX_INDEX;
    if (iy < 0) iy = 0;
    else if (iy > LUT_MAX_INDEX) iy = LUT_MAX_INDEX;
    if (iz < 0) iz = 0;
    else if (iz > LUT_MAX_INDEX) iz = LUT_MAX_INDEX;

    const lut = this.trigLut;
    const xBase = ix << 3;
    const yBase = iy << 3;
    const zBase = iz << 3;

    const cosNX = lut[xBase];
    const sinNX = lut[xBase + 1];
    const cosMX = lut[xBase + 2];
    const sinMX = lut[xBase + 3];

    const cosNY = lut[yBase];
    const sinNY = lut[yBase + 1];
    const cosMY = lut[yBase + 2];
    const sinMY = lut[yBase + 3];

    const cosLZ = lut[zBase + 4];
    const sinLZ = lut[zBase + 5];

    // 2D Chladni XY core and its XY derivatives
    const xyChladni = cosNX * cosMY - this.c * cosMX * cosNY;
    const dChladniDx = -this.nPi * sinNX * cosMY + this.cMPi * sinMX * cosNY;
    const dChladniDy = -this.mPi * cosNX * sinMY + this.cNPi * cosMX * sinNY;

    // 3-axis orthogonal acoustic cavity cross-terms
    const ortho = cosNX * cosLZ - 0.85 * cosMY * cosLZ + 0.65 * cosNX * cosMY;

    const f = 0.56 * xyChladni * cosLZ + 0.44 * ortho;

    const dfdx =
      0.56 * dChladniDx * cosLZ +
      0.44 * (-this.nPi * sinNX * cosLZ - 0.65 * this.nPi * sinNX * cosMY);

    const dfdy =
      0.56 * dChladniDy * cosLZ +
      0.44 * (0.85 * this.mPi * sinMY * cosLZ - 0.65 * this.mPi * cosNX * sinMY);

    const dfdz =
      -this.lPi * sinLZ * (0.56 * xyChladni + 0.44 * (cosNX - 0.85 * cosMY));

    const res = this.result3D;
    res.f = f;
    res.intensity = f < 0 ? -f : f;
    res.dx = f * dfdx;
    res.dy = f * dfdy;
    res.dz = f * dfdz;
    return res;
  }

  /**
   * Evaluates the 3D wave elevation Z(x, y, phase) for the 3D Frequency Wave Map.
   * Combines the Chladni harmonic standing field f(x, y) with traveling wave propagation
   * so users can visually see frequency traveling in waves across the plate.
   */
  public getWaveElevation(
    x: number,
    y: number,
    phase: number,
    mode: WavePropagationMode,
    kRadial: number
  ): number {
    let ix = ((x + 1.0) * LUT_HALF) | 0;
    let iy = ((y + 1.0) * LUT_HALF) | 0;
    if (ix < 0) ix = 0;
    else if (ix > LUT_MAX_INDEX) ix = LUT_MAX_INDEX;
    if (iy < 0) iy = 0;
    else if (iy > LUT_MAX_INDEX) iy = LUT_MAX_INDEX;

    const lut = this.trigLut;
    const xBase = ix << 3;
    const yBase = iy << 3;

    const cosNX = lut[xBase];
    const cosMX = lut[xBase + 2];
    const cosNY = lut[yBase];
    const cosMY = lut[yBase + 2];

    // Normalized Chladni standing wave field in [-1, 1]
    const f = (cosNX * cosMY - this.c * cosMX * cosNY) * 0.52;
    // Smooth radial distance from center (prevents V-cusp derivative discontinuity at origin x=0, y=0)
    const rSmooth = Math.sqrt(x * x + y * y + 0.025) - 0.158;

    if (mode === 'static') {
      return f;
    }

    if (mode === 'standing') {
      return f * Math.cos(phase);
    }

    if (mode === 'directional') {
      const dirPhase = (this.n * 1.25 * x + this.m * 1.25 * y) - phase;
      return f * (0.72 * Math.cos(dirPhase) + 0.28 * Math.cos(phase));
    }

    if (mode === 'interference') {
      const d1 = Math.sqrt((x + 0.42) * (x + 0.42) + y * y + 0.02);
      const d2 = Math.sqrt((x - 0.42) * (x - 0.42) + y * y + 0.02);
      const interferenceWave = 0.5 * (Math.cos(kRadial * d1 - phase) + Math.cos(kRadial * d2 - phase));
      return f * (0.65 * interferenceWave + 0.35 * Math.cos(phase));
    }

    return f * Math.cos(phase - kRadial * rSmooth * 0.55);
  }

  public getVibrationAt(x: number, y: number): number {
    return this.getFieldAndGradient(x, y).intensity;
  }

  public getGradientAt(x: number, y: number): { dx: number; dy: number } {
    const res = this.getFieldAndGradient(x, y);
    return { dx: res.dx, dy: res.dy };
  }
}
