import test from "node:test";
import assert from "node:assert/strict";
import { areaOutline, runners } from "../scripts/area-shapes.mjs";

const box = (o) => ({ l: Math.min(...o.map((p) => p.x)), r: Math.max(...o.map((p) => p.x)), t: Math.min(...o.map((p) => p.y)), b: Math.max(...o.map((p) => p.y)) });
const near = (a, b, e = 1) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const SHAPES = {
  circle: { type: "circle", x: 500, y: 500, radius: 400 },
  cone: { type: "cone", x: 500, y: 500, radius: 300, angle: 90, rotation: 0 },
  line: { type: "line", x: 500, y: 500, length: 600, width: 100, rotation: 0 },
  rectangle: { type: "rectangle", x: 500, y: 500, width: 200, height: 200, rotation: 0 },
  emanation: { type: "emanation", radius: 200, base: { x: 500, y: 500, width: 1, height: 1 } }
};
const FULL = { circle: [100, 900, 100, 900], cone: [500, 800, 288, 712], line: [500, 1100, 450, 550], rectangle: [500, 700, 500, 700], emanation: [300, 800, 300, 800] };

for (const [name, shape] of Object.entries(SHAPES)) {
  test(`${name} ends at exactly its real size`, () => {
    const { l, r, t, b } = box(areaOutline(shape, 1, 100));
    [l, r, t, b].forEach((v, i) => near(v, FULL[name][i]));
  });
  test(`${name} starts small`, () => {
    const s = box(areaOutline(shape, 0.02, 100)), f = box(areaOutline(shape, 1, 100));
    assert.ok((s.r - s.l) * (s.b - s.t) < 0.2 * (f.r - f.l) * (f.b - f.t));
  });
}
test("an anchored, turned square stays on its spot", () => {
  const { l, r, t, b } = box(areaOutline({ ...SHAPES.rectangle, anchorX: 0.5, anchorY: 0.5, rotation: 90 }, 1, 100));
  [[l, 400], [r, 600], [t, 400], [b, 600]].forEach(([a, e]) => near(a, e));
});
test("unknown shapes are left alone", () => assert.equal(areaOutline({ type: "polygon" }, 1, 100), null));
test("runners cover their share and wrap round", () => {
  const len = (l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - l[i].x, p.y - l[i].y), 0);
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  for (const phase of [0, 0.1, -0.35, 0.9]) {
    const r = runners(square, 4, phase, 0.5);
    assert.equal(r.length, 4);
    r.forEach((l) => near(len(l), 50, 0.01));
  }
});
