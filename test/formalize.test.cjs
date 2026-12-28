/* node --test : one block per way this tool could mislead its user (see README "Ways it could mislead"). */
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../assets/formalize.js");

const TODAY = "2026-12-29";
const base = (x) => Object.assign({ entity: "sole", lgu: "city", dtiScope: "city" }, x);
const ids = (res) => res.steps.map((s) => s.id);
const verdict = (res, id) => res.verdicts.find((v) => v.id === id);

/* 1. Sent to the wrong agency, or a plan for a business type the tool does not cover. */
test("risk 1: sole proprietors go to DTI, partnerships and corporations to SEC, uncovered types get no plan", () => {
  const sole = W.plan(base(), {}, TODAY);
  assert.equal(sole.agency, "DTI");
  assert.ok(ids(sole).includes("dti") && !ids(sole).includes("sec"));
  assert.match(sole.steps.find((s) => s.id === "bir").docs[0], /Form 1901/);
  for (const e of ["partnership", "corporation", "opc"]) {
    const r = W.plan({ entity: e, lgu: "city" }, {}, TODAY);
    assert.equal(r.agency, "SEC", e);
    assert.ok(ids(r).includes("sec") && !ids(r).includes("dti"), e);
    assert.match(r.steps.find((s) => s.id === "bir").docs[0], /Form 1903/, e);
  }
  for (const e of ["cooperative", "professional"]) {
    const r = W.plan({ entity: e }, {}, TODAY);
    assert.equal(r.covered, false); assert.equal(r.notCovered, true);
    assert.equal(r.steps.length, 0);
    assert.ok(r.message.length > 40, "says why, loudly");
  }
  const none = W.plan({ entity: "llc-made-up" }, {}, TODAY);
  assert.equal(none.covered, false); assert.equal(none.steps.length, 0);
});

/* 2. Steps in the wrong order: BIR before the permit, books or invoices before the TIN. */
test("risk 2: every step comes after its prerequisites, and the 'before the TIN / books' lists are exact", () => {
  const sole = W.plan(base(), {}, TODAY);
  assert.deepEqual(ids(sole), ["dti", "brgy", "mayor", "bir", "books", "invoices", "bmbe"]);
  assert.deepEqual(sole.beforeBir.map((b) => b.id), ["dti", "brgy", "mayor"]);
  assert.deepEqual(sole.beforeBooks.map((b) => b.id), ["dti", "brgy", "mayor", "bir"]);
  const corp = W.plan({ entity: "corporation", lgu: "city" }, {}, TODAY);
  assert.deepEqual(corp.beforeBir.map((b) => b.id), ["sec", "brgy", "mayor"]);
  for (const r of [sole, corp, W.plan({ entity: "opc" }, {}, TODAY)]) {
    const at = {}; r.steps.forEach((s, i) => { at[s.id] = i; assert.equal(s.n, i + 1); });
    for (const s of r.steps) for (const a of s.after) assert.ok(at[a.id] < at[s.id], `${a.id} before ${s.id}`);
    for (const s of r.steps) assert.deepEqual(s.after.map((a) => a.n), s.after.map((a) => a.n).sort((x, y) => x - y), "listed in step order");
  }
});

test("risk 2: a sole proprietor with a personal TIN is told to keep it, not to get a second one", () => {
  const r = W.plan(base({ hasTIN: true }), {}, TODAY);
  assert.ok(r.steps.find((s) => s.id === "bir").docs.some((d) => /keep it/.test(d) && /one TIN/.test(d)));
});

