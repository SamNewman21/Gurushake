/**
 * ChladniEngine implements the wave physics for Gurushake.
 * Based on the Chladni plate standing wave equations.
 */
export class ChladniEngine {
  private n: number;
  private m: number;

  constructor(n: number = 2, m: number = 3) {
    this.n = n;
    this.m = m;
  }

  public setModes(n: number, m: number) {
    this.n = n;
    this.m = m;
  }

  /**
   * Calculates the vibration intensity at point (x, y). 
   * x and y are assumed to be normalized to [-1, 1].
   * Superimposes:
   * 1. Primary square boundary Chladni mode (n, m)
   * 2. Harmonic overtone mode (adds intricate mandala petals)
   * 3. Central exciter / radial acoustic waves (concentric circular nodes)
   * Returns a value where 0 is a nodal line (no vibration).
   */
  public getVibrationAt(x: number, y: number): number {
    // 1. Primary square Chladni mode
    const val1 = 
      Math.cos(this.n * Math.PI * x) * Math.cos(this.m * Math.PI * y) - 
      Math.cos(this.m * Math.PI * x) * Math.cos(this.n * Math.PI * y);

    // 2. Harmonic overtone mode (adds rich geometric petal complexity)
    const n2 = this.n + 1;
    const m2 = this.m + 1;
    const val2 = 
      Math.sin(n2 * Math.PI * x) * Math.sin(m2 * Math.PI * y) - 
      Math.sin(m2 * Math.PI * x) * Math.sin(n2 * Math.PI * y);

    // 3. Central speaker driver / radial acoustic standing waves (concentric circular nodes)
    const r = Math.sqrt(x * x + y * y);
    const k = Math.sqrt(this.n * this.n + this.m * this.m) * 0.8;
    const valRadial = Math.cos(k * Math.PI * r);

    // Superposition creates stunning, museum-grade mandalas across the entire plate
    const composite = val1 * 0.72 + val2 * 0.18 + valRadial * 0.22;

    return Math.abs(composite);
  }

  /**
   * Approximates the gradient of vibration at (x, y) 
   * to determine which direction particles should slide.
   */
  public getGradientAt(x: number, y: number): { dx: number; dy: number } {
    const delta = 0.01;
    const v0 = this.getVibrationAt(x, y);
    const vx = this.getVibrationAt(x + delta, y);
    const vy = this.getVibrationAt(x, y + delta);
    
    return {
      dx: (vx - v0) / delta,
      dy: (vy - v0) / delta
    };
  }
}
