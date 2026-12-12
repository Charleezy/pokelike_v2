# Idle auto-play (campaign) — design

Date: 2026-12-03
Status: design — builder-checked, awaiting sign-off
Scope: `js/game.js`, `js/ui.js`, `js/map.js`, `js/data.js` (settings defaults), `css/style.css`,
`index.html`, `README.md`, `js/rules.js`

## Intent and why

The campaign can't currently play itself. Every battle takes the interactive path and every node
needs a click, so you can't start a run, look away, and come back to it having made progress.

The goal is a **toggle** that, while on, plays the campaign hands-off in the foreground: it
resolves battles with the AI that already exists for the player's side, walks the map picking
nodes itself, and **stops and tells you why** whenever the next step is a real choice. Flip it
off and manual play is exactly what it is today.

This is the browser-foreground slice of the README's *Phase 3 — idle auto-play*. It is a
prerequisite for the transparent desktop companion (Phases 1–2) and the pomodoro cadence
(Phase 4), but deliberately depends on neither — it has to be useful and testable in a plain
browser tab first.

## Goals

1. A persistent Auto toggle. While on, no clicks are needed to go from the start of a map to the
   boss, as long as the path is made of nodes auto can resolve.
2. Battles resolve themselves — move choice, voluntary switches, KO replacements, and every
   post-battle Continue.
3. Auto **stops** at anything that needs a human choice, with a visible reason naming what it's
   waiting on.
4. It **resumes by itself** once that choice is made. The player never re-toggles.
5. Manual play is unchanged when the toggle is off, and existing saves keep loading.

## Non-goals

- The Tauri desktop shell, transparency, click-through and the compact layout (Phases 1–2).
- The pomodoro cadence and its timed input window (Phase 4). Auto stops when it needs a human;
  it does not stop on a clock.
- Battle Tower. It has its own auto driver and its own state (`poke_endless_state`).
- A dedicated idle speed, or raising `SKIP_SPEED` past 3. **Explicitly deferred by the user**
  ("I don't care too much about a speed cap yet"). Battle pacing stays as it is.
- Auto-resolving the interactive nodes — catch, item, mega, move tutor, trade, shiny, legendary.
  Those *are* the decisions we stop for; auto-resolving them is the opposite of the point.
- Difficulty tuning for auto-play (Phase 5), including fractional wild XP and gym roster sizes.
- Route pre-planning UI (approach C below).

## Anti-goals

Things that would make this a failure even if it technically works:

- **A silent stall.** Auto stops with no banner, no reason, and no way forward but a reload.
- **Spending a decision the player wanted.** Auto must never consume a catch, draft a perk,
  pick an evolution branch, or release a team member.
- **Throwing a run away stupidly.** Walking a half-dead team past an accessible Pokémon Center
  into a gym is the specific failure to avoid.
- **Perturbing the run.** Auto must not change battle mechanics, and must not consume `rng()` —
  a run played with auto on and one played by hand from the same seed should diverge only
  because different *choices* were made, never because the driver burned entropy.
- **Breaking saves.** No change to the shape of `state`.

## Constraints

From `AGENTS.md` and the codebase:

- No build, no package manager, no tests, no linter. Classic scripts in one global scope, and
  **load order in `index.html` is load-bearing**: `data` → `map` → `battle` → `endless` → `ui`
  → `game` → `rules` → `cloud-save`. A helper used by `game.js` must be defined no later than
  `game.js`.
- Game logic uses `rng()` (mulberry32, seeded and saved with the run), never `Math.random()`.
- Changing the shape of `state` breaks existing saves, so **the toggle does not live in
  `state`**. It goes in the `getSettings()` localStorage blob (`js/data.js:850`), next to the
  existing `endlessAuto`.
- `runGeneration` (`js/game.js:17`) is the reset-safety token: capture it before async work and
  bail when it changes. The driver must follow the same pattern.
- `runBattleScreen`'s promise **never resolves** when a battle is aborted by a new run. That is
  by design. The driver must not assume a node's promise always settles.
- `_battleAuto` is reset to `false` on every interactive battle entry (`js/game.js:3235`), so a
  flag set before the battle will not survive into it.
- `_nodeClickBusy` (`js/game.js:791`) already guards node re-entry and must be respected.

## Approaches considered

**A — sticky auto-battle.** Make `_battleAuto` follow a toggle instead of resetting per battle,
and auto-advance the post-battle screens. The player still clicks every node.
*Rejected as the end state* — it's a fraction of the work but it isn't idle; you're still
clicking every twenty seconds. **Kept as the first implementation checkpoint**, because it's a
strict subset of B and is independently useful.

