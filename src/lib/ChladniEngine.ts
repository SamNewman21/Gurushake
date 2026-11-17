/**
 * ChladniEngine implements the wave physics for Gurushake.
 * Based on the Chladni plate standing wave equations.
 *
 * Performance optimization: Uses an L1-cache-resident 1D trigonometric lookup table (LUT)
 * across [-1, 1], eliminating ~20M Math.sin/Math.cos calls per second at high particle counts.
 */
const LUT_SIZE = 2048;
const LUT_MAX_INDEX = LUT_SIZE - 1;
const LUT_HALF = LUT_MAX_INDEX * 0.5;

export class ChladniEngine {
  private n: number = 0;
  private m: number = 0;
  private c: number = 0.90; // Soft symmetry breaking prevents diagonal corner trapping

  // Interleaved 1D LUT: [cos(n*pi*u), sin(n*pi*u), cos(m*pi*u), sin(m*pi*u)] for u in [-1, 1]
  private trigLut = new Float32Array(LUT_SIZE * 4);
  private nPi: number = 0;
  private mPi: number = 0;
  private cMPi: number = 0;
  private cNPi: number = 0;

  // Preallocated result object to eliminate GC allocations in 60-120fps particle loops
  private result = { f: 0, intensity: 0, dx: 0, dy: 0 };

  constructor(n: number = 2, m: number = 3) {
    this.setModes(n, m);
  }

  public setModes(n: number, m: number) {
    if (this.n === n && this.m === m && this.nPi !== 0) return;
    this.n = n;
    this.m = m;
    this.nPi = n * Math.PI;
    this.mPi = m * Math.PI;
    this.cMPi = this.c * this.mPi;
    this.cNPi = this.c * this.nPi;

    const lut = this.trigLut;
    for (let i = 0; i < LUT_SIZE; i++) {
      const u = (i / LUT_HALF) - 1.0;
      const nu = this.nPi * u;
      const mu = this.mPi * u;
      const idx = i << 2;
      lut[idx] = Math.cos(nu);
      lut[idx + 1] = Math.sin(nu);
      lut[idx + 2] = Math.cos(mu);
      lut[idx + 3] = Math.sin(mu);
    }
  }

  /**
   * Evaluates the wave field f(x, y) and its exact analytical gradient.
   * f(x, y) = 0 defines the smooth nodal lines where sand comes to rest.
   * dx and dy point toward minimum vibration (f = 0).
   */
  public getFieldAndGradient(x: number, y: number): { f: number; intensity: number; dx: number; dy: number } {
    // Map x, y in [-1, 1] to LUT index [0, LUT_MAX_INDEX]
    let ix = ((x + 1.0) * LUT_HALF) | 0;
    let iy = ((y + 1.0) * LUT_HALF) | 0;
    if (ix < 0) ix = 0;
    else if (ix > LUT_MAX_INDEX) ix = LUT_MAX_INDEX;
    if (iy < 0) iy = 0;
    else if (iy > LUT_MAX_INDEX) iy = LUT_MAX_INDEX;

    const lut = this.trigLut;
    const xBase = ix << 2;
    const yBase = iy << 2;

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

    // Gradient descent on f^2: force points directly toward nearest nodal line (f = 0)
    const res = this.result;
    res.f = f;
    res.intensity = f < 0 ? -f : f;
    res.dx = f * dfdx;
    res.dy = f * dfdy;
    return res;
  }

  public getVibrationAt(x: number, y: number): number {
    return this.getFieldAndGradient(x, y).intensity;
  }

  public getGradientAt(x: number, y: number): { dx: number; dy: number } {
    const res = this.getFieldAndGradient(x, y);
    return { dx: res.dx, dy: res.dy };
  }
}
