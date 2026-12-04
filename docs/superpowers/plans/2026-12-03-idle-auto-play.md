# Campaign Idle Auto-Play Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A persistent toggle that plays the campaign hands-off — resolving battles with the existing player-side AI and walking the map itself — and stops with a visible reason whenever the next step needs a human.

**Architecture:** Two halves. The battle half is almost free: `_battleAuto` already short-circuits move choice, switching, KO replacement and the post-battle Continue, so it only needs to follow a setting instead of resetting per battle. The map half is a driver wrapped around `showMapScreen()`, which every node completion funnels through: it reads `getAccessibleNodes()`, ranks them with a pure rng-free policy, and calls `onNodeClick()` directly. It never pre-judges a node — when it lands somewhere that needs a person it stops and names the reason, because every such screen is already interactive.

**Tech Stack:** Vanilla ES2017 classic scripts, one global scope. No build, no package manager, **no test framework**, no linter. Served over HTTP by `python -m http.server`.

**Spec:** `docs/superpowers/specs/2026-12-03-idle-auto-play-design.md`

## Global Constraints

- **Load order is load-bearing** (`index.html`): `data` → `map` → `battle` → `endless` → `ui` → `game` → `rules` → `cloud-save`. Anything `js/game.js` calls at load time must be defined no later than `js/game.js`.
- **No change to the shape of `state`.** It breaks existing saves. The toggle lives in `getSettings()` (`js/data.js:850-851`).
- **Game logic uses `rng()` only, never `Math.random()`** — and the driver and policy must consume **zero** `rng()` draws. `getRngSeed()` (`js/game.js:12`) is how that gets asserted.
- **`runGeneration` (`js/game.js:17`) is the reset token.** Capture before async work, bail on mismatch.
- **`runBattleScreen`'s promise never resolves on abort.** By design. Nothing may assume a node promise always settles.
- **Battle Tower is out of scope.** The driver must not arm when `state.isEndlessMode`.
- **Auto never spends a decision:** no catch, no perk, no evolution branch, no team release, no bag item.
- Speed stays as it is. `SKIP_SPEED` is **not** to be raised — explicitly deferred by the user.

## Verification convention (no test framework)

This repo has no test runner, so each task's "test" step is a **browser-console assertion** run against the dev server, plus a syntax gate. Every verification step uses:

```bash
node --check js/<edited>.js        # syntax gate, must print nothing
python -m http.server 8347         # then load http://127.0.0.1:8347/
```

Assertions are pasted into the browser console and must print `PASS`. Write them as a single expression ending in a boolean check, in the style:

```js
(() => { const ok = <condition>; console.log(ok ? 'PASS' : 'FAIL', <diagnostic>); return ok; })()
```

A task is done when its assertions print `PASS` **and** its manual observation step has actually been performed in the browser — not assumed.

## Review Focus

Five conditions the spec implies that no task's happy path exercises, most likely to bite first. Each one's test is assigned to the task that owns the code.

1. **Toggling auto off mid-battle** — the battle must finish under AI control rather than abort or hang, because `_battleAuto` was captured at battle entry. *(Task 2)*
2. **Auto left on when starting a Battle Tower run** — the driver must not arm; the Tower has its own driver and its own state. *(Task 5)*
3. **Reloading mid-run with auto on** — resume re-enters through `showMapScreen()`, so the driver must arm exactly once and not double-fire against `_nodeClickBusy`. *(Task 5)*
4. **A layer where every accessible node is a stop type** — must stop once with a reason and wait, never re-schedule itself into a spin. *(Task 5)*
5. **Starting a new run while a step is scheduled** — the `runGeneration` bail must fire, so no orphaned step clicks a node on the new map. *(Task 5)*

---

### Task 0: Switch discipline, both sides, and the player-side AI

Lands first, and as **one task**: the enemy half is a slight difficulty increase and the player
half a decrease, so splitting them would skew the difficulty read that checkpoint A exists to
produce. The player upgrade is also unsafe without the flag work — ported as-is it would
reproduce the double-switch on the player's own team.