**B — auto-battle plus auto-pathing, stopping at decisions. CHOSEN.** A driver wrapped around
`showMapScreen()` picks the next node by policy and calls `onNodeClick()` directly, and stops
when the way forward needs a human.
*Trade-off:* costs a pathing policy, a stop/resume surface, and care around re-entry, and a bad
policy can lose runs. Buys genuine hands-off stretches — typically a whole map.

**C — pre-planned route.** The player traces a path up the map and auto executes exactly that.
*Rejected.* Most UI work of the three, and it fights `?` nodes: those resolve into a concrete
type only when clicked, so a planned route can become a route into something the player would
never have picked. B already behaves like "choose a route, then it goes auto" wherever a branch
genuinely matters, because it stops instead of guessing.

The user chose B, with A as a checkpoint.

## The core insight this design rests on

Auto never has to pre-judge a node perfectly, because **every stop point is already an
interactive screen or modal that advances the flow when a human clicks it.**

So the driver's job is only: prefer nodes it can finish alone; and when it ends up somewhere
that needs a person, stop and say so. It cannot deadlock, because the manual way out always
exists and is already wired. That is what makes B tractable without an auto-resolver per node
type, and it's why the two awkward cases below need no special machinery:

- **`?` nodes** resolve to a concrete type only inside `onNodeClick` (`resolveQuestionMark`,
  `js/game.js:866`), persisted to `state.savedQuestionResolve`. If a `?` turns out to be a
  catch, auto simply finds itself on the catch screen and stops there. Identical to a human
  having clicked it.
- **Event nodes** that open a `showGbaDialog` — `mini_boss` (Fight / Back away) and
  `wonder_trade` (Trade / No) — block on an unbounded promise *after* entry. Same handling:
  auto stops with the dialog on screen, the player answers, play continues.

## The design

### 1. The toggle

- `getSettings()` (`js/data.js:850`) gains **`campaignAuto: false`**. Defaulted, so old
  localStorage blobs keep working.
- A row in the existing settings panel (`js/ui.js:4838-4844`), worded as campaign auto-play.
- **My call:** also surface it as a control in the map header (`index.html:143-157`), so it can
  be flipped without opening settings. This is the *toggle only* — the stop-reason indicator is a
  separate element, deliberately not in the map header. See §6.
- The existing in-battle **▶ Auto** button (`js/ui.js:3749`) stays a one-off for the current
  battle and must **not** write the setting.

### 2. Battles (checkpoint A)

- At `js/game.js:3235`, where `_battleAuto` is reset, set it from the toggle instead of to
  `false`. That one line already buys: `awaitPlayerAction` falling through to `aiPlayerAction`
  (`js/ui.js:3719`), auto KO replacement (`js/game.js:3126`), auto Continue on the deadlock and
  defeat paths (`js/game.js:3270`, `3384`), and win-path auto-advance via `skipAll`
  (`js/game.js:3295`).
- `aiPlayerAction` (`js/game.js:3019`) is the player-side brain and is used as-is: it switches
  when the active can't affect the enemy and a benched mon can, otherwise attacks with
  `bestMoveVs`. No new battle AI in this change.
- Two more screens auto-advance while the toggle is on:
  - `#btn-next-map` on the badge screen — its `advance()` closure, `js/game.js:3409`.
  - `#btn-elite-prep-continue` — `showElitePrepScreen`, `js/game.js:1309`.
- **Not** auto-advanced: the perk draft that `advance()` awaits (`showPerkDraft`,
  `js/game.js:2374`). That's a decision — auto stops.

### 3. Node classification

One table, in one place, mapping resolved node type → `enter` or `stop`:

- **Enter:** `battle`, `trainer`, `boss` (gym / league), rival / Silver, `pokecenter`, `event`.
- **Stop:** `catch`, `item`, `mega`, `move_tutor`, `trade`, `shiny`, `legendary`.
  `legendary` stops because it ends in `showSwapScreen`; `mega` routes through `doItemNode`.
- **`?`:** enterable, but ranked below every known-safe node, so it's entered only when nothing
  better is accessible. See the insight above for why this is safe.

`doPokeCenterNode` (`js/game.js:2090`) already auto-advances with no input, and most
`doEventNode` branches call their `done()` closure directly.

**Event nodes are entered without an allow-list, by intent.** The self-resolving branches —
fountain, berry_bush, rare_candy, escape_rope, free_tutor, wounded_mon, egg, thief — offer the
player no choice when a human clicks them either, so entering one spends nothing the player was
asked about. `thief` costing a bag item and then starting a battle is the event firing, not a
decision being taken. `mini_boss` and `wonder_trade` open a dialog and are covered by the stop
behaviour above.

