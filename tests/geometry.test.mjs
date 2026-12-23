import test from "node:test";
import assert from "node:assert/strict";
import { buildArc, formatDistance, sliceArc } from "../scripts/geometry.mjs";

const T = (x, y, r = 50) => ({ x, y, r });
const straight = (arc) => {
  const [a, b] = [arc.points[0], arc.points.at(-1)];
  return Math.max(...arc.points.map((p) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y)));
};

test("starts and ends near the token edges", () => {
  const { points } = buildArc(T(0, 0), T(800, 0), 100);
  assert.ok(Math.hypot(points[0].x, points[0].y) >= 30 && Math.hypot(points[0].x, points[0].y) < 60);
  const end = Math.hypot(points.at(-1).x - 800, points.at(-1).y);
  assert.ok(end >= 35 && end < 60);
});
test("lifts to the top of the screen both ways", () => {
  for (const x of [600, -600]) assert.ok(Math.min(...buildArc(T(0, 0), T(x, 0), 100).points.map((p) => p.y)) < -50);
});
test("a vertical shot is still curved", () => assert.ok(straight(buildArc(T(0, 0), T(0, 600), 100)) > 20));
test("two tokens aiming at each other get different arcs", () => {
  for (const [x, y] of [[600, 0], [0, 600], [400, 400], [-400, 400]]) {
    const a = buildArc(T(0, 0), T(x, y), 100).points[24], b = buildArc(T(x, y), T(0, 0), 100, true).points[24];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 30);
  }
});
test("adjacent and overlapping big tokens keep a usable line", () => {
  assert.ok(buildArc(T(0, 0), T(100, 0), 100).length > 30);
  assert.ok(buildArc(T(0, 0, 200), T(120, 0, 200), 100).length > 20);
});
test("same spot gives no line", () => assert.equal(buildArc(T(5, 5), T(5, 5), 100), null));
test("distance text", () => {
  assert.equal(formatDistance(30, "feet"), "30 ft");
  assert.equal(formatDistance(7.5, "m"), "7.5 m");
  assert.equal(formatDistance(NaN, "ft"), "");
});
test("a slice has exact ends and stays inside the arc", () => {
  const { points, length } = buildArc(T(0, 0), T(800, 0), 100);
  const cut = sliceArc(points, 100, 250);
  assert.ok(Math.abs(cut[0].s - 100) < 1e-6 && Math.abs(cut.at(-1).s - 250) < 1e-6);
  assert.equal(sliceArc(points, -50, 0).length, 0);
  assert.ok(Math.abs(sliceArc(points, -50, length + 50).at(-1).s - length) < 1e-6);
});
test("diagonals both ways are clearly curved", () => {
  for (const [x, y] of [[400, 400], [-400, 400], [400, -400], [-250, 500]]) assert.ok(straight(buildArc(T(0, 0), T(x, y), 100)) > 50);
});
