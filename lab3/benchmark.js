// Three ordinary aggregation queries and three native MongoDB MapReduce queries.
const fs = require("fs");
const { performance } = require("perf_hooks");
const { QUERIES, selectRuns, stats, csv } = require("/lab3/common.js");
const lab = db.getSiblingDB("sports_competition_lab3");
const manifest = JSON.parse(fs.readFileSync("/lab3/results/preparation.json", "utf8"));
const startMonth = manifest.seasonStartMonth;
const input = lab.getCollection("lab3_race_results");
if (input.countDocuments({}) !== manifest.records || manifest.records < 1) {
  throw new Error("Analytical collection differs from preparation.json. Run prepare.js again.");
}
const athletes = new Map(input.aggregate([
  { $group: { _id: "$athleteId", firstName: { $first: "$firstName" }, lastName: { $first: "$lastName" }, country: { $first: "$country" } } }
]).toArray().map(a=>[String(a._id), a]));
const numRuns = 10;
const warmups = 2;

function rankFilter(query) { return { finalRank: { $gte: 1, $lte: query.maxRank } }; }
function mapAthlete() { emit({ entity: this.athleteId, season: this.season }, 1); }
function mapCountry() { emit({ entity: this.country, season: this.season }, 1); }
function reduceCount(key, values) {
  var count = 0;
  for (var i = 0; i < values.length; i++) count += values[i];
  return count;
}
function ordinary(query) {
  const grouped = input.aggregate([
    { $match: rankFilter(query) },
    { $group: { _id: { entity: "$" + query.group, season: "$season" }, value: { $sum: 1 } } },
  ]).toArray();
  return selectRuns(grouped, query, athletes, startMonth);
}
function nativeMapReduce(query) {
  const command = {
    mapReduce: "lab3_race_results",
    query: rankFilter(query),
    map: (query.group === "athleteId" ? mapAthlete : mapCountry).toString(),
    reduce: reduceCount.toString(),
    out: { inline: 1 },
  };
  const response = lab.runCommand(command);
  if (Number(response.ok) !== 1 || !Array.isArray(response.results)) {
    throw new Error("Native mapReduce failed: " + EJSON.stringify(response));
  }
  return selectRuns(response.results, query, athletes, startMonth);
}
function timed(fn, query) {
  const started = performance.now();
  const data = fn(query);
  return { data, ms: performance.now() - started };
}
function equal(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
const raw = [["query", "method", "iteration", "ms", "resultRows"]];
const summary = [["query", "method", "runs", "mean_ms", "median_ms", "p99_ms", "resultRows"]];
const allResults = {};
const fns = { Aggregation: ordinary, MapReduce: nativeMapReduce };
const validateOnly = process.env.LAB3_VALIDATE_ONLY === "1";
const round = v => v.toFixed(3);
print("===== BENCHMARK | " + lab.getName() + " | " + manifest.records + " records | " + manifest.sport + " =====");
print("MongoDB " + lab.version() + " | two warmups per method; ten measured runs per method.");
print("Timing includes result transfer and common consecutive-season filtering; excludes common input preparation.");
for (const query of QUERIES) {
  const expected = ordinary(query);
  const candidate = nativeMapReduce(query);
  if (!equal(expected,candidate)) throw new Error(query.id + ": distinct result sets, benchmark aborted.");
  if (!expected.length) {
    print("WARNING: " + query.id + " has zero qualifying rows; check the input and consider explicitly enabled synthetic educational data.");
  }
  allResults[query.id] = expected;
  if (validateOnly) {
    print(query.id + " | identical: YES | qualifying rows: " + expected.length);
    for (const row of expected.slice(0,5)) print(JSON.stringify(row));
    continue;
  }
  for(let i=0;i<warmups;i++) { ordinary(query); nativeMapReduce(query); }
  const samples = { Aggregation:[], MapReduce:[] };
  for(let i=1;i<=numRuns;i++) {
    const order = i % 2 ? ["Aggregation","MapReduce"] : ["MapReduce","Aggregation"];
    for(const method of order) {
      const value=timed(fns[method],query);
      if(!equal(value.data,expected)) throw new Error(query.id + " " + method + " iteration " + i + ": results changed.");
      samples[method].push(value.ms);
      raw.push([query.id,method,i,round(value.ms),value.data.length]);
    }
  }
  print("\n" + query.id + " | identical: YES | qualifying rows: " + expected.length);
  for(const method of ["Aggregation","MapReduce"]) {
    const values=samples[method], s=stats(values);
    print(method + " [ms] " + values.map(round).join(" | "));
    print("mean=" + round(s.mean) + " median=" + round(s.median) + " p99=" + round(s.p99));
    summary.push([query.id,method,numRuns,round(s.mean),round(s.median),round(s.p99),expected.length]);
  }
  print("Result preview (maximum 5 rows; full results in results.json):");
  for (const row of expected.slice(0,5)) print(JSON.stringify(row));
}
if (validateOnly) {
  print("VALIDATION COMPLETE; no timed measurements recorded.");
} else {
fs.mkdirSync("/lab3/results",{recursive:true});
fs.writeFileSync("/lab3/results/measurements.csv",csv(raw));
fs.writeFileSync("/lab3/results/summary.csv",csv(summary));
fs.writeFileSync("/lab3/results/results.json",JSON.stringify(allResults,null,2));
fs.writeFileSync("/lab3/results/environment.json",JSON.stringify({
  mongoVersion:lab.version(), database:lab.getName(), collection:"lab3_race_results",
  sport:manifest.sport, seasonStartMonth:startMonth, inputRows:manifest.records,
  syntheticRows:manifest.syntheticRows, warmups, measuredRuns:numRuns,
  measurement:"client elapsed milliseconds within mongosh; fully materialized results; alternating order",
  p99:"linear interpolation (PERCENTILE.INC); only 10 observations",
  allResultsEqual:true,
},null,2));
print("\n===== COMPLETE =====");
print("60 measured runs; all results identical. Wrote results/measurements.csv, summary.csv, results.json and environment.json.");
if(Object.values(allResults).some(r=>!r.length)) print("NOTE: At least one query has no qualifying rows; explain or prepare a controlled test fixture before final experiment.");

}