/* 3. A fee total that looks complete but is not: unknown local fees counted as zero. */
test("risk 3: unknown fees are listed, never counted as zero; known fees add up in centavos", () => {
  const r = W.plan(base(), {}, TODAY);
  assert.equal(r.fees.knownCentavos, 53000, "DTI city PHP 500 + PHP 30 stamp tax");
  assert.equal(r.fees.complete, false);
  assert.ok(r.fees.unknown.some((t) => /Barangay/.test(t)) && r.fees.unknown.some((t) => /Mayor/.test(t)));
  assert.ok(r.fees.unstated.some((t) => /books/.test(t)));
  assert.match(W.checklist(r), /NOT the full cost/);

  const typed = W.plan(base({ fees: { brgy: "300", mayor: "2,450.75" } }), {}, TODAY);
  assert.equal(typed.fees.knownCentavos, 53000 + 30000 + 245075);
  assert.equal(typed.fees.unknown.length, 0);
  assert.equal(typed.fees.complete, false, "books fee is still unstated");

  const noScope = W.plan(base({ dtiScope: "" }), {}, TODAY);
  assert.equal(noScope.fees.knownCentavos, 0);
  assert.ok(noScope.fees.unknown.some((t) => /DTI/.test(t)));
  assert.ok(noScope.warnings.some((w) => /DTI scope/.test(w)));

  const bad = W.plan(base({ fees: { mayor: "2,45" } }), {}, TODAY);
  assert.ok(bad.errors.some((e) => /2,45/.test(e)));
  assert.ok(bad.fees.unknown.some((t) => /Mayor/.test(t)), "unreadable fee stays unknown");
});

test("risk 3: each DTI scope adds its own fee plus the stamp tax", () => {
  const want = { barangay: 23000, city: 53000, region: 103000, national: 203000 };
  for (const [scope, c] of Object.entries(want)) assert.equal(W.plan(base({ dtiScope: scope }), {}, TODAY).fees.knownCentavos, c, scope);
  assert.equal(W.plan({ entity: "corporation", lgu: "city", fees: { sec: "4,000" } }, {}, TODAY).fees.knownCentavos, 400000, "SEC fee is the user's own figure");
});

/* 4. Typed numbers misread (trap 25). */
test("risk 4: commas are accepted only as thousands separators", () => {
  const ok = { "1,00,000": 10000000, "100,000": 10000000, "1500": 150000, "1,500.5": 150050, "PHP 3,000,000": 300000000, "₱ 12.30": 1230, "": null, "  ": null };
  for (const [s, c] of Object.entries(ok)) { const r = W.parsePeso(s); assert.ok(r.ok, s); assert.equal(r.centavos, c, s); }
  for (const s of ["1,5", "80,50", "1,00,00", "10,0000", "1.234,56", "12.345", "-500", "abc", "1,000.", "5.555"]) {
    const r = W.parsePeso(s); assert.equal(r.ok, false, s); assert.ok(r.error.includes(s.trim()), "the message quotes what was typed: " + s);
  }
  assert.equal(W.formatPeso(300000000), "PHP 3,000,000.00");
  assert.equal(W.formatPeso(5), "PHP 0.05");
});

/* 5. Stale law: the abolished BIR fee, old forms, "Official Receipt", an expired SEC discount. */
test("risk 5: no abolished fee, no ended forms, Invoice not Official Receipt", () => {
  for (const e of ["sole", "partnership", "corporation", "opc"]) {
    const r = W.plan({ entity: e, lgu: "city", dtiScope: "city", sales: "5,000,000", assets: "1", liabilities: "1" }, {}, TODAY);
    const text = JSON.stringify(r.steps) + JSON.stringify(r.renewals) + JSON.stringify(r.verdicts) + W.checklist(r);
    assert.doesNotMatch(text, /0605|2550M|2551M|1601-E\b|1601-F\b/);
    for (const m of text.matchAll(/Official Receipt/gi)) assert.match(text.slice(m.index - 40, m.index), /an\s*$/, "only in 'an Official Receipt no longer supports a sale'");
    assert.match(text, /Official Receipt no longer supports a sale/);
    // computed amounts always carry decimals ("PHP 500.00"); the bare "PHP 500" is only ever the abolished BIR fee
    for (const m of text.matchAll(/PHP 500(?![.\d])/g)) assert.match(text.slice(m.index, m.index + 40), /fee (was )?abolished/);
    assert.doesNotMatch(text, /annual registration fee(?! abolished)/i);
    const bir = r.steps.find((s) => s.id === "bir");
    assert.equal(bir.fee.kind, "free");
  }
});