### 4. The driver

Wrap `showMapScreen()` (`js/game.js:685`) — every node completion funnels through it.

After the existing body runs (so the map has rendered and `saveRun()` has happened), if the
toggle is on and `!state.isEndlessMode`, schedule **one** step on a short delay, so the player
can see the map move and can toggle off mid-run.

The step:

1. Bail if `runGeneration` differs from the value captured when it was scheduled.
2. Bail if the toggle went off while it waited.
3. Bail if `document.querySelector('.screen.active')?.id !== 'map-screen'` — something else is up.
4. Bail if `_nodeClickBusy`.
5. `getAccessibleNodes(state.map)`, drop visited ones, and run the policy (§5).
6. A pick → `onNodeClick(pick)`. No pick → stop with a reason.

Notes for the builder:

- A module-level pending flag keeps two scheduled steps from stacking. `showMapScreen()` also
  fires from `startMap` and from the deadlock retreat (`js/game.js:3177`); both are legitimate
  "we are on the map now" moments and need no special case beyond that flag.
- **Stopping does not clear the setting.** Auto stays on and is re-armed by the next
  `showMapScreen()`, which is exactly when the player has finished the thing it stopped for.
- There is no retry timer. If a step finds nothing enterable it stops and waits for the next
  `showMapScreen()`, so a blocked map cannot spin.

### 5. Pathing policy

Ranked, deterministic, and **it must not call `rng()`**:

1. If the team needs healing and a `pokecenter` is accessible, take it. (Threshold left to the
   builder — see §9.) This is the only HP-aware rule, and it exists to kill the specific
   anti-goal of walking a half-dead team *past a Center it could have used*.
   **Auto never stops over HP — user's decision.** When the team is hurt and no Center is
   reachable, auto keeps fighting, bosses included. Centers are rare (`pokecenter` has weight 0
   in `NODE_WEIGHTS`; only the two forced ones appear per map), so an HP-based stop would fire
   constantly and destroy the idle time this feature exists to buy. Lost runs are the accepted
   cost, absorbed by retry-on-wipe where it's enabled.
2. Otherwise prefer, in order: `trainer` → `battle` → `event` → `?` → `boss`.
   `trainer` outranks `battle` because the XP table already favours it heavily (trainer grants
   2 levels, wild grants 0 — `js/game.js:1086`).
3. Never pick a stop-type node.
4. Ties break deterministically — lowest node id, not a roll. Deliberate, per the anti-goal
   about entropy.

**My call:** auto *enters* boss nodes rather than stopping before every gym, because stopping
there would make most maps non-idle. The boss layer is usually the only thing accessible anyway,
so the ranking rarely matters. If this turns out to lose runs, a "pause before gyms" setting
belongs in the Phase 5 tuning pass, not here.

### 6. Stop reasons, surfaced

A **persistent, body-appended fixed element** — not a toast, and deliberately **not** in the map
header. Most stops happen on a screen that isn't the map: the perk draft, the branching-evolution
prompt and the catch / item / swap / trade screens all replace it. `showScreen` (`js/ui.js:111`)
only toggles `.screen` elements, so a body-appended overlay survives the switch the way
`#item-equip-modal` and `#gba-dialog-overlay` already do. An indicator in the map header would be
invisible for exactly the stops that most need explaining. `showMapNotification` (`js/ui.js:4389`)
is transient and is the wrong tool here.

Two states: running, and paused-with-a-reason naming what it's waiting on.

The reason gets set from two kinds of place: **the driver**, when a step finds nothing it can
enter; and **the blocking paths the driver never sees** — `showPerkDraft` (`js/game.js:2374`) and
`showBranchingChoice` (`js/ui.js:4560`), which set a reason on entry and clear it on resolve. The
reason also clears when a driver step succeeds and when the toggle goes off, so a stale reason
can't outlive the thing it described.

Cases that must produce an honest reason:

- Every accessible node is a stop type.
- A perk draft is open.
- A branching evolution with no pre-set plan is prompting. This one fires from the post-battle
  level-up sweep (`showBranchingChoice`, `js/ui.js:4560`), not at a node boundary, so auto can't
  stop *before* it — the driver simply never gets scheduled until it's answered. No new
  machinery; the banner just has to say so. The pre-set evolution plan already resolves the
  common cases via `pokemon.evoChoice` (`js/ui.js:4564`).

### 7. Ending a run

**User's decision: auto retries areas, but stops when the run itself ends.**