**Files:**
- Modify: `js/game.js:3019` (`aiPlayerAction`), `js/game.js:3042` (`chooseEnemyAction`),
  `js/game.js:3085` (flag declarations), `js/game.js:3096-3097` (`io.enemyAction`),
  `js/game.js:3089-3094` (`io.playerAction`), `js/game.js:3118-3124` (enemy forced replacement),
  `js/game.js:3127` (player forced replacement)
- Modify: `js/ui.js:3717` (`awaitPlayerAction`), `js/ui.js:3749` (the ▶ Auto button)

**Interfaces:**
- Produces: `bestSwitchTarget(team, idx, opponentActive)` → `{ idx, survives }` or `null` — the
  candidate scoring extracted from `chooseEnemyAction`, scored
  `(survives ? 1000 : 0) + outgoing - incoming`. Consumes no `rng()`.
- Changed signatures:
  - `aiPlayerAction(active, team, idx, enemy, switchedLast = false)`
  - `awaitPlayerAction(pTeam, pIdx, enemyActive, switchedLast = false)`

- [ ] **Step 1: Fix the enemy's forced replacement**

At the enemy replacement (`js/game.js:3118-3124`), set `enemySwitchedLast = true` after assigning
`ctx.eIdx`. This is the whole double-switch bug: the flag is declared at `js/game.js:3085` and set
in exactly one place, `io.enemyAction` (`js/game.js:3097`), so the forced path skips the
`aboutToDie && !switchedLast` cooldown at `js/game.js:3050`.

**Leave the replacement pick itself as the blind first-alive `findIndex`.** Scoring it was
considered and rejected — the opponent is allowed to misplay, and making it pick better is an
unasked-for difficulty increase.

- [ ] **Step 2: Verify the double-switch is gone**

Fight until an enemy Pokémon faints. Expected: the replacement is sent out and then **acts** — it
attacks, or stays in and dies. It does not switch again on the following turn without you having
done anything. Confirm the enemy still switches normally in other situations (a voluntary
about-to-die bail mid-fight), so this is a one-turn cooldown and not a switching nerf.

- [ ] **Step 3: Extract `bestSwitchTarget`**

Pull the candidate loop out of `chooseEnemyAction` (`js/game.js:3050-3062`) into
`bestSwitchTarget(team, idx, opponentActive)`, returning the best candidate and whether it
survives, or `null`. `chooseEnemyAction` keeps its own `rng() < 0.85` roll and its behaviour must
not change — this step is a pure refactor.

- [ ] **Step 4: Give the player side the same brain, minus the roll**

Extend `aiPlayerAction` (`js/game.js:3019`): keep the existing immunity switch, then add the
about-to-die bail using `bestSwitchTarget`, gated on `!switchedLast`.

**The player side switches deterministically — no `rng() < 0.85` roll.** Two reasons: the roll
exists to make the *opponent* imperfect, which is not wanted for the side that has to clear a run
unattended; and it keeps the player's auto path from consuming extra `rng()`.

- [ ] **Step 5: Plumb `switchedLast` through to the player side**

`playerSwitchedLast` is declared beside `enemySwitchedLast` (`js/game.js:3085`), set in
`io.playerAction` (`js/game.js:3089-3094`) from the returned action's type, **and set `true` after
the player's forced replacement** (`js/game.js:3127`) — the mirror of Step 1.

It reaches `aiPlayerAction` through `awaitPlayerAction`, which lives in `js/ui.js:3717` and cannot
see game.js's closure: add the parameter to both and pass it at `js/game.js:3091`. At the ▶ Auto
button (`js/ui.js:3749`) pass `false` — a manual Auto press is not a post-switch turn.

- [ ] **Step 6: Verify the player side switches, and only once**

```js
(() => { const mk = (n, hp, lv) => ({ name:n, currentHp:hp, maxHp:hp, level:lv, types:['Normal'],
    baseStats:{hp:50,attack:50,defense:50,spAttack:50,spDefense:50,speed:50}, statBuffs:{}, moves:undefined });
  const team = [mk('Weak', 1, 5), mk('Tank', 99, 50)];
  const enemy = mk('Foe', 99, 50);
  const a = aiPlayerAction(team[0], team, 0, enemy, false);
  const b = aiPlayerAction(team[0], team, 0, enemy, true);
  const ok = a.type === 'switch' && b.type === 'attack';
  console.log(ok ? 'PASS' : 'FAIL', a.type, b.type); return ok; })()
```
Expected `PASS`: it bails when about to die, and does **not** when it just switched. Then play an
auto battle and confirm your own team switches sensibly and never twice in a row.

