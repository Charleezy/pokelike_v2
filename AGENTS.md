# AGENTS.md

Vanilla JS/CSS/HTML Pokémon roguelike. **No build, no package manager, no tests, no linter.** Edit a file, reload the browser.

## Run

Must be served over HTTP (`file://` fails — `data/pokedex.json` fetch):

```bash
python3 -m http.server 8000
# http://127.0.0.1:8000/
```

`index.html` cache-busts CSS/JS with `?v=Date.now()`, so a plain reload picks up edits.

Push to `main` → GitHub Pages via `.github/workflows/static.yml` (uploads the repo as-is).

## Architecture

Classic scripts, one global scope, **load order is load-bearing** (`index.html`):

`data` → `map` → `battle` → `endless` → `ui` → `game` → `rules` → `cloud-save` → `playgate`

- `js/data.js` — TYPE_CHART, MOVE_POOL, gym/E4/items, `GEN_RUN_CONFIG`. Boots `data/pokedex.json` (#1–649) + `data/pokedex-mods.json` era overrides (`applyEraStats()` / `getStatsEra()`). Types stay modern 18-type. Campaign gens 1–5; Tower stages 1–5 use that stage’s era stats; Tot (`runGen === 'all'`) uses modern stats. Numeric IDs use the bundle; **form slugs still fetch PokeAPI**.
- `js/map.js` — branching node map. `NODE_TYPES` + per-layer `NODE_WEIGHTS`. Gens 2–5 use `GEN2_NODE_WEIGHTS` and rival nodes on maps 1/3/5/7.
- `js/battle.js` — the only engine. Round-stepper `runBattleRound` / `executeTurn` via injected `io`. `runBattle` = Tower auto driver; `runInteractiveBattle` (game.js) = campaign. Auto-path rng/event order is load-bearing for Tower replays — don’t reshuffle without a seeded `detailedLog` diff. Struggle is Tower-only (`io.allowStruggle`); campaign mutual-immunity is the deadlock path in `runBattleScreen`.
- `js/endless.js` — Battle Tower. Own traits/tiers and `seededRng`. State is `poke_endless_state`, separate from the campaign run.
- `js/ui.js` — DOM. `showScreen(id)` toggles `<div class="screen">`s in `index.html` (no router). Canvas attack anims on `#battle-anim-canvas`.
- `js/game.js` — mutable `state`, main loop, `onNodeClick` → `doBattleNode` / `doCatchNode` / `doBossNode` / …. Persistence, achievements.
- `js/rules.js` — rules modal **and** `window.POKELIKE_RULES` (mirrored into `#pokelike-llm-spec`). Update when gameplay rules change.
- `js/cloud-save.js` — optional `save.pokelike.xyz`. Game must work when unreachable. Every fetch needs a timeout (`SAVE_FETCH_TIMEOUT_MS`); `initGame()` **awaits** `initCloudSave()`, so a hung fetch freezes the title screen.
- `js/playgate.js` — **spike / throwaway.** Play budget then a lockout: by default 5 min of play, then 90 s behind a blocking countdown overlay, then the budget refills. At 0:00 the lock is only *due* — it starts when the next trainer/rival/gym battle ends (same wrapped handlers as arming), so it never lands mid-battle or mid-pick. (It started as an equal 5/5; the lockout was cut to 90 s because five minutes was long enough to make you close the tab rather than wait. `?lock=5` restores the equal version.) Deliberately knows nothing about `state` or any other file — own `poke_playgate` (timer) and `poke_playgate_prefs` (durations) keys, own injected CSS, no edits to the run save shape. Durations are set in Settings → Play Timer: `openSettingsModal()` (ui.js) calls the optional `PLAYGATE?.mountSettings`. Delete the file and its entry in the `index.html` loader to remove it. The clock is **armed by the first trainer/rival/gym battle of the page load** — playgate wraps the `doTrainerNode` / `doSilverNode` / `doBossNode` globals from its own file (classic scripts, so these are writable `window` properties and `onNodeClick`'s bare-identifier calls resolve through them), which is why arming needs no edit to `game.js`. Arming is not persisted, so each page load gets the run-up free; reloading mid-run disarms until the next trainer battle. Once armed, the budget only ticks while the tab is visible **and** there was input in the last 60s (screen id is not used — the intro runs on top of `#title-screen`). Lockout is wall-clock, so closing the tab doesn't dodge it. `?play=5&lock=1.5` (both minutes) overrides Settings for one load. Console: `PLAYGATE.status()` (incl. `lockDue`) `/ .arm() / .lock() / .unlock() / .reset() / .off()`.

Trainer/item sprites live under `sprites/`. Pokémon instances prefer `pokedex.json` `spriteUrl` (PokeAPI CDN) with `sprites/pokemon/{id}.png` as fallback.

## Gens / modes

Normal / Nuzlocke / Battle Tower.

`state.runGen`: `'1'..'5'|'all'`. `getRunGen()` falls back to legacy `gen2Mode` / `bothGens` for old saves. Title UI uses `data-gen="both"` → `runGen: 'all'` (Tot). Unlock: Gen 4 after beating Gen 3, Gen 5 after Gen 4, Tot after beating 1–5 (`isGenBeaten()` reads Hall of Fame).

Per-gen tables live in `GEN_RUN_CONFIG` (data.js). Branch new gen logic there — never new booleans. Keep `gen2Mode` / `bothGens` in sync on `state` for old saves.

## Conventions

- **RNG**: `rng()` (mulberry32 in game.js) for game logic, never `Math.random()`. Seed is saved/restored with the run. `endless.js` has its own `seededRng` for region rolls.
- **Reset safety**: `runGeneration` (game.js) increments on every run (re)start. Capture it at the start of async work (battle loops, anim callbacks) and bail if it changed.
- **Persistence**: `localStorage` keys `poke_*` (`poke_current_run`, `poke_meta`, `poke_dex`, `poke_endless_state`, `poke_playgate`, `poke_playgate_prefs`, …). `saveRun()` writes `{...state, currentNodeId, rngSeed}` (drops `currentNode`). Changing `state` shape breaks existing saves. Cross-tab: `runId` + `saveSeq`; a stale tab sets `_tabStale` and stops writing.
