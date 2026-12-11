// playgate.js — SPIKE / THROWAWAY.
//
// Self-imposed friction: you get a play budget of 5 minutes. When it runs out
// the lock is *due*, and it lands when your next trainer, rival or gym battle
// ends — never mid-battle or mid-pick. The game then locks for 90 seconds with
// a countdown on screen, unlocks, and the budget refills. The clock doesn't start until your first trainer,
// rival or gym battle ends, so none of the run-up costs you anything.
//
// Deliberately self-contained so it can be deleted in one `rm` + one line of
// index.html: no edits to state shape, no new save keys inside poke_current_run,
// its own localStorage key, its own injected CSS. Nothing else in the codebase
// knows it exists.
//
// Feel-testing knobs (no reload loop needed — just change the URL):
//   ?play=0.5&lock=0.5   30s of play, 30s of lockout
//   ?play=5&lock=5       the original equal-time version
//   (defaults: play 5 min, lock 1.5 min)
// Console:
//   PLAYGATE.status()    current numbers
//   PLAYGATE.arm()       start the clock without fighting a trainer
//   PLAYGATE.unlock()    end the lockout now
//   PLAYGATE.lock()      start a lockout now
//   PLAYGATE.reset()     full budget, disarmed, no lockout
//   PLAYGATE.off()       disable for this tab
(function () {
  'use strict';

  const KEY = 'poke_playgate';
  const TICK_MS = 250;
  const SAVE_EVERY_MS = 2000;
  const WARN_MS = 60000; // pill turns red inside the last minute
  const IDLE_MS = 60000; // no input for this long and the budget pauses

  // The clock doesn't start until you're actually into the game: one trainer,
  // rival or gym/Elite battle. Everything before that — title, name, mode,
  // starter, wild encounters, shopping — is free. The end of these same
  // battles is also where a due lockout lands.
  const ARM_ON = ['doTrainerNode', 'doSilverNode', 'doBossNode'];

  const q = new URLSearchParams(location.search);
  function minutesParam(name, dflt) {
    const v = parseFloat(q.get(name));
    return Number.isFinite(v) && v > 0 ? v : dflt;
  }
  const PLAY_MIN = minutesParam('play', 5);
  const PLAY_MS = Math.round(PLAY_MIN * 60000);
  // The lockout no longer mirrors the play budget. An equal 5 minutes was the
  // original premise and it was simply too long to sit through; 90 seconds is
  // still a real interruption without being a reason to close the tab. Pass
  // ?lock= to override, including ?lock=5 for the original equal-time version.
  const LOCK_MS = Math.round(minutesParam('lock', 1.5) * 60000);

  let remaining = PLAY_MS;   // play budget left, ms
  let lockedUntil = 0;       // epoch ms; 0 = not locked
  let lastTick = Date.now();
  let lastSave = 0;
  let lastInput = 0;         // epoch ms of the last real interaction
  let armed = false;         // has a trainer/rival/gym battle happened this load?
  let enabled = true;
  let timer = null;

  // ---- persistence (own key; wall-clock so closing the tab doesn't dodge it)

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      // A budget banked under a different ?play= isn't comparable — refill
      // instead, or feel-testing at 30s leaves you with 30s on the 5 min
      // default. A lock in flight still stands.
      if (s.playMs === PLAY_MS && Number.isFinite(s.remaining)) {
        remaining = Math.min(PLAY_MS, Math.max(0, s.remaining));
      }
      if (Number.isFinite(s.lockedUntil)) lockedUntil = s.lockedUntil;
    } catch (e) { /* corrupt or no storage — start fresh */ }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ remaining, lockedUntil, playMs: PLAY_MS }));
      lastSave = Date.now();
    } catch (e) { /* storage full or blocked — the gate just won't survive reload */ }
  }

  // ---- state

  const isLocked = () => lockedUntil > Date.now();
  // Budget spent, waiting for the next trainer battle to end.
  const isDue = () => !lockedUntil && remaining <= 0;

  // Budget burns only while you're actually at it: tab in front, and some input
  // in the last IDLE_MS. Screen id is deliberately not used — the whole intro
  // (name, mode, starter) runs on top of #title-screen, so "not the title
  // screen" would have skipped the first minute of every run.
  function isPlaying() {
    if (!armed) return false;
    if (document.visibilityState !== 'visible') return false;
    return Date.now() - lastInput < IDLE_MS;
  }

  // Called when a trainer/rival/gym battle ends.
  function onTrainerBattleEnd() {
    arm();
    if (enabled && isDue()) { startLock(); render(); }
  }

  function arm() {
    if (armed) return;
    armed = true;
    lastInput = Date.now(); // you just finished a battle, you're clearly here
    render();
  }

  // Wrap the node handlers game.js declares. They're top-level functions in a
  // classic script, so they're properties of window and the call sites resolve
  // through it — which means the spike can arm itself without a single edit to
  // game.js, and still deletes in one file.
  //
  // Arming is per page load, not persisted: every time you sit down you get the
  // run-up free. The cost is that reloading mid-run disarms the clock until the
  // next trainer battle. Persisting `armed` in the save closes that, one line.
  function hookArming() {
    ARM_ON.forEach(name => {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function (...args) {
        let out;
        try {
          out = orig.apply(this, args);
        } catch (e) {
          onTrainerBattleEnd();
          throw e;
        }
        // These are async; arm when the battle actually ends, not when it starts.
        if (out && typeof out.then === 'function') {
          return out.then(
            v => { onTrainerBattleEnd(); return v; },
            e => { onTrainerBattleEnd(); throw e; }
          );
        }
        onTrainerBattleEnd();
        return out;
      };
    });
  }

  function startLock() {
    lockedUntil = Date.now() + LOCK_MS;
    remaining = PLAY_MS; // refilled, ready for when the lock expires
    save();
  }

  function endLock() {
    lockedUntil = 0;
    save();
  }

  // ---- rendering

  function fmt(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }

  function injectStyles() {
    if (document.getElementById('playgate-style')) return;
    const st = document.createElement('style');
    st.id = 'playgate-style';
    st.textContent = `
#playgate-pill {
  position: fixed; top: 10px; right: 10px; z-index: 400;
  font-family: 'Press Start 2P', monospace; font-size: 10px; line-height: 1;
  color: var(--text, #f0ece0); background: rgba(14,14,14,.82);
  border: 2px solid var(--border, #3a3a3a); border-radius: 6px;
  padding: 7px 9px; pointer-events: none; letter-spacing: .5px;
  display: none;
}
#playgate-pill.warn { color: #fff; border-color: var(--red, #d03020); background: rgba(160,30,20,.9); }
#playgate-pill .pg-tag { color: var(--text-dim, #909080); font-size: 7px; display: block; margin-top: 4px; }

#playgate-lock {
  position: fixed; inset: 0; z-index: 9999; display: none;
  align-items: center; justify-content: center; flex-direction: column;
  background: rgba(8,8,8,.93); backdrop-filter: blur(6px);
  font-family: 'Press Start 2P', monospace; color: var(--text, #f0ece0);
  text-align: center; padding: 24px; cursor: not-allowed;
}
#playgate-lock.on { display: flex; }
#playgate-lock .pg-title { font-size: 14px; color: var(--accent, #c89820); margin-bottom: 22px; }
#playgate-lock .pg-clock { font-size: 46px; letter-spacing: 3px; margin-bottom: 20px; }
#playgate-lock .pg-sub { font-size: 10px; color: var(--text-dim, #909080); line-height: 2; max-width: 30em; }
@media (max-width: 480px) { #playgate-lock .pg-clock { font-size: 30px; } }
`;
    document.head.appendChild(st);
  }

  let pill = null, overlay = null, clockEl = null;

  function buildDom() {
    injectStyles();

    pill = document.createElement('div');
    pill.id = 'playgate-pill';
    document.body.appendChild(pill);

    overlay = document.createElement('div');
    overlay.id = 'playgate-lock';
    overlay.innerHTML = `
      <div class="pg-title">TIME'S UP</div>
      <div class="pg-clock">0:00</div>
      <div class="pg-sub">
        You played ${fmt(PLAY_MS)}. Now you wait ${fmt(LOCK_MS)}.<br>
        The clock runs whether this tab is open or not.
      </div>`;
    clockEl = overlay.querySelector('.pg-clock');
    document.body.appendChild(overlay);

    // Belt and braces: the overlay eats clicks, this eats keys.
    ['keydown', 'keypress', 'keyup'].forEach(ev => {
      window.addEventListener(ev, e => {
        if (enabled && isLocked()) { e.stopPropagation(); e.preventDefault(); }
      }, true);
    });

    // Idle detection. Capture phase so nothing can swallow it first.
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => {
      window.addEventListener(ev, () => { lastInput = Date.now(); }, true);
    });
  }

  // The map header keeps its Pokédex / Achievements / Settings icons in the
  // top-right corner. Sit just left of the leftmost visible one so the pill
  // never covers them; on screens without them, use the corner. Read from the
  // DOM each render, so playgate still needs no hook into ui.js.
  const PILL_GAP = 8;
  function placePill() {
    let right = 10;
    const icons = document.querySelectorAll('.screen.active .btn-icon-sm');
    let left = Infinity;
    icons.forEach(b => {
      const r = b.getBoundingClientRect();
      if (r.width > 0 && r.top < 60) left = Math.min(left, r.left);
    });
    if (left !== Infinity) right = Math.max(10, Math.round(window.innerWidth - left + PILL_GAP));
    pill.style.right = right + 'px';
  }

  function render() {
    if (!pill) return;
    if (!enabled) {
      pill.style.display = 'none';
      overlay.classList.remove('on');
      return;
    }
    if (isLocked()) {
      pill.style.display = 'none';
      overlay.classList.add('on');
      clockEl.textContent = fmt(lockedUntil - Date.now());
      return;
    }
    overlay.classList.remove('on');
    pill.style.display = 'block';
    placePill();
    pill.classList.toggle('warn', armed && remaining <= WARN_MS);
    pill.innerHTML = isDue()
      ? `⏸ 0:00<span class="pg-tag">locks ${fmt(LOCK_MS)} after next trainer</span>`
      : armed
      ? `${isPlaying() ? '▶' : '⏸'} ${fmt(remaining)}<span class="pg-tag">then ${fmt(LOCK_MS)} locked</span>`
      : `◇ ${fmt(remaining)}<span class="pg-tag">starts at your first battle</span>`;
  }

  // ---- loop

  function tick() {
    const now = Date.now();
    const dt = Math.max(0, now - lastTick);
    lastTick = now;

    if (!enabled) { render(); return; }

    if (lockedUntil) {
      if (now >= lockedUntil) endLock();
    } else if (remaining > 0 && isPlaying()) {
      remaining = Math.max(0, remaining - dt);
      // At 0 the lock is due; onTrainerBattleEnd() starts it.
      if (remaining === 0 || now - lastSave >= SAVE_EVERY_MS) save();
    }

    render();
  }

  function init() {
    load();
    buildDom();
    hookArming();
    lastTick = Date.now();
    timer = setInterval(tick, TICK_MS);
    // A long background stretch shouldn't be billed to the budget, and leaving
    // shouldn't lose progress: resync and persist on every visibility flip.
    document.addEventListener('visibilitychange', () => { lastTick = Date.now(); save(); render(); });
    window.addEventListener('beforeunload', save);
    tick();
  }

  window.PLAYGATE = {
    status() {
      return {
        playMs: PLAY_MS, lockMs: LOCK_MS, enabled, armed,
        remaining: fmt(remaining),
        locked: isLocked(),
        lockDue: isDue(),
        lockRemaining: isLocked() ? fmt(lockedUntil - Date.now()) : null,
        counting: isPlaying(),
        idleFor: lastInput ? Math.round((Date.now() - lastInput) / 1000) + 's' : 'never touched'
      };
    },
    arm: () => arm(),
    lock() { arm(); startLock(); render(); },
    unlock() { endLock(); render(); },
    reset() { remaining = PLAY_MS; lockedUntil = 0; armed = false; save(); render(); },
    off() { enabled = false; render(); },
    on() { enabled = true; lastTick = Date.now(); render(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
