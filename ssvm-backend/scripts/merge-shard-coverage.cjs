/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");
const { createCoverageMap } = require("istanbul-lib-coverage");
const { createContext } = require("istanbul-lib-report");
const reports = require("istanbul-reports");

const coverageRoot = path.resolve(process.cwd(), "coverage");
const mergedDir = path.join(coverageRoot, "merged");

function main() {
  if (!fs.existsSync(coverageRoot)) {
    throw new Error(`Coverage root directory not found: ${coverageRoot}`);
  }

  const shardDirs = fs
    .readdirSync(coverageRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("shard-"))
    .map((d) => path.join(coverageRoot, d.name))
    .sort();

  if (shardDirs.length === 0) {
    throw new Error("No shard-* coverage directories found to merge.");
  }

  const coverageMap = createCoverageMap({});
  let mergedFiles = 0;

  for (const dir of shardDirs) {
    const file = path.join(dir, "coverage-final.json");
    if (!fs.existsSync(file)) {
      throw new Error(`Missing coverage-final.json in shard directory: ${dir}`);
    }
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    coverageMap.merge(raw);
    mergedFiles += 1;
  }

  fs.mkdirSync(mergedDir, { recursive: true });
  const context = createContext({
    dir: mergedDir,
    coverageMap,
  });

  reports.create("lcov").execute(context);
  reports.create("json-summary").execute(context);
  reports.create("text-summary").execute(context);

  const summaryPath = path.join(mergedDir, "coverage-summary.json");
  const ratchetPath = path.resolve(process.cwd(), "coverage-ratchet.json");
  if (fs.existsSync(ratchetPath) && fs.existsSync(summaryPath)) {
    const ratchet = JSON.parse(fs.readFileSync(ratchetPath, "utf8"));
    const total = JSON.parse(fs.readFileSync(summaryPath, "utf8")).total;
    const failures = [];
    for (const metric of ["lines", "functions", "branches", "statements"]) {
      const actual = Number(total?.[metric]?.pct ?? 0);
      const min = Number(ratchet?.[metric] ?? 0);
      if (actual < min) {
        failures.push(`${metric}: ${actual}% < ${min}%`);
      }
    }
    if (failures.length > 0) {
      throw new Error(`Merged coverage below ratchet thresholds: ${failures.join(", ")}`);
    }
    console.log("Merged coverage ratchet passed:", {
      lines: total.lines.pct,
      functions: total.functions.pct,
      branches: total.branches.pct,
      statements: total.statements.pct,
    });
  }

  console.log(`Merged coverage from ${mergedFiles} shard(s) into ${mergedDir}`);
}

main();
