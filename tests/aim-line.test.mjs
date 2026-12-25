import test from "node:test";
import assert from "node:assert/strict";

/** Just enough PIXI to run a line without a canvas. */
class Node {
  children = []; position = { set() {} }; scale = { set() {} }; anchor = { set() {} }; width = 10;
  addChild(c) { this.children.push(c); return c; }
  destroy() {}
}
class Graphics extends Node {}
for (const m of ["clear", "beginFill", "endFill", "drawPolygon", "lineStyle", "moveTo", "lineTo"]) Graphics.prototype[m] = function () { return this; };
class Geometry { addAttribute() { return this; } addIndex() { return this; } destroy() {} }
class Buffer { constructor(data) { this.data = data; } update() {} }
globalThis.PIXI = { Container: Node, Graphics, Geometry, Buffer, Mesh: Node, Shader: class {}, Program: { from: () => ({}) }, TextStyle: class {} };
globalThis.foundry = { canvas: { containers: { PreciseText: Node } } };
const { AimLine } = await import("../scripts/aim-line.mjs");

const play = (line, frames = 60) => { for (let i = 0; i < frames; i++) line.tick(16, 1); };
const make = () => new AimLine({ color: 0xff0000, preview: false, still: false, tags: new Node() });

test("a target on the very same spot (rider and mount) draws nothing and does not throw", () => {
  const line = make();
  line.place({ x: 100, y: 100, r: 50 }, { x: 100, y: 100, r: 50 }, 100, false);
  assert.equal(line.renderable, false);
  assert.doesNotThrow(() => play(line));
});

test("the line comes back when the two move apart", () => {
  const line = make();
  line.place({ x: 100, y: 100, r: 50 }, { x: 100, y: 100, r: 50 }, 100, false);
  line.place({ x: 100, y: 100, r: 50 }, { x: 500, y: 100, r: 50 }, 100, false);
  assert.equal(line.renderable, true);
  assert.doesNotThrow(() => play(line));
});
