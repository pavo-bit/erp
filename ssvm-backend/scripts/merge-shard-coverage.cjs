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

  console.log(`Merged coverage from ${mergedFiles} shard(s) into ${mergedDir}`);
}

main();
