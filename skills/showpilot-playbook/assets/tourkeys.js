/* TourKeys: video-player keyboard control for the Showpilot-style tour engine (tour.js).
     Right / Left  next / previous step (restarts the target step from its beginning, narration and animation)
     Space         pause / resume
     Home / End    first step / finale (last step)
   Keys are ignored while focus is in an input, textarea, select or contenteditable.

   Engine hook (one edit inside Tour.start's step loop):
     const j = await TourKeys.run(this, i, steps, (t) => t.runStep(s, base));
     if (j != null) { i = j - 1; continue; }

   How a jump stays clean: every pending promise-sleep (setTimeout(resolve, ms), the engine's and the app's
   `sleep` helpers) is cancelled, so the old step's coroutines freeze where they stand and never resume.
   The old step also gets a "dead" view of the tour (running=false, detached UI, silent audio, no clicks)
   in case anything in it wakes up anyway. Promise-sleeps also hold while the tour is paused.

   Sound never goes off (audiogate.js, loaded from next to this file): before the first step, if the browser
   would block audio, a full-screen "Play demo (with sound)" card waits for a click or key. Every clip is
   preloaded into memory, a slow clip holds the tour behind a small spinner instead of going silent, and a clip
   that is still blocked mid-tour freezes the step until any click or key, which unlocks audio and replays the
   step's narration (arrow keys still jump). The engine's tryPlay/speak are swapped for the shared ones below. */
