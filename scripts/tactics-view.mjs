import { buildArc, sliceArc } from "./geometry.mjs";
import { INK, LineClock, landingMark } from "./style.mjs";

/**
 * Support for Rutz's Tactics View (rutz-diorama). It draws its own 3D picture over Foundry's canvas, so the arcs go on
 * a flat layer over that picture, from standee to standee. Only its public api (`view`) and renderer points are read;
 * if a later version drops them, `current()` gives null and the 2D lines carry on as usual.
 */
const css = (hex, a = 1) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;

export const TacticsView = {
  layer: null, ctx: null, root: null,

  /** The open view, or null. */
  current() {
    const api = game.modules.get("rutz-diorama")?.active ? game.modules.get("rutz-diorama").api : null;
    const view = api?.isOpen ? api.view : null;
    const R = view?.renderer;
    // While it steps aside (templates on the 2D map) its host is display:none and the 2D lines should show.
    return R?.standeeCenter && R.footprintPx && view.canvas?.clientWidth ? view : null;
  },

  open(view) {
    this.root = view.canvas.parentElement;
    this.layer = document.createElement("canvas");
    this.layer.className = "srp-aim-lines";
    // Over the picture, under the view's own panels (z-index 3 and up).
    this.layer.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none";
    view.canvas.after(this.layer);
    this.ctx = this.layer.getContext("2d");
  },

  close() {
    this.layer?.remove();
    this.layer = this.ctx = this.root = null;
  },

  /** Middle of a token's standee in CSS pixels, or null if the view is not showing it. */
  endOf(view, token) {
    const p = view.renderer.standeeCenter(token.id), w = view.renderer.footprintPx(token.id);
    if (!p || !Number.isFinite(p.x + p.y) || !(w > 0)) return null;
    const W = view.canvas.clientWidth, H = view.canvas.clientHeight;
    if (Math.abs(p.x - W / 2) > W * 3 || Math.abs(p.y - H / 2) > H * 3) return null;
    return { x: p.x, y: p.y, r: w / 2 };
  },

  /** Size of one square on screen near a token. */
  square: (end, token) => (end.r * 2) / Math.max(1, token.document.width),

  /** Scene points laid on the view's ground, in CSS pixels. Null if the view cannot say. */
  onGround(view, points) {
    const R = view.renderer, d = canvas.dimensions, size = d.size;
    if (!R.project || !R.groundAt) return null;
    // The view counts squares from the first whole Foundry square of the scene.
    const ox = Math.floor(d.sceneX / size + 1e-6) * size, oy = Math.floor(d.sceneY / size + 1e-6) * size;
    const far = Math.max(view.canvas.clientWidth, view.canvas.clientHeight) * 4;
    const out = [];
    for (const p of points) {
      const x = (p.x - ox) / size, z = (p.y - oy) / size;
      const q = R.project([x, R.groundAt(x, z, 1) + 0.06, z]);
      if (!q || !(Math.abs(q.x) < far && Math.abs(q.y) < far)) return null;
      out.push(q);
    }
    return out;
  },

  begin(view) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(view.canvas.clientWidth * dpr), h = Math.round(view.canvas.clientHeight * dpr);
    if (this.layer.width !== w || this.layer.height !== h) Object.assign(this.layer, { width: w, height: h });
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, w, h);
  }
};

/** One line on the flat layer; same look and same calls as AimLine. */
export class TacticsLine {
  constructor({ color, preview, still }) {
    this.color = color;
    this.clock = new LineClock(still);
    this.still = still;
    this.time = 0;
    this.preview = preview;
  }

  get leaving() { return this.clock.leaving; }
  get tip() { return this.clock.fly(this.preview); }
  leave() { this.clock.leave(); }
  destroy() {}

  setPreview(preview) {
    if (this.preview === preview) return;
    this.preview = preview;
    this.clock.restart();
  }

  setLabel(label) { this.label = label; }

  place(a, b, grid, mirrored) {
    this.arc = buildArc(a, b, grid, mirrored);
    this.grid = grid;
    this.end = b;
    return false;
  }

  tick(ms) {
    if (!this.clock.step(ms)) return false;
    this.time += ms / 1000;
    if (this.arc) this.#draw(TacticsView.ctx);
    return true;
  }

