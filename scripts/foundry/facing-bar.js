// SPDX-License-Identifier: MIT
//
// Facing for DOA hex tokens in Foundry VTT: turns the art to face Foundry's
// front, and draws an optional red facing bar on the back hexside.
//
// Turning the art. DOA art faces the top of the image; Foundry's rotation 0
// faces down. The compendium mirrors both texture axes to turn the art 180
// degrees, but that does not survive every table: GURPS Token Shape and
// Movement (gurps-gridless) replaces any negative texture scale with a positive
// one whenever a token is created, updated or drawn, and actors imported before
// 0.7.2 never had the mirror. So the turn is also made here, on the drawn mesh,
// for any token whose texture is not mirrored. Token data is never changed.
//
// The bar.
//
// Shipped inside the compendium module (module.json "esmodules"). The published
// hex tokens carry no facing mark, so the bar is drawn here instead: on the
// token's back hexside, turning and mirroring with the token art. It is off
// unless asked for: a Token HUD button turns it on for a single token, and a
// world setting turns it on for every DOA token.
//
// The geometry mirrors build-hex-token.py (style doa-flat-top-hex-v3) and the
// site's assets/js/hex-facing.js, so the bar lands exactly where the site's
// download burns it in. The audit in art/enraged-eggplant/facing-audit.json
// establishes that every creature with a discernible front faces the top of
// its token, so the back is always the bottom hexside.
//
// Only tokens whose actor came from this module, whose recorded hex style is
// one ported here, and whose loaded texture is the published 1254 px
// square get a bar. A token with different art gets no bar rather than a
// misplaced one.

export const MODULE_ID = "dungeons-on-automatic-monsters";
export const STYLE_ID = "doa-flat-top-hex-v3";
// v3 art was published at the v2 URLs, so an actor imported as v2 loads v3 art.
const PORTED_STYLES = new Set(["doa-flat-top-hex-v2", STYLE_ID]);
export const TOKEN_SIZE = 1254;
export const BAR_COLOR = 0xd30000;
// Published hex tokens only: a GM's replacement art faces whichever way it faces.
const PUBLISHED_HEX_ART = /^https:\/\/assets\.dungeonsonautomatic\.com\/monsters\/[^/]+\/hex-tokens\//;
const SETTING = "facingBar";
const TURN_SETTING = "turnArt";
const FLAG = "facingBar";
const CHILD_NAME = "doaFacingBar";

// Ported from hex_points() in build-hex-token.py. Python's round() breaks ties
// to even and JavaScript's rounds half up; at TOKEN_SIZE no tie is hit.
export function hexPoints(size) {
  const margin = Math.max(20, Math.round(size * 0.035));
  const right = size - margin - 1;
  const width = right - margin;
  const top = Math.round((size - 1) / 2 - width * Math.sqrt(3) / 4);
  const bottom = size - top - 1;
  const quarter = Math.round(margin + width / 4);
  const threeQuarters = size - quarter - 1;
  const middle = Math.floor(size / 2);
  return [
    [quarter, top],
    [threeQuarters, top],
    [right, middle],
    [threeQuarters, bottom],
    [quarter, bottom],
    [margin, middle],
  ];
}

// The back hexside runs bottom-left to bottom-right, pulled in from the corners
// so it reads as a mark on one side rather than a recoloured border.
export function backBar(size) {
  const points = hexPoints(size);
  const start = points[4];
  const end = points[3];
  const inset = 0.06;
  return {
    x1: start[0] + (end[0] - start[0]) * inset,
    y1: start[1] + (end[1] - start[1]) * inset,
    x2: end[0] - (end[0] - start[0]) * inset,
    y2: end[1] - (end[1] - start[1]) * inset,
    width: Math.round(size * 0.02),
  };
}

function isDoaHexToken(token) {
  const flags = token.actor?.flags?.[MODULE_ID];
  // Actors imported before the hexStyle flag existed carry none; every hex
  // token published up to then was doa-flat-top-hex-v2, so absence means that.
  if (!flags?.monsterId || !PORTED_STYLES.has(flags.hexStyle ?? STYLE_ID)) return false;
  const texture = token.mesh?.texture;
  return Boolean(texture?.valid && texture.width === TOKEN_SIZE && texture.height === TOKEN_SIZE);
}

// Runs after every Foundry refresh, which may have reset the mesh scale, the
// anchor, both or neither, so everything is derived from the document and a
// repeat call changes nothing. The anchor is a point on the image: turning the
// image about it needs the opposite point, or a multi-hex creature whose anchor
// sits on its head hex would swing round to lie in front of that hex.
function turnArt(token) {
  const { mesh, document } = token;
  const { src, scaleX, scaleY, anchorX, anchorY } = document.texture;
  // Mirrored on both axes is already turned; on one axis, someone chose that.
  if (!(scaleX > 0 && scaleY > 0)) return;
  if (!isDoaHexToken(token) || !PUBLISHED_HEX_ART.test(src ?? "")) return;
  if (!game.settings.get(MODULE_ID, TURN_SETTING)) return;
  mesh.scale.set(-Math.abs(mesh.scale.x), -Math.abs(mesh.scale.y));
  mesh.anchor.set(1 - anchorX, 1 - anchorY);
}

