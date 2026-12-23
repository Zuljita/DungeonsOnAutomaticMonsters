// SPDX-License-Identifier: MIT
//
// The Foundry facing bar must land where the site's download burns it in, and
// must draw only on the published DOA hex art, which must face Foundry's front
// whatever another module did to the token's texture scale. Foundry itself is
// stubbed: this checks geometry and decisions, not rendering.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFoundryModule, FACING_BAR_PATH, MODULE_ID } from "../foundry-module.mjs";

// build-hex-token.py, hex_points(size=1254): the same pins as the site's
// scripts/test-hex-facing.mjs.
const EXPECTED_POINTS = [[335, 122], [918, 122], [1209, 627], [918, 1131], [335, 1131], [44, 627]];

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

const HEX_ART = "https://assets.dungeonsonautomatic.com/monsters/enraged-eggplant/hex-tokens/enraged_eggplant_aboleth.png";

const point = (x, y) => ({ x, y, set(nx, ny) { this.x = nx; this.y = ny; } });

// The mesh starts as Foundry leaves it: scale and anchor straight from the document.
function fakeToken({
  style = bar.STYLE_ID, size = 1254, override, monsterId = "aboleth",
  src = HEX_ART, scaleX = -1, scaleY = 1, anchorX = 0.5, anchorY = 0.5,
} = {}) {
  const children = [];
  return {
    x: 100,
    y: 200,
    actor: { flags: { [MODULE_ID]: { monsterId, hexStyle: style } } },
    document: {
      flags: override === undefined ? {} : { [MODULE_ID]: { facingBar: override } },
      texture: { src, scaleX, scaleY, anchorX, anchorY },
    },
    mesh: {
      x: 250, y: 350, rotation: Math.PI / 3, alpha: 1, visible: true,
      scale: point(0.24 * scaleX, 0.24 * scaleY),
      anchor: point(anchorX, anchorY),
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
  assert.equal(back.y1, 1131);
  assert.equal(back.y2, 1131);
  assert.equal(back.x1, 335 + 583 * 0.06);
  assert.equal(back.x2, 918 - 583 * 0.06);
  assert.equal(back.width, 25);
});

test("the hexagon is regular", () => {
  const points = bar.hexPoints(bar.TOKEN_SIZE);
  const sides = points.map(([x, y], i) => Math.hypot(points[(i + 1) % 6][0] - x, points[(i + 1) % 6][1] - y));
  // Whole-pixel corners leave about a pixel of rounding.
  assert.ok(Math.max(...sides) - Math.min(...sides) < 1.5, `sides differ: ${sides}`);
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
  assert.deepEqual(graphics.segments, [["M", 335 + 583 * 0.06 - 627, 504], ["L", 918 - 583 * 0.06 - 627, 504]]);
  assert.equal(graphics.style.color, bar.BAR_COLOR);
  assert.deepEqual([graphics.x, graphics.y], [150, 150]);
  assert.deepEqual([graphics.px, graphics.py], [0, 0], "default anchor needs no pivot");
  assert.equal(graphics.rotation, Math.PI / 3);
  assert.deepEqual([graphics.sx, graphics.sy], [-0.24, 0.24], "mirroring must carry to the bar");
});

test("actors imported under the previous style get the bar: their URL now serves this art", () => {
  const token = fakeToken({ style: "doa-flat-top-hex-v2" });
  hooks.refreshToken(token);
  assert.equal(token.children.length, 1);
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

// What gurps-gridless leaves on a 1-hex token, and (in round numbers) a long one: positive
// scale on both axes, anchored on the head hex near the bottom of the image.
const GRIDLESS = { scaleX: 2 / Math.sqrt(3), scaleY: 2 / Math.sqrt(3) };
const GRIDLESS_LONG = { scaleX: 3, scaleY: 3, anchorY: 0.75 };
const meshState = ({ mesh }) => [mesh.scale.x, mesh.scale.y, mesh.anchor.x, mesh.anchor.y];

test("art whose mirror was discarded is turned on the drawn token", () => {
  const token = fakeToken(GRIDLESS);
  const before = meshState(token);
  hooks.refreshToken(token);
  assert.deepEqual(meshState(token), [-before[0], -before[1], 0.5, 0.5]);
  assert.deepEqual([token.document.texture.scaleX, token.document.texture.scaleY], [GRIDLESS.scaleX, GRIDLESS.scaleY]);
});

test("a head-hex anchor moves to the opposite point, and repeat refreshes are stable", () => {
  const token = fakeToken(GRIDLESS_LONG);
  hooks.refreshToken(token);
  const turned = meshState(token);
  assert.deepEqual(turned, [-0.72, -0.72, 0.5, 0.25]);
  hooks.refreshToken(token);
  assert.deepEqual(meshState(token), turned);
  // refreshSize resets the scale but not the anchor.
  token.mesh.scale.set(0.72, 0.72);
  hooks.refreshToken(token);
  assert.deepEqual(meshState(token), turned);
});

test("the bar follows turned art", () => {
  const token = fakeToken({ ...GRIDLESS_LONG, override: true });
  hooks.refreshToken(token);
  const [graphics] = token.children;
  assert.deepEqual([graphics.sx, graphics.sy], [-0.72, -0.72]);
  assert.deepEqual([graphics.px, graphics.py], [0, -0.25 * bar.TOKEN_SIZE]);
});

test("mirrored tokens, replacement art and the off switch are left alone", () => {
  const untouched = options => {
    const token = fakeToken(options);
    const before = meshState(token);
    hooks.refreshToken(token);
    assert.deepEqual(meshState(token), before, JSON.stringify(options));
  };
  untouched({ scaleX: -1, scaleY: -1 });
  untouched({ scaleX: -1, scaleY: 1 });
  untouched({ ...GRIDLESS, src: "worlds/mine/aboleth.png" });
  untouched({ ...GRIDLESS, monsterId: null });
  settings.set(`${MODULE_ID}.turnArt`, false);
  untouched(GRIDLESS);
  settings.set(`${MODULE_ID}.turnArt`, true);
});

test("every published hex token URL is one the script will turn", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../converted/doa-monsters.json", import.meta.url), "utf8"));
  for (const actor of buildFoundryModule(pkg).actors) {
    const token = fakeToken({ ...GRIDLESS, src: actor.prototypeToken.texture.src });
    hooks.refreshToken(token);
    assert.ok(token.mesh.scale.y < 0, actor.prototypeToken.texture.src);
  }
});

test("module ships and loads the script, and actors record their hex style", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../converted/doa-monsters.json", import.meta.url), "utf8"));
  const built = buildFoundryModule(pkg);
  assert.deepEqual(built.manifest.esmodules, [FACING_BAR_PATH]);
  const styled = built.actors.filter(actor => actor.flags[MODULE_ID].hexStyle === bar.STYLE_ID);
  assert.equal(styled.length, built.actors.length, "every published hex token should be the ported style");
});
