// SPDX-License-Identifier: MIT
//
// The Foundry compendium hotlinks every portrait and token from the R2 bucket,
// and Foundry draws tokens with WebGL. A browser will not put a cross-origin
// image on a canvas unless the response carries Access-Control-Allow-Origin,
// so a policy that lists only the site's own origins leaves every token in
// every Foundry world as the default mystery-man. Worlds live on origins we
// cannot enumerate, so the policy must allow any origin for reads.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const policy = JSON.parse(readFileSync(new URL("../r2-cors.json", import.meta.url), "utf8"));

test("R2 CORS lets any origin read art (Foundry worlds run anywhere)", () => {
  const readers = policy.rules.filter(
    (rule) => rule.allowed.origins.includes("*") && rule.allowed.methods.includes("GET"),
  );
  assert.ok(readers.length > 0, "no rule allows GET from any origin");
});

test("R2 CORS stays read-only", () => {
  for (const rule of policy.rules) {
    for (const method of rule.allowed.methods) {
      assert.ok(["GET", "HEAD"].includes(method), `rule ${rule.id} allows ${method}`);
    }
  }
});
