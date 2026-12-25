import { buildArc } from "./geometry.mjs";
import { INK, LineClock, landingMark } from "./style.mjs";

const VERT = `
attribute vec2 aPosition; attribute vec2 aNormal; attribute vec2 aAlong;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix; uniform float uHalf;
varying vec2 vP;
void main() {
  vP = vec2(aAlong.x, aAlong.y * uHalf);
  vec3 p = projectionMatrix * translationMatrix * vec3(aPosition + aNormal * aAlong.y * uHalf, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`;

// A see-through band with bright rails, thin at the tail, ending in an arrowhead. All distances are scene pixels.
const FRAG = `
precision highp float;
varying vec2 vP;
uniform vec3 uColor; uniform vec3 uInk;
uniform float uTip, uLen, uW, uPx, uTime, uAlpha, uPreview, uMotion;
void main() {
  float s = vP.x, y = abs(vP.y), d = uTip - s;
  if (d < 0.0) discard;
  float headLen = min(uW * 5.0, uLen * 0.45);
  float head = step(d, headLen);
  float shaft = uW * mix(0.45, 1.0, smoothstep(0.0, uLen * 0.6, s));
  float hw = mix(shaft, uW * 2.5 * d / headLen, head);
  float ink = max(uW * 0.35, uPx);
  float inside = 1.0 - smoothstep(hw - uPx, hw + uPx, y);
  float outer = 1.0 - smoothstep(hw + ink - uPx, hw + ink + uPx, y);
  float rail = smoothstep(hw * 0.5, hw * 0.75, y);
  float fill = mix(mix(0.78, 1.0, rail), 1.0, head);
  // Light running to the target: sharp in front, long soft tail.
  float run = fract((s - uTime * uW * 45.0) / (uW * 34.0));
  float light = uMotion * (1.0 - uPreview) * pow(run, 4.0);
  vec3 col = mix(uColor * mix(0.8, 1.0, max(rail, head)), vec3(1.0), light * 0.9);
  fill = max(fill, light);
  float dash = mix(1.0, step(fract(s / (uW * 5.0)), 0.6), uPreview * (1.0 - head));
  float tail = mix(0.15, 1.0, smoothstep(0.0, uLen * 0.3, s));
  float a = max(inside * fill, outer * (1.0 - inside) * 0.7) * dash * tail * uAlpha;
  gl_FragColor = vec4(mix(uInk, col, inside) * a, a);
}`;

const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
let program;

/** One line from a token to a target: the arc, the distance tag and the corner marks when the arrow lands. */
export class AimLine extends PIXI.Container {
  constructor({ color, preview, still, tags }) {
    super();
    this.eventMode = "none";
    this.clock = new LineClock(still);
    this.key = "";
    this.color = color;

    program ??= PIXI.Program.from(VERT, FRAG);
    this.uniforms = {
      uColor: rgb(this.color), uInk: rgb(INK), uHalf: 1, uTip: 0, uLen: 1, uW: 4, uPx: 1, uTime: 0, uAlpha: 1,
      uPreview: 0, uMotion: still ? 0 : 1
    };
    const n = 49;
    const index = [];
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.buffers = {
      pos: new PIXI.Buffer(new Float32Array(n * 4), false),
      nor: new PIXI.Buffer(new Float32Array(n * 4), false),
      along: new PIXI.Buffer(new Float32Array(n * 4), false)
    };
    const geometry = new PIXI.Geometry()
      .addAttribute("aPosition", this.buffers.pos, 2)
      .addAttribute("aNormal", this.buffers.nor, 2)
      .addAttribute("aAlong", this.buffers.along, 2)
      .addIndex(index);
    this.mesh = this.addChild(new PIXI.Mesh(geometry, new PIXI.Shader(program, this.uniforms)));
    this.marks = this.addChild(new PIXI.Graphics());

    // Tags live on their own layer so no line ever covers a distance.
    this.tag = tags.addChild(new PIXI.Container());
    this.plate = this.tag.addChild(new PIXI.Graphics());
    const style = new PIXI.TextStyle({ fontFamily: "Signika, sans-serif", fontSize: 24, fontWeight: "700", fill: 0xffffff });
    this.text = this.tag.addChild(new foundry.canvas.containers.PreciseText("", style));
    this.text.anchor.set(0.5);
    this.setPreview(preview);
  }

