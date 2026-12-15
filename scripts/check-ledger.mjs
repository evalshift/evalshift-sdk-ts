// The test ledger (design D10): every Python test has a row in ledger/python-tests.json.
//
// A row is keyed by a test id ("tests/test_x.py::test_y") or by a test file ("tests/test_x.py"),
// which covers every test in that file that has no row of its own. A row is one of:
//   { "status": "covered", "by": ["test/x.test.ts", ...] }   test-id rows only
//   { "status": "not_ported", "reason": "..." }
//   { "status": "later", "stage": 3 }                         fails once --stage reaches 3
//   { "status": "later", "stage": 2, "task": 21 }             due within the stage
//
//   node scripts/check-ledger.mjs --stage 2 [--through-task 19]
import { existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const stage = Number(args[args.indexOf("--stage") + 1]);
const through = args.includes("--through-task")
  ? Number(args[args.indexOf("--through-task") + 1])
  : Number.MAX_SAFE_INTEGER;
if (
  !args.includes("--stage") ||
  !Number.isInteger(stage) ||
  !Number.isSafeInteger(through) ||
  through < 1
) {
  console.error("usage: check-ledger.mjs --stage <n> [--through-task <n>]");
  process.exit(1);
}

const tests = JSON.parse(readFileSync("conformance/python-tests.json", "utf8")).tests;
const rows = JSON.parse(readFileSync("ledger/python-tests.json", "utf8")).rows;
const problems = [];
const counts = { covered: 0, not_ported: 0, later: 0, todo: 0 };
const used = new Set();

for (const id of tests) {
  const file = id.split("::")[0];
  const key = id in rows ? id : file in rows ? file : undefined;
  if (key === undefined) {
    problems.push(`${id}: no row`);
    continue;
  }
  used.add(key);
  const row = rows[key];
  if (row.status === "covered") {
    if (key === file)
      problems.push(`${key}: a file row cannot be "covered"; give each test its own row`);
    const by = Array.isArray(row.by) ? row.by : [];
    if (by.length === 0) problems.push(`${key}: "covered" needs "by"`);
    for (const path of by) if (!existsSync(path)) problems.push(`${key}: ${path} does not exist`);
  } else if (row.status === "not_ported") {
    if (typeof row.reason !== "string" || row.reason.length < 10)
      problems.push(`${key}: "not_ported" needs a reason`);
  } else if (row.status === "later") {
    if (!Number.isInteger(row.stage)) problems.push(`${key}: "later" needs a stage`);
    else if (row.task !== undefined && (!Number.isInteger(row.task) || row.task < 1))
      problems.push(`${key}: invalid task`);
    else if (row.stage < stage || (row.stage === stage && (row.task ?? 0) <= through))
      problems.push(`${id}: was due in stage ${row.stage}`);
  } else if (row.status === "todo") {
    problems.push(`${id}: todo`);
  } else {
    problems.push(`${key}: unknown status ${JSON.stringify(row.status)}`);
    continue;
  }
  counts[row.status] += 1;
}
for (const key of Object.keys(rows)) {
  if (!used.has(key)) problems.push(`${key}: matches no Python test`);
}

const summary = Object.entries(counts)
  .map(([name, n]) => `${n} ${name}`)
  .join(", ");
if (problems.length > 0) {
  const shown = [...new Set(problems)];
  console.error(
    `${shown.slice(0, 40).join("\n")}${shown.length > 40 ? `\n... and ${shown.length - 40} more` : ""}`,
  );
  console.error(`ledger: ${tests.length} Python tests: ${summary}; ${shown.length} problems`);
  process.exit(1);
}
console.log(`ledger: ${tests.length} Python tests: ${summary}`);
