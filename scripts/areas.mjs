import { areaOutline, runners, SPINS } from "./area-shapes.mjs";
import { INK } from "./style.mjs";
import { TacticsView } from "./tactics-view.mjs";

/**
 * Area skills spin and grow out to their real size: briefly when the skill is pressed (only the caster has that
 * preview), and in full when the area is put down (everyone). Only the picture is animated: the system's region is made as
 * always, and a growing mask uncovers its own highlight, so the last frame is exactly what Foundry draws.
 */
const PRESS_MS = 280, PLACE_MS = 560, FADE_MS = 200, WAIT_MS = 3000;

/**
 * An area from a skill or spell, in any system. Foundry v14 marks every template-made region with flags.core.MeasuredTemplate
 * (dnd5e and systems that still make MeasuredTemplates); pf2e marks its own with flags.pf2e.areaShape.
 */
const isArea = (doc) =>
  !!(doc?.flags?.core?.MeasuredTemplate || doc?.flags?.pf2e?.areaShape) && doc.shapes?.length === 1;

class GrowingArea {
  constructor(region, color, ms, parent) {
    this.region = region;
    this.color = color;
    this.ms = ms;
    this.age = 0;
    this.art = parent.addChild(new PIXI.Graphics());
    // The view draws region fills itself; there only the outline can grow.
    this.highlight = canvas.regions._highlights?.children.find((m) => m.region === region) ?? null;
    if (this.highlight && !this.highlight.mask) {
      this.mask = parent.addChild(new PIXI.Graphics());
      this.highlight.mask = this.mask;
      // Foundry's thin outline grows with it; the size label stays readable all along.
      this.outline = region._measurementLines ?? null;
      if (this.outline?.mask) this.outline = null;
      if (this.outline) this.outline.mask = this.mask;
    }
  }

  /** @returns {boolean} false when finished */
  tick(ms, zoom, view) {
    const { region } = this;
    if (region.destroyed || !region.document) return false;
    this.age += ms;
    if (this.age >= this.ms + FADE_MS) return false;
    const shape = region.document.shapes[0], grid = canvas.grid.size;
    const t = Math.min(1, this.age / this.ms), k = Math.max(0.02, 1 - (1 - t) ** 3);
    this.art.clear();
    const outline = region.visible ? areaOutline(shape, k, grid) : null;
    if (!outline) return region.visible !== true && this.age < this.ms;

    if (this.mask) {
      if (t < 1) this.mask.clear().beginFill(0xffffff).drawPolygon(areaOutline(shape, k, grid, grid * 0.75)).endFill();
      else this.#unmask();
    }
    const alpha = t < 1 ? 1 : 1 - (this.age - this.ms) / FADE_MS;
    const spins = SPINS.has(shape.type);
    const lines = spins ? runners(outline, 4, (k - 1) * 0.8, 0.55 + 0.45 * k ** 4) : [[...outline, outline[0]]];
    const heads = spins && k < 0.97 ? 1 - k ** 6 : 0;
    if (view) this.#drawInView(view, lines, heads, alpha, grid);
    else this.#draw(lines, heads, alpha, Math.max(grid * 0.05, 2.5 / zoom));
    return true;
  }