- [ ] **Step 7: Confirm the difficulty move is roughly neutral**

Play several auto battles. The enemy no longer donates a wasted turn; your side now switches off
a doomed Pokémon. Note which way it feels — this is the baseline checkpoint A will be read
against.

- [ ] **Step 8: Commit**

```bash
git add js/game.js js/ui.js && git commit -m "fix: switch cooldown on forced replacements; teach the player AI to switch"
```

---

### Task 1: The setting and its toggle

**Files:**
- Modify: `js/data.js:851` (settings defaults)
- Modify: `js/ui.js:4836-4845` (settings modal rows)
- Modify: `index.html:143-157` (map header cluster)

**Interfaces:**
- Consumes: `getSettings()` / `saveSettings()` (`js/data.js:850`).
- Produces: `getSettings().campaignAuto` — boolean, default `false`. Every later task reads this and nothing else to decide whether auto is on.

- [ ] **Step 1: Add the default**

Add `campaignAuto: false` to the `defaults` object at `js/data.js:851`, alongside `endlessAuto`. Defaulted, so existing localStorage blobs keep loading.

- [ ] **Step 2: Add the settings row**

In `render()` in `js/ui.js`, add a new section after the Auto-Skip block:

```js
<div class="settings-section-title">Auto-Play</div>
${row('Play the campaign for me', 'campaignAuto')}
```

The existing `row(label, key)` helper and the `.settings-checkbox` `onchange` handler already persist it — no new wiring.

- [ ] **Step 3: Add the map-header control**

Spec §1 also calls for flipping auto without opening Settings. Add a control to the map header
cluster (`index.html:143-157`) that reads and writes the same `campaignAuto` key. This is the
**toggle only** — it is not the stop-reason indicator, which Task 3 builds as a separate
body-appended element precisely because the map header is gone during most stops.

Both controls must stay in sync: each re-reads `getSettings()` when it renders.

- [ ] **Step 4: Verify it persists**

```js
(() => { const s = getSettings(); s.campaignAuto = true; saveSettings(s);
  const ok = getSettings().campaignAuto === true;
  console.log(ok ? 'PASS' : 'FAIL', getSettings()); return ok; })()
```
Then reload and confirm `getSettings().campaignAuto === true` still, and that the checkbox renders checked in the Settings modal.

- [ ] **Step 5: Verify both controls agree**

Flip the map-header control, open Settings, and confirm the checkbox matches — then the reverse.

- [ ] **Step 6: Commit**

```bash
git add js/data.js js/ui.js index.html && git commit -m "feat: add campaignAuto setting and its toggles"
```

---

### Task 2: Sticky auto-battle (checkpoint A)

This is the design's checkpoint A: independently useful on its own, with no map driver yet.

**Files:**
- Modify: `js/game.js:3235` (the `_battleAuto = false` reset)
- Modify: `js/game.js:3404-3412` (badge screen `advance()` / `#btn-next-map`)
- Modify: `js/game.js:1338-1345` (`#btn-elite-prep-continue`)

**Interfaces:**
- Consumes: `getSettings().campaignAuto` from Task 1; `_battleAuto` (`js/ui.js:3430`).
- Produces: nothing new. Behaviour change only.

- [ ] **Step 1: Make `_battleAuto` follow the setting**

At `js/game.js:3235`, replace the unconditional `_battleAuto = false;` with an assignment from `!!getSettings().campaignAuto`. Keep it in the same place in `runBattleScreen` — it must run on every battle entry, because that is what makes the toggle apply to battles started before it was flipped on.

This single line already delivers: `awaitPlayerAction` → `aiPlayerAction` (`js/ui.js:3719`), auto KO replacement (`js/game.js:3127`), auto Continue on the deadlock and defeat paths (`js/game.js:3270`, `3387`), and win-path auto-advance via `skipAll` (`js/game.js:3298`).

