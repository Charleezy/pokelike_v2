# Pokelike (fork)

A Pokémon roguelike, forked from https://pokelike.xyz/ to play and modify locally.

Being adapted into a **transparent desktop companion** that idles in the corner of the screen
while I work, on a pomodoro cadence, wired to **World of Real Life**
(`C:\dev\gaming\habit-gate-rpg`). See
[Companion mode roadmap](#companion-mode-roadmap-planned-not-built) — none of it is built yet.

**▶ Upstream's demo (not this fork): https://pcasaspere.github.io/pokelike_v2/**

## How to play

You need a static server (it won't open via `file://` due to browser restrictions):

```bash
python3 -m http.server 8000
```

Then open http://127.0.0.1:8000/ in your browser.

## Structure

- `index.html` — entry point, all the screen markup
- `css/style.css` — styles
- `js/` — game logic:
  - `data.js` — Pokémon, moves and item data
  - `map.js` — map / node generation
  - `battle.js` — battle system
  - `endless.js` — Battle Tower mode
  - `ui.js` — interface and screens
  - `game.js` — main loop and state
  - `rules.js` — human-readable rules + machine-readable LLM spec
  - `cloud-save.js` — cloud save (optional, points to save.pokelike.xyz)
- `ui/`, `sprites/` — local images (backgrounds, buttons, etc.)

See `AGENTS.md` for the architecture in detail (load order is load-bearing).

## Notes

- Pokémon and trainer sprites are loaded at runtime from external CDNs (PokeAPI and
  Pokémon Showdown), so an internet connection is required.
- Game saves use the browser's `localStorage`.
- `cloud-save.js` talks to an external server; the game works fine without it.

## Modifying

Edit any file under `js/` or `css/` and reload the page (Cmd+Shift+R to bypass the
cache). For example, battle values in `js/battle.js` or Pokémon data in `js/data.js`.

## Companion mode roadmap (planned, not built)

Goal: run this game as a **transparent, click-through desktop companion** docked in a corner of
the screen while I work, on a pomodoro cadence — roughly 25 min of hands-off auto-play, then a
~5 min window to move items and adjust the team, then "go when ready". Difficulty gets tuned
down, because auto-pathing a run is much harder than playing it by hand.

It integrates with **World of Real Life** (`C:\dev\gaming\habit-gate-rpg`), which owns the
habit and currency side.

Line references were accurate at `22bba93`; re-grep the symbol if they drift.

### Phase 0 — repo hygiene

- [ ] `origin` still points at upstream `pcasaspere/pokelike_v2`. Repoint to the fork over SSH
      (`git@github.com:Charleezy/pokelike_v2.git`) before pushing anything, or branches and PRs
      aim at the wrong repo.

### Phase 1 — desktop shell (Tauri 2)

Don't build this from scratch. `habit-gate-rpg\paperclip-maximizer` is already a transparent,
always-on-top Tauri 2 companion game wired to World of Real Life — copy its shell.

- [ ] Scaffold Tauri 2 around the existing static files. Window config to crib:
      `paperclip-maximizer\src-tauri\tauri.conf.json:12-25` — `decorations:false`,
      `alwaysOnTop:true`, `skipTaskbar:true`, `transparent:true`, `resizable:false`.
- [ ] Dock to the taskbar-excluded work area: `paperclip-maximizer\src-tauri\src\lib.rs:80-117`
      (`position_dock`, via Win32 `GetMonitorInfoW`), plus re-dock on monitor change at
      `lib.rs:140-156`.
- [ ] Global hotkey to show/hide (`lib.rs:122-133`) and a tray menu (`lib.rs:166-180`).
- [ ] **Click-through is net-new work** — nothing in the habit-gate-rpg workspace uses it. Needs
      `window.set_ignore_cursor_events(true)` plus `core:window:allow-set-ignore-cursor-events`
      in a `src-tauri\capabilities\*.json`.
- [ ] Resolve the click-through vs input tension: a fully click-through window can't receive the
      5-minute input phase. Either toggle passthrough per phase, or keep one small hit-testable
      header always live and make the rest passthrough.
- [ ] Offline/packaging fixes — the game currently assumes a web server plus internet:
  - [ ] `loadStaticPokedex()` does `fetch('data/pokedex.json')` (`js/data.js:1011`) and
        `.catch()`es to `{}`, so under `file://` it *looks* fine while every species silently
        falls back to PokeAPI. Use the Tauri asset protocol or inline the JSON.
  - [ ] Form slugs (Mega/Deoxys/Kyurem) still hit PokeAPI even with the bundle present —
        `js/data.js:1136`, `POKEMON_FORM_SLUGS` at `js/data.js:1112`. Pre-bake them or accept
        they vanish offline.
  - [ ] Sprites prefer PokeAPI CDN URLs over the local `sprites/pokemon/{id}.png` fallback
        (`js/data.js:1150-1151`). Force local sprites for the desktop build.
  - [ ] `initGame()` **awaits** `initCloudSave()` (`js/game.js:162`, `js/cloud-save.js:530-548`)
        — worst case a 4 s frozen title screen every launch. Make it fire-and-forget, or drop
        cloud-save entirely and let World of Real Life be the server.
  - [ ] Strip AdSense (`index.html:10`) and GA/gtag (`index.html:13-19`); bundle the
        'Press Start 2P' font instead of loading Google Fonts (`index.html:7-9`), or it
        degrades to monospace offline.
  - [ ] The `document.write` cache-busting loader (`index.html:21-22`, `407-409`) is fragile
        under a custom protocol or a strict CSP — and script load order is load-bearing.
  - [ ] Delete the cross-tab machinery: the `storage` listener (`js/game.js:79`) and the
        `_tabStale` takeover overlay (`js/game.js:46`). Dead weight at best, and actively
        hostile if a second window ever opens — the overlay hard-blocks the UI and only offers
        `location.reload()`.
  - [ ] `visibilitychange` → `syncToCloud()` (`js/cloud-save.js:542-547`) will fire a sync storm
        on a window that's constantly shown and hidden.
  - [ ] The global `keydown` listener (`js/game.js:4219` — Space, digits) will swallow keys from
        real work whenever the overlay has focus.

### Phase 2 — compact transparent layout

- [ ] `body` has an opaque full-bleed `background.jpg` (`css/style.css:62-69`) — has to go for a
      transparent window. Same for the hardcoded `battleBackground.png` on `.battle-pokemon`.
- [ ] Every `.screen` is a `100vh` flex column with `max-width:900px` (`css/style.css:77-85`).
- [ ] `#map-container` has `min-height:320px` and `aspect-ratio:1850/2668`
      (`css/style.css:927-941`) — the single biggest obstacle to a corner-sized window. Replace
      it with a next-node chip or a one-column path readout.
- [ ] `.battle-field` is a 2-column grid (`css/style.css:962-965`) — collapse to one
      active-mon-vs-active-mon strip.
- [ ] The `@media (min-width:900px)` sidebar layout (`css/style.css:1503-1580`) and the `zoom`
      escalations at 1200/1600/2100px won't apply at overlay widths. The existing `≤600px`
      mobile rules are the better starting point, but still fight the `100vh` screens.
- [ ] Hide for the compact view: title art / `.gba-title-col`, the `#badge-count-panel` strip,
      the `.map-header` + `.map-actions` clusters (`index.html:143-157`), the 6-slot
      `#elite-prep-screen` grid, win/gameover team grids, tutorial overlay.
- [ ] `#battle-anim-canvas` is sized from `window.innerWidth/innerHeight` with no
      devicePixelRatio handling (`js/ui.js:628-633`) — soft rendering in a small HiDPI window.
- [ ] Body-appended fixed overlays need re-anchoring: `spawnHitBanners` (`js/ui.js:3281-3307`,
      clamps to `window.innerWidth`, min x 95px), `#gba-dialog-overlay` (`js/ui.js:3314`),
      tutorial callouts (`js/game.js:731-757`).

### Phase 3 — idle auto-play

The auto-battle machinery already exists; it just isn't reachable from campaign mode.

- [ ] Campaign battles always take the interactive path — the only branch reaching `runBattle`
      is `state.isEndlessMode && !endlessManual` (`js/game.js:3121`). **Don't** relax that
      condition: `battleStart(ctx, false)` assumes lead index 0 is alive and `autoSendNext`
      ignores player choice. Use `_battleAuto` instead.
- [ ] `_battleAuto` (`js/ui.js:3273`) already does everything needed: `awaitPlayerAction`
      short-circuits to `aiPlayerAction` (`js/ui.js:3562`), KO replacement auto-picks
      (`js/game.js:3042`), Continue/defeat buttons auto-click (`js/game.js:3185`, `3299`), speed
      jumps to `SKIP_SPEED` (`js/game.js:3005`). It's set only by the "▶ Auto" button
      (`js/ui.js:3592`) and **reset to `false` on every `runBattleScreen` entry**
      (`js/game.js:3150`). Driving it from a companion-mode flag instead is close to a one-liner.
- [ ] Auto-path the map: `getAccessibleNodes(state.map)` (`js/map.js:246`) and
      `onNodeClick(node)` (`js/game.js:790`) can both be called directly, no DOM needed. Best
      hook is a wrapper around `showMapScreen()` (`js/game.js:684`) — every node completion
      funnels through it. Guard re-entry with the existing `_nodeClickBusy` (`js/game.js:789`),
      and note `showMapScreen` also fires from `startMap` (`js/game.js:681`) and the deadlock
      retreat (`js/game.js:3177`).
- [ ] Decide the pathing policy: prefer trainers for XP? Pokécenters at low HP? Skip
      catch/item nodes during the auto phase and save them for the input window?
- [ ] **Non-awaiting nodes are the real blocker.** `doItemNode`, `doCatchNode`,
      `doMoveTutorNode`, `doTradeNode` and `showSwapScreen` return immediately after wiring DOM
      `onclick` handlers — the flow only continues when a handler calls `advanceFromNode` +
      `showMapScreen` (e.g. `js/game.js:1543-1548`). Battle nodes do await. Each of the others
      needs an auto-resolver, or must be deferred to the input phase.
- [ ] Other unbounded input waits a timer loop will deadlock on: `openPartySelector`
      (`js/ui.js:3598`), `showElitePrepScreen` (`js/game.js:1297`), `showGbaDialog`
      (`js/ui.js:3314`), `showPerkDraft` (`js/game.js:2351`), `showStatBuffScreen`
      (`js/game.js:3959`), `pickMoveToUpgrade` (`js/game.js:2692`).
- [ ] Add a dedicated idle speed rather than fighting over `battleSpeedMultiplier`
      (`js/ui.js:3-6`), which is reassigned at `js/game.js:3005`, `3128`, `3149`, `3211`, `3222`.

### Phase 4 — pomodoro cadence (25 auto / 5 input / go when ready)

- [ ] Add optional, defaulted state fields — `state.phase: 'auto'|'input'`, `state.phaseEndsAt`,
      `state.pomodoroCount`. `AGENTS.md` is explicit that changing `state` shape breaks existing
      saves, so additive-with-defaults only.
- [ ] Checkpoint only **between** nodes. Mid-battle `ctx` (team copies, round count, active
      indices, `playerParticipants`) lives in a closure and isn't serializable; `saveRun()`
      (`js/game.js:58`) already captures everything else and resume re-enters via
      `js/game.js:254-263`. A pause mid-battle either finishes the battle first or restarts it.
- [ ] Pause/resume needs its own generation token, mirroring the `runGeneration` reset-safety
      pattern (`js/game.js:17`; captured at `js/game.js:3082-3083`, `2988-2989`,
      `js/ui.js:3629`) — otherwise a resumed loop races the old one.
- [ ] Build the input-phase screen. Closest existing precedent is `showElitePrepScreen`
      (`js/game.js:1297`): team reorder, item use, explicit continue button. Also reachable —
      `showSwapScreen` (`js/game.js:1620`), `openItemEquipModal` (`js/game.js:1811`),
      `openUsableItemModal` (`js/game.js:1924`).
- [ ] "Go when ready" button ends the input phase early; the 5 min is a ceiling, not a wait.
- [ ] Surface the phase and countdown in the compact header — the one region that stays
      click-receptive.
- [ ] Decide what happens when the input window is ignored entirely. Auto-resume, or sit paused
      until clicked? Sitting paused forever defeats the idle premise; auto-resuming risks
      wasting a catch.

### Phase 5 — difficulty tuning for auto-play

- [ ] **Elite 4 should full-heal between battles.** Today the gauntlets explicitly don't:
      `doEliteGauntlet` (`js/game.js:1337-1373`) and `doBothElite4` (`js/game.js:1171-1213`)
      loop prep-screen → `runBattleScreen` with no HP restore, so only manual item use heals.
      Full-heal precedents exist at `startMap` (`js/game.js:657-659`), `doPokeCenterNode`
      (`js/game.js:2075`) and `doSilverNode` (`js/game.js:1288`).
- [ ] **Wild battles should grant 0.5 levels.** Commit `1d832fd` deliberately set them to zero:
      `baseGainOverride = 0` at `js/game.js:1086` (alpha mini-boss too, `js/game.js:2225`),
      hard-skipped at `js/game.js:3208`. Current table — wild/alpha/legendary 0, trainer 2, gym
      leader 3, rival 3, Elite 3. Half-levels need **fractional XP support** in `applyLevelGain`
      (`js/battle.js:623`), which today works in whole levels with a catch-up bonus
      (`js/battle.js:641-644`) and a `−1` for fainted mons (`js/battle.js:648-651`). Simplest
      version: accumulate a fractional pool per mon and convert at 1.0.
- [ ] **Losing should retry after a delay, not end the run.** The machinery exists:
      `showGameOver` (`js/game.js:3341`) already routes to `showLevelRetryScreen`
      (`js/game.js:3386`) when `!nuzlockeMode && !isEndlessMode && retryOnWipe !== false`, and
      `retryCurrentMap` (`js/game.js:3364`) restores `mapStartSnapshot` and **reseeds the rng**.
      Make that the default auto path with a cooldown, and decide whether retries are capped
      (`state.mapRetries` already tracks them).
- [ ] Further knobs if auto-play still can't clear a run: `gymBuildOpts` roster sizes
      (`js/game.js:1098-1108` — 3/4/5/6 by map), the enemy level ladder `getLevelForNode`
      (`js/game.js:1001`), the level cap `getLevelCapForMap` (`js/game.js:3068`).
- [ ] Improve the player-side auto AI if it turns out to be the bottleneck — `aiPlayerAction`
      (`js/game.js:2934`) only switches out of a type immunity, otherwise picks `bestMoveVs`. It
      never uses items and never switches for a resist.
- [ ] Update `js/rules.js` / `window.POKELIKE_RULES` whenever these numbers change — it mirrors
      into `#pokelike-llm-spec`.

### Phase 6 — World of Real Life integration

World of Real Life lives at `C:\dev\gaming\habit-gate-rpg\habit-gate-tracker-web` (SvelteKit +
Prisma + Postgres, deployed on Railway). Its currency is **habitium** (internally `stamina`),
a single signed pool — there's no XP or level system to map onto.

- [ ] Pull `origin/main` in that repo first. The checkout on disk is a stale branch
      (`live-refresh-polling`) missing `/auth/desktop` and the screen-time habitium rates — both
      existing desktop apps call `/auth/desktop`, so they'd 404 against the on-disk code.
- [ ] Auth: `POST /auth/desktop` with `{email, password}` → device token. Reference
      implementation at `paperclip-maximizer\src-tauri\src\auth.rs:10-26`.
- [ ] The spend path is already designed: `POST /api/stamina/claim-boss-loot` with
      `{boss_id, stamina_cost, game}`, logged to the `BossLootClaim` table. Requires adding this
      game to `GameSchema = z.enum(['kaetram', 'flare'])` in
      `habit-gate-tracker-web\src\lib\protocol\stamina-protocol.ts:3` — a one-line change.
- [ ] Decide the economy direction. `paperclip-maximizer` **mirrors** habitium into a second
      currency without spending it (`src-tauri\src\commands.rs:94-128`, `BOLT_MULTIPLIER = 3.0`,
      watermark in a `bolt_sync` row). Options here: gate gym/Elite attempts behind a habitium
      spend via `claim-boss-loot`, or mirror it into revives and items.
- [ ] Known bug not to inherit: there's no monotonic earned counter on `GET /api/stamina`.
      `paperclip-maximizer\src-tauri\src\sync.rs:7-10` optimistically reads a `total_earned`
      that `StaminaResponseSchema` doesn't have, so the `passive + banked` fallback always runs
      — and redeeming a reward lowers the balance, rebases the watermark, and silently loses
      accrual. Fix by exposing `total_earned_all_time` from the un-routed
      `src\lib\server\api\stats.ts`.
- [ ] **There is no focus-session concept in World of Real Life at all** — no pomodoro, no
      `POST /api/session`. `GET /api/session` is read-only and reports a passive 4-hour
      idle-reset bonus window (`src\lib\server\api\session.ts:10-38`), not a user-started
      session. If focus sessions should earn habitium, that endpoint is net-new — and the
      "no cron jobs, ever" invariant (`habit-gate-tracker-web\AGENTS.md:22-45`) means the
      cadence has to be computed lazily at request time, not driven by a server timer.
- [ ] **There is no channel between two Tauri apps.** Both existing desktop apps are
      outbound-only HTTP clients with no listening port. If this companion needs to know that
      `world-of-real-life-desktop` saw productive screen time, it goes through the web app — or
      one of them starts serving.
- [ ] Copy the offline write-queue pattern instead of reinventing it:
      `world-of-real-life-desktop\src-tauri\src\db.rs:76-85` (`queued_actions`, client-generated
      idempotency keys). The game has to keep working when the server is unreachable.
- [ ] Read
      `habit-gate-rpg\paperclip-maximizer\docs\superpowers\specs\2026-09-09-paperclip-maximizer-design.md`
      before designing this — it's the design doc for a companion game in exactly this
      ecosystem. Nothing in that workspace mentions Pokémon or this fork yet; the companion game
      is a known, deliberately-deferred roadmap item there.

### Open questions

- Who owns the pomodoro timer — the overlay, or World of Real Life, so other clients can see it?
- Does the auto phase hard-stop at 25 min mid-battle, or finish the current battle first?
  Checkpointing favours finishing it.
- Is Nuzlocke mode in scope? Permadeath, auto-play and retry-on-loss are mutually hostile —
  probably exclude it.
- Battle Tower already has a working auto driver and its own state (`poke_endless_state`). It
  may be a much easier first target than the campaign.

## Disclaimer

Unofficial fan-made project. Not affiliated with, endorsed by, or
sponsored by Nintendo, Game Freak, or The Pokémon Company.
Pokémon and related names and characters are trademarks of their
respective owners.

Fork of [pokelike.xyz](https://pokelike.xyz/).
