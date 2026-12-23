# Foundry VTT module

The published monster package builds into an installable Foundry VTT module —
one compendium of Actors for the GURPS Game Aid (system id `gurps`), one Actor
per approved monster, carrying its portrait, its flat-top hex token, its parsed
Typical Stats, and its licence and originator credit.

- Target-system decision and its constraints: [target-system-decision.md](target-system-decision.md)
- Manual QA checklist for a real Foundry install: [foundry-module-qa.md](foundry-module-qa.md)

## Building

```bash
npm run build:foundry
```

emits `dist/foundry/dungeons-on-automatic-monsters/` (module.json plus one
source JSON per Actor under `packs-source/`), compiles the LevelDB compendium
with the official `@foundryvtt/foundryvtt-cli` (fetched via `npx`; the
repository itself has no dependencies), and archives the module zip. The build
is a pure function of `converted/doa-monsters.json` plus the tracked constants
in `scripts/foundry-module.mjs`, and it **refuses** to build from any record
that is not `approved` with `publicStats: true`.

`npm run validate:foundry` re-runs the build in memory and checks every
invariant without touching disk or the CLI; it is part of `npm test`.

## Contracts worth knowing

- **Actor ids are stable.** Each Actor `_id` is derived from the monster id
  alone (`sha256("doa-foundry-actor:<id>")` mapped to 16 alphanumerics), so
  republishing updates a GM's installed Actors instead of duplicating them.
  The derivation is frozen by a golden-value unit test; changing it is a
  breaking change for every installed world.
- **Player-safe surfaces.** CER, threat tier, encounter derivations and review
  provenance live only under the Actor's `dungeons-on-automatic-monsters`
  flags, which no sheet renders. The validator fails if any of them leak into
  player-facing fields.
- **Licence and credit ride on every Actor** as a note on the sheet: the
  record's content licence and URL, every structured originator credit line,
  and the source copyright notice. Module metadata names the licences too, but
  the Actor-level note is the one a GM actually sees.
- **Art is remote.** `img` is the published portrait URL; the prototype token
  texture is the published hex-token URL, sized from the record's stated hex
  footprint (diameter of the hex circle with that area: 1 hex → 1, 7 → 3,
  14 → 4).
- **Hit locations carry the record's DR**, on a body plan derived from the limbs
  the record's own traits state — a naga slithers so it is vermiform, a dragon
  has four legs and wings so it is a winged quadruped. The Game Aid resolves
  damage by matching location names against a body plan it knows, so the tables
  are its own, transcribed into `schema/foundry-hit-locations.json`. The source
  states one DR per creature rather than a per-location breakdown, so every
  location gets it. Where the stated limbs cannot distinguish two plans — a
  scorpion and an eight-legged basilisk say the same thing — the record is named
  in [schema/foundry-body-plans.json](../../schema/foundry-body-plans.json), and
  the full assignment for every record is in
  [review/reports/foundry-body-plans.md](../../review/reports/foundry-body-plans.md).
- **Attacks that allow no attack roll are not weapons.** An acid aura or a
  petrifying gaze has no to-hit number, so it becomes a note with its resolution
  intact rather than a weapon row implying a roll that does not exist.

## Token orientation

DOA hex art faces the top of the image. Foundry treats a token at rotation 0 as
facing down, so its facing indicator (and GURPS facing) pointed at the
creature's back. Each prototype token sets `texture.scaleX` and
`texture.scaleY` to -1. Mirroring both axes turns the art 180 degrees, because
Foundry's texture data has no rotation field. Token Config shows both mirror
boxes ticked; that is intended.

The mirror alone is not enough. **GURPS Token Shape and Movement**
(`gurps-gridless`), with its hex-grid movement setting on, replaces any negative
texture scale with a positive one whenever a token is created, updated or drawn,
and actors imported before 0.7.2 never had the mirror. So
`scripts/facing-bar.js` makes the same turn on the drawn token when neither axis
is mirrored. It covers tokens already on a scene, changes no token data, and
needs no re-import. It applies only to the published hex-token URLs, so
replacement art is left alone. The world setting "Turn DOA hex art to face
Foundry's front" (on by default) switches it off.

A token mirrored on one axis only is left as it is.

## Token size

The art is a regular flat-top hexagon (style `doa-flat-top-hex-v3`) in a square
image, touching the left and right margins with clear space above and below.
Prototype tokens set `texture.fit` to `width`, so the art fills a flat-top cell
corner to corner. `gurps-gridless` sizes a `width`-fitted image the same way.

Style v2 drew the hex as tall as it was wide. v3 replaced it at the same URLs, so
tokens already imported pick up the new shape by themselves. In Foundry without
`gurps-gridless`, a one-hex token imported earlier still has the default
`contain` fit and draws 13% small; re-import the actor, or set the token's image
fit to width.

## Facing bar

The module ships one client script, `scripts/facing-bar.js` (source:
`scripts/foundry/facing-bar.js`). It draws the same red back-hexside bar the
site burns into its optional hex-token download, on top of the token art, so it
turns and mirrors with the token.

- **World setting** "Facing bar on DOA hex tokens" (off by default) turns it on
  for every DOA token. Most creatures show their facing in the art, so the
  usual route is the per-token button below.
- **Token HUD button** (grip-lines icon) overrides it for one token; the choice
  is stored as `flags.dungeons-on-automatic-monsters.facingBar` on the token.
- It draws only on tokens whose actor carries this module's `monsterId` and
  `hexStyle: "doa-flat-top-hex-v3"` flags (v2 and unflagged actors count too:
  their art URL now serves v3) and whose loaded texture is the
  published 1254 px square. Swapped art gets no bar rather than a misplaced one.
  A token whose image fails to load (for example, art blocked by CORS) gets none
  either.
- GURPS Token Shape and Movement shows facing on hover and selection; this bar
  is always on. A table that prefers one or the other can switch this off.

## Release

The publish workflow builds the module from the freshly promoted package,
uploads `module.json` and the versioned zip to
`https://assets.dungeonsonautomatic.com/monsters/enraged-eggplant/foundry/`,
attaches the zip to the GitHub release, and records the artifact (with its
sha256) in `packages/latest/manifest.json`. Foundry's **Install Module →
Manifest URL** uses the stable `module.json` URL above.