- [ ] **Step 2: Confirm the in-battle button stays a one-off**

Read `js/ui.js:3749`. It sets `_battleAuto = true` directly and must **not** be changed to write the setting — pressing ▶ Auto applies to the current battle only. No edit expected; this step is a check.

- [ ] **Step 3: Auto-advance the two post-battle gates**

In the badge screen's `advance()` closure (`js/game.js:3404`) and in `showElitePrepScreen`'s continue binding (`js/game.js:1338`), fire the existing handler automatically when `getSettings().campaignAuto` is true.

Do **not** auto-advance the perk draft that `advance()` awaits (`showPerkDraft`, `js/game.js:2374`) — that is a decision, and Task 3 gives it a stop reason.

- [ ] **Step 4: Verify a battle plays itself**

Syntax gate, then in the browser: enable `campaignAuto`, start a Gen 1 run, and enter a wild battle node. Expected: the battle plays to completion and returns to the map with **zero** clicks.

```js
(() => { const ok = document.querySelector('.screen.active')?.id === 'map-screen';
  console.log(ok ? 'PASS' : 'FAIL', state.team.map(p => p.name + ' Lv' + p.level)); return ok; })()
```

- [ ] **Step 5: Review Focus #1 — toggle off mid-battle**

Enter a battle with auto on, then run `(() => { const s = getSettings(); s.campaignAuto = false; saveSettings(s); })()` while it is still fighting. Expected: **the battle finishes under AI control** and returns to the map; it does not hang waiting for input and does not abort. Confirm the next battle entered is manual.

- [ ] **Step 6: Commit**

```bash
git add js/game.js && git commit -m "feat: campaignAuto drives battles and post-battle gates"
```

---

### Task 3: The auto status indicator

**Files:**
- Modify: `js/ui.js` (new functions, near the other body-appended overlays)
- Modify: `css/style.css` (new rules)
- Modify: `js/game.js:2374` (`showPerkDraft`), `js/ui.js:4560` (`showBranchingChoice`)

**Interfaces:**
- Produces, both global and callable from `js/game.js`:
  - `setAutoStatus(mode, reason)` — `mode` is `'running' | 'paused' | 'off'`; `reason` is a short human string or `null`. Renders/updates the indicator. Idempotent.
  - `clearAutoStatus()` — equivalent to `setAutoStatus('off', null)`.

⚠ **The first parameter is `mode`, not `state`.** `state` is the game's mutable global
(`js/game.js`), and these run in one shared scope — a parameter named `state` would shadow it for
the whole function body, which is a silent, run-corrupting bug rather than a syntax error.

- [ ] **Step 1: Build the indicator**

A single `position: fixed` element appended to `document.body`, created lazily on first `setAutoStatus` call. **It must not be a `.screen`** — `showScreen` (`js/ui.js:111`) strips `.active` from every `.screen`, so a screen-scoped indicator would vanish during exactly the stops that need explaining (the perk draft, the evolution prompt, and the catch / item / swap / trade screens all replace the map). Follow the pattern `#item-equip-modal` and `#gba-dialog-overlay` already use.

Paused state shows the reason text. Running state shows that auto is active. Off state removes or hides it.

- [ ] **Step 2: Add the CSS**

New rules in `css/style.css`. Keep it out of the way of `#map-container` and the battle field; it must stay legible in dark mode (`body.dark-mode`, see `js/ui.js:4812`).

- [ ] **Step 3: Set reasons from the two paths the driver can't see**

`showPerkDraft` (`js/game.js:2374`) and `showBranchingChoice` (`js/ui.js:4560`) each set a paused reason on entry and clear it on resolve. These two matter because they fire from the post-battle sweep rather than at a node boundary — the driver is never scheduled during them, so without this they would look like a silent stall.

Note `showBranchingChoice` already resolves immediately when `pokemon.evoChoice` is set (`js/ui.js:4564`); only the no-plan path should set a reason.

- [ ] **Step 4: Verify it survives a screen change**