  #draw(lines, heads, alpha, w) {
    const g = this.art;
    for (const [color, a, width] of [[INK, 0.55, w * 2], [this.color, 1, w * 1.1]]) {
      g.lineStyle({ width, color, alpha: a * alpha, join: PIXI.LINE_JOIN.ROUND, cap: PIXI.LINE_CAP.ROUND });
      for (const line of lines) line.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    }
    if (!heads) return;
    g.lineStyle({ width: w * 0.5, color: INK, alpha: 0.55 * alpha });
    for (const line of lines) g.beginFill(this.color, alpha).drawPolygon(arrow(line, w * 4.5 * heads)).endFill();
  }

  /** Same outline laid on the ground of the Tactics View. */
  #drawInView(view, lines, heads, alpha, grid) {
    const c = TacticsView.ctx, flat = lines.map((l) => TacticsView.onGround(view, l)).filter((l) => l?.length > 1);
    if (!flat.length) return;
    const css = `#${this.color.toString(16).padStart(6, "0")}`, w = 2.6;
    c.save();
    c.globalAlpha = alpha;
    c.lineJoin = c.lineCap = "round";
    for (const [style, width] of [["rgba(16,19,28,.6)", w * 2], [css, w * 1.1]]) {
      c.strokeStyle = style; c.lineWidth = width;
      c.beginPath();
      for (const l of flat) l.forEach((p, i) => c[i ? "lineTo" : "moveTo"](p.x, p.y));
      c.stroke();
    }
    if (heads) {
      c.fillStyle = css;
      for (const l of lines) {
        const tri = arrow(l, grid * 0.2 * heads), [a, b, d] = [0, 2, 4].map((i) => ({ x: tri[i], y: tri[i + 1] }));
        const p = TacticsView.onGround(view, [a, b, d]);
        if (p?.length !== 3) continue;
        c.beginPath(); c.moveTo(p[0].x, p[0].y); c.lineTo(p[1].x, p[1].y); c.lineTo(p[2].x, p[2].y); c.closePath(); c.fill();
      }
    }
    c.restore();
  }

  #unmask() {
    if (!this.mask) return;
    for (const o of [this.highlight, this.outline]) if (o && !o.destroyed && o.mask === this.mask) o.mask = null;
    this.mask.destroy();
    this.mask = null;
  }

  destroy() {
    this.#unmask();
    if (!this.art.destroyed) this.art.destroy();
  }
}

/** Triangle at the leading end of a runner. */
function arrow(line, size) {
  const b = line.at(-1);
  let a = line.at(-2);
  for (let i = line.length - 2; i >= 0 && Math.hypot(b.x - a.x, b.y - a.y) < size * 0.5; i--) a = line[i];
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  return [b.x + ux * size, b.y + uy * size, b.x - uy * size * 0.62, b.y + ux * size * 0.62, b.x + uy * size * 0.62, b.y - ux * size * 0.62];
}

export const Areas = {
  /** Growing right now */
  live: new Set(),
  /** Put down, waiting for Foundry to draw them: region id -> {color, since} */
  fresh: new Map(),
  pressed: null,

  get busy() { return this.live.size > 0; },

  placed(doc, userId) {
    if (doc.parent !== canvas.scene || !isArea(doc)) return;
    const user = game.users.get(userId);
    this.fresh.set(doc.id, { color: Number(user?.color ?? doc.color) || 0, since: performance.now() });
  },

  /** Runs before each frame is painted, so an area never flashes at full size first. */
  tick(ms, zoom, view, parent, on) {
    const preview = canvas.regions?._placementContext?.preview ?? null;
    if (preview !== this.pressed) {
      const highlightReady = !preview || canvas.regions._highlights?.children.some((m) => m.region === preview);
      if (highlightReady) {
        this.pressed = preview;
        if (preview && on && isArea(preview.document)) this.live.add(new GrowingArea(preview, Number(game.user.color) || 0, PRESS_MS, parent));
      }
    }
    for (const [id, { color, since }] of this.fresh) {
      const region = canvas.regions.get(id);
      const drawn = region && canvas.regions._highlights?.children.some((m) => m.region === region);
      if (drawn && on) this.live.add(new GrowingArea(region, color, PLACE_MS, parent));
      if (drawn || performance.now() - since > WAIT_MS) this.fresh.delete(id);
    }
    for (const area of this.live) {
      if (on && area.tick(ms, zoom, view)) continue;
      area.destroy();
      this.live.delete(area);
    }
  },

  clear() {
    for (const area of this.live) area.destroy();
    this.live.clear();
    this.fresh.clear();
    this.pressed = null;
  }
};
