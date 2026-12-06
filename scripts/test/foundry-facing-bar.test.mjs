// SPDX-License-Identifier: MIT
//
// The Foundry facing bar must land where the site's download burns it in, and
// must draw only on the published DOA hex art. Foundry itself is stubbed: this
// checks geometry and the draw/hide decisions, not rendering.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFoundryModule, FACING_BAR_PATH, MODULE_ID } from "../foundry-module.mjs";

// build-hex-token.py, hex_points(size=1254): the same pins as the site's
// scripts/test-hex-facing.mjs.
const EXPECTED_POINTS = [[314, 44], [939, 44], [1209, 627], [939, 1209], [314, 1209], [44, 627]];

// Minimal stand-ins for the globals the script touches.
const hooks = {};
const settings = new Map();
class Graphics {
  constructor() {
    this.position = { set: (x, y) => { this.x = x; this.y = y; } };
    this.scale = { set: (x, y) => { this.sx = x; this.sy = y; } };
    this.pivot = { set: (x, y) => { this.px = x; this.py = y; } };
    this.segments = [];
  }
  lineStyle(style) { this.style = style; return this; }
  moveTo(x, y) { this.segments.push(["M", x, y]); return this; }
  lineTo(x, y) { this.segments.push(["L", x, y]); return this; }
}
globalThis.PIXI = { Graphics, LINE_CAP: { ROUND: "round" } };
globalThis.Hooks = {
  once: (name, fn) => { hooks[name] = fn; },
  on: (name, fn) => { hooks[name] = fn; },
};
globalThis.game = {
  settings: {
    register: (scope, key, config) => settings.set(`${scope}.${key}`, config.default),
    get: (scope, key) => settings.get(`${scope}.${key}`),
  },
};
globalThis.foundry = { utils: { hasProperty: (object, path) => path.split(".").every(k => (object = object?.[k]) !== undefined) } };

const bar = await import("../foundry/facing-bar.js");
hooks.init();

function fakeToken({ style = bar.STYLE_ID, size = 1254, override, monsterId = "aboleth" } = {}) {
  const children = [];
  return {
    x: 100,
    y: 200,
    actor: { flags: { [MODULE_ID]: { monsterId, hexStyle: style } } },
    document: { flags: override === undefined ? {} : { [MODULE_ID]: { facingBar: override } } },
    mesh: {
      x: 250, y: 350, rotation: Math.PI / 3, alpha: 1, visible: true,
      scale: { x: -0.24, y: 0.24 },
      anchor: { x: 0.5, y: 0.5 },
      texture: { valid: true, width: size, height: size },
    },
    getChildByName: name => children.find(child => child.name === name),
    addChild: child => children.push(child),
    children,
  };
}

test("geometry matches build-hex-token.py", () => {
  assert.deepEqual(bar.hexPoints(bar.TOKEN_SIZE).map(([x, y]) => [x, y]), EXPECTED_POINTS);
  const back = bar.backBar(bar.TOKEN_SIZE);
  assert.equal(back.y1, 1209);
  assert.equal(back.y2, 1209);
  assert.equal(back.x1, 314 + 625 * 0.06);
  assert.equal(back.x2, 939 - 625 * 0.06);
  assert.equal(back.width, 25);
});

test("off by default: no bar until the world setting or a token asks", () => {
  assert.equal(game.settings.get(MODULE_ID, "facingBar"), false);
  const token = fakeToken();
  hooks.refreshToken(token);
  assert.equal(token.children.length, 0);
});

test("draws the bar on a DOA hex token, following the mesh", () => {
  settings.set(`${MODULE_ID}.facingBar`, true);
  const token = fakeToken();
  hooks.refreshToken(token);
  const [graphics] = token.children;
  assert.ok(graphics?.visible, "bar not drawn");
  assert.deepEqual(graphics.segments, [["M", 351.5 - 627, 582], ["L", 901.5 - 627, 582]]);
  assert.equal(graphics.style.color, bar.BAR_COLOR);
  assert.deepEqual([graphics.x, graphics.y], [150, 150]);
  assert.deepEqual([graphics.px, graphics.py], [0, 0], "default anchor needs no pivot");
  assert.equal(graphics.rotation, Math.PI / 3);
  assert.deepEqual([graphics.sx, graphics.sy], [-0.24, 0.24], "mirroring must carry to the bar");
});

test("actors imported before the hexStyle flag still get the bar", () => {
  const token = fakeToken({ style: null });
  hooks.refreshToken(token);
  assert.ok(token.children[0]?.visible);
});

test("world setting off hides it; a per-token flag overrides either way", () => {
  settings.set(`${MODULE_ID}.facingBar`, false);
  const plain = fakeToken();
  hooks.refreshToken(plain);
  assert.equal(plain.children.length, 0);
  const forced = fakeToken({ override: true });
  hooks.refreshToken(forced);
  assert.ok(forced.children[0]?.visible);
  settings.set(`${MODULE_ID}.facingBar`, true);
  const suppressed = fakeToken({ override: false });
  hooks.refreshToken(suppressed);
  assert.equal(suppressed.children.length, 0);
});

test("no bar on art it was not ported for", () => {
  for (const token of [
    fakeToken({ style: "some-future-style" }),
    fakeToken({ size: 512 }),
    fakeToken({ monsterId: null }),
  ]) {
    hooks.refreshToken(token);
    assert.equal(token.children.length, 0);
  }
});

test("module ships and loads the script, and actors record their hex style", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../converted/doa-monsters.json", import.meta.url), "utf8"));
  const built = buildFoundryModule(pkg);
  assert.deepEqual(built.manifest.esmodules, [FACING_BAR_PATH]);
  const styled = built.actors.filter(actor => actor.flags[MODULE_ID].hexStyle === bar.STYLE_ID);
  assert.equal(styled.length, built.actors.length, "every published hex token should be the ported style");
});