  #draw(c) {
    const { points, length } = this.arc;
    const w = Math.min(7, Math.max(2.5, this.grid * 0.055));
    const tip = length * this.clock.fly(this.preview), headLen = Math.min(w * 5, length * 0.45);
    const neck = Math.max(0, tip - headLen);
    const half = (s) => w * (0.45 + 0.55 * Math.min(1, s / (length * 0.6)));
    const start = points[0], stop = points.at(-1);
    const along = (from, to, stops) => {
      const g = c.createLinearGradient(from.x, from.y, to.x, to.y);
      for (const [o, col] of stops) g.addColorStop(o, col);
      return g;
    };
    const band = (pts) => {
      c.beginPath();
      pts.forEach((p, i) => c[i ? "lineTo" : "moveTo"](p.x + p.nx * half(p.s), p.y + p.ny * half(p.s)));
      for (const p of [...pts].reverse()) c.lineTo(p.x - p.nx * half(p.s), p.y - p.ny * half(p.s));
      c.closePath();
    };
    c.save();
    c.globalAlpha = this.clock.fade * (this.preview ? 0.6 : 1);
    c.lineJoin = "round";

    const body = sliceArc(points, 0, neck);
    if (body.length > 1) {
      const tail = (hex, a) => along(start, stop, [[0, css(hex, a * 0.15)], [0.3, css(hex, a)], [1, css(hex, a)]]);
      if (this.preview) {
        c.beginPath();
        body.forEach((p, i) => c[i ? "lineTo" : "moveTo"](p.x, p.y));
        c.setLineDash([w * 3, w * 2]);
        c.strokeStyle = tail(INK, 0.7); c.lineWidth = w * 2.2; c.stroke();
        c.strokeStyle = tail(this.color, 1); c.lineWidth = w * 1.4; c.stroke();
        c.setLineDash([]);
      } else {
        band(body);
        c.strokeStyle = tail(INK, 0.7); c.lineWidth = Math.max(2, w * 0.7); c.stroke();
        c.fillStyle = tail(this.color, 0.92); c.fill();
        if (!this.still) {
          // Light running to the target: sharp in front, soft behind.
          const gap = w * 34, glow = w * 14;
          for (let front = (this.time * w * 45) % gap; front - glow < neck; front += gap) {
            const run = sliceArc(points, front - glow, Math.min(front, neck));
            if (run.length < 2) continue;
            band(run);
            const a = 0.85 * Math.min(1, 0.2 + run.at(-1).s / (length * 0.3));
            c.fillStyle = along(run[0], run.at(-1), [[0, "rgba(255,255,255,0)"], [1, `rgba(255,255,255,${a})`]]);
            c.fill();
          }
        }
      }
    }
    const head = sliceArc(points, neck, tip);
    if (head.length > 1) {
      const n = head[0], p = head.at(-1);
      c.beginPath();
      c.moveTo(n.x + n.nx * w * 2.5, n.y + n.ny * w * 2.5);
      c.lineTo(p.x, p.y);
      c.lineTo(n.x - n.nx * w * 2.5, n.y - n.ny * w * 2.5);
      c.closePath();
      c.strokeStyle = css(INK, 0.7); c.lineWidth = Math.max(2, w * 0.7); c.stroke();
      c.fillStyle = css(this.color); c.fill();
    }

    const t = this.clock.landing(this.preview);
    if (t !== null) {
      const { grow, alpha } = landingMark(t);
      const r = this.end.r * grow, l = r * 0.4;
      c.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = this.end.x + sx * r, y = this.end.y + sy * r;
        c.moveTo(x - sx * l, y); c.lineTo(x, y); c.lineTo(x, y - sy * l);
      }
      c.strokeStyle = css(this.color, alpha); c.lineWidth = w * 1.2; c.stroke();
    }
    c.restore();
  }

  /** Drawn after every line, so no line ever covers a distance. */
  drawTag(c) {
    if (!this.label || !this.arc) return;
    const { points } = this.arc, top = points[points.length >> 1];
    c.globalAlpha = this.clock.fade * (this.preview ? 0.85 : this.clock.fly(false));
    c.font = "700 19px Signika, sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    const w = c.measureText(this.label).width / 2 + 9, h = 13, k = 4, { x, y } = top;
    const shape = (pts, fill) => {
      c.beginPath();
      pts.forEach(([px, py], i) => c[i ? "lineTo" : "moveTo"](x + px, y + py));
      c.closePath(); c.fillStyle = fill; c.fill();
    };
    shape([[-w + k, -h], [w + k, -h], [w - k, h], [-w - k, h]], css(INK, 0.9));
    shape([[-w - k, h], [w - k, h], [w - k - 1, h + 2.5], [-w - k - 1, h + 2.5]], css(this.color));
    c.fillStyle = "#fff";
    c.fillText(this.label, x, y + 1);
    c.globalAlpha = 1;
  }
}
