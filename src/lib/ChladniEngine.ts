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
   * Returns a value where 0 is a nodal line (no vibration).
   */
  public getVibrationAt(x: number, y: number): number {
    // Chladni's law for a square plate with free boundaries
    const val = 
      Math.cos(this.n * Math.PI * x) * Math.cos(this.m * Math.PI * y) - 
      Math.cos(this.m * Math.PI * x) * Math.cos(this.n * Math.PI * y);
    
    return Math.abs(val);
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
