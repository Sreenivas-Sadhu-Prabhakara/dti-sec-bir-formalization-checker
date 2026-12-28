# DTI/SEC + BIR formalization checker (Philippines)

A free, single-page wizard for Philippine micro-entrepreneurs who want to formalize, usually to
get formal credit. Pick the business type and say whether you are in a city or a municipality.
The tool lists every registration in the order the law needs:
**DTI or SEC → barangay clearance → mayor's permit → BIR TIN and Form 2303 → books of account →
invoices**, plus the optional BMBE certificate. Each step shows the documents to bring, the fee
where it can be sourced, the legal time limit and what you get. The tool also says which steps
must come before the BIR TIN and the books of account.

Part of **Open MSME**, free open-source tools for micro and small businesses in India and the
Philippines.

## What it does

- **Sequence.** A sole proprietorship starts at DTI; a partnership, corporation or One Person
  Corporation starts at the SEC. The steps are sorted so each comes after its prerequisites, and the
  summary lists the steps before the BIR TIN/COR and before the books.
- **Documents and outputs** for every step, with the agency and its portal.
- **Fees, in integer centavos.** Fees with a source (the DTI fee for the chosen scope plus the
  ₱30 stamp tax, no BIR registration fee, a free authority to print) are added up. Fees your barangay,
  city or the SEC sets are **not yet known** until you type the amount you were quoted. The total
  always says what it does not include.
- **Time limits.** These are the legal maximums: RA 11032 (3 / 7 / 20 working days) and RA 7160 s.152(c)
  (barangay clearance within 7 working days). They are not a promise of how long an office takes.
- **Threshold tests from your figures** (all optional): taxpayer size, VAT registration, the BIR
  CPA-audit test, the SEC audit test (assets **or** liabilities), the BMBE asset test (land excluded)
  and the barangay-only tax for small retailers. Each test shows its rule and source. A test with no
  figure says "not assessed", never "no".
- **After you register:** mayor's permit renewal (per-city setting), DTI renewal every 5 years, BMBE
  every 2 years, no yearly BIR fee, and keeping books for 5 years. It links to the Open MSME BIR deadline
  calendar, the 8% vs graduated tool and the sales invoice generator.
- Copy the checklist as text, or print it. Inputs are saved in this browser only.

## Who it's for

Informal sellers in the Philippines (sari-sari stores, online sellers, home food businesses, small
service shops) who are registering for the first time, and the Negosyo Center staff, bookkeepers and
lenders who help them.

## Ways it could mislead, and what stops it

| Risk | Guard | Test |
|---|---|---|
| 1. Sent to the wrong agency, or given a plan for a type it does not cover | Entity table: sole → DTI / Form 1901; partnership, corporation, OPC → SEC / Form 1903. A cooperative or licensed professional gets **no steps** and a message saying why | `risk 1` |
| 2. Steps out of order (BIR before the permit; books before the TIN) | Prerequisite graph with a stable topological sort; "before the TIN / books" lists derived from it | `risk 2` (two tests) |
| 3. A fee total that looks complete | Unknown local fees listed, never counted as ₱0; DTI fee unknown until a scope is chosen; an unreadable fee stays unknown and is reported | `risk 3` (two tests) |
| 4. A typed number misread (`1,5` → 15) | Commas accepted only as Indian or international thousands separators; anything else is refused, quoting what was typed | `risk 4` |
| 5. Stale law (yearly ₱500 BIR fee, Form 0605, "Official Receipt", an expired SEC discount) | None of those appear. Invoice is the sales document. The SEC 20% note is dated and disappears after 31 Dec 2026 (date taken at each render) | `risk 5` (two tests) |
| 6. A threshold verdict wrong at the boundary, or "no" with no figure | Each test is coded with the law's wording ("exceed", "not more than", "or less"), boundary-tested, and shows its rule. A blank or unreadable figure is "not assessed" | `risk 6` (four tests) |

## The named rules it implements

All figures live in one file, `assets/rules.js`, with source and read date. The page lists them under
"Figures this tool uses", and the user can replace any of them. A replaced figure is marked "your figure".

