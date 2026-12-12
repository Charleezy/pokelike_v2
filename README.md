# Pokelike (fork)

A Pokémon roguelike, forked from https://pokelike.xyz/ to play and modify locally.

Being adapted into a **transparent desktop companion** that idles in the corner of the screen
while I work, on a pomodoro cadence, wired to **World of Real Life**
(`C:\dev\gaming\habit-gate-rpg`). See
[Companion mode roadmap](#companion-mode-roadmap-planned-not-built) — none of it is built yet —
and [Battle info & QoL backlog](#battle-info--qol-backlog) for the smaller, independent items.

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
  - `playgate.js` — **spike**: play budget + equal lockout timer (see below)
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

## Play gate (spike — throwaway)

Self-imposed friction, in the same spirit as the habit-gate side of the project: you get
**5 minutes of play, then the game locks for 90 seconds** behind a full-screen countdown. When
it expires the budget refills and play resumes.

The lock never lands mid-decision: when the budget hits 0:00 the lock is only *due*, and it
starts when your next trainer, rival or gym battle ends. The pill shows
`⏸ 0:00 locks 1:30 after next trainer` while you play out the stretch until then.

It started as an equal 5-on, 5-off, which was the original premise. Five minutes of staring at
a countdown turned out to be long enough that you close the tab instead of waiting, which
defeats the point — the lockout has to interrupt you, not end the session. `?lock=5` restores
the equal version.

- **The clock doesn't start until your first trainer, rival or gym battle ends.** Title screen,
  naming, mode, starter, the map, wild encounters and shopping are all free — the budget only
  starts once you're properly into the run. The pill shows `◇ starts at your first battle`
  until then.
- Arming is per page load, not saved. Every time you sit down you get the run-up free; the
  flip side is that reloading mid-run disarms the clock until the next trainer battle.
- A pill top-right shows the budget left and what the lockout will cost. It goes red in the
  last minute, and shows `⏸` when the clock is paused or the lock is waiting on a trainer battle.
- The budget only ticks while the tab is **in front** and you've touched something in the last
  60s — idling or reading doesn't burn it.
- The lockout is **wall-clock**: closing the tab, reloading, or clearing the run doesn't dodge
  it. (Clearing `localStorage` does — it's a spike, not a prison.)
- Tune it per page load: `?play=5&lock=1.5`, in minutes — those are also the defaults.
  `?play=0.5&lock=0.5` gives a 30s/30s loop for feel-testing.
- Console escape hatches: `PLAYGATE.status()`, `.arm()` (start the clock without fighting a
  trainer), `.unlock()`, `.lock()`, `.reset()`, `.off()`.

It is one file (`js/playgate.js`) plus one word in the `index.html` script loader, and it
touches no game state — it arms itself by wrapping the node handlers `game.js` already puts on
`window`, rather than by editing them. Deleting both removes it completely.

## Companion mode roadmap (planned, not built)

Goal: run this game as a **transparent, click-through desktop companion** docked in a corner of
the screen while I work, on a pomodoro cadence — roughly 25 min of hands-off auto-play, then a
~5 min window to move items and adjust the team, then "go when ready". Difficulty gets tuned
down, because auto-pathing a run is much harder than playing it by hand.

It integrates with **World of Real Life** (`C:\dev\gaming\habit-gate-rpg`), which owns the
habit and currency side.

Line references were accurate at `22bba93`; re-grep the symbol if they drift.

### Phase 0 — repo hygiene

- [x] `origin` still points at upstream `pcasaspere/pokelike_v2`. Repoint to the fork over SSH
      (`git@github.com:Charleezy/pokelike_v2.git`) before pushing anything, or branches and PRs
      aim at the wrong repo.

### Phase 1 — desktop shell (Tauri 2)

Tauri 2 to match the rest of the World of Real Life ecosystem, but **written fresh**. There is a
prior companion-game shell in that workspace (`paperclip-maximizer`); its code is not a model to
follow and shouldn't be copied. The look here comes from this game's own pixel UI and sprite
assets, which is the whole advantage of starting from an existing game.

- [ ] Scaffold Tauri 2 around the existing static files. Window flags needed:
      `decorations:false`, `alwaysOnTop:true`, `skipTaskbar:true`, `transparent:true`,
      `resizable:false`.
- [ ] Dock to the taskbar-excluded work area (Win32 `GetMonitorInfoW` → `rcWork`, not
      `rcMonitor`), and re-dock on monitor/resolution change.
- [ ] Global hotkey to show/hide, plus a tray menu.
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

**Built** (browser foreground; the Tauri shell in Phases 1–2 is still not started).
Design: `docs/superpowers/specs/2026-12-03-idle-auto-play-design.md`.
Plan: `docs/superpowers/plans/2026-12-03-idle-auto-play.md`.

- [x] **`campaignAuto` setting** (`getSettings()`, `js/data.js`) — deliberately NOT in `state`,
      which would break saves. Toggled from the map header, the map actions cluster, or Settings;
      all three stay in sync via `renderAutoToggles()`.
- [x] **Battles** — `_battleAuto` reads the toggle on every battle entry instead of resetting to
      false, which is also what makes the toggle apply to a fight already in progress. The badge
      screen and Elite prep screen auto-advance; the perk draft deliberately does not.
- [x] **Map driver** — `armAutoStep` / `autoStep` wrap `showMapScreen`, rank nodes with
      `chooseAutoNode` and call `onNodeClick` directly. Consumes **no `rng()`**.
- [x] **Stops with a reason**, in a body-appended fixed indicator (`setAutoStatus`) rather than
      anything inside `#map-screen` — most stops happen on a screen that replaces the map.
- [x] **Retries a lost floor up to 3 times** (`AUTO_MAX_RETRIES`), then hands back. Stops at a
      true game over and at victory, and never starts a new run.
- [x] **Skips the tutorial overlay** under auto; its click-anywhere blocker would stall the driver.
- [ ] Still open from this phase: front-loading interactive nodes into early layers, and the
      dedicated idle speed. Both deliberately out of scope — see below.

- [x] **Battle Tower is excluded on both sides.** `shouldAutoBattle()` picks `endlessAuto` in
      the Tower and `campaignAuto` in the campaign, so a campaign toggle cannot take over a Tower
      run set to Manual — `runBattleScreen`'s interactive branch is shared between the two, and
      reading `campaignAuto` there unconditionally would have silently hijacked it.

⚠ **Known limitation:** a run left idling in a tab will hit `showTabTakeoverNotice`
(`js/game.js:46`) if a second tab writes, which hard-blocks with only a reload button.

⚠ **Auto never grows the team.** Catch nodes are stops, so a fully unattended run plays the
whole campaign with just the starter. In testing that run reached the first gym at Lv14 solo and
lost. This matters more for auto-play difficulty than the level cap does, and it is the thing to
weigh before adding an easy mode.

The auto-battle machinery already existed; it just wasn't reachable from campaign mode.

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
- [ ] **Interactive nodes get deferred to the manual phase, not auto-resolved.** `doItemNode`,
      `doCatchNode`, `doMoveTutorNode`, `doTradeNode` and `showSwapScreen` return immediately
      after wiring DOM `onclick` handlers — the flow only continues when a handler calls
      `advanceFromNode` + `showMapScreen` (e.g. `js/game.js:1543-1548`). Battle nodes do await.
      So the auto phase should *stop* when the only accessible nodes are interactive ones and
      bank them for the 5-minute window, rather than each one needing an auto-resolver. Simpler,
      and it's where the interesting decisions belong anyway.
- [ ] Pathing policy follows from that: during the auto phase prefer battles (trainers for XP,
      pokécenters when hurt) and walk toward interactive nodes without entering them.
- [ ] **Front-load interactive nodes into the early layers**, so they're all reachable in a
      manual phase and the late stretch into the boss is pure uninterrupted auto-battling.
      Terminology first, because the codebase and the map art disagree: a *map* is
      `state.currentMap` 0–8 (what the UI calls a level), and each map has 11 content layers plus
      a boss layer (`CONTENT_SIZES`, `js/map.js:62`) drawn bottom-to-top like floors of a tower.
      This item is about the first ~5 **layers within every map**.
  - [ ] For gen 1 this is a data edit, not new machinery: `NODE_WEIGHTS` (`js/map.js:18-42`) is
        already a per-layer array, L1–L11. Raise `catch`/`item`/`move_tutor`/`trade` in L1–L5 and
        zero them from L6 on. The table is already partway there — `catch` tapers 30 → 9 across
        the layers and `move_tutor`/`trade` are already 0 at L11.
  - [ ] ⚠️ **Zeroing the direct weights isn't sufficient.** `question` nodes climb to 18 in
        L5–L10, and `resolveQuestionMark()` (`js/game.js:864`) resolves a `?` into a concrete
        type *at run time*, which can land on an interactive node deep in a map.
        **Decided: make the resolution layer-aware** rather than deleting `?` from late layers.
        The function takes no arguments today, so it needs the layer passed in, and late-layer
        rolls re-route the interactive outcomes (catch 8%, item 8%, shiny, mega, and the
        interactive entries in the random-event table) onto battle/trainer. Costs one signature
        change; the alternative — `question: 0` in L6–L11 — is a smaller edit but strips eggs,
        shinies, megas and the whole random-event table out of the back half of every map.
  - [ ] ⚠️ **Gens 2–5 and Tot have no per-layer table at all.** `GEN2_NODE_WEIGHTS`
        (`js/map.js:46-48`) is one flat distribution applied to every content layer. Front-loading
        there means converting it to a per-layer array or applying a layer-based multiplier —
        actual work, and it affects every gen except 1.
  - [ ] Weights feed `weightedRandom` → `rng()` (`js/map.js:51-59`), so changing them shifts map
        layouts (not battle mechanics). Budget a balance pass, and note that the forced
        last-layer pokécenter and the Silver node on maps 1/3/5/7 are applied on top of these
        rolls and are unaffected.
  - [ ] Open: should early *maps* also be interactive-heavier than late ones, or is per-layer
        front-loading within each map enough?
- [ ] Other unbounded input waits that would deadlock a timer loop, and so also belong in the
      manual phase: `openPartySelector` (`js/ui.js:3598`), `showElitePrepScreen`
      (`js/game.js:1297`), `showGbaDialog` (`js/ui.js:3314`), `showPerkDraft`
      (`js/game.js:2351`), `showStatBuffScreen` (`js/game.js:3959`), and `pickMoveToUpgrade`
      — which now only blocks on the usable-item/TM path, no longer on move tutor nodes.
- [x] ⚠️ **`showBranchingChoice` was the nastiest one** — mostly handled now. It's an unbounded
      `new Promise` with no timeout, fired from the post-battle level-up sweep rather than from
      a node the pather can decline to enter, so an Eevee hitting level 20 mid-auto-phase
      stalled the loop dead with no node boundary to pause at, and `_battleAuto` didn't cover
      it. The pre-set evolution plan in the QoL backlog below now resolves it without prompting.
      **Residual:** a branching Pokémon with *no* plan still prompts. Either auto-pick during the
      auto phase or hold the evolution until the next manual phase — decide with the pomodoro
      work.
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

- [x] **Elite 4 full-heals between battles.** Done, ahead of the rest of Phase 5 — the league was
      the hardest stretch in the game and would have killed an auto-played run outright.
      `doEliteGauntlet` and the Tot variant `doBothElite4` now call `fullHealTeam()` before each
      of the five battles, which restores HP and revives fainted members, matching what entering
      a map and a Pokemon Center already do. It is gated on the existing `isResumedFight` check,
      the same one that skips the prep screen, so a mid-gauntlet reload can't farm free heals.
      Losing still restarts the whole gauntlet (`retryCurrentMap` resets `eliteIndex`), so the
      league is easier but not trivial. Documented in `js/rules.js` in both surfaces.
- [x] **Wild battles grant +1 level.** Done, and at a whole level rather than the 0.5 originally
      sketched here — which is why it needed **no fractional XP support at all**. `applyLevelGain`
      (`js/battle.js:622`) already works in whole levels, so the change was `baseGainOverride`
      0 → 1 at the wild call site (`js/game.js:1314`). The `baseGainOverride === 0` hard-skip
      (`js/game.js:3562`) now simply stops applying to wild fights.
      The safety net is the **per-map level cap** (`getLevelCapForMap`, `js/game.js:3415` — the
      highest level on this map's gym leader team), which is what made this safe to do after
      earlier hesitation: a team can farm wild nodes and still never outpace the boss it is
      walking toward.
  - [x] **Campaign only — the Battle Tower stays at 0.** The cap is the whole safety argument,
        and the Tower passes `Infinity` as its cap (`js/game.js:3563`), so the same +1 there
        would be unbounded against a mode with its own fixed level pacing and persistent streak
        progression. `wildBaseGain()` (`js/game.js:1265`) returns `state.isEndlessMode ? 0 : 1`
        and the wild call site goes through it. The map tooltip (`js/map.js:1277`) and
        `js/rules.js` both say which mode they mean, so neither promises XP the Tower won't pay.
  - [x] Side effect, accepted deliberately: because wild battles no longer hit the zero-XP
        skip, they now also earn **catch-up levels** (`js/battle.js:640-643`) and the Lucky Egg
        roll on top of the +1. In practice catch-up rarely fires on a wild fight, since wild
        levels are scaled to the player's own band (`js/game.js:1027`) — and when it does fire
        it is filling exactly the entry trough it was written for. The cap bounds the total
        either way.
  - [x] New table — **wild 1**, trainer 2, rival 3, gym leader 3, Elite 3; legendary and alpha
        mini-boss still 0.
  - [ ] **Open: should alpha mini-bosses and legendaries stay at 0?** Both still pass
        `baseGainOverride = 0` (`js/game.js:2242`, `js/game.js:2753`). The argument for leaving
        them is that each already pays out its own reward — a held item, or the legendary itself.
        The argument against is that an alpha is a *harder* wild encounter now granting strictly
        less than the plain wild fight beside it, which reads backwards.
  - [x] Documented. `js/rules.js` updated in both surfaces — `xp_rewards.wild` 0 → 1, the
        `xp_note` and `BATTLE` node description, and both player-facing rules lines, each
        qualified as campaign-only — plus the map node tooltip label, which still read
        "Wild Battle — no XP" (`js/map.js:1277`) and now says that only in the Tower.
- [ ] **Losing a battle should retry that battle after a delay.** This is net-new — the existing
      retry is *floor*-scoped and is not what's wanted. `showGameOver` (`js/game.js:3341`) routes
      to `showLevelRetryScreen` (`js/game.js:3386`) when
      `!nuzlockeMode && !isEndlessMode && retryOnWipe !== false`, and `retryCurrentMap`
      (`js/game.js:3364`) restores `mapStartSnapshot`, resets `eliteIndex` to 0, **reseeds the
      rng and regenerates the whole map layout**, then restarts the floor from node 1. Losing one
      battle throws away the entire floor's progress.
  - [ ] ⚠ **Open concern: a per-battle retry can be genuinely unwinnable, and the floor retry
        cannot.** Raised in design discussion. Walk into a fight with one injured Pokémon left
        and retrying *that fight* restores nothing — same team, same enemy, lost again, forever.
        The floor retry has no such failure mode precisely because it is coarser:
        `retryCurrentMap` restores team and items from `mapStartSnapshot` and reseeds for a new
        layout, so every attempt starts from a genuinely recoverable position. If the per-battle
        version is built it needs a bail-out — N attempts, then fall through to the floor retry —
        and it is worth asking first whether the floor retry already covers the need.
      What a per-battle retry needs:
  - [ ] A pre-battle snapshot — same `JSON.parse(JSON.stringify(...))` shape as
        `mapStartSnapshot` (`js/game.js:669-673`: `team`, `items`, `maxTeamSize`), taken on entry
        to `runBattleScreen` rather than on entry to the floor.
  - [ ] Restore and re-enter the same node: no `startMap`, no map regeneration, no `eliteIndex`
        reset, no reseed. Hooks into the `onLose` path before the floor-level branch at
        `js/game.js:3341`.
  - [ ] **Don't restore the rng seed.** The battle consumed rng (damage rolls, the enemy's 85%
        bail roll at `js/game.js:2975`, trainer team shuffles), so replaying on the advanced
        stream gives a genuinely different fight. Restoring the seed would mean deterministically
        losing the same battle forever.
  - [ ] Cap the attempts or an unwinnable matchup loops indefinitely. `state.mapRetries` tracks
        floor retries; a battle-scoped counter is separate. Decide what happens when the cap is
        hit — fall through to the existing floor retry, probably.
  - [ ] This pairs with the Elite 4 heal change: `eliteIndex` already checkpoints each gauntlet
        member (`js/game.js:1340-1341`, `1183-1184`), so per-battle retry plus a full heal makes
        the gauntlet survivable under auto-play without touching the roster.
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
- [ ] Auth: `POST /auth/desktop` with `{email, password}` → device token, stored hashed
      server-side. Keep the token in the local store, never in the web view.
- [ ] The spend path is already designed: `POST /api/stamina/claim-boss-loot` with
      `{boss_id, stamina_cost, game}`, logged to the `BossLootClaim` table. Requires adding this
      game to `GameSchema = z.enum(['kaetram', 'flare'])` in
      `habit-gate-tracker-web\src\lib\protocol\stamina-protocol.ts:3` — a one-line change.
- [ ] Decide the economy direction — **spend** or **mirror**. Spend: gate gym/Elite attempts (or
      revives and items) behind `claim-boss-loot`, so real-life habits actually fund the run.
      Mirror: read the balance and convert it into an in-game resource without touching the web
      pool. Spending is the more interesting design and is what `claim-boss-loot` was built for.
- [ ] If mirroring, note the trap: there is **no monotonic earned counter** on
      `GET /api/stamina` — `StaminaResponseSchema` exposes only `passive` and `banked`, which
      both go *down* when a reward is redeemed. Any high-water-mark sync against that balance
      silently loses accrual every time a reward is spent. `total_earned_all_time` already exists
      in `src\lib\server\api\stats.ts` but isn't routed over HTTP; expose it first.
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
- [ ] The game has to keep working when the server is unreachable — queue writes locally with
      client-generated idempotency keys and drain on reconnect. The web app already accepts an
      `idempotency_key` on tally/redeem/undo, and
      `world-of-real-life-desktop\src-tauri\src\db.rs:76-85` (`queued_actions`) is a working
      example of the table shape.
- [ ] Nothing in the World of Real Life workspace mentions Pokémon or this fork yet — the
      companion game is a known, deliberately-deferred roadmap item there, so the integration
      design is ours to set.

### Open questions

- Who owns the pomodoro timer — the overlay, or World of Real Life, so other clients can see it?
- Does the auto phase hard-stop at 25 min mid-battle, or finish the current battle first?
  Checkpointing favours finishing it.
- Is Nuzlocke mode in scope? Permadeath, auto-play and retry-on-loss are mutually hostile —
  probably exclude it.
- Battle Tower already has a working auto driver and its own state (`poke_endless_state`). It
  may be a much easier first target than the campaign.

## Battle info & QoL backlog

Independent of companion mode. The game is addictive and good enough as-is; this is all about
surfacing information that's already in the data, **without changing how battles play out**.

### Show more, change nothing

- [x] **Rival-slot tooltips show types.** The rival node (Silver in Gen 2, Team Aqua/Magma in
      Gen 3, Galactic in 4, Plasma in 5 — all the SILVER node type, all +3 levels and a full heal
      after) was the only roster preview in the game with no type chips. `getSilverHoverLabel`
      (`js/map.js`) predates `bossTeamRows` and hand-rolled its own name-and-level markup, so it
      never picked up the chips, sprites or held-item slots every other roster tooltip got. It now
      calls `bossTeamRows` like the gym, league and trainer tooltips do.
  - [x] This is the fight where the preview matters most: the roster is fixed and scouted from
        `AQUA_MAGMA_ENCOUNTERS` / `SILVER_ENCOUNTERS` / `GALACTIC_` / `PLASMA_` by map slot, not
        rolled, so there was no reason to withhold it — and in Gen 2 the last slot is whichever
        starter line counters yours (`SILVER_STARTER_LINES`), which is precisely the matchup
        information a player wants before committing.
  - [x] `typeBadgesHtml` takes an optional `typesOverride`, and `bossTeamRows` passes each
        entry's own `types` when the table carries them. The rival tables and the starter lines
        all do, so the preview reads from the same data the fight is built from and can't
        disagree with it; everything else still falls back to the pokedex lookup.

- [x] **The Vacuum Score tooltip says what the number is.** It already had a hover, but the hover
      was only the breakdown — `Atk 120 · Bulk 45 · Spe 60 (x1.00)` — which explains how the
      score was assembled without ever saying what it measures. It now leads with
      "Overall power, from this Pokémon's attack, toughness and speed." and keeps the breakdown
      underneath. The tooltip CSS went from `nowrap` to `pre-line` with a `max-width` so the
      sentence wraps instead of running off the card.

- [x] **Run tally on the title screen.** `N runs started · M won`, under the save slots, hidden
      until the first run. The Hall of Fame has only ever recorded wins, so there was no attempts
      figure anywhere — which is exactly the number you want when judging whether a balance
      change moved anything. `poke_runs_started` is bumped in `startNewRun`, so "Play Again"
      counts and resuming a save does not; wins come from `getHallOfFame().length`, so nothing
      extra is stored.
  - [ ] **Local-only for now.** A counter needs a max-merge across devices and the cloud-save
        `PRIMITIVE_KEYS` are last-write-wins (`js/cloud-save.js`), which would silently discard
        attempts made on another device. Syncing it properly is its own change.

- [ ] **Type chart in the Pokédex.** `TYPE_CHART` already holds the full matrix
      (`js/data.js:3`, consumed at `js/data.js:30-31`). The Pokédex modal already exists with a
      tab system — `openPokedexModal(initialTab)` at `js/ui.js:4678`, opened from
      `index.html:88, 146, 154` — so this is a third tab, not a new screen. Clicking a type
      shows its matchups. **Done** — see the notes below on what's still missing.
  - [x] Built as a third tab (`⚔ Types`) on the existing Pokédex modal. The 18-type row across
        the top is generated from `TYPE_CHART` keys, so it's the legend *and* the navigation —
        clicking a chip swaps the chart. Built from the game's own types rather than a legend
        image, so it can't list types the game doesn't have.
  - [x] Types with no image yet fall back to a breakdown generated from `TYPE_CHART`
        (`buildTypeChartFallback`), so every type works today and images progressively replace
        the fallback as they land. No broken images.
  - [x] The tab widens the modal to `min(1900px, 96vw)` and scrolls horizontally below that —
        the charts are ~1850px wide tables and are illegible squeezed into the 580px dex box.
  - [ ] **12 chart images still missing** in `types/`. Present: normal, fighting, flying,
        poison, ground, bug. Needed: fire, water, electric, grass, ice, psychic, rock, ghost,
        dragon, dark, steel, fairy. Filename is the lowercased type name + `.png`.
  - [ ] `legend.png` is deliberately unused — Bulbapedia's type list includes **Stellar** and
        **???**, neither of which exists in this game. The generated chip row replaces it.
      **One chart, 18 types — generational variants do not apply here.** Real Pokémon changed
      type matchups across generations (Bug was super-effective on Poison in gen 1, Dark/Steel
      arrived in gen 2, Fairy in gen 6), but this game doesn't model any of that: `TYPE_CHART`
      is a single hardcoded modern matrix with only three references in the whole codebase (its
      definition, `getTypeEffectiveness` at `js/data.js:30-31`, and a starter check at
      `js/game.js:1059`), and `data/pokedex-mods.json` carries **stats only**, no type data. So
      a gen 1 campaign uses Fairy and Steel matchups too, and one set of 18 covers every
      campaign. Spot-checked against Bulbapedia's Bug page: every cell matches, including
      Bug → Poison at ×0.5. Bulbapedia's main tables are correct for us; its per-generation
      footnotes describe behaviour this game deliberately doesn't implement, so they'd mislead.
      Open: 18 hand-made images, or a grid generated from `TYPE_CHART` at render time? Generated
      is less work and can't drift from the engine; static images allow nicer art.
- [x] **Types on the boss hover.** Done. `getNodeLabel` (`js/map.js`) already built a team
      tooltip with sprite, name, held item and level; each row now stacks type chips under the
      name via a `typeBadgesHtml(speciesId)` helper reading `getSpeciesTypes`, styled with the
      existing `.type-badge type-<name>` classes. Row height is unchanged (the chips fit beside
      the 30px sprite), and a species the pokedex bundle doesn't cover renders no chips rather
      than breaking the row.
- [x] **Hover to see ordinary trainers' teams.** Done. Trainer nodes used to show only a
      specialty blurb from `TRAINER_SPECIALTIES`; they now show the actual roster — sprite,
      name, type chips and level per Pokémon, same layout as the gym leader tooltip.
      Took the node-keyed seeded rng option. `planTrainerTeam` (`js/game.js`) derives the roster
      from `seededRng(nodeSeed(node))` — the run seed hashed with the node id — and caches it on
      `node.trainerPlan`, which `saveRun` carries since nodes live inside `state.map`. Both the
      hover and `doTrainerNode` read that one plan, so the preview can never disagree with the
      fight, and a reload keeps the same roster.
  - [x] `getLevelForNode` now takes an optional rng (`getLevelForNode(node, rnd = rng)`). It
        draws a level in gen 1 / Tot / Tower, so without this the preview would both consume the
        run's stream *and* show a level the battle then re-rolled differently. Every other
        caller is unchanged.
  - [x] Verified the main rng stream is untouched by previewing, in both the gen 1 (rng-rolled
        level) and gen 2 (deterministic level) paths: seed, draw three, re-seed, plan and render
        several tooltips, draw three again — identical.
  - [ ] Correction to the earlier note here: this preserves the rng *stream* exactly, so
        everything else in a run is unaffected — but it does not preserve the old rosters and
        levels, which now come from the node stream instead of the run stream. Same
        distribution, different specific values. Unavoidable for any version of this feature.
  - [ ] The rare archetype with no species pool still falls back to the specialty blurb: that
        path rolls from the async encounter tables (`getCatchChoices`) and isn't previewable
        synchronously. All 15 current archetypes have pools, so this is effectively unreachable
        today.
- [x] **Types on the evolution chain in the Pokédex.** Done. The chain itself already existed —
      `buildEvoChain` (`js/data.js:1215`) walks back to the base species and returns a recursive
      `evolvesInto` tree, and `renderEvoNode` (`js/ui.js`) draws it with levels and
      `.dex-evo-branch` handling multi-branch lines, so Eevee's 8 branches already rendered.
      Each node now carries type chips under the name, same `.type-badge` treatment as the boss
      hover.
  - [x] **Dropped the per-node PokeAPI fetch** at the same time. `renderEvoNode` used to
        `await fetchPokemonById(node.id)` for every node just to get a name and sprite — 8
        round-trips to draw Eevee, and nothing at all offline. Names and types now come from the
        local bundle via `getSpeciesName` / `getSpeciesTypes`, and sprites use
        `sprites/pokemon/{id}.png` (matching the dex grid's own convention) with the bundle's CDN
        url as an `onerror` fallback. The whole chain is now synchronous: verified that all 8
        Eevee nodes render with zero network calls during the call.
  - [ ] Still open: the level label uses `node.evolvesInto[0].level` for a whole branch set.
        Verified latent, not live — all 11 entries in `BRANCHING_EVOLUTIONS` have uniform levels
        within their set, so nothing is mislabelled today. It would break the moment a branching
        line with differing levels is added.
- [x] **Pre-set which branching evolution a Pokémon should take.** Done. The choice used to be
      made only *at* evolution time; now it can be planned ahead — "this Eevee becomes Umbreon
      when it hits 20".
  - [x] Stored on the instance as `pokemon.evoChoice` (a species id), so `saveRun()` carries it
        with the run for free. Additive and optional, per the `AGENTS.md` save-shape rule.
  - [x] Set from a small badge on the team-slot, rendered only for species that actually branch.
        `⌥` when unplanned, lit `★` once planned, with a hover tooltip naming the plan. It
        mirrors the existing held-item badge exactly, including being excluded from the slot's
        drag-to-reorder gesture.
  - [x] The picker reuses the existing `#eevee-choice-overlay` and its cards — one shared
        `buildEvoChoiceCard` now serves both the live prompt and the planner — plus an
        "Ask me / decide later" card to clear the plan again.
  - [x] `showBranchingChoice` resolves immediately when the plan matches one of the branches,
        and still prompts when it doesn't. Both evolution paths benefit: the post-battle
        level-up sweep and the Moon Stone item path share that function.
  - [x] The plan is cleared on evolution in both paths — the evolved form doesn't branch, so a
        stale id would linger otherwise.
  - [x] Eviolite is checked before any of this (`js/ui.js`, `js/game.js`), so a plan can't
        override it.
  - [ ] Still open for companion mode: what an *unplanned* branching evolution should do during
        an unattended auto phase. It still prompts, which is correct for manual play but is the
        one remaining stall. Options: auto-pick the first branch, or hold the evolution until
        the next manual phase.
- [x] **Pokédex search.** Done. A search box filters the 649-entry grid live by **name** or
      **exact dex number**, on both the Pokédex and Shiny tabs (hidden on the Types tab, which
      has its own picker). Gen headers hide when nothing under them survives, and an empty result
      says so. Names match whether or not a species is caught — the card still renders as "???",
      so it answers "have I caught this yet?" without turning the grid into a spoiler list.
      Name searches wait for **3 characters** so one or two letters don't thrash the whole grid.
      A numeric query is exempt from that minimum and matches **exactly** — most dex numbers are
      1–2 digits, and substring matching made "25" return #025 plus #125, #225 and #250–259.
      No type filtering here by design: the Types tab covers that, and with only 18 types a
      type query returned a sprawl rather than an answer.
- [x] **Elite Four preview on the league node.** Done. The league node showed only
      "Elite Four & <champion>" and nothing else, in every gen. It now previews the member
      you're about to fight with a full roster, in the same format as a gym tooltip (shared
      `bossTeamRows` helper), plus a one-line "1 of 5 · then …" for who follows. Not all five
      rosters: that would be 30 Pokemon, and each of the remaining members gets its own full
      prep screen (`showElitePrepScreen`) with their roster before their battle anyway.
      Honours `state.eliteIndex`, so a gauntlet resumed mid-way previews whoever is actually up
      next. The title names the real champion in gen 1 too, instead of a generic "Champion".
- [x] **Vacuum Score on every Pokemon card.** Done. A single species rating, shown wherever you
      compare Pokemon (team hover, starter pick, catch, trade, swap), with the breakdown on
      hover. Meaningful here specifically because this game has no abilities, the usual biggest
      confounder in a stats-only rating.
      `score = max(Atk, SpA) + sqrt(HP x (Def + SpD) / 2) x 0.42 + Speed x weight`, with speed
      weighted 1.25 / 1.00 / 0.75 / 0.50 by the 105+ / 75-104 / 45-74 / <45 bands.
  - [ ] Note the source examples that came with this formula do **not** match it - their bulk
        figures run 2.8-3.3x higher, and not by a constant factor, so no single multiplier
        reconciles them. They were likely computed from stat-at-level-100 values rather than base
        stats. The ranking is identical either way (Alakazam > Mew > Tyranitar), so the stated
        formula is what's implemented; revisit only if absolute numbers ever need to match an
        external table.
  - [ ] Gen 1 runs use era-accurate stats with a **unified Special**, so there is no separate
        Sp.Def to read and the score falls back to `special` (as `getEffectiveStat` does). The
        same species therefore scores differently per generation - correct, but worth knowing.
  - [ ] It reads the instance's `baseStats`, so it includes the campaign shiny +20% but not the
        permanent star buffs (which are applied later, at `getEffectiveStat` time).
  - [ ] The speed weighting strongly favours fast glass cannons - Gengar outscores Rayquaza.
        That is inherent to the formula, not a bug, but it means the number rates sweepers above
        tanks and shouldn't be read as "which should I use".
- [ ] Wild battle contents: **undecided, leaning no.** Random encounters are a surprise in the
      original games and revealing them flattens that. Revisit once auto-play exists — it may
      matter more when a bot is choosing the path than when a human is.
- [ ] Abilities (present in the project this one was cloned from) are **not planned**. They'd
      change battle outcomes, which is the opposite of the goal here.

- [ ] **The gym tooltip shows all 6 of a leader's Pokémon, but early gyms only field 3.**
      Reported from play. `gymBuildOpts()` (`js/game.js:1103`) sets `teamSize` from
      `state.currentMap` alone — maps 0–1 → 3, map 2 → 4, map 3 → 5, maps 4+ → 6 — and
      `buildBossTeam` (`js/data.js:2002-2005`) trims to **the first `teamSize - 1` entries plus
      the last one**, since the canonical tables are written ace-last. The preview
      (`bossTeamRows`, `js/map.js:1159`, called from `getNodeLabel`'s boss branch at
      `js/map.js:1232`) renders `leader.team` with no reference to `teamSize`, so it over-promises
      by omission — the trainer tooltip right next to it is explicitly accurate
      (`js/map.js:1131-1134`). So Brock on map 0 fights Geodude, Rhyhorn, Onix; Omanyte, Kabuto
      and Graveler are shown and never appear.
  - [ ] **The subset is deterministic — no `rng()` reaches it.** The trim `return` fires before
        every rng line in `buildBossTeam`; the shuffle at `js/data.js:2010` is only reachable
        when a declared team is *smaller* than `teamSize`, which never happens for gyms (all six
        tables declare exactly 6 — `GYM_LEADERS` 240, `JOHTO_` 442, `HOENN_` 582, `SINNOH_` 1546,
        `UNOVA_` 1709, `ELITE_4` 331). So the preview can mark the real fighters from the array
        index alone, with no pre-rolling and no change to build order.
  - [ ] Mark by index, **not by level**. The rule is "first N-1 plus last"; it only looks like
        "highest level" because the tables are ordered that way. Brawly (21/21/22/23/23/23) and
        Roxanne (8/8/9/9/10/10) have level ties a highest-level rule would get wrong.
  - [ ] `bossTeamRows` is shared with the league tooltip, so the marking needs a per-call opt-in:
        `doEliteGauntlet` (`js/game.js:1370`) passes no `teamSize`, so the Elite Four always
        fields all 6, and rival/villain nodes (`js/game.js:1255-1280`) never call `buildBossTeam`
        at all. Neither should be marked.
  - [ ] `.tt-poke-row` is a plain flex row with no `position:relative` (`css/style.css:882-894`),
        and there is no per-entry badge class to reuse — closest precedents are the dim
        treatments `.party-entry--dis` (4280) and `.ach-card.locked .ach-sprite` (2245). Whatever
        is added needs a matching `#map-node-tooltip.docked` rule (`css/style.css:4500-4505`) or
        it renders at hover size on mobile.
  - [ ] Already documented correctly in `js/rules.js:140-145` ("Early gyms field a subset
        (3/4/5 members, always keeping the ace; full 6 from map 4)"), so only the preview is out
        of step — no rules copy needs changing, just this README's tooltip entries
        (`README.md:375-389`, `454-462`), which don't mention the subset.
- [ ] **The gym tooltip prints raw declared levels, which are wrong in Tot runs.** Found next to
      the above. `getNodeLabel` calls `bossTeamRows(leader.team)` with `showLevels` defaulting
      true (`js/map.js:1234`), but in `state.bothGens` runs `runGymBattle` passes
      `aceTarget = bothGensMapAceLevel(state.currentMap)` (`js/game.js:1150`), which rescales
      every level inside `buildBossTeam` (`js/data.js:1996-1999`). The league tooltip already
      guards exactly this by passing `!isTot` as `showLevels` (`js/map.js:1213`); the gym tooltip
      doesn't. Either apply the same guard or compute the shifted levels for display.


- [ ] **Gentleman and Ace Trainer never show their roster in the node tooltip.** Reported from
      play. They render `Ace Trainer / +2 Levels — Various Pokemon` with no Pokémon rows, while
      every other trainer class previews its exact team. Not a crash and not a stale comment —
      `trainerNodeLabel` (`js/map.js:1141-1145`) deliberately falls back to a specialty blurb
      when `planTrainerTeam` returns null, and `TRAINER_SPECIALTIES` (`js/map.js:341`, `346`)
      has nothing better than `'Various Pokemon'` for these two.
  - [ ] **The cause is a missing species pool, not a missing type.** No trainer class has a
        `type` field at all. `TRAINER_BATTLE_CONFIG` (`js/game.js:2463-2572`) gives each class
        `pool` / `gen2Pool` / `gen3Pool`, and `aceTrainer` (`js/game.js:2559`) and `oldGuy`
        = Gentleman (`js/game.js:2568`) are the only two with `pool: null`. They are also the
        only two missing from `ARCHETYPE_TYPES` (`js/game.js:2437-2442`), which is what Gens 4–5
        use. So `planTrainerTeam` bails at `js/game.js:2626` and the tooltip has nothing to draw.
  - [ ] **It only bites in some runs.** Gen 2 and Gen 3 populate `gen2Pool` / `gen3Pool` for both
        classes, so they preview fine there. It's Gen 1, Gens 4–5 and Tot (`'all'`) that fall
        through. Also note `js/map.js:79` blocks `aceTrainer` past `mapIndex >= 6`.
  - [ ] ⚠ **The reason it was left this way: these two roll their team at battle time off the
        main `rng()` stream.** `doTrainerNode`'s no-plan branch (`js/game.js:2676-2687`) calls
        `getCatchChoices`, whose shuffle (`js/data.js:1476-1479`) draws `rng()` once per pool
        entry — a **pool-size-dependent** number of draws, so it can't even be offset by a fixed
        amount — plus a bare `getLevelForNode(node)` at `js/game.js:2669`. Pre-rolling these at
        hover time would therefore shift the run's seed. By contrast the pooled classes are
        already free: `planTrainerTeam` builds its own `seededRng(nodeSeed(node))`
        (`js/game.js:2617`) that never touches `rng()`, and caches to `node.trainerPlan`
        (`js/game.js:2651`), which `saveRun` persists. Their preview is **exact**, not an
        approximation — tooltip and battle read the same cached plan.
  - [ ] Three ways out, cheapest first: **(a)** give the two classes explicit `pool` arrays and
        `ARCHETYPE_TYPES` entries, so the existing node-seeded path just works — the pattern the
        other 13 classes already follow, and no seed change; **(b)** derive their ids from the
        loaded BST bucket via `nodeRng`, which also means `doTrainerNode` must stop calling
        `getCatchChoices` on that branch or the stream gets double-charged; **(c)** leave
        generation alone and just say "roster unknown until the fight" instead of
        "Various Pokemon". (a) is the one that actually answers the request.
  - [ ] Note the precedent: `README.md:393-399` already records that adding the pooled preview
        preserved the rng stream but *did* change which rosters appear, and calls that
        unavoidable for any version of this feature. (a) would do the same for these two.


- [ ] **Investigate crit chance per generation.** Today it is a single flat number with no gen
      awareness at all: `critChance = 0.0625` (`js/battle.js:84`), ×1.5 damage
      (`js/battle.js:87`), raised to `0.20` by a Scope Lens (`js/battle.js:85`; Razor Claw is
      mentioned in the comment at `js/battle.js:83` but only `scope_lens` is actually checked —
      worth confirming whether that is a bug or a stale comment).
  - [ ] Establish what the real games actually did per gen, and **verify it rather than trusting
        recall** — the shape to check is that Gen 1 derived crit rate from base Speed rather than
        using a flat rate, that Gen 2 moved to a stage-based system around 1/16, and that later
        gens kept a fixed base that was lowered again in Gen 7. Numbers unconfirmed; that is the
        investigation.
  - [ ] There is already precedent for per-gen mechanics to hang off: `applyEraStats()` /
        `getStatsEra()` give each run's gen its own stat era, while the type chart deliberately
        stays modern 18-type. A per-gen crit table would follow the stats precedent, not the
        type-chart one.
  - [ ] Related, same investigation: `js/rules.js:275` documents that **crits do not ignore stat
        stages** here, which differs from the real games. Decide whether that is intentional
        divergence or another thing to align.
  - [ ] Note any change here alters battle outcomes, so it affects the auto-play difficulty read.
        Worth holding until auto-play's baseline is measured.
- [ ] **Make "Critical hit!" and "Super effective!" linger longer.** They currently flash past.
  - [ ] The duration is **in CSS, not JS** — `spawnHitBanners` (`js/ui.js:3438`) is deliberately
        fire-and-forget so the banner plays simultaneously with the HP tween. The timings are
        `.hit-banner { animation: hit-banner-pop 1.45s ... }` (`css/style.css:4527`) and
        `.hit-banner::after { animation: hit-banner-shine 1.45s ... }` (`css/style.css:4539`).
        **Both must change together** or the shine desyncs from the banner it sits on.
  - [ ] For reference, `.dmg-number` already runs 2s (`css/style.css:3954`), so the banners are
        currently the shorter of the two; matching or exceeding it is a reasonable target.
  - [ ] Separately, the text line `showBattleHitMessage` (`js/ui.js:3534`) auto-hides after
        `Math.max(400, 1500 / battleSpeedMultiplier)` — that one *is* in JS and scales with speed.
  - [ ] ⚠ **This is a no-op under auto-play as it stands.** `spawnHitBanners` returns early when
        `battleSpeedMultiplier > 2` (`js/ui.js:3439`), and auto battles run at `SKIP_SPEED = 3`
        — so the banners never render at all in exactly the mode where you are only watching.
        Making them linger is pointless until that threshold or the idle speed is addressed,
        which is the deferred "dedicated idle speed" item in Phase 3.


- [ ] **Keep the menus always visible, the way the Pokédex button is.** Reported from play.
      Today the map screen has two layout-exclusive button clusters — `.map-header` is mobile-only
      and `.map-actions` desktop-only (`css/style.css:753`, `1606`, `index.html:143-157`) — and
      other surfaces (team bar, item badges, perk badges) only render inside `#map-screen`, so
      they vanish the moment `showScreen` swaps to a battle, catch or item screen.
  - [ ] Scope to confirm with the user: which menus. Most likely the team/items/perks readouts
        rather than the Pokédex/Achievements/Settings icons, which already persist on the map.
  - [ ] The pattern to copy is the one the auto-play indicator already uses: a body-appended
        fixed element outside every `.screen`, since `showScreen` (`js/ui.js:111`) only toggles
        `.screen` elements and leaves body-level nodes alone. `#auto-status` is a working
        precedent in this repo now.
  - [ ] Watch the compact-layout work in Phase 2: `#map-container` and the `100vh` screens are
        already the hard constraint there, and anything made permanently visible competes for
        the same space.

- [ ] **Fully unattended runs black out constantly — the team never grows.** Confirmed in
      testing and by the player. Catch nodes are stops, so auto plays the entire campaign with
      the starter alone; a test run reached the first gym at a solo Lv14 and lost, and early
      gyms already field 3 Pokémon. No level knob fixes being outnumbered 3-to-1.
  - [ ] This is the decision to make before any easy-mode level tuning. Options, cheapest first:
        **(a)** an opt-in "auto also catches" setting that picks a catch target by the same kind
        of deterministic policy `chooseAutoNode` uses — it breaks the "never spend a decision"
        rule on purpose, and is the only option that makes unattended runs actually viable;
        **(b)** front-loading catch nodes — **shipped on main**: maps 1–2 now roll double catch
        weight (`EARLY_CATCH_MAPS`, `js/map.js`) and centres are guaranteed mid-map as well as
        near the boss, so the team can be built in one early burst of input. Whether that alone
        is enough for an unattended run is now a measurement, not a design question;
        **(c)** the easy-mode level cap (+2), which helps the starter survive but does not solve
        the numbers.
  - [ ] Note (a) and (b) compose: front-loading decides WHEN you are asked, (a) decides whether
        you are asked at all.


### Bigger features

- [ ] **Daycare — store up to 2 Pokémon and retrieve them, held at the team's median level.**
      The levelling rule is the interesting part: a stored Pokémon tracks the **median level of
      the current team**, so parking something is neither a punishment nor a way to bank a
      low-level mon and collect a free carry later. It cleanly solves the problem Bill's PC was
      filed against — today a catch past `state.maxTeamSize` is a permanent deletion
      (`showSwapScreen`, `state.team.splice(idx, 1, newPoke)`) — while staying bounded at two
      slots rather than an unlimited box.
  - [ ] Decide where it is reachable: a node type of its own, attached to Pokémon Centers
        (`doPokeCenterNode`), or at map start (`startMap`), which is already a natural pause with
        a full heal. Map-start is the best fit for companion mode, same argument as Bill's PC.
  - [ ] Decide what "median" means on an even-sized team, and whether retrieval re-levels on the
        way out or the stored mon tracks continuously. Continuous tracking is simpler to explain
        and harder to game.
  - [ ] Additive state only — `state.daycare: []` with a default. `AGENTS.md` is explicit that
        changing the `state` shape breaks existing saves.
  - [ ] Overlaps with **Bill's PC** below; these are probably one feature, not two. Decide which
        shape to build before starting either.

- [ ] **Research the exact scope of adding abilities, as the original pokelike has.** Research
      task, not a build task — the answer is a written scope, not a PR. The whole game assumes
      their absence: `js/ui.js` says so in as many words where the Vacuum Score is defined
      ("useful here because this game has no abilities — the usual biggest confounder in a
      stats-only rating"), and `battle.js` is a single engine with no hook points for
      on-switch / on-hit / passive effects.
  - [ ] What to answer: how many abilities would actually be needed for #1–649 and whether a
        partial set is coherent; where the hooks go in `runBattleRound` / `executeTurn`; what it
        does to the Tower's seeded replays (`AGENTS.md` warns the auto-path rng/event order is
        load-bearing); whether `pokedex.json` carries ability data already or it needs a new
        bundle; and what it invalidates — the Vacuum Score, every boss roster that was tuned
        without them, and the difficulty numbers in this README.
  - [ ] Worth pricing the smallest coherent version too: abilities on bosses only, or a
        hand-picked set of ~20, rather than all of them.

- [ ] **Poké Marts — buy items with gold earned from trainers and gym leaders,** as the original
      pokelike has. This is the "shop" idea below, with the currency question answered: gold from
      beating trainers and leaders, rather than a new run-local currency or habitium.
  - [ ] The case for it is already written up under *Shops* below — a shop makes healing
        **choosable** rather than a lucky roll, which is the actual complaint. Read that entry
        first; this one only settles the currency.
  - [ ] Decide the payout table (trainer / rival / gym / Elite), where marts appear (own node
        type, or attached to Pokémon Centers), and whether they sell held items or consumables
        only. Payouts want to line up with the existing XP ladder — trainer 2, rival 3, gym 3.
  - [ ] Additive state — `state.gold` with a default, for the same save-shape reason as above.

- [ ] **Reach the menu from any screen.** Today `showScreen(id)` swaps one `.screen` for another
      with no persistent chrome, so the Pokédex, team and gym-leader preview are unreachable from
      exactly the screens where you need them — choosing what to catch, what to swap out, what to
      trade. That's a decision made blind for no reason: the information is all local and already
      rendered elsewhere.
  - [ ] Likely shape: a small persistent button cluster outside the `.screen` divs (the battle
        anim canvas already lives outside them at `index.html`), opening the existing modals
        rather than new screens. `openPokedexModal(initialTab)` already takes a tab argument.
  - [ ] Catch is the motivating case — you want the gym-leader roster and your own team side by
        side while picking. The gym tooltip already renders that roster via `bossTeamRows`.

- [x] **Trades offer a choice.** `doTradeNode` now rolls three named offers once per node
      (persisted in `state.savedTrade`, so a reload can't reroll them), you pick one, then pick
      who to give. The +3 level rule (+5 with Master Haggler) is unchanged.
  - [x] Species that evolve by trading (`TRADE_EVO_IDS` in data.js) are drawn at 2x weight
        (`TRADE_EVO_OFFER_WEIGHT`). Measured per offer slot, Gen 1: ~10%→16% on map 1,
        ~27%→44% on maps 2–3, ~6%→11% on map 6.

- [ ] **Shops — and healing scarcity generally.** Design intent worth recording: the upstream
      game is reportedly a 200–400 run grind for a single regional win. That is not the goal
      here, so difficulty knobs are being turned deliberately rather than preserved.
      Healing is the sharpest one, and it's scarce for a measurable reason:
  - [ ] **Item nodes shuffle healing in with equipment, unweighted.** `doItemNode`
        (`js/game.js:1756-1792`) builds `[...heldAvailable, ...usableAvailable]`, Fisher-Yates
        shuffles it and takes 3 (4 with the Treasure Eye perk). `ITEM_POOL` has **37** held
        items against at most **6** usables, so any specific consumable is roughly a **3/38 ≈ 8%**
        offer per item node. Healing is also conditionally in the pool at all — `full_restore`
        only when someone is damaged, `max_revive` only when someone is fainted — so the moment
        you most need one, it's still an 8% roll.
  - [ ] **Pokémon Centers are never rolled.** `pokecenter` is weight **0 on every layer** of both
        `NODE_WEIGHTS` and `GEN2_NODE_WEIGHTS`. They exist only as forced placements on two
        layers — one mid-map, one on the last content layer (`js/map.js:169-190`). So per map the
        healing is: the arrival full-heal, a mid-map centre, a pre-boss centre, and whatever
        consumables happened to drop.
  - [x] **Those two layers now hold two Centres each, not one.** A route takes exactly one node
        per layer, so the healing per run is unchanged — but with a single Centre column the only
        viable line down a map was whatever threaded to it, and every other decision was
        subordinate. Measured over 4000 generated maps: both Centres were reachable on **93.8%**
        of maps before and **100%** after, and the best route that still takes both Centres went
        from **3.45** catch nodes to **3.96** on maps 3+ purely from the freed-up routing. A route
        still can't collect more than two Centres, because they live on two layers only.
  - [ ] **A shop is the better fix than drop weights.** Weighting consumables up makes healing
        more likely; a shop makes it *choosable*, which is the actual problem — you want the
        potion on the node where you're hurt, not on a lucky roll three nodes earlier. It also
        gives a currency a reason to exist, which matters if habitium ever funds anything on the
        World of Real Life side (see Phase 6).
  - [ ] Open questions if this gets built: what currency (a new run-local one, or habitium
        spent through `claim-boss-loot`?), where shops appear (their own node type, or attached
        to Pokémon Centers?), and whether they sell held items too or consumables only.
  - [ ] Note the league is already covered — all five battles happen inside the boss node, so no
        map-level healing could ever reach them. That's why they got an explicit full-heal rather
        than a pacing tweak.

- [x] **Maps 1–2 roll double the catch nodes.** Reported from play: runs were being lost on the
      second gym because the first map offered essentially one other Pokémon, and a map-1 team is
      often the wrong type answer to gym 2 — difficulty hidden behind a roll the player never got
      to influence. `pickType` already closes over `mapIndex` (it uses it for legendaries), so
      `w.catch *= 2` for `mapIndex < 2` (`js/map.js`). Campaign only: the Tower's map indices are
      its own and it halves catches deliberately. From map 3 on you normally have a full team and
      the rate reverts.
  - [x] **Nuzlocke shares the early-map boost.** It otherwise zeroes `w.catch` entirely; it now
        does that only from map 3 on. The coverage problem is strictly worse in a mode where a
        loss is permanent. Note Nuzlocke lands slightly *above* Normal on maps 1–2 (5.76 vs 5.46
        catch nodes on a best route that still heals twice), because its layer-1 pair is two
        Catch nodes rather than Catch + Battle, so the first catch is guaranteed rather than a
        choice against the opening fight.
  - [x] Measured over 4000 generated maps, counting the best route that **also takes both
        Centres** (healing isn't optional, so that's the route a player actually walks): maps 1–2
        went **3.45 → 5.46** catch nodes in Normal and **1.00 → 5.76** in Nuzlocke. These are
        ceilings, not typical routes — a real route also wants trainers, items and tutors — so
        treat the ratio as the signal, not the absolute.
  - [ ] **Open: the layer-1 pair is still Catch + Battle in Normal.** Making both Catch on maps
        1–2, as Nuzlocke already does, is the next lever if this still plays thin. It costs the
        opening battle's XP, which is why it wasn't taken here.

- [ ] **Bill's PC — store and retrieve Pokémon.** Today a full team makes catching destructive:
      `showSwapScreen` (`js/game.js:1620`) asks which member to replace, and the replaced one is
      **gone permanently** — `state.team.splice(idx, 1, newPoke)`, with only its held item
      returned to the bag (`js/game.js:1686-1689`). There's nowhere to put a Pokémon you might
      want later, so every catch past `state.maxTeamSize` is a deletion.
      Access points, per the idea: Pokémon Centers (`doPokeCenterNode`, `js/game.js:2075`) and/or
      the start of a map (`startMap`, `js/game.js:652`). Map-start is the better fit for
      companion mode — it's already a natural pause point with a full heal, and it lands in the
      manual phase rather than interrupting the auto phase.
  - [ ] UI precedent already exists: the Hall of Fame starter picker is a box grid using
        `.pc-slot` / `.pc-slot-name` / `.pc-slot-lv` (`js/game.js:535-578`, `css/style.css:392`).
        A run PC can reuse that styling rather than inventing one.
  - [ ] Storage lives on `state` (e.g. `state.pc = []`), so `saveRun()` carries it — additive
        and optional per the `AGENTS.md` save-shape rule. Watch the size: `poke_current_run`
        is also what syncs to the cloud, and the dex was deliberately slimmed to shrink that
        payload, so a PC wants the same treatment (ids and the few mutable fields, not whole
        instances) or a cap on box size.
  - [ ] **Decide the Nuzlocke rule first.** Permadeath is the mode's whole point, and a PC is an
        obvious dodge — box a Pokémon before a risky fight and it can't die. Options: no PC in
        Nuzlocke at all, deposit-only (no retrieval mid-run), or boxed Pokémon still die when
        the run wipes. `state.nuzlockeMode` already gates several features this way.
  - [ ] Knock-on: `showSwapScreen` becomes "swap into the PC" rather than "discard", which also
        softens the catch-with-full-team decision generally — a balance change worth a look,
        since it makes catching strictly less costly.

### Known bugs & cleanups

- [x] **Shiny +20% to every base stat now applies in every campaign gen.** Done. It was gated on
      `gen2Mode`, so only Gen 2 runs got it, and evolving or Mega Evolving silently replaced the
      boosted stats with plain ones. `withShinyBoost` (`js/data.js`) is now the single rule, used by
      `createInstance`, both evolution paths and `applyMegaForm`. The Battle Tower is excluded:
      shinies already count double toward trait tiers there.
- [ ] **`state.starterWasShiny` is dead.** Written at `js/game.js:639`, read nowhere. Either
      wire it up or delete it.

- [x] **Move tutors upgrade every move, not one.** Done. Inherited from the game this was
      cloned from, where a Pokémon had a single move so "upgrade the move" was a non-choice;
      here a Pokémon gets one move per type, so dual-types were silently getting half a tutor.
      `doMoveTutorNode` now upgrades every move still below max tier instead of calling
      `pickMoveToUpgrade`, and the notification names all of them
      ("Bulbasaur learned Solar Beam and Acid Spray!"). `pickMoveToUpgrade` stays — the
      usable-item/TM path at `js/game.js:2012` still uses it — but it's no longer reachable
      from a tutor node, which removes one of the Phase 3 blocking-input points. Copy updated in
      the tutor modal and in `js/rules.js` (both the LLM spec and the player-facing rules).
      Verified all four branches: dual-type upgrades both, single-type upgrades one with
      singular phrasing, a fully-maxed Pokémon still shows "Mastered!" with no button, and a
      half-maxed dual-type advances only the move below cap without overflowing the other.

- [x] **Metronome removed entirely.** Done. In the real games Metronome is a *move*, not a held
      item; here it existed only because the game this was cloned from gave each Pokémon one
      move, and forcing a dual-type onto its second type was the only way to reach that type.
      This version gives every Pokémon one move per type, so the swap was dead in the
      interactive path (`getMovesForPokemon` never consulted `heldItem`) and actively harmful in
      the auto path (`getBestMove` forced the non-default type with no regard for the defender).
      Stripping the swap left a plain ×1.2 damage item — an exact duplicate of Wide Lens — so
      the item itself went too.
  - [x] Removed from `ITEM_POOL` and the damage hook in `damagePipeline`.
  - [x] Save migration: `stripRetiredItems` (`js/data.js`) drops retired items from the bag and
        from held slots on `loadRun`, so an in-progress run can't keep an inert item still
        advertising "+20% damage". The Battle Tower shares `state.team` / `state.items`, so it's
        covered by the same call.
  - [x] `sprites/items/metronome.png` kept — Hall of Fame entries store their teams' held items,
        so historical records still render the sprite rather than falling back to the emoji.
- [ ] **Life Orb recoil and Shell Bell healing only apply to the player** (`js/battle.js:392`
      and `:410`, both gated on `side === 'player'`). These are the only two item effects in the
      file gated that way, and they skew in opposite directions: an enemy holding Life Orb gets
      the ×1.3 damage with **no recoil** (gym leaders do hold it — `js/data.js:271, 315, 348,
      359`), while an enemy holding Shell Bell gets no healing. The inconsistency suggests an
      oversight rather than a deliberate rule. Decide whether both should be symmetric.
- [x] **Cyrillic homoglyph in `getMoveTierForMap` renamed to ASCII.** Done. The function was
      spelled with a Cyrillic Te (U+0422) in place of the Latin T, consistently at every site,
      so it worked — but typing the name normally gave an undefined function, and grepping for
      `MoveTier` silently missed all of it, which is especially nasty next to the genuinely
      Latin `getMoveTier` / `upgradeMoveTier` right beside it.
      It was **9 sites, not the 5 an earlier truncated grep suggested**: the definition in
      `js/data.js` plus 8 call sites in `js/game.js`. A full scan of `js/`, `css/` and
      `index.html` for the Cyrillic and Greek blocks now reports zero homoglyphs anywhere.

- [ ] **The enemy AI double-switches after a KO. Diagnosed — two causes, compounding.**
      Reported from play, and confirmed in code. When the enemy's active faints, the replacement
      at `js/game.js:3118-3124` is a blind `eTeam.findIndex(p => p.currentHp > 0)` — **first
      alive, no scoring at all** — even though `chooseEnemyAction` (`js/game.js:3042`) has a full
      candidate-scoring switch brain right beside it. Then, separately, that replacement
      **never sets `enemySwitchedLast`** (it's only assigned in `io.enemyAction`,
      `js/game.js:3095-3099`). So the next round runs `chooseEnemyAction` with
      `switchedLast === false`, the `aboutToDie && !switchedLast` guard at `js/game.js:3050`
      — which exists precisely to stop back-to-back switches — doesn't fire, the freshly sent
      first-alive mon is indeed about to die, and it switches again. Not a bluff: a bad pick
      followed by a guard that was bypassed.
  - [x] **Decided: fix the flag only, leave the replacement pick dumb.** Set
        `enemySwitchedLast = true` after a forced replacement and stop there. The other half
        considered — scoring the replacement with `chooseEnemyAction`'s own
        `(survives ? 1000 : 0) + outgoing - incoming` — was **rejected**: the opponent is allowed
        to misplay, and making it pick better is a difficulty increase nobody asked for while
        auto-play is still unproven. After the fix the enemy still sends in a possibly-bad
        first-alive pick and may still stand in and die. It just won't burn a turn switching
        straight back out.
  - [ ] This is a one-turn suppression, not a switching nerf: the `aboutToDie && !switchedLast`
        guard (`js/game.js:3050`) already gives every voluntary switch the same one-turn
        cooldown, and `io.enemyAction` (`js/game.js:3095`) already sets the flag for those. The
        forced-replacement path is the only one that skips it.
  - [ ] ⚠ Still a slight difficulty increase, since the double-switch currently donates the
        enemy a wasted turn. Small, but it should land alongside or after easy-mode work rather
        than before it.
  - [ ] **Separate, and on the player's side:** auto-mode's own KO replacement is the same blind
        first-alive pick (`js/game.js:3127`), and `aiPlayerAction` (`js/game.js:3019`) never
        switches at all except on total type immunity. Improving those helps the player and does
        not touch opponent difficulty — track it with the Phase 5 auto-AI item, not here.
  - [ ] ⚠ **Precondition on that upgrade: the hole is in the forced-replacement paths, not in
        the switching brain.** Porting `chooseEnemyAction`'s logic to the player side as-is would
        reproduce this exact double-switch on the player's own team. `enemySwitchedLast` is
        declared at `js/game.js:3085` and set in exactly one place, `io.enemyAction`
        (`js/game.js:3097`); **there is no `playerSwitchedLast` at all**, because
        `aiPlayerAction` has no switching logic that would read one. So the player upgrade needs
        the flag *and* its discipline added together: declared beside `enemySwitchedLast`, set in
        `io.playerAction`, and set after the forced replacement at `js/game.js:3127` — the same
        line the enemy fix adds at `js/game.js:3118-3124`.
  - [ ] **Ship the two as a pair.** The enemy flag fix makes the game slightly harder and the
        player-AI upgrade makes it easier. Landing either alone moves difficulty in one direction
        right when auto-play is being judged on whether it can clear a run at all, which would
        poison exactly the measurement the auto work needs.


## Disclaimer

Unofficial fan-made project. Not affiliated with, endorsed by, or
sponsored by Nintendo, Game Freak, or The Pokémon Company.
Pokémon and related names and characters are trademarks of their
respective owners.

Fork of [pokelike.xyz](https://pokelike.xyz/).