```js
(() => { setAutoStatus('paused', 'Waiting on you: Catch node');
  showScreen('battle-screen');
  const el = document.querySelector('[id*="auto-status"], #auto-status');
  const ok = !!el && el.offsetParent !== null && /Catch/.test(el.textContent);
  console.log(ok ? 'PASS' : 'FAIL', el && el.textContent); return ok; })()
```
Expected `PASS` — the indicator is still visible after `showScreen` swapped the active screen. Then `showScreen('map-screen')` and confirm it is still there.

- [ ] **Step 5: Commit**

```bash
git add js/ui.js js/game.js css/style.css && git commit -m "feat: persistent auto status indicator"
```

---

### Task 4: Node classification and the pathing policy

Pure functions, no DOM, no async, **no `rng()`**. Written separately from the driver so they can be asserted directly against synthetic input.

**Files:**
- Modify: `js/game.js` (define above `showMapScreen`, before Task 5 uses them)

**Interfaces:**
- Consumes: `NODE_TYPES` (`js/map.js:242`).
- Produces:
  - `AUTO_ENTERABLE_TYPES` — a `Set` of resolved type strings auto may enter.
  - `autoCanEnter(node)` → `boolean`.
  - `chooseAutoNode(nodes)` → a node object, or `null` when nothing is enterable.

- [ ] **Step 1: Define the classification**

Enterable: `battle`, `trainer`, `boss`, `pokecenter`, `silver`, `event`.
Stop: `catch`, `item`, `legendary`, `move_tutor`, `trade`, `shiny`, `mega`.
`question` is enterable but ranks **last** — it resolves to a concrete type only inside `onNodeClick` (`resolveQuestionMark`, `js/game.js:866`), so it may turn out to be a stop type. That is safe by the spec's core argument, but it should not be preferred.

Take the resolved type from `state.savedQuestionResolve` when it applies to this node, otherwise `node.type` — a `?` resolved before a reload is already known.

- [ ] **Step 2: Implement `chooseAutoNode(nodes)`**

Ranked, in order:
1. If the team needs healing **and** an accessible `pokecenter` exists, return it.
2. Otherwise prefer `trainer` → `battle` → `event` → `question` → `boss`.
3. Never return a stop-type node.
4. Ties break on **lowest node id**, deterministically — not a roll.

Return `null` if nothing is enterable.

Healing threshold is the builder's call (spec §9); team average `currentHp / maxHp`, any fainted member, or both. Auto **never stops** over HP — when the team is hurt and no Center is accessible, fall through to rule 2 and keep fighting, bosses included.

- [ ] **Step 3: Verify ranking and the stop case**

```js
(() => { const n = (id, type) => ({ id, type, accessible: true, visited: false });
  const a = chooseAutoNode([n(5,'battle'), n(3,'trainer'), n(9,'catch')]);
  const b = chooseAutoNode([n(2,'catch'), n(7,'item'), n(4,'trade')]);
  const c = chooseAutoNode([n(8,'battle'), n(2,'battle')]);
  const ok = a?.type === 'trainer' && b === null && c?.id === 2;
  console.log(ok ? 'PASS' : 'FAIL', { a: a?.type, b, c: c?.id }); return ok; })()
```
Expected `PASS`: trainer outranks battle, an all-stop layer returns `null`, and ties take the lowest id.

- [ ] **Step 4: Verify it consumes no `rng()`**

```js
(() => { const n = (id, type) => ({ id, type, accessible: true, visited: false });
  const before = getRngSeed();
  chooseAutoNode([n(1,'battle'), n(2,'trainer'), n(3,'question'), n(4,'catch')]);
  const ok = getRngSeed() === before;
  console.log(ok ? 'PASS' : 'FAIL', before, getRngSeed()); return ok; })()
```
Expected `PASS`. This is a hard requirement, not a nicety: a driver that burns entropy makes an auto run and a hand-played run from the same seed diverge for the wrong reason.

- [ ] **Step 5: Commit**

```bash
git add js/game.js && git commit -m "feat: auto node classification and pathing policy"
```

---

### Task 5: The map driver

**Files:**
- Modify: `js/game.js:685-730` (`showMapScreen`)
- Modify: `js/game.js` (driver state and step function, above `showMapScreen`)