| Rule | What the tool uses | Source (read) |
|---|---|---|
| DTI Business Name Registration System fees | Barangay ₱200, city/municipality ₱500, region ₱1,000, national ₱2,000, + ₱30 documentary stamp tax; valid 5 years; 50% surcharge on renewal within 90 days late | <https://bnrs.dti.gov.ph/faq> (22 Dec 2026) |
| RA 7160 (Local Government Code) s.152(a), (c) | Barangay clearance before any permit, acted on within 7 working days; retailers with previous-year sales ≤ ₱50,000 (city) / ≤ ₱30,000 (municipality) taxed only by the barangay | <https://lawphil.net/statutes/repacts/ra1991/ra_7160_1991.html> (29 Dec 2026) |
| RA 11032 (Ease of Doing Business Act), amending RA 9485 s.9(b) and adding s.11 | Processing caps 3 / 7 / 20 working days, extendable once; one unified permit form incl. BFP fire clearance; Business One-Stop Shop | <https://lawphil.net/statutes/repacts/ra2018/ra_11032_2018.html> (29 Dec 2026) |
| Mayor's permit renewal date | 20 January in most LGUs; some allow all of January or use the anniversary date (per-city setting) | <https://www.aureadalaw.com/post/2026-business-permit-renewal-guide-philippines> (22 Dec 2026) |
| RA 11976 (Ease of Paying Taxes Act): NIRC s.236(A) | Register once, on or before the start of business; yearly ₱500 registration fee abolished | <https://lawphil.net/statutes/repacts/ra2024/ra_11976_2024.html> (29 Dec 2026) |
| RA 11976: NIRC s.237(A), s.238 | Invoice for each sale of ₱500 or more (or when asked; end-of-day invoice below that; every sale if VAT-registered); authority to print free of charge before an accredited printer prints | same (29 Dec 2026) |
| RA 11976: NIRC s.109(CC) | VAT-exempt if yearly gross sales do not exceed ₱3,000,000. CPI-adjusted every 3 years and **no adjustment was checked** | same (29 Dec 2026) |
| RA 11976: NIRC s.235; taxpayer classification | Books kept 5 years; micro < ₱3M, small ₱3M to < ₱20M, medium ₱20M to < ₱1B, large ≥ ₱1B | same (22 / 29 Dec 2026) |
| BIR CPA-audit test | Books audited yearly by an independent CPA when yearly gross sales exceed ₱3M | <https://www.aureadalaw.com/post/year-end-tax-compliance-checklist-for-philippine-businesses-december-2026-to-february-2027> (22 Dec 2026) |
| BIR books of account (RMC 65-2025, as reported) | Manual, loose-leaf (Permit to Use) or computerised (Acknowledgement Certificate); loose-leaf and computerised books only after the TIN exists | <https://www.grantthornton.com.ph/insights/articles-and-updates1/tax-notes/bir-clarifies-bookkeeping-options-for-new-business-registrants/> (29 Dec 2026; circular itself not opened) |
| BIR Forms 1901 / 1903, Form 2303, ORUS | Registration forms for sole proprietors / juridical entities; Certificate of Registration | Practitioner guides found 29 Dec 2026 (see the search note below) |
| RA 9178 s.3(a), as amended by RA 10644 | BMBE: total assets (land excluded) not more than ₱3,000,000; professional services excluded; only DTI Negosyo Centers issue; valid 2 years; fee at most ₱1,000 | <https://lawphil.net/statutes/repacts/ra2002/ra_9178_2002.html> (29 Dec 2026), <https://lawphil.net/statutes/repacts/ra2014/ra_10644_2014.html> (22 Dec 2026) |
| SEC MC 4, s. 2026 (**one source: check current rules**) | Audited statements for the SEC when total assets or total liabilities exceed ₱3M | aureadalaw year-end checklist, above (22 Dec 2026) |
| SEC MC 13, s. 2026 (**one source: check current rules**) | 20% registration-fee discount for MSMEs with assets up to ₱100M, until 31 Dec 2026 | <https://www.aureadalaw.com/post/sec-mc-no-13-s-2026-20-off-company-registration-fees-for-msmes-until-december-31> (22 Dec 2026) |

Search note: the practitioner guides were found in a web search on 29 December 2026. They do not
agree on which BIR form registers manual books, so the tool names no form for that step. Some guides
say the BIR accepts proof of a pending mayor's permit, and the tool says "some offices accept" this.

## Install and run

Static page. There is no build step and nothing to install.

```sh
python3 -m http.server 8137   # then open http://localhost:8137/
node --test                   # core-logic tests (Node 18+)
```

All logic is in `assets/formalize.js` (pure functions, also loaded by the tests) and the figures are
in `assets/rules.js`. `assets/app.js` only wires the page. Your inputs are kept in this browser's
`localStorage` under one key. Anyone who uses this browser profile on this device can read them.
Nothing is sent anywhere, and the page makes no network calls.

## Scope and accuracy (what it does NOT do)

- **A checklist, not legal advice.** It does not make anyone registered, compliant or eligible.
  Document lists vary by office, and each office's Citizen's Charter is the final list. Some cities
  run the steps in a different order.
- **Fees are not complete.** Barangay, mayor's permit (including the local business tax) and SEC fees
  are what *you* type. The tool does not compute the local business tax (city ordinances set it) or
  SEC fees. It does not state a fee for registering books, and it does not count the printer's charge
  for invoices or the optional BMBE fee.
- **Time limits are legal maximums**, not estimates.
- **Not covered:** cooperatives (CDA), licensed professionals practising their profession,
  SSS / PhilHealth / Pag-IBIG employer registration (the tool shows a warning if you plan to hire),
  product licences (FDA and others), VAT-versus-percentage-tax filing detail and the 8% option (see the
  sibling tools).
- The BMBE test checks only the asset figure. The Negosyo Center applies the full rules.
- The barangay-only retailer test uses the figure you enter. The law uses the previous calendar
  year's sales, and a new business has none yet.
- The VAT and invoice thresholds are CPI-adjusted every 3 years, and no adjustment was checked. Both
  are marked "check current rules" and can be replaced.

MIT licensed.
