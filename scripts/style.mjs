/** Look and timing shared by the 2D map lines and the Tactics View lines. */
export const INK = 0x10131c;
export const FLY_MS = 280, FADE_MS = 160, LAND_MS = 320;

/** Life of a line: flies out, stays, fades. Both kinds of line carry one. */
export class LineClock {
  age = 0;
  leaving = null;
  constructor(still) { this.still = still; }
  restart() { this.age = 0; }
  leave() { this.leaving ??= 0; }
  /** @returns {boolean} false once faded out */
  step(ms) {
    this.age += ms;
    if (this.leaving === null) return true;
    this.leaving += ms;
    return !this.still && this.leaving < FADE_MS;
  }
  fly(preview) {
    const t = this.still || preview ? 1 : Math.min(1, this.age / FLY_MS);
    return 1 - (1 - t) ** 3;
  }
  get fade() { return this.leaving === null ? 1 : 1 - this.leaving / FADE_MS; }
  /** 0..1 while the corner marks close in on the target, else null */
  landing(preview) {
    const t = (this.age - FLY_MS) / LAND_MS;
    return !preview && !this.still && this.leaving === null && t > 0 && t < 1 ? t : null;
  }
}

/** Corner marks for a target: size and opacity at landing time t. */
export const landingMark = (t) => ({ grow: 1.45 - 0.4 * (1 - (1 - t) ** 3), alpha: 1 - t ** 3 });
