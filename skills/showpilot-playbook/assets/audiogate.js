/* AudioGate: Showpilot rule "the sound must never go off".
   Shared by the tour.js engine (through tourkeys.js) and the reel.js engine. Plain script, safe to load twice.

   AudioGate.gate({ onGesture })   Resolves at once when the browser already allows audio (a short silent clip
                                   plays; navigator.userActivation.hasBeenActive is the fallback).
                                   Otherwise shows a full-screen "Play demo (with sound)" card and resolves on its
                                   click / Enter / Space, calling onGesture(e) synchronously inside that gesture so
                                   the engine can unlock its own <audio> element.
   AudioGate.unlock(audio)         Inside a gesture: prime an <audio> element with a silent clip (Safari/iOS).
   AudioGate.preload(urls)         Fetch every clip up front into blob URLs; AudioGate.src(url) returns the blob
                                   when it is ready, else the original url.
   AudioGate.spinner(on)           Small "Loading narration" pill while a clip is slow.
   AudioGate.needGesture(fn)       Audio was blocked mid-tour: put the full-screen card back ("Click to play with
                                   sound") and call fn(e) on the next trusted click
                                   or keypress (window capture, so it runs before the engine's own handlers).
                                   fn returns true to consume the event. */
(function () {
  if (window.AudioGate) return;
  const ST = window.setTimeout.bind(window);

  /* 0.05 s of 8 kHz 8-bit mono silence as a WAV data URI. */
  const SILENT = (function () {
    const n = 400, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true);
    v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true); b.fill(128, 44);
    let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return "data:audio/wav;base64," + btoa(s);
  })();

  const css = `
  .ag-gate{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(9,11,16,.84);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);cursor:pointer;animation:agF .35s ease;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;text-align:center;padding:24px;box-sizing:border-box}
  .ag-gate button{all:unset;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:18px;outline-offset:8px;border-radius:18px}
  .ag-gate button:focus-visible{outline:3px solid #fff}
  .ag-gate .ag-disc{width:104px;height:104px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 18px 50px rgba(0,0,0,.45);transition:transform .2s ease}
  .ag-gate button:hover .ag-disc{transform:scale(1.06)}
  .ag-gate .ag-disc svg{margin-left:7px}
  .ag-gate .ag-l{font-weight:650;font-size:clamp(20px,2.6vw,28px);letter-spacing:-.01em}
  .ag-gate .ag-s{font-size:15px;opacity:.72}
  .ag-pill{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147482999;display:flex;align-items:center;gap:10px;background:rgba(12,16,24,.92);color:#fff;border-radius:999px;padding:10px 16px;font:600 14px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);pointer-events:none;animation:agF .25s ease}
  .ag-spin{width:16px;height:16px;border-radius:50%;border:2.5px solid rgba(255,255,255,.3);border-top-color:#fff;animation:agR .8s linear infinite}
  .ap-sound,[data-ui="unmute"],[data-ui="sound"],.tp-dock [data-a="mute"]{display:none!important}
  @keyframes agR{to{transform:rotate(360deg)}} @keyframes agF{from{opacity:0}to{opacity:1}}`;
  let styled = false;
  function style() { if (styled) return; styled = true; const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }
  function mount(e) { (document.body || document.documentElement).appendChild(e); }

  const AG = { SILENT, blobs: new Map(), active: false, state: "idle" };
  window.__audioGate = "idle";
  function mark(s) { AG.state = s; window.__audioGate = s; }

  AG.hasActivation = function () { const u = navigator.userActivation; return !!(u && u.hasBeenActive); };

  /* true when audio with sound may start now. */
  /* The silent-clip probe is the truth: userActivation.hasBeenActive can read true while the media policy still
     blocks sound (seen in headless Chromium), so it is only the fallback when play() gives no promise. */
  AG.allowed = async function () {
    const a = new Audio(); a.src = SILENT; a.volume = 0.01;
    let p; try { p = a.play(); } catch (e) { return AG.hasActivation(); }
    if (!p || !p.then) return AG.hasActivation();
    const r = await Promise.race([p.then(() => true, () => false), new Promise((res) => ST(() => res(false), 500))]);
    try { a.pause(); } catch (e) {}
    return r;
  };

  AG.unlock = function (audio) {
    if (!audio) return;
    try {
      const keep = audio.getAttribute && audio.getAttribute("src");
      if (!keep) { audio.src = SILENT; const p = audio.play(); if (p && p.catch) p.catch(() => {}); }
      else { audio.muted = false; }
    } catch (e) {}
  };

  AG.gate = async function (opts = {}) {
    if (await AG.allowed()) { mark("allowed"); return "allowed"; }
    style();
    mark("shown");
    AG.active = true;
    return new Promise((resolve) => {
      const card = document.createElement("div");
      card.className = "ag-gate"; card.setAttribute("data-audiogate", ""); card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Play demo with sound");
      card.innerHTML = `<button type="button" aria-label="Play demo with sound"><span class="ag-disc"><svg viewBox="0 0 24 24" width="42" height="42" aria-hidden="true"><path d="M6 4l14 8-14 8z" fill="#111"/></svg></span>` +
        `<span class="ag-l">${opts.label || "Play demo (with sound)"}</span><span class="ag-s">${opts.sub || "Turn your sound on. Narrated walkthrough."}</span></button>`;
      const inCard = (e) => e.target && e.target.closest && e.target.closest(".ag-gate");
      const stop = (e) => { if (inCard(e)) { e.stopImmediatePropagation(); e.stopPropagation(); } };
      const go = (e) => {
        if (!AG.active) return;
        AG.active = false;
        try { if (opts.onGesture) opts.onGesture(e); } catch (err) { console.warn("audiogate onGesture", err); }
        ["pointerdown", "mousedown", "touchstart", "pointerup", "mouseup"].forEach((t) => window.removeEventListener(t, stop, true));
        window.removeEventListener("click", onClick, true); window.removeEventListener("keydown", onKey, true);
        card.style.transition = "opacity .25s"; card.style.opacity = "0"; ST(() => card.remove(), 260);
        mark("started");
        resolve("gesture");
      };
      const onClick = (e) => { if (!inCard(e)) return; stop(e); e.preventDefault(); go(e); };
      const onKey = (e) => {
        if (!AG.active || e.altKey || e.ctrlKey || e.metaKey) return;
        if (["Tab", "Shift", "Control", "Alt", "Meta", "Escape", "CapsLock"].includes(e.key)) return;
        e.preventDefault(); e.stopImmediatePropagation(); go(e);
      };
      ["pointerdown", "mousedown", "touchstart", "pointerup", "mouseup"].forEach((t) => window.addEventListener(t, stop, true));
      window.addEventListener("click", onClick, true);
      window.addEventListener("keydown", onKey, true);
      AG.onGateKey = onKey;
      mount(card);
      const b = card.querySelector("button"); try { b.focus({ preventScroll: true }); } catch (e) {}
    });
  };

  /* In step order, three at a time, so the first clips land first and never queue behind the whole tour. */
  const queue = [], waiters = new Map(); let inflight = 0;
  function pump() {
    while (inflight < 3 && queue.length) {
      const u = queue.shift(); inflight++;
      fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && b.size) AG.blobs.set(u, URL.createObjectURL(b)); }).catch(() => {})
        .then(() => { inflight--; AG.blobs.set(u, AG.blobs.get(u) || false); (waiters.get(u) || []).forEach((f) => f()); waiters.delete(u); pump(); });
    }
  }
  AG.preload = function (urls) {
    for (const u0 of urls || []) {
      let u; try { u = new URL(u0, location.href).href; } catch (e) { continue; }
      if (AG.blobs.has(u)) continue;
      AG.blobs.set(u, null); queue.push(u);
    }
    pump();
  };
  /* Resolves when that clip's preload has finished (at once if it was never queued or is done). */
  AG.ready = function (u0) {
    let u; try { u = new URL(u0, location.href).href; } catch (e) { return Promise.resolve(); }
    if (AG.blobs.get(u) !== null) return Promise.resolve();
    const i = queue.indexOf(u); if (i > 0) { queue.splice(i, 1); queue.unshift(u); } /* jump the queue: this one is needed now */
    return new Promise((r) => { if (!waiters.has(u)) waiters.set(u, []); waiters.get(u).push(r); });
  };
  AG.src = function (u0) {
    let u; try { u = new URL(u0, location.href).href; } catch (e) { return u0; }
    return AG.blobs.get(u) || u0;
  };

  let spinEl = null, spinN = 0;
  AG.spinner = function (on) {
    spinN = Math.max(0, spinN + (on ? 1 : -1));
    if (spinN && !spinEl) { style(); spinEl = document.createElement("div"); spinEl.className = "ag-pill"; spinEl.setAttribute("data-audiogate-spinner", ""); spinEl.innerHTML = '<i class="ag-spin"></i><span>Loading narration</span>'; mount(spinEl); }
    if (!spinN && spinEl) { spinEl.remove(); spinEl = null; }
  };

  let askEl = null, askFn = null;
  function clearAsk() { askFn = null; if (askEl) { askEl.remove(); askEl = null; } window.removeEventListener("pointerdown", onAsk, true); window.removeEventListener("keydown", onAsk, true); }
  function onAsk(e) {
    if (!askFn || !e.isTrusted) return;
    if (e.type === "keydown" && (e.altKey || e.ctrlKey || e.metaKey || ["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"].includes(e.key))) return;
    const fn = askFn; clearAsk(); mark("recovered");
    let consume = true; try { consume = fn(e) !== false; } catch (err) { console.warn("audiogate recover", err); }
    if (consume) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  AG.needGesture = function (fn) {
    style(); askFn = fn; mark("blocked");
    if (!askEl) {
      askEl = document.createElement("div"); askEl.className = "ag-gate"; askEl.setAttribute("data-audiogate-ask", "");
      askEl.innerHTML = '<button type="button" aria-label="Click to play with sound"><span class="ag-disc"><svg viewBox="0 0 24 24" width="42" height="42" aria-hidden="true"><path d="M6 4l14 8-14 8z" fill="#111"/></svg></span><span class="ag-l">Click to play with sound</span><span class="ag-s">Your browser paused the narration.</span></button>';
      mount(askEl);
    }
    window.addEventListener("pointerdown", onAsk, true); window.addEventListener("keydown", onAsk, true);
  };
  AG.blocked = function () { return !!askFn; };
  AG.fire = onAsk; /* for engines whose own capture-phase key handler runs before ours */
  AG.clearAsk = clearAsk;

  if (document.head) style(); else document.addEventListener("DOMContentLoaded", style); /* hides any mute / "Tap for sound" control: sound is always on */
  window.AudioGate = AG;
})();
