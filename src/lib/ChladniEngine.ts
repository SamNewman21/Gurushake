/**
 * ChladniEngine implements the wave physics for Gurushake.
 * Based on the Chladni plate standing wave equations.
 */
export class ChladniEngine {
  private n: number;
  private m: number;

  private c: number = 0.90; // Soft symmetry breaking prevents diagonal corner trapping

  constructor(n: number = 2, m: number = 3) {
    this.n = n;
    this.m = m;
  }

  public setModes(n: number, m: number) {
    this.n = n;
    this.m = m;
  }

  // Preallocated result object to eliminate GC allocations in 60-120fps particle loops
  private result = { f: 0, intensity: 0, dx: 0, dy: 0 };

  /**
   * Evaluates the wave field f(x, y) and its exact analytical gradient.
   * f(x, y) = 0 defines the smooth nodal lines where sand comes to rest.
   * dx and dy point toward minimum vibration (f = 0).
   */
  public getFieldAndGradient(x: number, y: number): { f: number; intensity: number; dx: number; dy: number } {
    const nx = this.n * Math.PI * x;
    const my = this.m * Math.PI * y;
    const mx = this.m * Math.PI * x;
    const ny = this.n * Math.PI * y;

    const cosNX = Math.cos(nx);
    const sinNX = Math.sin(nx);
    const cosMY = Math.cos(my);
    const sinMY = Math.sin(my);

    const cosMX = Math.cos(mx);
    const sinMX = Math.sin(mx);
    const cosNY = Math.cos(ny);
    const sinNY = Math.sin(ny);

    // Wave amplitude f(x, y)
    const f = cosNX * cosMY - this.c * cosMX * cosNY;

    // Exact analytical partial derivatives
    const dfdx = -this.n * Math.PI * sinNX * cosMY + this.c * this.m * Math.PI * sinMX * cosNY;
    const dfdy = -this.m * Math.PI * cosNX * sinMY + this.c * this.n * Math.PI * cosMX * sinNY;

    // Gradient descent on f^2: force points directly toward nearest nodal line (f = 0)
    this.result.f = f;
    this.result.intensity = Math.abs(f);
    this.result.dx = f * dfdx;
    this.result.dy = f * dfdy;
    return this.result;
  }

  public getVibrationAt(x: number, y: number): number {
    const nx = this.n * Math.PI * x;
    const my = this.m * Math.PI * y;
    const mx = this.m * Math.PI * x;
    const ny = this.n * Math.PI * y;

    const f = Math.cos(nx) * Math.cos(my) - this.c * Math.cos(mx) * Math.cos(ny);
    return Math.abs(f);
  }

  public getGradientAt(x: number, y: number): { dx: number; dy: number } {
    const res = this.getFieldAndGradient(x, y);
    return { dx: res.dx, dy: res.dy };
  }
}