function wantsBar(token) {
  const override = token.document.flags?.[MODULE_ID]?.[FLAG];
  if (typeof override === "boolean") return override;
  return game.settings.get(MODULE_ID, SETTING);
}

function buildBar() {
  const bar = backBar(TOKEN_SIZE);
  const half = TOKEN_SIZE / 2;
  const graphics = new PIXI.Graphics();
  graphics.name = CHILD_NAME;
  graphics.eventMode = "none";
  graphics.lineStyle({ width: bar.width, color: BAR_COLOR, cap: PIXI.LINE_CAP.ROUND });
  // Drawn about the image centre, which is where the token mesh is anchored.
  graphics.moveTo(bar.x1 - half, bar.y1 - half);
  graphics.lineTo(bar.x2 - half, bar.y2 - half);
  return graphics;
}

// The bar follows the token mesh rather than the document, so it tracks the
// art through rotation animations, mirroring, texture scale and fit mode.
function updateBar(token) {
  if (!token || token.destroyed) return;
  let graphics = token.getChildByName?.(CHILD_NAME);
  const show = isDoaHexToken(token) && wantsBar(token);
  if (!show) {
    if (graphics) graphics.visible = false;
    return;
  }
  if (!graphics) {
    graphics = buildBar();
    // On top of the token's own children: added at index 0 it was drawn but
    // covered (verified live on Foundry 14.364).
    token.addChild(graphics);
  }
  const mesh = token.mesh;
  graphics.visible = mesh.visible !== false;
  // Same placement Foundry uses for its own turn marker: mesh centre minus the
  // token's top-left. The pivot carries a non-default texture anchor.
  graphics.position.set(mesh.x - token.x, mesh.y - token.y);
  graphics.pivot.set((mesh.anchor.x - 0.5) * TOKEN_SIZE, (mesh.anchor.y - 0.5) * TOKEN_SIZE);
  graphics.rotation = mesh.rotation;
  graphics.scale.set(mesh.scale.x, mesh.scale.y);
  graphics.alpha = mesh.alpha;
}

function refreshToken(token) {
  if (!token || token.destroyed || !token.mesh) return;
  turnArt(token);
  updateBar(token);
}

function refreshAll() {
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) updateBar(token);
}

// Has Foundry set every mesh from its document again, then our hook runs.
function redrawAll() {
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) token.renderFlags.set({ refreshMesh: true });
}

function addHudButton(hud, html) {
  const token = hud.object;
  if (!token || !isDoaHexToken(token) || !token.document.canUserModify(game.user, "update")) return;
  const root = html instanceof HTMLElement ? html : html[0];
  const column = root?.querySelector(".col.right");
  if (!column) return;
  const active = wantsBar(token);
  const button = document.createElement("button");
  button.type = "button";
  button.className = `control-icon${active ? " active" : ""}`;
  button.dataset.tooltip = active ? "Hide facing bar" : "Show facing bar";
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = '<i class="fa-solid fa-grip-lines"></i>';
  button.addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    await token.document.setFlag(MODULE_ID, FLAG, !wantsBar(token));
    hud.render();
  });
  column.append(button);
}

if (typeof globalThis.Hooks !== "undefined") {
  Hooks.once("init", () => {
    game.settings.register(MODULE_ID, TURN_SETTING, {
      name: "Turn DOA hex art to face Foundry's front",
      hint: "Dungeons on Automatic hex art faces the top of the image, but Foundry and GURPS facing "
        + "modules treat an unrotated token as facing down. Turn this off if your creatures face backwards.",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: redrawAll,
    });
    game.settings.register(MODULE_ID, SETTING, {
      name: "Facing bar on DOA hex tokens",
      hint: "Draw a red bar on the back hexside of Dungeons on Automatic hex tokens. "
        + "Each token can override this from its Token HUD.",
      scope: "world",
      config: true,
      type: Boolean,
      // Off by default: most creatures read their facing from the art, and the
      // bar is for the ones that don't (oozes, spheres). Per-token HUD button
      // turns it on where it helps.
      default: false,
      onChange: refreshAll,
    });
  });
  Hooks.on("refreshToken", refreshToken);
  Hooks.on("updateToken", (document, changes) => {
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) updateBar(document.object);
  });
  Hooks.on("renderTokenHUD", addHudButton);
}