  setPreview(preview) {
    if (this.preview === preview) return;
    this.preview = preview;
    this.uniforms.uPreview = preview ? 1 : 0;
    this.clock.restart();
  }

  /** Rebuild the arc if either end has moved. Returns whether it did. */
  place(a, b, grid, mirrored) {
    const key = [a.x, a.y, a.r, b.x, b.y, b.r, mirrored].join();
    if (key === this.key) return false;
    this.key = key;
    // Set even without an arc (two tokens on the very same spot): tick() needs both.
    this.grid = grid;
    this.end = b;
    const arc = buildArc(a, b, grid, mirrored);
    this.renderable = this.tag.renderable = !!arc;
    if (!arc) return true;
    const { pos, nor, along } = this.buffers;
    arc.points.forEach((p, i) => {
      const o = i * 4;
      pos.data.set([p.x, p.y, p.x, p.y], o);
      nor.data.set([p.nx, p.ny, p.nx, p.ny], o);
      along.data.set([p.s, -1, p.s, 1], o);
    });
    pos.update(); nor.update(); along.update();
    this.uniforms.uLen = arc.length;
    const top = arc.points[Math.round(arc.points.length * 0.5)];
    this.tag.position.set(top.x, top.y);
    return true;
  }

  setLabel(label) {
    if (this.label === label) return;
    this.label = label;
    this.text.text = label;
    const w = this.text.width / 2 + 11, h = 16, k = 5;
    this.plate.clear()
      .beginFill(INK, 0.9).drawPolygon([-w + k, -h, w + k, -h, w - k, h, -w - k, h]).endFill()
      .beginFill(this.color).drawPolygon([-w - k, h, w - k, h, w - k - 1, h + 3, -w - k - 1, h + 3]).endFill();
    this.tag.visible = !!label;
  }

  get leaving() { return this.clock.leaving; }
  leave() { this.clock.leave(); }

  /** @returns {boolean} false once the line has faded out and can be destroyed */
  tick(ms, zoom) {
    if (!this.clock.step(ms)) return false;
    const u = this.uniforms;
    const px = 1 / zoom;
    u.uPx = px * 0.75;
    u.uW = Math.max(this.grid * 0.055, 2.5 * px);
    u.uHalf = u.uW * 3.2 + px * 2;
    u.uTime = (u.uTime + ms / 1000) % 34000;
    const fly = this.clock.fly(this.preview), out = this.clock.fade;
    u.uTip = u.uLen * fly;
    u.uAlpha = out * (this.preview ? 0.6 : 1);
    this.tag.alpha = out * (this.preview ? 0.85 : fly);
    this.tag.scale.set(Math.min(1.6, Math.max(0.6, px * 0.8)) * (this.grid / 100 > 1 ? Math.min(1.5, this.grid / 100) : 1));
    this.#drawMarks(u.uW);
    return true;
  }

  /** Four corners close in on the target as the arrow lands, then go. Foundry's own target marks stay. */
  #drawMarks(w) {
    const t = this.clock.landing(this.preview), show = t !== null;
    if (!show && !this.marks.visible) return;
    this.marks.clear();
    this.marks.visible = show;
    if (!show) return;
    const { grow, alpha } = landingMark(t);
    const r = this.end.r * grow, l = r * 0.4;
    this.marks.lineStyle({ width: w * 1.2, color: this.color, alpha });
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = this.end.x + sx * r, y = this.end.y + sy * r;
      this.marks.moveTo(x - sx * l, y).lineTo(x, y).lineTo(x, y - sy * l);
    }
  }

  destroy() {
    const { geometry, shader } = this.mesh;
    this.tag.destroy({ children: true });
    super.destroy({ children: true });
    geometry.destroy();
    shader.destroy();
  }
}
