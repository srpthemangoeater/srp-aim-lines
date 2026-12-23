/** Pure maths for growing areas. Scene pixels in, scene pixels out; runs under node --test. */

const RAD = Math.PI / 180;
export const SPINS = new Set(["circle", "ellipse", "ring", "emanation", "rectangle"]);

const arc = (x, y, r, from, to, steps) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  });

/**
 * Closed outline of a Foundry region shape part-way through growing.
 * @param {object} shape   Region shape data
 * @param {number} k       0 = just started, 1 = full size
 * @param {number} grid    Grid size in pixels
 * @param {number} [pad]   Extra pixels all round at full size (for the mask over whole squares)
 * @returns {{x:number,y:number}[]|null} null for shapes that are not animated
 */
export function areaOutline(shape, k, grid, pad = 0) {
  const p = pad * k;
  switch (shape.type) {
    case "circle": return arc(shape.x, shape.y, shape.radius * k + p, 0, Math.PI * 2, 64);
    case "cone": {
      // Opens like a fan while it reaches out; the tip stays where the caster put it.
      const dir = shape.rotation * RAD, half = (shape.angle * RAD * (0.15 + 0.85 * k)) / 2;
      const back = { x: shape.x - Math.cos(dir) * p, y: shape.y - Math.sin(dir) * p };
      const spread = Math.min(Math.PI, half + (p ? Math.min(0.5, p / Math.max(1, shape.radius)) : 0));
      return [back, ...arc(back.x, back.y, shape.radius * k + p * 2, dir - spread, dir + spread, 32)];
    }
    case "line": {
      const dir = shape.rotation * RAD, c = Math.cos(dir), s = Math.sin(dir);
      const h = (shape.width * (0.4 + 0.6 * k)) / 2 + p, end = shape.length * k + p;
      return [[-p, -h], [end, -h], [end, h], [-p, h]].map(([u, v]) => ({ x: shape.x + u * c - v * s, y: shape.y + u * s + v * c }));
    }
    case "rectangle": {
      const dir = (shape.rotation ?? 0) * RAD, w = shape.width, h = shape.height;
      const ox = w * (0.5 - (shape.anchorX ?? 0)), oy = h * (0.5 - (shape.anchorY ?? 0));
      const cx = shape.x + ox * Math.cos(dir) - oy * Math.sin(dir), cy = shape.y + ox * Math.sin(dir) + oy * Math.cos(dir);
      const a = dir - (1 - k) * Math.PI * 0.5, c = Math.cos(a), s = Math.sin(a);
      const hw = (w * k) / 2 + p, hh = (h * k) / 2 + p;
      return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => ({ x: cx + u * c - v * s, y: cy + u * s + v * c }));
    }
    case "emanation": {
      // Swells out of the token's own square.
      const b = shape.base, w = (b.width ?? 1) * grid, h = (b.height ?? 1) * grid, r = shape.radius * k + p;
      const l = b.x, t = b.y, e = b.x + w, d = b.y + h, q = Math.PI / 2;
      return [...arc(e, d, r, 0, q, 12), ...arc(l, d, r, q, 2 * q, 12), ...arc(l, t, r, 2 * q, 3 * q, 12), ...arc(e, t, r, 3 * q, 4 * q, 12)];
    }
    default: return null;
  }
}

/** Stretches of a closed outline, evenly spaced: n runners, each covering `sweep` of its share, shifted by `phase` laps. */
export function runners(outline, n, phase, sweep) {
  const loop = [...outline, outline[0]], at = [0];
  for (let i = 1; i < loop.length; i++) at.push(at[i - 1] + Math.hypot(loop[i].x - loop[i - 1].x, loop[i].y - loop[i - 1].y));
  const total = at.at(-1);
  if (!(total > 0)) return [];
  const pointAt = (s) => {
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const f = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
    return { x: loop[i - 1].x + (loop[i].x - loop[i - 1].x) * f, y: loop[i - 1].y + (loop[i].y - loop[i - 1].y) * f };
  };
  const out = [];
  for (let j = 0; j < n; j++) {
    const from = ((((j / n + phase) % 1) + 1) % 1) * total, len = (total / n) * Math.min(1, sweep);
    const line = [pointAt(from)];
    // Every corner between the two ends, round the loop if needed.
    for (let lap = 0; lap < 2; lap++) {
      for (let i = 1; i < loop.length; i++) {
        const s = at[i] + lap * total;
        if (s > from && s < from + len) line.push(loop[i]);
      }
    }
    line.push(pointAt((from + len) % total || total));
    out.push(line);
  }
  return out;
}