**Interfaces:**
- Consumes: `chooseAutoNode` / `autoCanEnter` (Task 4), `setAutoStatus` (Task 3), `getAccessibleNodes(map)` (`js/map.js:246`), `onNodeClick(node)` (`js/game.js:792`), `_nodeClickBusy` (`js/game.js:791`), `runGeneration` (`js/game.js:17`).
- Produces: `AUTO_STEP_DELAY_MS` (builder's call), and a module-level pending flag so two scheduled steps cannot stack.

- [ ] **Step 1: Arm the driver from `showMapScreen`**

At the **end** of `showMapScreen()` — after the map has rendered and `saveRun()` has run (`js/game.js:726`) — schedule one step when `getSettings().campaignAuto && !state.isEndlessMode`. Capture `runGeneration` at schedule time.

Note `showMapScreen` self-delegates to `showEndlessMapScreen()` at `js/game.js:687` when in endless mode; arm after that early return, so the Tower is never driven.

- [ ] **Step 2: Implement the step**

In order, bailing on the first failure:
1. `runGeneration` differs from the captured value → bail silently.
2. Toggle went off while waiting → `clearAutoStatus()`, bail.
3. `document.querySelector('.screen.active')?.id !== 'map-screen'` → bail; something else is up.
4. `_nodeClickBusy` → bail.
5. `chooseAutoNode(getAccessibleNodes(state.map).filter(n => !n.visited))`.
6. A pick → `setAutoStatus('running', null)` then `onNodeClick(pick)`. No pick → `setAutoStatus('paused', <what is blocking>)` and **return without rescheduling**.

The pending flag is cleared when the step runs or bails.

- [ ] **Step 3: Confirm there is no retry timer**

Read the step back. A blocked map must wait for the next `showMapScreen()` — which is exactly when the player has finished the thing it stopped for — rather than polling. Stopping must **not** clear `campaignAuto`, or auto would not resume by itself.

- [ ] **Step 4: Verify an unattended walk**

Enable auto, start a Gen 1 run, and do not touch the mouse. Expected: it walks node to node by itself, fights, and either reaches the gym or stops at an interactive node with a reason showing. Observe this in the browser; do not infer it.

```js
(() => { const ok = state.map && Object.values(state.map.nodes).filter(n => n.visited).length > 1;
  console.log(ok ? 'PASS' : 'FAIL', Object.values(state.map.nodes).filter(n => n.visited).length + ' nodes visited'); return ok; })()
```

- [ ] **Step 5: Review Focus #2 — Battle Tower must not be driven**

With `campaignAuto` on, start a Battle Tower run. Expected: the Tower behaves exactly as it does today, and the indicator does not claim to be running. Confirm the driver never calls `onNodeClick` there.

- [ ] **Step 6: Review Focus #3 — reload mid-run**

With auto on and a run in progress, reload the page and let it resume. Expected: it arms **once** and continues; no double node entry, no `_nodeClickBusy` collision. Watch `Object.values(state.map.nodes).filter(n => n.visited).length` advance by one per node, never two.

- [ ] **Step 7: Review Focus #4 — an all-stop layer**

Reach (or construct) a layer where every accessible node is a stop type. Expected: it stops **once**, shows a reason, and the CPU goes quiet — no repeated scheduling. Then resolve one node by hand and confirm auto picks straight back up with no re-toggle.

- [ ] **Step 8: Review Focus #5 — new run mid-step**

While auto is mid-battle, start a new run. Expected: the `runGeneration` bail fires, and no orphaned step clicks a node on the new map. Confirm the new map's visited count starts from its own first node.

- [ ] **Step 9: Commit**

```bash
git add js/game.js && git commit -m "feat: auto map driver with stop-and-resume"
```

---

### Task 6: Ending a run

**Files:**
- Modify: `js/game.js:3474-3500` (`showLevelRetryScreen` / `#btn-retry`)
- Modify: `js/game.js:3441` (`doGameOver`), `js/game.js:3509` (`showWinScreen`)

**Interfaces:**
- Consumes: `setAutoStatus` (Task 3), `getSettings().campaignAuto` (Task 1).

- [ ] **Step 1: Auto-retry an area wipe, capped at 3**

In `showLevelRetryScreen` (`js/game.js:3474`), fire the existing `#btn-retry` → `retryCurrentMap`
binding automatically when auto is on **and `(state.mapRetries || 0) < 3`**. The run continues, so
this is not an ending.

At 3, stop instead: `setAutoStatus('paused', <floor and attempt count>)` and leave the button for
the player. A retry the player clicks themselves is not blocked — auto simply resumes afterwards
and the counter keeps climbing, so a deliberate fourth attempt still plays out automatically.
`state.mapRetries` is already maintained (`js/game.js:3468`) and already survives `startMap`'s
reset; `startMap` zeroes it on reaching a new map, which is the wanted reset point.

A retry cannot hard-loop — `retryCurrentMap` restores team and items from `mapStartSnapshot` and
reseeds for a fresh layout — so the cap exists to stop auto wasting hours on a floor it can't
clear, not to prevent a deadlock.

- [ ] **Step 2: Stop at a true game over**

`doGameOver` (`js/game.js:3441`) needs no click — it clears the save and calls `initGame()`, landing on the title screen. The driver already cannot arm there, so the only change is `setAutoStatus('paused', <the run ended>)` so the player doesn't return to an unexplained title screen.

- [ ] **Step 3: Stop at victory**

`showWinScreen` (`js/game.js:3509`) sets a paused reason. It must **not** click `#btn-play-again`. Hall of Fame needs no click — `saveHallOfFameEntry` already runs automatically.

Leave `campaignAuto` **on** through all three, so a run started afterwards picks auto straight back up.

- [ ] **Step 4: Verify the three endings**

Each observed in the browser: an area wipe under retry-on-wipe retries itself and play continues; a game over and a Champion win both stop with the indicator explaining why; neither starts a new run.

- [ ] **Step 5: Verify the retry cap**

Force three consecutive wipes on one floor (easiest: a Gen 1 run with a deliberately weak team).
Expected: attempts 1–3 retry unattended; the 4th stops with the indicator naming the floor and
the attempt count. Then click Retry by hand and confirm auto picks straight back up.

```js
(() => { const ok = (state.mapRetries || 0) >= 3 && document.querySelector('.screen.active')?.id === 'gameover-screen';
  console.log(ok ? 'PASS' : 'FAIL', 'mapRetries=' + state.mapRetries); return ok; })()
```

- [ ] **Step 6: Commit**

```bash
git add js/game.js && git commit -m "feat: auto retries areas (capped at 3) but stops when a run ends"
```

---

### Task 7: Tutorial skip, docs, and a full-run pass

**Files:**
- Modify: `js/game.js:728` (tutorial gate)
- Modify: `js/rules.js`, `README.md`

- [ ] **Step 1: Skip the tutorial under auto**

`showMapScreen` opens the tutorial overlay when `poke_tutorial_seen` is unset (`js/game.js:728`) and it blocks on a click. When auto is on, set `poke_tutorial_seen` and skip it — it is not a gameplay decision.

- [ ] **Step 2: Document the toggle**

`js/rules.js` — no battle mechanic changed, so no rule edits, but both surfaces should mention the toggle exists, since it changes who is choosing moves. `README.md` — tick the Phase 3 items this delivers, record the `campaignAuto` settings key, and note the cross-tab limitation: a run left idling will hit `showTabTakeoverNotice` (`js/game.js:46`) if a second tab writes. Leave the Phase 3 items this deliberately does **not** do — front-loading interactive nodes, the dedicated idle speed — unticked.

- [ ] **Step 3: Full unattended run**

Enable auto, start a Gen 1 run, and leave it. Expected: it plays itself, stopping only at genuine decisions with a correct reason each time, and gets at least as far as the first gym. Then toggle auto off mid-run and confirm it hands back control cleanly at the next node boundary.

- [ ] **Step 4: Confirm manual play is untouched**

With `campaignAuto` off, play several nodes and a battle by hand. Expected: identical to today — no indicator, no auto-advance, the in-battle ▶ Auto button still a one-off.

- [ ] **Step 5: Commit**

```bash
git add js/game.js js/rules.js README.md && git commit -m "feat: skip tutorial under auto; document campaign auto-play"
```
