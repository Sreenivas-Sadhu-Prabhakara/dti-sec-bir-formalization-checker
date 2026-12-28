/* DTI/SEC + LGU + BIR formalization checker — pure logic. No DOM, no network.
   Loaded as a browser global (window.Formalize) and as a CommonJS module for node --test.

   Input: business type, city or municipality, DTI scope, optional figures (sales, assets).
   Output: the registration steps in an order that respects every prerequisite, the documents,
   fees (known amounts in integer centavos, unknown ones listed, never counted as zero), legal
   time limits, which steps must come before the BIR TIN/COR and the books of account, and the
   threshold tests the figures trigger, each with the rule it came from. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./rules.js"));
  else root.Formalize = factory(root.FormalizeRules);
})(typeof self !== "undefined" ? self : this, function (R) {
  "use strict";

  var ENTITIES = [
    { id: "sole", label: "Sole proprietorship (one owner)", agency: "DTI", birForm: "1901" },
    { id: "partnership", label: "Partnership", agency: "SEC", birForm: "1903" },
    { id: "corporation", label: "Corporation", agency: "SEC", birForm: "1903" },
    { id: "opc", label: "One Person Corporation (OPC)", agency: "SEC", birForm: "1903" },
    { id: "cooperative", label: "Cooperative", agency: null,
      why: "Cooperatives register with the Cooperative Development Authority (CDA), not with DTI or SEC. This tool does not plan that path, so it shows no steps rather than a wrong list." },
    { id: "professional", label: "Licensed professional practising the profession", agency: null,
      why: "This tool does not plan the path for a licensed professional practising the profession (for example a doctor, lawyer or engineer): ask your BIR Revenue District Office and city hall. Professional services are also excluded from the BMBE scheme (RA 9178 s.3(a))." }
  ];
  var SCOPES = [
    { id: "barangay", label: "Barangay", fig: "dtiBarangay" },
    { id: "city", label: "City or municipality", fig: "dtiCity" },
    { id: "region", label: "Region", fig: "dtiRegion" },
    { id: "national", label: "National", fig: "dtiNational" }
  ];
  var BY = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; };

  /* ---------- numbers ---------- */
  /* A typed peso amount -> integer centavos. Commas only as a well-formed thousands separator:
     international (100,000) or Indian (1,00,000) grouping. "1,5", "80,50", "1,00,00" are refused. */
  function parsePeso(raw) {
    var s = String(raw == null ? "" : raw).trim().replace(/^(₱|php|p)\s*/i, "").replace(/\s+/g, "");
    if (s === "") return { ok: true, centavos: null };
    var m = /^(\d+(?:,\d+)*)(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return { ok: false, error: "could not read \"" + String(raw).trim() + "\" as a peso amount (use digits, an optional point and at most two decimals)" };
    var whole = m[1];
    if (whole.indexOf(",") >= 0 && !/^\d{1,3}(,\d{3})+$/.test(whole) && !/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole))
      return { ok: false, error: "\"" + String(raw).trim() + "\" has a comma that is not a thousands separator (write 1,500 or 1500; a decimal comma is not accepted, use a point)" };
    var digits = whole.replace(/,/g, "").replace(/^0+(?=\d)/, "");
    if (digits.length > 13) return { ok: false, error: "\"" + String(raw).trim() + "\" is too large" };
    var frac = (m[2] || "").padEnd(2, "0");
    return { ok: true, centavos: Number(digits) * 100 + Number(frac) };
  }
  function formatPeso(c) {
    var neg = c < 0; c = Math.abs(c);
    var whole = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    var frac = String(c % 100).padStart(2, "0");
    return (neg ? "-" : "") + "PHP " + whole + "." + frac;
  }

  /* ---------- figures, with the user's replacements ---------- */
  function figures(overrides) {
    var out = {}, problems = [];
    overrides = overrides && typeof overrides === "object" ? overrides : {};
    R.FIGURES.forEach(function (f) {
      var g = {}; Object.keys(f).forEach(function (k) { g[k] = f[k]; });
      g.yours = false; g.original = f.value;
      var o = overrides[f.id];
      if (o != null && String(o).trim() !== "") {
        var v = null, err = null;
        if (f.unit === "centavos") { var p = parsePeso(o); if (p.ok) v = p.centavos; else err = p.error; }
        else if (f.unit === "date") { if (/^\d{4}-\d{2}-\d{2}$/.test(String(o).trim())) v = String(o).trim(); else err = "\"" + o + "\" is not a date like 2026-12-31"; }
        else if (/^\d{1,4}$/.test(String(o).trim())) v = Number(String(o).trim());
        else err = "\"" + o + "\" is not a whole number";
        if (err) problems.push(f.label + ": " + err + " — the published figure is still used");
        else if (v !== f.value) { g.value = v; g.yours = true; }
      }
      out[f.id] = g;
    });
    return { figs: out, problems: problems };
  }

  /* ---------- the steps ---------- */
  function isSec(p) { var e = BY(ENTITIES, p.entity); return !!e && e.agency === "SEC"; }
  function isSole(p) { return p.entity === "sole"; }
  var ALWAYS = function () { return true; };

  /* fee(p, F): {kind:"known", centavos, note} | {kind:"enter", key, label} | {kind:"free", note}
     | {kind:"unstated", note} | {kind:"choose", note}. Only "known" and entered "enter" amounts add up. */
  var STEPS = [
    { id: "dti", when: isSole, kind: "required", requires: [],
      title: "Register the business name with DTI",
      agency: "Department of Trade and Industry (DTI), Business Name Registration System",
      portal: { label: "bnrs.dti.gov.ph", url: "https://bnrs.dti.gov.ph/" },
      why: "A sole proprietorship trades under a name registered with DTI. Every later permit and the BIR registration is issued in that exact name. The scope you choose sets the fee and where the name is protected; changing the scope later counts as a new application.",
      docs: ["A valid government-issued ID", "Two or three alternative business names", "The territorial scope you want (barangay, city or municipality, region or national)"],
      fee: function (p, F) {
        var sc = BY(SCOPES, p.dtiScope);
        if (!sc) return { kind: "choose", note: "Choose a DTI scope to see this fee." };
        return { kind: "known", centavos: F[sc.fig].value + F.dtiStamp.value, figs: [sc.fig, "dtiStamp"],
          note: sc.label + " scope " + formatPeso(F[sc.fig].value) + " + documentary stamp tax " + formatPeso(F.dtiStamp.value) };
      },
      time: function () { return "Applied for online. RA 11032 caps any government transaction at 3 working days (simple) or 7 (complex), as stated in the office's Citizen's Charter."; },
      output: function (p, F) { return "Certificate of Business Name Registration, valid " + F.dtiYears.value + " years"; } },

    { id: "sec", when: isSec, kind: "required", requires: [],
      title: "Register the partnership or corporation with the SEC",
      agency: "Securities and Exchange Commission (SEC), online registration (eSPARC)",
      portal: { label: "sec.gov.ph", url: "https://www.sec.gov.ph/" },
      why: "A partnership or corporation exists as a legal person only once the SEC registers it. The name is verified first, then the founding documents are filed and the fees paid online. An updated system (eSPARC Dynamic) was announced on 10 December 2026: follow what the SEC portal shows.",
      docs: function (p) {
        var d = { partnership: "Articles of Partnership", corporation: "Articles of Incorporation and By-laws", opc: "Articles of Incorporation of the One Person Corporation, with the nominee and alternate nominee named" }[p.entity];
        return ["A verified or reserved name", d, "IDs and TINs of the partners, incorporators, directors and treasurer", "Whatever else the SEC portal lists for your company type"];
      },
      fee: function () { return { kind: "enter", key: "sec", label: "SEC registration fees (shown by the SEC when you file)" }; },
      time: function () { return "Filed online. RA 11032 caps it at 3 working days (simple) or 7 (complex); the SEC announced one-day registration rules in 2026 (check the portal)."; },
      output: function (p) { return p.entity === "partnership" ? "SEC Certificate of Registration" : "SEC Certificate of Incorporation"; } },

    { id: "brgy", when: ALWAYS, kind: "required", requires: ["dti", "sec"],
      title: "Barangay clearance for the business address",
      agency: "Applied for at the city or municipal hall (Business One-Stop Shop), for your barangay",
      portal: null,
      why: "No city or town may issue a business permit until the barangay where the business sits has cleared it (RA 7160 s.152(c)). Under the Ease of Doing Business Act (RA 11032) it is applied for at the city or municipal hall, on the same unified form as the mayor's permit.",
      docs: ["DTI or SEC certificate", "Lease contract, or proof that you own the place", "Valid ID of the owner or authorised representative"],
      fee: function () { return { kind: "enter", key: "brgy", label: "Barangay clearance fee (set by your barangay)" }; },
      time: function (p, F) { return "The barangay must act within " + F.brgyClearanceDays.value + " working days; if it does not, the city or town may issue the permit anyway (RA 7160 s.152(c))."; },
      output: function () { return "Barangay business clearance"; } },

    { id: "mayor", when: ALWAYS, kind: "required", requires: ["brgy", "dti", "sec"],
      title: "Mayor's (business) permit",
      agency: "City or municipal Business Permits and Licensing Office (BPLO), at the Business One-Stop Shop",
      portal: null,
      why: "The permit lets you operate at this address. One unified form covers the local business tax, zoning, sanitary and building clearances and the fire clearance from the Bureau of Fire Protection (RA 11032 s.11). The city or town assesses the local business tax and the fees; its ordinance sets the rates.",
      docs: ["DTI or SEC certificate and the barangay clearance", "Lease contract or title; a location sketch", "The unified business application form, and any clearance your city or town lists"],
      fee: function () { return { kind: "enter", key: "mayor", label: "Mayor's permit assessment: local business tax and fees (from your city or town)" }; },
      time: function (p, F) { return "Longest processing time under RA 11032: " + F.simpleDays.value + " working days (simple) or " + F.complexDays.value + " (complex), " + F.technicalDays.value + " for highly technical or risky activities, extendable once. Your city's Citizen's Charter states its own time."; },
      output: function (p) {
        return p.renewal === "anniversary" ? "Mayor's permit, renewed every year on the date it was issued"
          : "Mayor's permit. Renew it every year " + (p.renewal === "jan31" ? "in January" : "by 20 January") + " (your city or town's setting above), which can be only weeks after you got it";
      } },

    { id: "bir", when: ALWAYS, kind: "required", requires: ["mayor", "dti", "sec"],
      title: "Register with the BIR: TIN and Certificate of Registration (Form 2303)",
      agency: "Bureau of Internal Revenue (BIR), the Revenue District Office for your business address",
      portal: { label: "bir.gov.ph (ORUS online registration)", url: "https://www.bir.gov.ph/" },
      why: "Every business registers with the BIR once, on or before it starts doing business (NIRC s.236(A) as amended by RA 11976). The Certificate of Registration lists the taxes you must file. There is no yearly BIR registration fee any more: the PHP 500 fee was abolished by RA 11976.",
      docs: function (p) {
        var e = BY(ENTITIES, p.entity);
        var d = ["BIR Form " + e.birForm + " (" + (e.birForm === "1901" ? "self-employed individuals and sole proprietors" : "partnerships and corporations") + ")",
          (isSole(p) ? "DTI certificate" : "SEC certificate") + " and the mayor's permit (some offices accept proof that you applied for it)",
          "Lease contract or title of the business address", isSole(p) ? "Valid ID" : "Valid IDs and TINs of the partners or officers"];
        if (isSole(p) && p.hasTIN) d.push("Your existing personal TIN: you keep it. A person has one TIN for life, so do not apply for a second one");
        return d;
      },
      fee: function () { return { kind: "free", note: "No registration fee (yearly PHP 500 fee abolished by RA 11976)" }; },
      time: function () { return "Register on or before the day you start the business. RA 11032 caps the processing at 3 working days (simple) or 7 (complex)."; },
      output: function () { return "TIN and Certificate of Registration (Form 2303)"; } },

    { id: "books", when: ALWAYS, kind: "required", requires: ["bir"],
      title: "Register your books of account",
      agency: "BIR Revenue District Office",
      portal: { label: "bir.gov.ph", url: "https://www.bir.gov.ph/" },
      why: "Choose manual books, loose-leaf books (needs a Permit to Use) or computerised books (needs an Acknowledgement Certificate). The BIR can process loose-leaf and computerised books only after your TIN exists, so this step comes after registration, and your transactions must be recorded from the day you start.",
      docs: ["Certificate of Registration (Form 2303)", "Manual books (for example a journal and a ledger) to be stamped, or the loose-leaf or computerised-system application the BIR asks for"],
      fee: function () { return { kind: "unstated", note: "Not stated by this tool: ask your Revenue District Office" }; },
      time: function () { return "Before the first transaction is recorded."; },
      output: function (p, F) { return "Registered books. Keep books and records for " + F.booksYears.value + " years (NIRC s.235)."; } },

    { id: "invoices", when: ALWAYS, kind: "required", requires: ["bir"],
      title: "Get an Authority to Print, then have your Invoices printed",
      agency: "BIR (authority to print) · a BIR-accredited printer",
      portal: { label: "bir.gov.ph", url: "https://www.bir.gov.ph/" },
      why: "Since RA 11976 the Invoice is the sales document for both goods and services; an Official Receipt no longer supports a sale for tax. The BIR issues the authority to print free of charge, and only then may an accredited printer print your serially numbered invoices (NIRC s.238). The printer's own charge is not counted here.",
      docs: ["Certificate of Registration (Form 2303)", "The accredited printer's details", "Or, instead of printed invoices, the BIR permit for a computerised or electronic invoicing system"],
      fee: function () { return { kind: "free", note: "Authority to print: free of charge (NIRC s.238); the printer's charge is not counted" }; },
      time: function () { return "Before the first sale."; },
      output: function (p, F) { return "Registered, serially numbered Invoices. Issue one for every sale of " + formatPeso(F.invoiceThreshold.value) + " or more, or when the buyer asks; smaller sales go on one invoice at the end of the day (NIRC s.237(A))."; } },

    { id: "bmbe", when: function (p, F, n) { return !(n.assets != null && n.assets > F.bmbeAssetCap.value); }, kind: "optional", requires: ["dti", "sec"],
      title: "Optional: BMBE certificate (Barangay Micro Business Enterprise)",
      agency: "DTI Negosyo Center",
      portal: { label: "dti.gov.ph", url: "https://www.dti.gov.ph/" },
      why: "A business with total assets, land excluded, of not more than the BMBE limit may apply for a BMBE certificate. It frees the operating income from income tax and exempts the business from the minimum wage law; workers still get social security and health cover. Only DTI, through its Negosyo Centers, issues it (RA 10644). The Negosyo Center may ask for your permit or BIR papers.",
      docs: ["DTI or SEC certificate", "A list of your assets with their values (land is left out)"],
      fee: function (p, F) { return { kind: "unstated", note: "Up to " + formatPeso(F.bmbeMaxFee.value) + " (the legal maximum); not counted in the total because the step is optional" }; },
      time: function () { return "RA 11032 caps it at 3 working days (simple) or 7 (complex)."; },
      output: function (p, F) { return "BMBE Certificate of Authority, valid " + F.bmbeYears.value + " years, renewable"; } }
  ];
  var STEP = {}; STEPS.forEach(function (s) { STEP[s.id] = s; });

  /* ---------- input ---------- */
  function normalize(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    var str = function (v) { return typeof v === "string" ? v : ""; };
    var fees = raw.fees && typeof raw.fees === "object" ? raw.fees : {};
    return {
      entity: BY(ENTITIES, raw.entity) ? raw.entity : "",
      lgu: raw.lgu === "city" || raw.lgu === "municipality" ? raw.lgu : "",
      place: str(raw.place).slice(0, 80),
      dtiScope: BY(SCOPES, raw.dtiScope) ? raw.dtiScope : "",
      sales: str(raw.sales), assets: str(raw.assets), liabilities: str(raw.liabilities),
      retailer: raw.retailer === true, hasTIN: raw.hasTIN === true, hires: raw.hires === true,
      renewal: BY(R.RENEWAL, raw.renewal) ? raw.renewal : "jan20",
      fees: { brgy: str(fees.brgy), mayor: str(fees.mayor), sec: str(fees.sec) }
    };
  }

  /* Stable topological order: STEPS order wherever prerequisites allow. Requirements that do
     not apply to this business are dropped, not treated as blocking. */
  function order(ids) {
    var inPlan = {}; ids.forEach(function (id) { inPlan[id] = true; });
    var done = {}, out = [];
    while (out.length < ids.length) {
      var moved = false;
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i];
        if (done[id]) continue;
        if (STEP[id].requires.every(function (r) { return !inPlan[r] || done[r]; })) { done[id] = true; out.push(id); moved = true; break; }
      }
      if (!moved) throw new Error("circular prerequisites among " + ids.join(", "));
    }
    return out;
  }
  function before(id, inPlan) {
    var seen = {}, stack = [id];
    while (stack.length) {
      STEP[stack.pop()].requires.forEach(function (r) { if (inPlan[r] && !seen[r]) { seen[r] = true; stack.push(r); } });
    }
    return seen;
  }

  function sizeOf(c, F) {
    if (c >= F.sizeLarge.value) return "large";
    if (c >= F.sizeMedium.value) return "medium";
    if (c >= F.sizeSmall.value) return "small";
    return "micro";
  }

  /* today: "YYYY-MM-DD", taken by the caller at the moment of use. */
  function plan(rawInput, overrides, today) {
    var p = normalize(rawInput);
    var fx = figures(overrides), F = fx.figs;
    var res = { input: p, figs: F, errors: [], warnings: [], notes: [], steps: [], verdicts: [], renewals: [], covered: false };
    fx.problems.forEach(function (x) { res.errors.push(x); });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(today || ""))) throw new Error("plan() needs today's date as YYYY-MM-DD");

    var ent = BY(ENTITIES, p.entity);
    if (!ent) { res.message = "Choose the type of business to see the steps."; return res; }
    if (!ent.agency) { res.message = ent.why; res.notCovered = true; return res; }
    res.covered = true; res.agency = ent.agency;

    var n = {}, labels = { sales: "Expected yearly gross sales", assets: "Total assets, land excluded", liabilities: "Total liabilities" };
    ["sales", "assets", "liabilities"].forEach(function (k) {
      var r = parsePeso(p[k]);
      if (r.ok) n[k] = r.centavos; else { n[k] = null; n[k + "Bad"] = true; res.errors.push(labels[k] + ": " + r.error); }
    });
    var FEE_NAMES = { brgy: "Barangay clearance fee", mayor: "Mayor's permit assessment", sec: "SEC registration fees" };
    var entered = {};
    ["brgy", "mayor", "sec"].forEach(function (k) {
      var r = parsePeso(p.fees[k]);
      if (r.ok) entered[k] = r.centavos; else { entered[k] = null; res.errors.push(FEE_NAMES[k] + ": " + r.error + " — counted as not yet known"); }
    });

    var ids = STEPS.filter(function (s) { return s.when(p, F, n); }).map(function (s) { return s.id; });
    var inPlan = {}; ids.forEach(function (id) { inPlan[id] = true; });
    var ordered = order(ids);
    var pos = {}; ordered.forEach(function (id, i) { pos[id] = i + 1; });

    var known = 0, unknown = [], unstated = [];
    ordered.forEach(function (id) {
      var s = STEP[id];
      var fee = s.fee(p, F);
      if (fee.kind === "enter") {
        var c = entered[fee.key];
        fee = c == null ? { kind: "enter", key: fee.key, label: fee.label, centavos: null } : { kind: "entered", key: fee.key, label: fee.label, centavos: c };
      }
      if (s.kind === "required") {
        if (fee.kind === "known" || fee.kind === "entered") known += fee.centavos;
        else if (fee.kind === "enter" || fee.kind === "choose") unknown.push(s.title);
        else if (fee.kind === "unstated") unstated.push(s.title);
      }
      res.steps.push({
        id: id, n: pos[id], kind: s.kind, title: s.title, agency: s.agency, portal: s.portal, why: s.why,
        docs: typeof s.docs === "function" ? s.docs(p) : s.docs.slice(),
        fee: fee, time: s.time(p, F), output: s.output(p, F),
        after: s.requires.filter(function (r) { return inPlan[r]; }).map(function (r) { return { id: r, n: pos[r], title: STEP[r].title }; }).sort(function (x, y) { return x.n - y.n; })
      });
    });
    var pick = function (set) { return ordered.filter(function (id) { return set[id] && STEP[id].kind === "required"; }).map(function (id) { return { id: id, n: pos[id], title: STEP[id].title }; }); };
    res.beforeBir = pick(before("bir", inPlan));
    res.beforeBooks = pick(before("books", inPlan));
    res.fees = { knownCentavos: known, unknown: unknown, unstated: unstated, complete: unknown.length === 0 && unstated.length === 0 };

    /* ---------- threshold tests: each with its rule, never a bare yes/no ---------- */
    var V = function (id, title, status, text, figIds) {
      var f = figIds.map(function (k) { return F[k]; });
      res.verdicts.push({ id: id, title: title, status: status, text: text, rules: f.map(function (x) { return x.rule; }),
        sources: f.map(function (x) { return x.src; }), check: f.some(function (x) { return x.oneSource || x.indexed || x.yours; }) });
    };
    var na = function (k) { return n[k + "Bad"] ? "Not assessed: the figure typed could not be read." : "Not assessed: enter the figure above to check this."; };
    if (n.sales == null) {
      V("size", "Taxpayer size", "unknown", na("sales"), ["sizeSmall"]);
      V("vat", "VAT registration", "unknown", na("sales"), ["vatThreshold"]);
      V("cpa", "BIR: books audited by an independent CPA", "unknown", na("sales"), ["birAuditSales"]);
    } else {
      var sz = sizeOf(n.sales, F);
      V("size", "Taxpayer size", sz, "With yearly gross sales of " + formatPeso(n.sales) + " the business is a " + sz + " taxpayer (micro below " + formatPeso(F.sizeSmall.value) + "; small up to below " + formatPeso(F.sizeMedium.value) + "; medium up to below " + formatPeso(F.sizeLarge.value) + "; large from there).", ["sizeSmall", "sizeMedium", "sizeLarge"]);
      if (n.sales > F.vatThreshold.value)
        V("vat", "VAT registration", "yes", formatPeso(n.sales) + " is above the VAT-exempt ceiling of " + formatPeso(F.vatThreshold.value) + ": register for VAT at the BIR. A VAT-registered business issues an invoice for every sale, whatever the amount.", ["vatThreshold"]);
      else
        V("vat", "VAT registration", "no", formatPeso(n.sales) + " does not exceed the VAT-exempt ceiling of " + formatPeso(F.vatThreshold.value) + ", so VAT registration is not required by this test; the BIR registers you for the non-VAT tax that applies (and an individual may choose the 8% option). Register for VAT as soon as you expect sales above the ceiling.", ["vatThreshold"]);
      if (n.sales > F.birAuditSales.value)
        V("cpa", "BIR: books audited by an independent CPA", "yes", formatPeso(n.sales) + " exceeds " + formatPeso(F.birAuditSales.value) + ": the books must be audited each year by an independent CPA for the BIR.", ["birAuditSales"]);
      else
        V("cpa", "BIR: books audited by an independent CPA", "no", formatPeso(n.sales) + " does not exceed " + formatPeso(F.birAuditSales.value) + ": the BIR's CPA-audit test is not triggered (books must still be kept and registered).", ["birAuditSales"]);
    }
    if (isSec(p)) {
      if (n.assets == null && n.liabilities == null) V("secaudit", "SEC: audited financial statements", "unknown", n.assetsBad || n.liabilitiesBad ? "Not assessed: a figure typed could not be read." : "Not assessed: enter total assets and total liabilities above.", ["secAuditCap"]);
      else {
        var over = (n.assets != null && n.assets > F.secAuditCap.value) || (n.liabilities != null && n.liabilities > F.secAuditCap.value);
        var oneMissing = n.assets == null || n.liabilities == null;
        V("secaudit", "SEC: audited financial statements", over ? "yes" : (oneMissing ? "unknown" : "no"),
          over ? "Total assets or total liabilities exceed " + formatPeso(F.secAuditCap.value) + ": the SEC wants audited statements. This is a separate test from the BIR's."
            : oneMissing ? "Only one of total assets and total liabilities was entered; the SEC test looks at both. Not assessed."
              : "Neither total assets nor total liabilities exceeds " + formatPeso(F.secAuditCap.value) + ": the SEC's audit test is not triggered. The BIR test above is separate.", ["secAuditCap"]);
      }
    }
    if (n.assets == null) V("bmbe", "BMBE eligibility (asset test only)", "unknown", na("assets"), ["bmbeAssetCap"]);
    else if (n.assets > F.bmbeAssetCap.value) V("bmbe", "BMBE eligibility (asset test only)", "no", formatPeso(n.assets) + " is more than the BMBE limit of " + formatPeso(F.bmbeAssetCap.value) + " (land excluded), so the BMBE step is not listed.", ["bmbeAssetCap"]);
    else V("bmbe", "BMBE eligibility (asset test only)", "yes", formatPeso(n.assets) + " is not more than the BMBE limit of " + formatPeso(F.bmbeAssetCap.value) + " (land excluded): you may apply. The Negosyo Center applies the full rules; this checks the asset figure only.", ["bmbeAssetCap"]);
    if (p.retailer) {
      if (!p.lgu) V("brgytax", "Small retailer: taxed only by the barangay", "unknown", "Not assessed: choose whether the place is a city or a municipality.", ["brgyRetailCity"]);
      else if (n.sales == null) V("brgytax", "Small retailer: taxed only by the barangay", "unknown", na("sales"), [p.lgu === "city" ? "brgyRetailCity" : "brgyRetailTown"]);
      else {
        var cap = p.lgu === "city" ? F.brgyRetailCity : F.brgyRetailTown;
        V("brgytax", "Small retailer: taxed only by the barangay", n.sales <= cap.value ? "yes" : "no",
          n.sales <= cap.value ? "A store with yearly sales of " + formatPeso(n.sales) + " (" + formatPeso(cap.value) + " or less in a " + p.lgu + ") is taxed on its sales only by the barangay, at up to 1%. The test uses the previous calendar year's sales. You still need the barangay clearance and the permit steps; ask the BPLO what it charges."
            : formatPeso(n.sales) + " is above " + formatPeso(cap.value) + ": the city or town's local business tax applies, at the rate in its ordinance.", [cap.id]);
      }
    }

    /* ---------- warnings and dated notes ---------- */
    if (isSole(p) && !p.dtiScope) res.warnings.push("Choose the DTI scope: the DTI fee is not known until you do.");
    if (!p.lgu) res.warnings.push("Choose whether your business is in a city or a municipality.");
    if (p.hires) res.warnings.push("You plan to hire: employer registration with SSS, PhilHealth and Pag-IBIG is also needed, and this tool does not plan those steps.");
    if (isSec(p) && today <= F.secDiscountEnds.value)
      res.notes.push({ text: "Until " + F.secDiscountEnds.value + " the SEC gives MSMEs with assets up to PHP 100 million " + F.secDiscountPct.value + "% off registration fees (SEC MC 13, s. 2026). The SEC applies it when you pay; enter the fee it actually charges.", src: F.secDiscountEnds.src, check: true });
    Object.keys(F).forEach(function (k) { if (F[k].yours) res.warnings.push("You replaced a published figure: " + F[k].label + "."); });

    /* ---------- after registration ---------- */
    var ren = BY(R.RENEWAL, p.renewal);
    res.renewals.push({ text: "Mayor's permit: renew every year — " + ren.label.charAt(0).toLowerCase() + ren.label.slice(1) + ". Your city or town decides; check with the BPLO.", src: R.RENEWAL_SRC });
    if (isSole(p)) res.renewals.push({ text: "DTI business name: renew every " + F.dtiYears.value + " years. A late renewal within " + F.dtiLateDays.value + " days after the regular period costs a 50% surcharge.", src: F.dtiYears.src });
    res.renewals.push({ text: "BIR: no yearly registration or renewal fee (abolished by RA 11976). File the returns your Form 2303 lists.", src: F.vatThreshold.src });
    res.renewals.push({ text: "BMBE certificate, if you get one: renew every " + F.bmbeYears.value + " years.", src: F.bmbeYears.src });
    res.renewals.push({ text: "Keep books and records for " + F.booksYears.value + " years.", src: F.booksYears.src });
    return res;
  }

  /* Saved state from localStorage (untrusted). Unreadable text is reported as damaged, not opened as empty. */
  function readSaved(text) {
    if (text == null) return { input: normalize({}), overrides: {}, damaged: false };
    var s = null; try { s = JSON.parse(text); } catch (e) { s = null; }
    if (!s || typeof s !== "object" || Array.isArray(s)) return { input: normalize({}), overrides: {}, damaged: true };
    var ov = {};
    if (s.overrides && typeof s.overrides === "object") R.FIGURES.forEach(function (f) { var v = s.overrides[f.id]; if (typeof v === "string") ov[f.id] = v; });
    return { input: normalize(s.input), overrides: ov, damaged: false };
  }

  /* Plain-text checklist for copying or printing. */
  function checklist(res) {
    if (!res.covered) return res.message || "";
    var L = ["DTI/SEC + BIR formalization checklist" + (res.input.place ? " — " + res.input.place : ""), ""];
    res.steps.forEach(function (s) {
      L.push(s.n + ". " + s.title + (s.kind === "optional" ? " (optional)" : ""));
      L.push("   Where: " + s.agency);
      if (s.after.length) L.push("   After: " + s.after.map(function (a) { return "step " + a.n; }).join(", "));
      s.docs.forEach(function (d) { L.push("   [ ] " + d); });
      L.push("   Fee: " + feeText(s.fee));
      L.push("   Time: " + s.time);
      L.push("   You get: " + s.output);
      L.push("");
    });
    L.push("Known fees, required steps: " + formatPeso(res.fees.knownCentavos) + (res.fees.complete ? "" : " — NOT the full cost: still unknown for " + res.fees.unknown.concat(res.fees.unstated).join("; ")));
    L.push("Before the BIR TIN/COR: steps " + res.beforeBir.map(function (b) { return b.n; }).join(", "));
    L.push("Before the books of account: steps " + res.beforeBooks.map(function (b) { return b.n; }).join(", "));
    L.push("", "A checklist, not legal advice. Confirm each step with the office. Open MSME — figures as read on the dates shown in the tool.");
    return L.join("\n");
  }
  function feeText(f) {
    if (f.kind === "known") return formatPeso(f.centavos) + " (" + f.note + ")";
    if (f.kind === "entered") return formatPeso(f.centavos) + " (your figure)";
    if (f.kind === "enter") return "not yet known — " + f.label;
    if (f.kind === "free") return "PHP 0.00 — " + f.note;
    return f.note;
  }

  return { ENTITIES: ENTITIES, SCOPES: SCOPES, STEPS: STEPS, RENEWAL: R.RENEWAL, FIGURES: R.FIGURES,
    parsePeso: parsePeso, formatPeso: formatPeso, figures: figures, normalize: normalize, plan: plan, checklist: checklist, feeText: feeText, readSaved: readSaved };
});
