import { access, readFile } from "node:fs/promises";
import path from "node:path";

const html = await readFile("index.html", "utf8");
const references = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
const localReferences = references.filter(
  (reference) =>
    !reference.startsWith("http") &&
    !reference.startsWith("#") &&
    !reference.startsWith("data:"),
);

for (const reference of localReferences) {
  await access(path.resolve(reference));
}

const requirements = [
  "<h1>Salman Chowdhury</h1>",
  "aria-pressed=\"true\"",
  "ai-faq-chatbot/blob/main/evaluation/reports/v1/report.md",
  "DL_stock_pred/blob/main/evaluation/baselines-v1/report.md",
  "job-shop-scheduling-feasibility-lab/blob/main/docs/reviewer-guide.md",
  "council-request-workflow-demo/blob/main/tests/workflow.test.cjs",
];
for (const requirement of requirements) {
  if (!html.includes(requirement)) {
    throw new Error(`Missing required portfolio evidence: ${requirement}`);
  }
}

const imageTags = [...html.matchAll(/<img\s+[^>]*>/g)].map((match) => match[0]);
if (imageTags.some((tag) => !/alt="[^"]+"/.test(tag))) {
  throw new Error("Every portfolio image must have non-empty alt text.");
}

console.log(`Validated ${localReferences.length} local assets and ${requirements.length} evidence markers.`);


const workshop = await readFile("workshop/index.html", "utf8");
for (const file of ["board.js", "planner.js", "planner.css"]) {
  if (!(await readFile("workshop/" + file, "utf8")).trim()) throw new Error("Empty file " + file);
}
if (!html.includes('href="workshop/"') || !workshop.includes('src="board.js"') ||
    !workshop.includes('href="planner.css"') || !html.includes('/spaces/salman-chowdhury/policy-check')) {
  throw new Error("Check the demo entry points.");
}

if (!html.includes('href="dockets/web/"')) throw new Error("Missing weekly docket checker link.");
for (const name of ["app.js", "checker.js", "xlsx.js", "docket.css", "JW-204.csv", "index.html"]) {
  await access(path.resolve("dockets/web", name));
}