(function () {
  if (window.TourKeys) return;
  const nativeST = window.setTimeout.bind(window);
  const nativeCT = window.clearTimeout.bind(window);
  const fnToString = Function.prototype.toString;
  const sleeps = new Set();

  const K = { tour: null, idx: 0, n: 0, gen: 0, _jump: null, _hinted: false, jumps: 0, _gate: null };
  const ME = document.currentScript && document.currentScript.src;
  const agReady = window.AudioGate || !ME ? Promise.resolve() : new Promise((res) => {
    const s = document.createElement("script"); s.src = new URL("audiogate.js", ME).href;
    s.onload = s.onerror = res; nativeST(res, 60000); /* a slow network must not skip the gate */ document.head.appendChild(s);
  });

  /* A bare promise resolver passed straight to setTimeout: the `new Promise((r) => setTimeout(r, ms))` pattern. */
  function isResolver(fn) {
    if (typeof fn !== "function" || fn.name) return false;
    try { return /\{\s*\[native code\]\s*\}/.test(fnToString.call(fn)); } catch (e) { return false; }
  }
  function schedule(fn, ms) {
    const id = nativeST(() => {
      sleeps.delete(id);
      const t = K.tour;
      if (t && t.running && t.paused) schedule(fn, 120); /* hold while paused */
      else fn();
    }, ms);
    sleeps.add(id);
    return id;
  }
  window.setTimeout = function (fn, ms, ...rest) {
    if (K.tour && !rest.length && isResolver(fn)) return schedule(fn, ms);
    return nativeST(fn, ms, ...rest);
  };

  function ghostUi(ui) {
    const g = {};
    for (const k of Object.keys(ui || {})) g[k] = ui[k] && ui[k].cloneNode ? ui[k].cloneNode(true) : ui[k];
    return g;
  }
  const silent = { pause() {}, play() { return Promise.resolve(); }, addEventListener() {}, removeEventListener() {} };

  /* ---------- audio: start gate, preload, wait-while-slow, recover-on-gesture ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function hold(t, on) {
    if (on) { if (!t.paused) { t.paused = true; t.__agHeld = true; return true; } return false; }
    if (t.__agHeld) { t.__agHeld = false; t.paused = false; }
  }
  function recover(e) {
    const t = K.tour; if (!t || !t.running) return false;
    t.muted = false; t.soundBlocked = false;
    const a = t.audio;
    if (a) { a.muted = false; try { a.currentTime = 0; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (err) {} }
    const b = t.ui && t.ui.dock && t.ui.dock.querySelector('[data-a="mute"]'); if (b) { b.textContent = "Sound on"; b.classList.remove("snd"); }
    hold(t, false);
    if (e.type === "keydown" && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return false; /* the key's own jump plays the new step */
    K.jump(K.idx); /* replay this step from its start, narration included */
    return true;
  }
  async function tryPlay(a) {
    const AG = window.AudioGate, url = a.__agUrl;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!this.running) return false;
      let p; try { p = a.play(); } catch (e) { p = Promise.reject(e); }
      const settle = Promise.resolve(p).then(() => "ok", (e) => e || new Error("play failed"));
      let r = await Promise.race([settle, sleep(1200).then(() => "slow")]);
      if (r === "slow" && this.running) {
        /* slow clip: hold the tour (sleeps freeze while paused) and wait for it, never fall back to silence */
        const held = hold(this, true); if (AG) AG.spinner(true);
        r = await Promise.race([settle, new Promise((res) => nativeST(() => res("slow"), 20000))]);
        if (AG) AG.spinner(false); if (held) hold(this, false);
      }
      if (r === "ok") { if (window.__audioLog) window.__audioLog.push({ id: this.curId, t: performance.timeOrigin + performance.now() }); return true; }
      if (!this.running) return false;
      if (r !== "slow" && r.name === "AbortError") return false; /* interrupted by a pause or a jump */
      if (r !== "slow" && r.name === "NotAllowedError") {
        if (AG) { hold(this, true); AG.needGesture(recover); } /* freeze the step until a click or key */
        return false;
      }
      try { a.pause(); a.src = url + (url.indexOf("?") < 0 ? "?" : "&") + "r=" + (attempt + 1); if (a.load) a.load(); } catch (e) {} /* stalled or failed load: fresh request */
    }
    return false;
  }
  async function speak(s, base) {
    const AG = window.AudioGate, a = this.audio;
    const words = s.subtitle.split(/\s+/).length, est = Math.max(2200, words * 380);
    let ended = false, okAudio = false;
    this.curId = s.id;
    const url = base + s.id + ".mp3";
    if (AG) {
      /* the clip is still preloading: wait for it (spinner after 1.2 s) rather than open a second request */
      const rd = AG.ready(url);
      if ((await Promise.race([rd.then(() => 1), sleep(1200).then(() => 0)])) === 0 && this.running) {
        const held = hold(this, true); AG.spinner(true);
        await Promise.race([rd, new Promise((res) => nativeST(res, 20000))]);
        AG.spinner(false); if (held) hold(this, false);
      }
    }
    a.__agUrl = url; a.src = AG ? AG.src(url) : url;
    a.onended = () => (ended = true);
    this.t0 = performance.now();
    this.muted = false; this.soundBlocked = false; /* sound is always on: no mute, no silent mode */
    okAudio = await this.tryPlay(a);
    if (okAudio) this.t0 = performance.now() - (a.currentTime || 0) * 1000; /* time the line from when it is heard */
    const t0 = this.t0;
    while (this.running && !this.skip) {
      if (this.waitPaused) await this.waitPaused();
      const el2 = performance.now() - t0;
      if (okAudio ? ended || (a.error && el2 > est) : el2 > est) break;
      if (okAudio && el2 > est * 3) break;
      await sleep(100);
    }
    if (this.skip) a.pause();
  }
  async function firstRun(tour, steps, fn) {
    let base = null;
    try { fn({ runStep: (s, b) => { base = b; } }); } catch (e) {} /* learn the audio folder without running a step */
    await agReady;
    const AG = window.AudioGate; if (!AG) return;
    tour.tryPlay = tryPlay; tour.speak = speak;
    if (base != null) AG.preload(steps.map((s) => base + s.id + ".mp3"));
    await AG.gate({ onGesture: () => AG.unlock(tour.audio) });
  }

  K.run = function (tour, i, steps, fn) {
    K.tour = tour; K.idx = i; K.n = steps.length; K.gen++;
    if (!K._gate) K._gate = firstRun(tour, steps, fn).catch((e) => console.warn("audiogate", e));
    return K._gate.then(() => K._run(tour, i, steps, fn));
  };
  K._run = function (tour, i, steps, fn) {
    hint();
    let dead = false, ghost = null, ghostAudio = null;
    const view = new Proxy(tour, {
      get(t, k) {
        if (dead) {
          if (k === "running") return false;
          if (k === "skip" || k === "paused") return false;
          if (k === "ui") return ghost || (ghost = ghostUi(t.ui));
          if (k === "audio") return ghostAudio || (ghostAudio = Object.assign(Object.create(silent), { src: "", duration: NaN, muted: true }));
          if (k === "click" || k === "unblockSound") return async () => {};
        }
        return Reflect.get(t, k);
      },
      set(t, k, v) { if (!dead) t[k] = v; return true; },
    });
    return new Promise((resolve) => {
      K._jump = (j) => { dead = true; resolve(j); };
      Promise.resolve()
        .then(() => fn(view))
        .then(
          () => { if (!dead) { dead = true; K._jump = null; resolve(null); } },
          (err) => { if (!dead) { dead = true; K._jump = null; console.warn("tour step", steps[i] && steps[i].id, err); resolve(null); } }
        );
    });
  };

  /* Jump to step j. finish=true ends the current step instead (Right on the last step). */
  K.jump = function (j, finish) {
    const t = K.tour;
    if (!t || !t.running || !K._jump) return false;
    j = Math.max(0, Math.min(K.n - 1, j));
    for (const id of sleeps) nativeCT(id);
    sleeps.clear();
    const a = t.audio;
    if (a) { a.onended = null; try { a.pause(); } catch (e) {} }
    document.querySelectorAll(".tp-open,.tp-ripple").forEach((e) => e.remove());
    if (t.ui && t.ui.cursor) t.ui.cursor.classList.remove("press");
    t.skip = false;
    if (t.paused) setPaused(t, false);
    const f = K._jump; K._jump = null; K.jumps++;
    f(finish ? null : j);
    return true;
  };

  function pauseBtn(t) { return t.ui && t.ui.dock && t.ui.dock.querySelector('[data-a="pause"]'); }
  function setPaused(t, p) {
    t.paused = p;
    const b = pauseBtn(t); if (b) b.textContent = p ? "Play" : "Pause";
    const a = t.audio;
    if (a) { if (p) a.pause(); else if (!t.muted && a.src) a.play().catch(() => {}); }
  }
  K.togglePause = function () {
    const t = K.tour; if (!t || !t.running) return;
    const b = pauseBtn(t);
    if (b) b.click(); else setPaused(t, !t.paused); /* reuse the fork's own pause logic when it has a button */
  };

  function hint() {
    if (K._hinted) return; K._hinted = true;
    if (K.tour && K.tour._key) return;
    const h = document.createElement("div");
    h.className = "tk-hint";
    h.setAttribute("aria-hidden", "true");
    h.textContent = "← → skip · space pause";
    h.style.cssText = "position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:100006;pointer-events:none;" +
      "background:rgba(12,18,30,.88);color:#fff;border-radius:999px;padding:7px 14px;font:600 13px/1 ui-monospace,Menlo,monospace;" +
      "letter-spacing:.04em;box-shadow:0 8px 24px rgba(0,0,0,.25);opacity:0;transition:opacity .45s ease";
    (document.body || document.documentElement).appendChild(h);
    requestAnimationFrame(() => { h.style.opacity = "1"; });
    nativeST(() => { h.style.opacity = "0"; nativeST(() => h.remove(), 600); }, 3600);
  }

  function inField(e) {
    const tg = e.target;
    return !!(tg && tg.closest && tg.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]'));
  }
  window.addEventListener("keydown", (e) => {
    const AG = window.AudioGate;
    if (AG && AG.active) return; /* the start card owns the keyboard */
    if (AG && AG.blocked()) { AG.fire(e); if (e.defaultPrevented) return; }
    const t = K.tour;
    if (t && t._key) return; /* this fork has its own keys (this.jump); tourkeys only gates audio */
    if (!t || !t.running || e.altKey || e.ctrlKey || e.metaKey || inField(e)) return;
    let ok = true;
    switch (e.key) {
      case "ArrowRight": if (K.idx + 1 >= K.n) K.jump(K.idx, true); else K.jump(K.idx + 1); break;
      case "ArrowLeft": K.jump(K.idx - 1); break;
      case "Home": K.jump(0); break;
      case "End": K.jump(K.n - 1); break;
      case " ": case "Spacebar": if (!e.repeat) K.togglePause(); break;
      default: ok = false;
    }
    if (ok) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  /* Stop Space from also "clicking" a focused button (e.g. the dock's own Pause) on keyup. */
  window.addEventListener("keyup", (e) => {
    const t = K.tour;
    if (t && !t._key && t.running && (e.key === " " || e.key === "Spacebar") && !inField(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  window.TourKeys = K;
})();
