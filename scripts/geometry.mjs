/** Pure maths for the arc. No Foundry globals here, so it runs under node --test. */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Points along an arc from a to b, trimmed to start and end near the edges of the two tokens.
 * The arc lifts towards the top of the screen; a vertical shot leans sideways instead, so it never goes flat.
 * @param {{x:number,y:number,r:number}} a       Source centre and radius
 * @param {{x:number,y:number,r:number}} b       Target centre and radius
 * @param {number} grid                          Grid size in pixels
 * @param {boolean} [mirrored]                   Second line of a pair aiming at each other
 * @returns {{points:{x:number,y:number,nx:number,ny:number,s:number}[], length:number}|null}
 */
export function buildArc(a, b, grid, mirrored = false, segments = 48) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;
  const lift = clamp(dist * 0.5, grid * 0.6, grid * 5) * (mirrored ? 1.8 : 1);
  // Lean away from the line, not along it, so diagonals stay as round as level shots.
  const lean = dx * dy < 0 ? -0.5 : 0.5;
  const cx = (a.x + b.x) / 2 + (Math.abs(dy) / dist) * lift * lean;
  const cy = (a.y + b.y) / 2 - (Math.abs(dx) / dist) * lift;
  const at = (t) => {
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y };
  };
  // Keep at least 40% of the curve when big tokens stand next to each other or overlap.
  const leaves = (c, r, from, step, limit) => {
    let t = from;
    while (Math.abs(t - from) < limit) {
      const p = at(t);
      if (Math.hypot(p.x - c.x, p.y - c.y) >= r) break;
      t += step;
    }
    return t;
  };
  const t0 = leaves(a, a.r * 0.6, 0, 0.01, 0.3);
  const t1 = leaves(b, b.r * 0.7, 1, -0.01, 0.3);

  const points = [];
  let s = 0;
  for (let i = 0; i <= segments; i++) {
    const t = t0 + (t1 - t0) * (i / segments);
    const p = at(t);
    if (i) s += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    const tx = (1 - t) * (cx - a.x) + t * (b.x - cx);
    const ty = (1 - t) * (cy - a.y) + t * (b.y - cy);
    const l = Math.hypot(tx, ty) || 1;
    points.push({ x: p.x, y: p.y, nx: -ty / l, ny: tx / l, s });
  }
  return { points, length: s };
}

/** "30 ft" from a distance and the scene's unit name. */
export function formatDistance(distance, units = "") {
  if (!Number.isFinite(distance)) return "";
  const unit = /^(ft\.?|feet|foot)$/i.test(units.trim()) ? "ft" : units.trim();
  return `${Math.round(distance * 10) / 10} ${unit}`.trim();
}

/** The stretch of an arc between two distances along it, with exact ends. */
export function sliceArc(points, from, to) {
  const out = [];
  const lerp = (a, b, s) => {
    const k = (s - a.s) / (b.s - a.s || 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, nx: a.nx + (b.nx - a.nx) * k, ny: a.ny + (b.ny - a.ny) * k, s };
  };
  const lo = Math.max(from, points[0].s), hi = Math.min(to, points.at(-1).s);
  if (hi <= lo) return out;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b.s <= lo) continue;
    if (!out.length) out.push(lerp(a, b, lo));
    if (b.s >= hi) { out.push(lerp(a, b, hi)); break; }
    out.push(b);
  }
  return out;
}
