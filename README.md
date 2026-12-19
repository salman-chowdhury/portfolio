# Salman Chowdhury — Software, AI and Data Portfolio

A lightweight GitHub Pages portfolio for graduate and junior software, testing, data, automation and application-support opportunities. It presents nine public projects with source, test and result links.

**Live site:** https://salman-chowdhury.github.io/portfolio/

## Featured work

- [Workshop planner](https://salman-chowdhury.github.io/portfolio/workshop/) — compare two queues after an outage, then download the operation times. The four static files in `workshop/` mirror the [tested scheduling lab](https://github.com/salman-chowdhury/job-shop-scheduling-feasibility-lab/tree/b494d12fefef3d7867444257c8e15b5091928658/showcase). Run its parity suite before refreshing these files. The preview is a screenshot of the fictional scenario.
- [Weekly docket checker](https://salman-chowdhury.github.io/portfolio/dockets/web/) — inspect civil docket hours, roster gaps and reviewer decisions. [Code and verification](dockets/)
- [Policy Check](https://huggingface.co/spaces/salman-chowdhury/policy-check) — date-aware BM25 retrieval and refusal to promise unsupported delivery dates. The [self-contained source](https://huggingface.co/spaces/salman-chowdhury/policy-check/blob/main/index.html) includes nine browser checks.
- [Weekly contractor report](demos/contractor-weekly-report) — trace rows from three synthetic exports into a checked workbook.

- AI FAQ Chatbot — RAG and browser tests, with clearly scoped offline evaluation.
- Council Request Workflow — typed workflow rules, regression tests and recovery.
- Web to Sheets — Python integration, delivery retries and troubleshooting.
- Asset Insights — SQL reporting and source-to-output reconciliation.
- Time-Series Forecasting — chronological evaluation and baseline comparison.

Power Apps evidence and the SaaS workspace prototype remain supporting links. Private-project summaries and the unmerged LLM evaluation toolkit are not headline projects.

## Local preview and validation

```bash
python -m http.server 8000
node scripts/check-site.mjs
```

Open `http://localhost:8000`. The site uses static HTML/CSS and JavaScript filters, with no tracking or contact form. GitHub Actions checks assets and evidence links before deploying to Pages.

The screenshots in `screenshots/` record the earlier July 2026 layout. They are retained as historical evidence and are not presented as the current homepage.

[Architecture and validation history](docs/case-study.md)
