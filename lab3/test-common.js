const assert = require("node:assert/strict");
const { QUERIES, seasonOf, selectRuns, percentile, stats } = require("./common");
assert.equal(seasonOf(new Date("2024-01-15T00:00:00Z"), 7), 2023);
assert.equal(seasonOf(new Date("2024-08-15T00:00:00Z"), 7), 2024);
assert.equal(seasonOf(new Date("2024-01-15T00:00:00Z"), 1), 2024);
const athletes = new Map([["a", { firstName:"A",lastName:"Test",country:"X" }], ["b", {lastName:"Gap",country:"X"}]]);
const grouped = [
  ...[2021,2022,2023,2024].map(season=>({_id:{entity:"a",season},value:3})),
  ...[2021,2023,2024].map(season=>({_id:{entity:"b",season},value:9})),
];
const result=selectRuns(grouped,QUERIES[0],athletes,1);
assert.deepEqual(result.map(r=>r.seasonStart),[2021,2022,2023,2024]);
assert.ok(result.every(r=>r.athleteId==="a"));
assert.equal(selectRuns(grouped,QUERIES[1],athletes,1).length,6);
assert.equal(percentile([1,2,3,4,5,6,7,8,9,10],.99),9.91);
assert.deepEqual(stats([1,2,3]),{mean:2,median:2,p99:2.98});
console.log("PASS: seasons, streaks, gaps, full qualifying run, percentile.");
