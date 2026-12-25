"use strict";
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {performance}=require("node:perf_hooks");
const {Worker}=require("node:worker_threads");
const {buildDataset,partition,processGroups,digestGroups,avg,percentile,csv}=require("./core.cjs");

const numRaces=Number(process.env.BENCH_RACES??32);
const numAthletes=Number(process.env.BENCH_ATHLETES??128);
const numRuns=Number(process.env.BENCH_RUNS??3);
if(!Number.isInteger(numRuns)||numRuns<1) throw new Error("BENCH_RUNS must be a positive integer");
const variants=[1,2,3,4,6,8];
const dataset=buildDataset({runId:"benchmark-v1",races:numRaces,athletes:numAthletes,checkpoints:5,seed:42});
const groups=partition(dataset.events);
const oracle=processGroups(groups);
const expected=digestGroups(oracle);
const expectedEvents=oracle.reduce((n,r)=>n+r.eventsSeen,0);
const updates=oracle.reduce((n,r)=>n+r.updates,0);

function launch(chunk) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(path.join(__dirname,"worker.cjs"),{workerData:chunk});
    let result=null;
    worker.once("message",m=>{result=m;});
    worker.once("error",reject);
    worker.once("exit",code=>{
      if(code!==0 || !result) reject(new Error("Worker exited unsuccessfully: "+code));
      else resolve(result);
    });
  });
}
async function run(count) {
  const t=performance.now();
  const buckets=Array.from({length:count},()=>[]);
  groups.forEach((g,i)=>buckets[i%count].push(g));
  const results=(await Promise.all(buckets.map(launch))).flat();
  const ms=performance.now()-t;
  if(digestGroups(results)!==expected ||
     results.reduce((n,r)=>n+r.eventsSeen,0)!==expectedEvents) {
    throw new Error("Result mismatch at "+count+" workers");
  }
  return ms;
}
(async()=>{
  fs.mkdirSync("results",{recursive:true});
  console.log("===== LR4 CLOUD PARALLEL ANALYTICS =====");
  console.log("Host:",os.hostname(),"Node:",process.version,
    "available logical CPUs:",os.availableParallelism(),"CPU:",os.cpus()[0]?.model);
  console.log("Races:",numRaces,"athletes per race:",numAthletes,"checkpoints per race: 5");
  console.log("Input events:",dataset.events.length,"partitions:",groups.length,"ranking rows calculated:",updates);
  console.log("One warm-up per worker count; time includes worker startup, input transfer, analysis and returned results.");
  for(const n of variants) await run(n);
  const samples=new Map(variants.map(n=>[n,[]]));
  const raw=[["workers","trial","events","ms","events_per_sec","verified"]];
  for(let trial=1;trial<=numRuns;trial++){
    const order=trial%2?variants:[...variants].reverse();
    for(const n of order) {
      const ms=await run(n);
      samples.get(n).push(ms);
      raw.push([n,trial,expectedEvents,ms.toFixed(3),(expectedEvents/ms*1000).toFixed(2),true]);
      console.log("workers="+n+" trial="+trial+" time="+ms.toFixed(3)+" ms, verified=true");
    }
  }
  const baseline=avg(samples.get(1));
  const summary=variants.map(n=>{
    const s=samples.get(n),mean=avg(s);
    return {workers:n,events:expectedEvents,runs:numRuns,meanMs:mean,medianMs:percentile(s,.5),
      speedup:baseline/mean,eventsPerSecond:expectedEvents/mean*1000,verified:true};
  });
  const rounded=summary.map(s=>({workers:s.workers,events:s.events,runs:s.runs,
    mean_ms:s.meanMs.toFixed(3),median_ms:s.medianMs.toFixed(3),speedup:s.speedup.toFixed(3),
    events_per_sec:s.eventsPerSecond.toFixed(2),verified:s.verified}));
  console.log("\n===== SUMMARY =====");
  console.table(rounded);
  fs.writeFileSync("results/benchmark-runs.csv",csv(raw));
  const keys=Object.keys(rounded[0]);
  fs.writeFileSync("results/benchmark-summary.csv",csv([keys,...rounded.map(r=>keys.map(k=>r[k]))]));
  fs.writeFileSync("results/benchmark-environment.json",JSON.stringify({
    host:os.hostname(),node:process.version,logicalCPUs:os.availableParallelism(),cpu:os.cpus()[0]?.model,
    races:numRaces,athletesPerRace:numAthletes,checkpointsPerRace:5,events:expectedEvents,
    partitions:groups.length,updates,workerCounts:variants,measuredRunsPerVariant:numRuns,
    measurement:"Elapsed wall time including startup, message transfer, CPU processing and worker termination; no MongoDB writes in benchmark",
    verifiedDigest:expected,allResultsEqual:true,
  },null,2));
  console.log("Saved benchmark-runs.csv, benchmark-summary.csv and benchmark-environment.json in results/.");
})().catch(err=>{console.error(err);process.exitCode=1;});
