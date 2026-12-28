/* DTI/SEC + BIR formalization checker — DOM wiring only. All logic lives in formalize.js. No network. */
(function () {
  "use strict";
  var W = window.Formalize;
  var KEY = "omsme-dti-sec-bir-formalization-v1";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function link(label, url) { var a = el("a", null, label); a.href = url; a.rel = "noopener"; return a; }
  /* "today" is taken at the moment of each render, never cached (a page left open overnight). */
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  /* ---- saved state (untrusted: normalised through formalize.js) ---- */
  var rawSaved = null;
  try { rawSaved = localStorage.getItem(KEY); } catch (e) { rawSaved = null; }
  var saved = W.readSaved(rawSaved), input = saved.input, overrides = saved.overrides, loadNote = "";
  if (saved.damaged) {
    try { localStorage.setItem(KEY + "-damaged", rawSaved); } catch (e) { /* nothing more to do */ }
    loadNote = "Your saved entries in this browser could not be read, so the page starts empty. A copy was kept under \u201c" + KEY + "-damaged\u201d in this browser's storage.";
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ input: input, overrides: overrides })); } catch (e) { /* private mode: keep working unsaved */ } }

  /* ---- build the fixed controls ---- */
  W.ENTITIES.forEach(function (e) { var o = el("option", null, e.label); o.value = e.id; $("entity").appendChild(o); });
  W.SCOPES.forEach(function (s) { var o = el("option", null, s.label); o.value = s.id; $("dtiScope").appendChild(o); });
  W.RENEWAL.forEach(function (r) { var o = el("option", null, r.label); o.value = r.id; $("renewal").appendChild(o); });

  var TEXT = { place: "place", sales: "sales", assets: "assets", liabilities: "liabilities" };
  var SELECT = { entity: "entity", lgu: "lgu", dtiScope: "dtiScope", renewal: "renewal" };
  var CHECK = { hasTIN: "hasTIN", retailer: "retailer", hires: "hires" };
  var FEES = { "fee-brgy": "brgy", "fee-mayor": "mayor", "fee-sec": "sec" };
  function paintInputs() {
    Object.keys(TEXT).forEach(function (id) { $(id).value = input[TEXT[id]]; });
    Object.keys(SELECT).forEach(function (id) { $(id).value = input[SELECT[id]]; });
    Object.keys(CHECK).forEach(function (id) { $(id).checked = input[CHECK[id]]; });
    Object.keys(FEES).forEach(function (id) { $(id).value = input.fees[FEES[id]]; });
  }
  function readInputs() {
    var raw = { fees: {} };
    Object.keys(TEXT).forEach(function (id) { raw[TEXT[id]] = $(id).value; });
    Object.keys(SELECT).forEach(function (id) { raw[SELECT[id]] = $(id).value; });
    Object.keys(CHECK).forEach(function (id) { raw[CHECK[id]] = $(id).checked; });
    Object.keys(FEES).forEach(function (id) { raw.fees[FEES[id]] = $(id).value; });
    var prev = input.entity;
    input = W.normalize(raw);
    /* A value that depends on the business type is cleared when the type changes. */
    if (prev && prev !== input.entity) {
      input.dtiScope = ""; input.hasTIN = false; input.liabilities = ""; input.fees.sec = "";
      paintInputs();
    }
  }

  /* ---- figures panel ---- */
  function figValue(f) {
    if (f.unit === "centavos") return W.formatPeso(f.value);
    if (f.unit === "percent") return f.value + "%";
    if (f.unit === "date") return f.value;
    return f.value + " " + f.unit;
  }
  function buildFigs(res) {
    var ul = $("figs"); ul.textContent = "";
    W.FIGURES.forEach(function (f0) {
      var f = res && res.figs ? res.figs[f0.id] : f0;
      var li = el("li", "fig" + (f.yours ? " yours" : ""));
      var top = el("div", "fig-top");
      top.appendChild(el("span", "fig-label", f0.label));
      var val = el("span", "fig-val", figValue(f));
      top.appendChild(val);
      li.appendChild(top);
      var meta = el("p", "fig-meta");
      meta.appendChild(document.createTextNode(f0.rule + " · read " + f0.read + " · "));
      meta.appendChild(link("source", f0.src));
      if (f0.oneSource || f0.indexed) meta.appendChild(el("span", "badge chk", f0.oneSource ? "one source: check current rules" : "inflation-adjusted: check current rules"));
      if (f.yours) meta.appendChild(el("span", "badge yours", "your figure (published: " + figValue({ unit: f0.unit, value: f0.value }) + ")"));
      li.appendChild(meta);
      var row = el("div", "fig-edit");
      var lab = el("label", null, "Your figure"); lab.htmlFor = "ov-" + f0.id;
      var inp = el("input"); inp.type = "text"; inp.id = "ov-" + f0.id; inp.value = overrides[f0.id] || "";
      inp.placeholder = "blank = published figure";
      inp.inputMode = f0.unit === "date" ? "numeric" : "decimal";
      inp.addEventListener("change", function () { overrides[f0.id] = inp.value.trim(); if (!overrides[f0.id]) delete overrides[f0.id]; save(); render(true); });
      row.appendChild(lab); row.appendChild(inp);
      li.appendChild(row);
      ul.appendChild(li);
      if (f.yours) ul.parentNode.open = true;
    });
  }

  /* ---- render ---- */
  var last;
  function feeLine(f) {
    var p = el("p", "fee " + f.kind);
    p.appendChild(el("strong", null, "Fee: "));
    p.appendChild(document.createTextNode(W.feeText(f)));
    return p;
  }
  function render(rebuildFigs) {
    var res = W.plan(input, overrides, today());
    last = res;
    var sec = input.entity && (W.ENTITIES.filter(function (e) { return e.id === input.entity; })[0] || {}).agency === "SEC";
    $("scope-field").hidden = input.entity !== "sole";
    $("tin-field").hidden = input.entity !== "sole";
    $("liab-field").hidden = !sec;
    $("secfee-field").hidden = !sec;

    var msgs = $("msgs"); msgs.textContent = "";
    if (loadNote) msgs.appendChild(el("p", "note bad", loadNote));
    var plan = $("plan"); plan.textContent = "";
    var vs = $("verdicts"); vs.textContent = "";
    var rs = $("renewals"); rs.textContent = "";
    $("fee-gap").textContent = "";

    if (!res.covered) {
      $("first").textContent = res.notCovered ? "Not covered" : "—";
      $("first-sub").textContent = res.message;
      ["c-steps", "c-bir", "c-books", "c-fees"].forEach(function (id) { $(id).textContent = "—"; });
      $("plan-empty").hidden = false;
      $("plan-empty").textContent = res.message;
      $("plan-empty").className = res.notCovered ? "note bad" : "small";
      vs.appendChild(el("li", "small", "No tests until a covered business type is chosen."));
      rs.appendChild(el("li", "small", "No steps yet."));
      if (rebuildFigs) buildFigs(res);
      return;
    }
    $("plan-empty").hidden = true;
    $("first").textContent = res.agency === "DTI" ? "DTI" : "SEC";
    $("first-sub").textContent = res.agency === "DTI" ? "Business name registration, then the barangay, the mayor's permit and the BIR." : "Company registration, then the barangay, the mayor's permit and the BIR.";
    if (input.place.trim()) $("first-sub").textContent += " Business in " + input.place.trim() + ".";
    $("c-steps").textContent = String(res.steps.length);
    $("c-bir").textContent = "steps " + res.beforeBir.map(function (b) { return b.n; }).join(", ");
    $("c-books").textContent = "steps " + res.beforeBooks.map(function (b) { return b.n; }).join(", ");
    $("c-fees").textContent = W.formatPeso(res.fees.knownCentavos);
    $("fee-gap").textContent = res.fees.complete ? "" : "Not the full cost." +
      (res.fees.unknown.length ? " Not yet known: " + res.fees.unknown.join("; ") + "." : "") +
      (res.fees.unstated.length ? " Not stated by this tool: " + res.fees.unstated.join("; ") + "." : "");

    res.errors.forEach(function (t) { msgs.appendChild(el("p", "note bad", t)); });
    res.warnings.forEach(function (t) { msgs.appendChild(el("p", "note", t)); });
    res.notes.forEach(function (n) {
      var p = el("p", "note", n.text + " One source: check current rules. ");
      p.appendChild(link("source", n.src)); msgs.appendChild(p);
    });

    res.steps.forEach(function (s) {
      var li = el("li", "step" + (s.kind === "optional" ? " opt" : ""));
      var head = el("div", "step-head");
      head.appendChild(el("span", "num", String(s.n)));
      head.appendChild(el("h3", null, s.title));
      head.appendChild(el("span", "badge " + (s.kind === "optional" ? "opt" : "req"), s.kind));
      li.appendChild(head);
      var meta = el("p", "meta", s.agency);
      if (s.portal) { meta.appendChild(document.createTextNode(" · ")); meta.appendChild(link(s.portal.label, s.portal.url)); }
      li.appendChild(meta);
      if (s.after.length) li.appendChild(el("p", "needs", "Comes after: " + s.after.map(function (a) { return "step " + a.n + " (" + a.title + ")"; }).join("; ")));
      li.appendChild(el("p", "why", s.why));
      var prep = el("div", "prep"); prep.appendChild(el("strong", null, "Bring:"));
      var ul = el("ul"); s.docs.forEach(function (d) { ul.appendChild(el("li", null, d)); }); prep.appendChild(ul);
      li.appendChild(prep);
      li.appendChild(feeLine(s.fee));
      var t = el("p", "time"); t.appendChild(el("strong", null, "Time: ")); t.appendChild(document.createTextNode(s.time)); li.appendChild(t);
      var g = el("p", "got"); g.appendChild(el("strong", null, "You get: ")); g.appendChild(document.createTextNode(s.output)); li.appendChild(g);
      plan.appendChild(li);
    });

    res.verdicts.forEach(function (v) {
      var li = el("li", "verdict " + v.status);
      var h = el("div", "v-head");
      h.appendChild(el("strong", null, v.title));
      h.appendChild(el("span", "badge st", v.status === "unknown" ? "not assessed" : v.status));
      if (v.check) h.appendChild(el("span", "badge chk", "check current rules"));
      li.appendChild(h);
      li.appendChild(el("p", null, v.text));
      var r = el("p", "small");
      r.appendChild(document.createTextNode("Rule: " + v.rules.filter(function (x, i, a) { return a.indexOf(x) === i; }).join("; ") + " · "));
      r.appendChild(link("source", v.sources[0]));
      li.appendChild(r);
      vs.appendChild(li);
    });

    res.renewals.forEach(function (n) { var li = el("li", null, n.text + " "); li.appendChild(link("source", n.src)); rs.appendChild(li); });
    if (rebuildFigs) buildFigs(res);
  }

  /* ---- events ---- */
  document.querySelectorAll("#entity, #lgu, #dtiScope, #renewal, #hasTIN, #retailer, #hires").forEach(function (n) {
    n.addEventListener("change", function () { readInputs(); save(); render(false); });
  });
  document.querySelectorAll("#place, #sales, #assets, #liabilities, #fee-brgy, #fee-mayor, #fee-sec").forEach(function (n) {
    n.addEventListener("input", function () { readInputs(); save(); render(false); });
  });
  $("print").addEventListener("click", function () { window.print(); });
  $("reset").addEventListener("click", function () {
    input = W.normalize({}); overrides = {}; save(); paintInputs(); render(true);
    $("copy-msg").textContent = "Cleared.";
  });
  $("copy").addEventListener("click", function () {
    var text = W.checklist(W.plan(input, overrides, today()));
    if (!text) { $("copy-msg").textContent = "Nothing to copy yet."; return; }
    var done = function (ok) { $("copy-msg").textContent = ok ? "Checklist copied." : "Could not copy: select the steps and copy them by hand."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    else done(false);
  });

  paintInputs();
  render(true);
})();