test("risk 5: the SEC 20% discount shows up to its last day only, and only for SEC registrants", () => {
  const corp = { entity: "corporation", lgu: "city" };
  assert.equal(W.plan(corp, {}, "2026-12-31").notes.length, 1);
  assert.equal(W.plan(corp, {}, "2027-01-01").notes.length, 0);
  assert.equal(W.plan(base(), {}, "2026-12-30").notes.length, 0);
  assert.equal(W.plan(corp, { secDiscountEnds: "2027-12-31" }, "2027-01-01").notes.length, 1, "a renewal the user enters is honoured");
  assert.throws(() => W.plan(corp, {}, undefined), /today/);
});

/* 6. Threshold verdicts wrong at the boundary, or "no" when the figure was never given. */
test("risk 6: VAT, taxpayer size and BIR audit tests at their boundaries", () => {
  const at = (sales) => W.plan(base({ sales }), {}, TODAY);
  assert.equal(verdict(at("3,000,000"), "vat").status, "no");
  assert.equal(verdict(at("3,000,000.01"), "vat").status, "yes");
  assert.equal(verdict(at("3,000,000"), "cpa").status, "no");
  assert.equal(verdict(at("3,000,000.01"), "cpa").status, "yes");
  assert.equal(verdict(at("2,999,999.99"), "size").status, "micro");
  assert.equal(verdict(at("3,000,000"), "size").status, "small");
  assert.equal(verdict(at("20,000,000"), "size").status, "medium");
  assert.equal(verdict(at("1,000,000,000"), "size").status, "large");
  const blank = at("");
  for (const k of ["vat", "size", "cpa", "bmbe"]) assert.equal(verdict(blank, k).status, "unknown", k);
  const unread = at("3,00,00");
  assert.equal(verdict(unread, "vat").status, "unknown");
  assert.match(verdict(unread, "vat").text, /could not be read/);
  for (const v of at("1").verdicts) { assert.ok(v.rules.length && v.sources.every((s) => /^https:\/\//.test(s)), v.id); }
  assert.equal(verdict(at("1"), "vat").check, true, "CPI-indexed threshold is flagged 'check current rules'");
});

test("risk 6: BMBE asset test (land excluded, 'not more than') removes the step above the limit", () => {
  const a = (assets) => W.plan(base({ assets }), {}, TODAY);
  assert.equal(verdict(a("3,000,000"), "bmbe").status, "yes");
  assert.ok(ids(a("3,000,000")).includes("bmbe"));
  assert.equal(verdict(a("3,000,000.01"), "bmbe").status, "no");
  assert.ok(!ids(a("3,000,000.01")).includes("bmbe"));
  assert.equal(a("100").steps.find((s) => s.id === "bmbe").kind, "optional");
  assert.equal(a("100").fees.knownCentavos, 53000, "optional BMBE fee is not added to the required total");
});

test("risk 6: SEC audit test looks at assets OR liabilities, and only for SEC registrants", () => {
  const c = (assets, liabilities) => verdict(W.plan({ entity: "corporation", lgu: "city", assets, liabilities }, {}, TODAY), "secaudit");
  assert.equal(c("3,000,000", "3,000,000").status, "no");
  assert.equal(c("100", "3,000,000.01").status, "yes");
  assert.equal(c("3,000,000.01", "").status, "yes");
  assert.equal(c("100", "").status, "unknown", "one figure missing is not a 'no'");
  assert.equal(c("", "").status, "unknown");
  assert.equal(verdict(W.plan(base({ assets: "5,000,000" }), {}, TODAY), "secaudit"), undefined);
});

test("risk 6: barangay-only tax for small retailers, city PHP 50,000 vs municipality PHP 30,000", () => {
  const r = (lgu, sales) => verdict(W.plan(base({ retailer: true, lgu, sales }), {}, TODAY), "brgytax");
  assert.equal(r("city", "50,000").status, "yes");
  assert.equal(r("city", "50,000.01").status, "no");
  assert.equal(r("municipality", "30,000").status, "yes");
  assert.equal(r("municipality", "30,001").status, "no");
  assert.equal(r("", "10,000").status, "unknown");
  assert.equal(verdict(W.plan(base({ sales: "10,000" }), {}, TODAY), "brgytax"), undefined, "not a retailer: no verdict");
});

test("replaced figures are used, marked as the user's, and unreadable replacements are refused loudly", () => {
  const r = W.plan(base({ sales: "3,200,000" }), { vatThreshold: "3,500,000" }, TODAY);
  assert.equal(verdict(r, "vat").status, "no");
  assert.ok(r.warnings.some((w) => /replaced a published figure/.test(w)));
  const bad = W.plan(base({ sales: "3,200,000" }), { vatThreshold: "3,5" }, TODAY);
  assert.equal(verdict(bad, "vat").status, "yes", "published figure still used");
  assert.ok(bad.errors.some((e) => /3,5/.test(e)));
  const same = W.figures({ dtiCity: "500" });
  assert.equal(same.figs.dtiCity.yours, false, "typing the published value is not a replacement");
});

test("hiring is flagged as not planned here; the city renewal setting is honoured", () => {
  assert.ok(W.plan(base({ hires: true }), {}, TODAY).warnings.some((w) => /SSS, PhilHealth and Pag-IBIG/.test(w)));
  assert.match(W.plan(base({ renewal: "anniversary" }), {}, TODAY).renewals[0].text, /anniversary/);
  assert.match(W.plan(base({ renewal: "bogus" }), {}, TODAY).renewals[0].text, /20 January/);
});

/* Review (MSME-223). */
test("review: the small-retailer verdict reads the right way round ('yes' = barangay only, 'no' = city tax applies)", () => {
  const v = (sales) => verdict(W.plan(base({ retailer: true, sales }), {}, TODAY), "brgytax");
  assert.equal(v("1,200,000").status, "no");
  assert.match(v("1,200,000").title, /taxed only by the barangay/);
  assert.match(v("1,200,000").text, /local business tax applies/);
  assert.equal(v("45,000").status, "yes");
  assert.doesNotMatch(v("45,000").title, /local business tax/, "a 'no' badge beside 'local business tax' reads as 'no tax'");
});

test("review: the mayor's permit is not promised for a full year; it follows the renewal setting", () => {
  const out = (renewal) => W.plan(base({ renewal }), {}, TODAY).steps.find((s) => s.id === "mayor").output;
  assert.doesNotMatch(out("jan20"), /valid one year/);
  assert.match(out("jan20"), /by 20 January/);
  assert.match(out("jan31"), /in January/);
  assert.match(out("anniversary"), /date it was issued/);
  assert.match(out("never-heard-of"), /by 20 January/);
});

test("review: saved state that cannot be read is reported as damaged, not opened as empty", () => {
  for (const bad of ['{"input":{"entity":"sole","sal', "5", "[]", "", "null"]) assert.equal(W.readSaved(bad).damaged, true, JSON.stringify(bad));
  const none = W.readSaved(null);
  assert.equal(none.damaged, false); assert.equal(none.input.entity, "");
  const ok = W.readSaved('{"input":{"entity":"sole","sales":"45,000"},"overrides":{"vatThreshold":"3,200,000","nope":"1","dtiCity":7}}');
  assert.equal(ok.damaged, false); assert.equal(ok.input.entity, "sole"); assert.equal(ok.input.sales, "45,000");
  assert.deepEqual(ok.overrides, { vatThreshold: "3,200,000" });
});
