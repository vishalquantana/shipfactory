
/* Showpilot embed shim (additive, no deps). Lets a trusted parent page drive and watch this player in an iframe.
   Trusted parents: set window.SHOWPILOT_EMBED_ORIGIN = /^https:\/\/([\w-]+\.)*your-domain\.com$/ (a RegExp) before this script; default = same origin only.
   Out: {ns:'showpilot',type:'ready'|'step'|'finish', index, n, id, title}. In: {ns:'showpilot',type:'hello'|'play'|'pause'|'goto', index}.
   Always also dispatches DOM CustomEvents 'showpilot:step' / 'showpilot:finish' on window (e.g. for an analytics tracker).
   Standalone viewers (window.parent === window) see no behaviour change. Protocol: the showpilot skill, "Embedding". */
(function () {
  const T = window.Tour; if (!T || T.__embed) return; T.__embed = 1;
  const emb = window.parent !== window, ao = location.ancestorOrigins && location.ancestorOrigins[0];
  let steps = [], last = null;
  const out = (type, extra) => {
    const m = Object.assign({ ns: "showpilot", type, n: steps.length }, extra || {});
    if (last && type !== "finish") { m.index = last.index; m.id = last.id; m.title = last.title; }
    if (emb) try { window.parent.postMessage(m, ao || "*"); } catch (e) {}
    return m;
  };
  const step = (i) => {
    const s = steps[i]; if (!s) return;
    last = { index: i, id: s.id, title: s.chapter || s.ch || s.id };
    const m = out("step"); dispatchEvent(new CustomEvent("showpilot:step", { detail: m }));
  };
  const start = T.start;
  T.start = function (st, o) {
    steps = st || []; o = o || {}; const oe = o.onEnd;
    o.onEnd = function () { dispatchEvent(new CustomEvent("showpilot:finish", { detail: out("finish") })); return oe && oe.apply(this, arguments); };
    return start.call(this, st, o);
  };
  if (T.go) { const go = T.go; T.go = function (i) { if (i >= 0 && i < steps.length) step(i); return go.apply(this, arguments); }; }
  else if (T.runStep) { const rs = T.runStep; T.runStep = function (s) { step(steps.indexOf(s)); return rs.apply(this, arguments); }; }
  const btn = () => T.ui && T.ui.dock && T.ui.dock.querySelector('[data-a="pause"]');
  const setPause = (p) => { if (T.running && !!T.paused !== p) { if (btn()) btn().click(); else if (T.togglePause) T.togglePause(); else T.paused = p; } };
  if (emb) {
    out("ready");
    addEventListener("message", (e) => {
      const d = e.data;
      if (!d || d.ns !== "showpilot" || e.source !== window.parent || !(window.SHOWPILOT_EMBED_ORIGIN instanceof RegExp ? window.SHOWPILOT_EMBED_ORIGIN.test(e.origin) : e.origin === location.origin)) return;
      if (d.type === "hello") out("ready");
      else if (d.type === "play") setPause(false);
      else if (d.type === "pause") setPause(true);
      else if (d.type === "goto" && T.running) { const i = Math.max(0, Math.min(steps.length - 1, +d.index || 0)); if (window.TourKeys && TourKeys.jump) TourKeys.jump(i); else if (T.go) T.go(i); }
    });
  }
})();
