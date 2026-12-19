# Weekly docket checker

Small civil contractors often receive a second copy of a docket or a job sheet with no cost code. This prototype turns one weekly CSV into a checked Excel workbook. Each figure can be traced back to the input. No account, server processing, uploads or runtime packages are required.

**Try it in under a minute**

1. Open the checker. The fictional JW-204 sample is preloaded. Select **Load sample week** at any time to reset the review.
2. Inspect line 4 and follow the link to line 3. DKT-1042 is a repeat with a changed note. Line 6, DKT-1045, is missing its cost code.
3. Turn off the supplied roster. Two gap flags disappear. The included hours stay the same.
4. Download the checked XLSX. Check Summary, Dockets and Roster. The workbook holds decisions at export time. Correct the source and recheck before approving payment.

![Desktop showing the weekly total, the flags and an original record](docs/desktop.jpg)

[Mobile source detail](docs/mobile.jpg) · [Sample CSV](web/JW-204.csv) · [Conflict fixture](tests/fixtures/conflict.csv) · [Rule tests](tests/checker.test.js)

## Reproduce

Use Node 20+ and Python 3.10+. In this directory run the following commands. No npm installation is necessary.

```sh
npm test
npm run build
npm start
```

Open [the local app](http://127.0.0.1:4175/) or double-click `output/weekly-docket-checker.html` to work offline. The offline build embeds the same modules, styles and sample using a content security policy with script and style hashes. To serve the regular app on another static host, publish `web/` over HTTPS with JavaScript modules served as JavaScript. Keep all six files together. Opening the modular source with a file URL may block imports.

Optional browser and spreadsheet integration tests, with the local server running in a separate terminal:

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r tests/requirements.txt
python3 -m playwright install chromium
python3 tests/browser_check.py
python3 tests/browser_check.py "file://$PWD/output/weekly-docket-checker.html"
```

Set `CHROME_PATH` to use an installed Chromium instead. Pass `http://127.0.0.1:4175/ --screenshots` to the browser script to refresh the two captures with the synthetic example. It exercises three widths and opens actual exports with openpyxl, checking cached totals, formulas, line references, reviewer selection, roster behaviour and untrusted text. It also checks that selecting and reviewing a local CSV creates no HTTP requests.

## One CSV contract

A comma-delimited UTF-8 file, optional BOM, one job and one Monday–Sunday week. The header below must be in this order. Maximum 1 MiB, 2,000 data records including expected entries and 2,000 characters per field. Every record has seven fields. Quote commas and embedded line breaks and double any embedded quote. The line reference is the starting physical line of a record. The header is normally line 1.

```csv
docket_no,date,job_no,cost_code,crew_or_plant,hours,notes
DKT-1041,2026-12-07,JW-204,CC-110 Earthworks,EX-14 (14t Excavator),8.5,Bulk trenching
@expected,2026-12-09,JW-204,,EX-14 (14t Excavator),,Weekday roster
```

| Field | Docket | Optional expected entry |
| --- | --- | --- |
| docket_no | Required identifier unique within this job | Reserved marker `@expected` |
| date | Real calendar date YYYY-MM-DD | Required |
| job_no | Required | Same job |
| cost_code | Required | Empty |
| crew_or_plant | Required resource label | Same full label |
| hours | 0.01 to 24.00, up to two decimal places, decimal point | Empty |
| notes | Optional | Optional |

Malformed CSV, invalid roster entries, duplicate expectations, excess size, multiple named jobs or multiple valid weeks stop the batch. Missing or invalid docket fields hold that row for review. Each entry counts once regardless of crew headcount. There is no OCR, payroll calculation, guessed shift, fuzzy equipment matching or external AI service.

## Rules and reference results

- **Repeat** — Match docket numbers ignoring case and repeated whitespace. For a complete group with matching job, date, cost code, resource and numeric hours, include the first row only. Free-text notes can differ. Different docket numbers remain separate. Blank numbers never merge.
- **Conflict** — If identifying values differ or a version is incomplete, hold the whole group. After checking with site staff, a reviewer may select one complete version, change it or undo the decision. Other versions remain outside the included hours. Review decisions clear on reload. A fresh source file is required to repair a missing value.
- **Missing record** — Only an explicit expected entry can generate a gap. Match the job, date and full resource name. A matching held row is received but under review. Roster entries never contribute hours. No inference from sequential IDs or calendar days.
- **Reconciliation** — Add integer hundredths of an hour to avoid floating-point accumulation. Known hours equal included plus held plus duplicates. Unknown values have a separate row count. Inspect raw values before resolving holds. Docket time is distinct from worker attendance or an approved claim.

| Synthetic case | Expected result |
| --- | --- |
| JW-204 with roster | 52 known hours from six dockets. Four included total 35 hours, one held totals 8 and one repeat totals 9. Two cost codes contribute 17.5 each. |
| EX-14 roster supplied for 7–11 Dec 2026 | Gaps on 9 and 10 Dec only. Check roster lines 10 and 11. |
| Same source without the five roster rows | Same hours, no missing-record claim. |
| Conflict fixture | 3.25 hours included initially. Selecting line 3 changes this to 10.25. Both versions remain visible. A separate row has unknown hours. |

## Technical review

This is an AI-assisted individual software prototype with new checking logic and synthetic inputs. The source week is the existing fictional six-docket example with five explicit roster entries appended. The work demonstrates data validation, exception handling and an auditable export. It uses no course, client or employer data.

1. [checker.js](web/checker.js) parses quoted CSV, preserves line provenance and groups by a normalised business key. A second pass prevents a later conflicting version from leaving the first version silently included.
2. [app.js](web/app.js) keeps the current file and review choices in memory. It renders input with text nodes, avoids analytics and transmission of record content and discards stale asynchronous reads. Click a flag for the exact fields and source line.
3. [xlsx.js](web/xlsx.js) writes a small, fixed OOXML workbook and uncompressed ZIP in the browser. Fixed formulas reconcile known hours using cached results. Data values remain inline strings, even if they begin with a formula character. Cost code subtotals and decisions reflect the export snapshot. The deliberately bounded scope keeps this portable. Larger workloads or richer workbook editing would warrant a dedicated spreadsheet library.
4. [tests](tests/) covers the sample, equivalent and conflicting versions, rounding, invalid values, optional rosters, quoting, export integrity and real browser downloads.

Use synthetic or authorised files. The report preserves source notes and may contain sensitive information if you supply them. Store any downloaded file accordingly. This prototype does not keep a signed approval log.