- **Area wipe with retry-on-wipe enabled** — auto advances it, **but at most 3 times in a row.**
  `showLevelRetryScreen` (`js/game.js:3474`) binds `#btn-retry` to `retryCurrentMap`
  (`js/game.js:3452`); auto clicks it. The run continues, so this is not an ending.
  `retryCurrentMap` restores the team and items from `state.mapStartSnapshot` (taken at
  `startMap`, `js/game.js:670`), reseeds the rng for a **fresh layout**, and re-heals — so a retry
  can never hard-loop on one unwinnable fight the way a per-battle retry would. What it *can* do
  is burn hours re-attempting a floor the team cannot clear.
  So: **when `state.mapRetries` (`js/game.js:677`, already maintained) reaches 3, auto stops**
  with a reason naming the floor and the attempt count, and hands the decision back. The player
  clicking Retry themselves resets nothing — auto resumes and the counter keeps climbing, so a
  deliberate fourth attempt still plays out automatically. The count resets on reaching a new
  map, because `startMap` zeroes it.
- **True game over** — auto stops. `doGameOver` (`js/game.js:3438`) needs no click: it clears the
  save and calls `initGame()`, landing on the title screen. Nothing more is needed to make auto
  stop there, because the driver only ever arms from `showMapScreen()` and the title screen isn't
  it — but the indicator must flip to a paused state saying the run ended, or the player comes
  back to a title screen with no explanation.
- **Victory** — auto stops. It must **not** click `#btn-play-again` on the win screen
  (`showWinScreen`, `js/game.js:3506`). Hall of Fame needs no click; `saveHallOfFameEntry` is
  already called automatically at `js/game.js:3535`.
- The toggle **stays on** through all of this. A new run started afterwards picks auto straight
  back up, which is wanted; auto-starting that run itself is not.

### 8. Loose ends inside scope

- **Tutorial overlay.** `showMapScreen` opens it when `poke_tutorial_seen` is unset
  (`js/game.js:728`) and it blocks on a click-anywhere. **My call:** when the toggle is on,
  treat it as seen and skip it. It isn't a gameplay decision.
- **Auto does not use bag or usable items.** No potions, no rare candies, no TMs. Spending a
  consumable is a decision, and `openUsableItemModal` (`js/game.js:1940`) is a map-side modal
  that would be a stop regardless. The existing automatic Escape Rope application on the loss
  path (`js/game.js:3354-3376`) is untouched — it already runs without a click.
- **Cross-tab takeover.** A run left idling will hit `showTabTakeoverNotice`
  (`js/game.js:46`) if a second tab writes — it hard-blocks with only a reload button. Out of
  scope to fix (the README already has it slated for deletion in the desktop build), but it
  should be written down as a known limitation of leaving a tab idling.

### 9. Left to the builder

- The healing threshold in policy rule 1, and whether it reads team average HP fraction, any
  fainted member, or both.
- The inter-node delay constant.
- Banner copy and styling, including a `#map-node-tooltip.docked`-style mobile rule if the
  header element needs one.
- Whether the node classification table lives in `js/map.js` next to `NODE_TYPES` or in
  `js/game.js` next to the `do*Node` dispatch. Either is fine; load order allows both.

## Verification

No test framework exists, so this is manual and must actually be done, not assumed:

1. Toggle **off**: play a few nodes by hand and confirm nothing about manual play changed.
2. Toggle **on** from the start of a run: it should play long uninterrupted stretches and reach
   the gym without a click **except** at interactive nodes. **Stopping several times per map is
   expected behaviour, not a bug** — with today's per-layer weights (`NODE_WEIGHTS`,
   `js/map.js:18`) catch / item / move_tutor / trade are a large share of every layer, so layers
   where every accessible node is a stop type are common. Front-loading them into the early
   layers is a separate change (README Phase 3) and a non-goal here.
3. Confirm it stops — not stalls — on a catch node, on a perk draft, and on a plan-less
   branching evolution, each with a correct reason showing, and resumes once answered.
4. Confirm the ending behaviour: an area wipe under retry-on-wipe retries itself and play
   continues; a true game over and a Champion win both stop with the indicator explaining why,
   and neither starts a new run.
5. Toggle off mid-run and confirm it hands back control cleanly at the next node boundary.
6. Start a new run while auto is mid-battle and confirm the `runGeneration` bail works and no
   orphaned driver keeps clicking.

## Documentation (definition of done)

- `README.md`: tick the Phase 3 items this covers and say what was built, including the new
  `campaignAuto` settings key and the cross-tab limitation. Leave the Phase 3 items this
  explicitly doesn't do (front-loading interactive nodes, the dedicated idle speed) unticked.
- `js/rules.js`: no battle mechanic changes, so the spec needs no rule edits — but the rules
  surface should mention the toggle exists, since it changes who is choosing moves.
