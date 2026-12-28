/* Every figure this tool prints, in ONE place, each with its source and the date it was read.
   Money and peso thresholds are integer centavos (PHP x 100). The page lets the user replace any
   figure with the one their agency shows today; a replaced figure is marked "your figure".
   oneSource: true = only one (non-government) source could be read: shown as "check current rules". */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FormalizeRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var LAW = "https://lawphil.net/statutes/repacts/";
  var DTI = "https://bnrs.dti.gov.ph/faq";
  var AUREA_SEC = "https://www.aureadalaw.com/post/sec-mc-no-13-s-2026-20-off-company-registration-fees-for-msmes-until-december-31";
  var AUREA_YE = "https://www.aureadalaw.com/post/year-end-tax-compliance-checklist-for-philippine-businesses-december-2026-to-february-2027";
  var AUREA_PERMIT = "https://www.aureadalaw.com/post/2026-business-permit-renewal-guide-philippines";

  var FIGURES = [
    { id: "dtiBarangay", unit: "centavos", value: 20000, label: "DTI business name fee, barangay scope", rule: "DTI Business Name Registration System fee table", src: DTI, read: "2026-12-22" },
    { id: "dtiCity", unit: "centavos", value: 50000, label: "DTI business name fee, city or municipality scope", rule: "DTI Business Name Registration System fee table", src: DTI, read: "2026-12-22" },
    { id: "dtiRegion", unit: "centavos", value: 100000, label: "DTI business name fee, regional scope", rule: "DTI Business Name Registration System fee table", src: DTI, read: "2026-12-22" },
    { id: "dtiNational", unit: "centavos", value: 200000, label: "DTI business name fee, national scope", rule: "DTI Business Name Registration System fee table", src: DTI, read: "2026-12-22" },
    { id: "dtiStamp", unit: "centavos", value: 3000, label: "Documentary stamp tax added to the DTI fee", rule: "DTI Business Name Registration System fee table", src: DTI, read: "2026-12-22" },
    { id: "dtiYears", unit: "years", value: 5, label: "DTI business name registration lasts", rule: "DTI Business Name Registration System", src: DTI, read: "2026-12-22" },
    { id: "dtiLateDays", unit: "days", value: 90, label: "DTI late-renewal window after the regular period", rule: "DTI Business Name Registration System (50% surcharge in this window)", src: DTI, read: "2026-12-22" },

    { id: "bmbeAssetCap", unit: "centavos", value: 300000000, label: "BMBE total-asset limit (land excluded; 'not more than')", rule: "RA 9178 s.3(a)", src: LAW + "ra2002/ra_9178_2002.html", read: "2026-12-29" },
    { id: "bmbeMaxFee", unit: "centavos", value: 100000, label: "Highest fee DTI may charge for a BMBE certificate", rule: "RA 9178 as amended by RA 10644 (Go Negosyo Act)", src: LAW + "ra2014/ra_10644_2014.html", read: "2026-12-22" },
    { id: "bmbeYears", unit: "years", value: 2, label: "BMBE certificate lasts (renewable)", rule: "RA 10644 (Go Negosyo Act)", src: LAW + "ra2014/ra_10644_2014.html", read: "2026-12-22" },

    { id: "vatThreshold", unit: "centavos", value: 300000000, label: "VAT-exempt ceiling on yearly gross sales ('do not exceed')", rule: "NIRC s.109(CC) as amended by RA 11976 — adjusted for inflation every 3 years; no adjustment was checked", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-29", indexed: true },
    { id: "invoiceThreshold", unit: "centavos", value: 50000, label: "Sale value from which an invoice is issued for each sale", rule: "NIRC s.237(A) as amended by RA 11976 — adjusted for inflation every 3 years; no adjustment was checked", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-29", indexed: true },
    { id: "sizeSmall", unit: "centavos", value: 300000000, label: "Taxpayer size: 'small' starts at yearly gross sales of", rule: "RA 11976 taxpayer classification", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-22" },
    { id: "sizeMedium", unit: "centavos", value: 2000000000, label: "Taxpayer size: 'medium' starts at", rule: "RA 11976 taxpayer classification", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-22" },
    { id: "sizeLarge", unit: "centavos", value: 100000000000, label: "Taxpayer size: 'large' starts at", rule: "RA 11976 taxpayer classification", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-22" },
    { id: "birAuditSales", unit: "centavos", value: 300000000, label: "BIR: books audited yearly by an independent CPA when yearly gross sales exceed", rule: "NIRC books-of-account audit rule (BIR test, separate from the SEC test)", src: AUREA_YE, read: "2026-12-22" },
    { id: "booksYears", unit: "years", value: 5, label: "Keep books and records for", rule: "NIRC s.235 as amended by RA 11976", src: LAW + "ra2024/ra_11976_2024.html", read: "2026-12-29" },

    { id: "secAuditCap", unit: "centavos", value: 300000000, label: "SEC: audited statements needed when total assets OR total liabilities exceed", rule: "SEC Memorandum Circular No. 4, s. 2026 (law-firm summary)", src: AUREA_YE, read: "2026-12-22", oneSource: true },
    { id: "secDiscountPct", unit: "percent", value: 20, label: "SEC registration-fee discount for MSMEs (assets up to PHP 100 million)", rule: "SEC Memorandum Circular No. 13, s. 2026 (law-firm summary)", src: AUREA_SEC, read: "2026-12-22", oneSource: true },
    { id: "secDiscountEnds", unit: "date", value: "2026-12-31", label: "SEC discount last day (not shown after this date unless the SEC renews it)", rule: "SEC Memorandum Circular No. 13, s. 2026 (law-firm summary)", src: AUREA_SEC, read: "2026-12-22", oneSource: true },

    { id: "brgyRetailCity", unit: "centavos", value: 5000000, label: "Retailer taxed only by the barangay: previous year's sales of this or less, in a city", rule: "RA 7160 s.152(a)", src: LAW + "ra1991/ra_7160_1991.html", read: "2026-12-29" },
    { id: "brgyRetailTown", unit: "centavos", value: 3000000, label: "Same, in a municipality", rule: "RA 7160 s.152(a)", src: LAW + "ra1991/ra_7160_1991.html", read: "2026-12-29" },
    { id: "brgyClearanceDays", unit: "working days", value: 7, label: "Barangay must act on a clearance within (else the city or town may issue the permit)", rule: "RA 7160 s.152(c)", src: LAW + "ra1991/ra_7160_1991.html", read: "2026-12-29" },
    { id: "simpleDays", unit: "working days", value: 3, label: "Longest processing time, simple transaction", rule: "RA 9485 s.9(b) as amended by RA 11032 (Ease of Doing Business Act)", src: LAW + "ra2018/ra_11032_2018.html", read: "2026-12-29" },
    { id: "complexDays", unit: "working days", value: 7, label: "Longest processing time, complex transaction", rule: "RA 9485 s.9(b) as amended by RA 11032", src: LAW + "ra2018/ra_11032_2018.html", read: "2026-12-29" },
    { id: "technicalDays", unit: "working days", value: 20, label: "Longest processing time, highly technical or risky activity", rule: "RA 9485 s.9(b) as amended by RA 11032", src: LAW + "ra2018/ra_11032_2018.html", read: "2026-12-29" }
  ];

  /* Mayor's permit renewal: the city or town chooses. The usual date is 20 January (law-firm 2026 guide). */
  var RENEWAL = [
    { id: "jan20", label: "By 20 January each year (most cities and towns)" },
    { id: "jan31", label: "Any time in January" },
    { id: "anniversary", label: "On the permit's anniversary date (for example Quezon City)" }
  ];
  var RENEWAL_SRC = AUREA_PERMIT;

  return { FIGURES: FIGURES, RENEWAL: RENEWAL, RENEWAL_SRC: RENEWAL_SRC };
});
