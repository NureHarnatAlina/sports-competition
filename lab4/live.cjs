"use strict";
const {MongoClient,ObjectId}=require("mongodb");
const fs=require("node:fs");
const crypto=require("node:crypto");
const os=require("node:os");
const {performance}=require("node:perf_hooks");
const {setTimeout:sleep}=require("node:timers/promises");
const {buildDataset,Leaderboard,avg,percentile,csv}=require("./core.cjs");
const DBNAME="sports_competition_lab4";
const uri=process.env.MONGO_URI??"mongodb://127.0.0.1:27017";
const oid=s=>new ObjectId(s);
const iso=ms=>new Date(ms).toISOString();
const scale=Number(process.env.SIM_SPEED??120);
const count=Number(process.env.SIM_ATHLETES??12);
if(!Number.isFinite(scale)||scale<1||scale>1000)throw new Error("SIM_SPEED must be 1..1000 simulated seconds/wall second");
if(!Number.isInteger(count)||count<2||count>100)throw new Error("SIM_ATHLETES must be 2..100");

function toBson(doc) {
  const out={...doc};
  for(const key of ["_id","competitionId","raceId","athleteId","checkpointId","raceParticipantId"]) {
    if(doc[key])out[key]=oid(doc[key]);
  }
  for(const [from,to] of [["startDateMs","startDate"],["endDateMs","endDate"],["startTimeMs","startTime"],["finishTimeMs","finishTime"],["passedAtMs","passedAt"]]) {
    if(Object.hasOwn(out,from)) {
      out[to]=out[from]===null?null:new Date(out[from]);
      delete out[from];
    }
  }
  return out;
}
async function collection(db,name) {
  if(!(await db.listCollections({name}).hasNext())) await db.createCollection(name);
  return db.collection(name);
}
async function main(){
  fs.mkdirSync("results",{recursive:true});
  const runId=crypto.randomUUID();
  const simStart=Date.now();
  const data=buildDataset({runId,athletes:count,races:1,checkpoints:4,startAtMs:simStart,seed:42});
  const race=data.races[0];
  const finishCp=data.checkpoints[data.checkpoints.length-1]._id;
  const mongo=new MongoClient(uri,{serverSelectionTimeoutMS:10000});
  try {
    await mongo.connect();
    const db=mongo.db(DBNAME);
    const cols={};
    for(const name of ["athletes","competitions","races","checkpoints","race_participants","checkpoint_results","penalties","sensor_events"]){
      cols[name]=await collection(db,name);
    }
    await cols.race_participants.createIndex({raceId:1,finalRank:1});
    await cols.checkpoint_results.createIndex({checkpointId:1,position:1});
    await cols.checkpoint_results.createIndex({raceParticipantId:1,checkpointId:1},{unique:true});
    await cols.sensor_events.createIndex({raceId:1,passedAt:1});
    await cols.athletes.insertMany(data.athletes.map(toBson));
    await cols.competitions.insertOne(toBson(data.competition));
    await cols.races.insertMany(data.races.map(toBson));
    await cols.checkpoints.insertMany(data.checkpoints.map(toBson));
    await cols.race_participants.insertMany(data.participants.map(toBson));

    const boards=new Map(data.checkpoints.map(c=>[c._id,new Leaderboard(c._id)]));
    const laneTails=new Map(data.checkpoints.map(c=>[c._id,Promise.resolve()]));
    const allTasks=[];
    const latency=[],producerLags=[];
    let processed=0, failed=null, depth=0, peakDepth=0;
    const logs=[["event_id","bib","checkpoint","sim_passed_at","elapsed_ms","segment_speed_kmh","position_at_arrival","gap_ms_at_arrival","latency_ms","producer_delay_ms"]];
    const actions=[
      ...data.participants.map(p=>({kind:"start",at:p.startTimeMs,bib:p.bibNumber,p})),
      ...data.events.map(e=>({kind:"checkpoint",at:e.passedAtMs,e}))
    ].sort((a,b)=>a.at-b.at||(a.kind==="start"?0:1)-(b.kind==="start"?0:1));

    console.log("===== LR4 LIVE SIMULATION =====");
    console.log("Synthetic athletes:",count,"checkpoints: 4, start interval: 30 simulated seconds");
    console.log("Database:",DBNAME,"race ID:",race._id,"speed:",scale+"x");
    console.log("Consumer lanes: 4 asynchronous per-checkpoint FIFO chains, writes to MongoDB.");
    await cols.races.updateOne({_id:oid(race._id)},{$set:{status:"in_progress"}});
    const wallStart=performance.now();
    const finishTasks=[];
    for(const action of actions) {
      if(failed)throw failed;
      const target=wallStart+(action.at-simStart)/scale;
      const delay=target-performance.now();
      if(delay>0)await sleep(delay);
      if(action.kind==="start"){
        await cols.race_participants.updateOne({_id:oid(action.p._id)},{$set:{status:"in_progress"}});
        console.log("START   bib="+action.bib+" simTime="+iso(action.at).slice(11,23));
        continue;
      }
      const event=action.e;
      const enqueueAt=performance.now();
      const producerDelay=Math.max(0,enqueueAt-target);
      depth++;peakDepth=Math.max(peakDepth,depth);
      const task=laneTails.get(event.checkpointId).then(async()=>{
        const rows=boards.get(event.checkpointId).add(event);
        const current=rows.find(r=>r.raceParticipantId===event.raceParticipantId);
        // Durable event record and a deterministic result per participant/checkpoint.
        await cols.sensor_events.updateOne({_id:oid(event.eventId)},{$setOnInsert:{
          raceId:oid(event.raceId),athleteId:oid(event.athleteId),raceParticipantId:oid(event.raceParticipantId),
          checkpointId:oid(event.checkpointId),passedAt:new Date(event.passedAtMs),
          receivedAt:new Date(),lab4Synthetic:true
        }},{upsert:true});
        await cols.checkpoint_results.bulkWrite(rows.map(r=>({
          updateOne:{filter:{raceParticipantId:oid(r.raceParticipantId),checkpointId:oid(r.checkpointId)},
          update:{$set:{raceParticipantId:oid(r.raceParticipantId),checkpointId:oid(r.checkpointId),
            passedAt:new Date(r.passedAtMs),elapsedTimeMs:r.elapsedTimeMs,
            segmentSpeedKmh:r.segmentSpeedKmh,position:r.position,gapToLeaderMs:r.gapToLeaderMs,
            lab4Synthetic:true}},upsert:true}
        })),{ordered:true});
        if(event.isFinish) {
          // Recalculate the final ranks of all athletes who have reached the finish.
          await cols.race_participants.bulkWrite(rows.map(r=>({updateOne:{
            filter:{_id:oid(r.raceParticipantId)},
            update:{$set:{finishTime:new Date(r.passedAtMs),totalTimeMs:r.elapsedTimeMs,
              finalRank:r.position,status:"finished"}}
          }})),{ordered:true});
        }
        const ms=performance.now()-enqueueAt;
        latency.push(ms);producerLags.push(producerDelay);processed++;
        logs.push([event.eventId,event.bibNumber,event.checkpointSequence,iso(event.passedAtMs),
          current.elapsedTimeMs,current.segmentSpeedKmh,current.position,current.gapToLeaderMs,
          ms.toFixed(3),producerDelay.toFixed(3)]);
        console.log((event.isFinish?"FINISH ":"PASS   ")+"bib="+event.bibNumber+
          " CP="+event.checkpointSequence+" elapsed="+(current.elapsedTimeMs/1000).toFixed(2)+"s"+
          " speed="+current.segmentSpeedKmh.toFixed(2)+"km/h pos="+current.position+
          " gap="+(current.gapToLeaderMs/1000).toFixed(2)+"s latency="+ms.toFixed(2)+"ms"+
          " | leader bib="+rows[0].bibNumber+" ("+rows.length+"/"+count+")");
      }).catch(e=>{failed=failed??e;}).finally(()=>{depth--;});
      laneTails.set(event.checkpointId,task);
      allTasks.push(task);
    }
    await Promise.all(allTasks);
    if(failed)throw failed;
    if(processed!==data.events.length)throw new Error("Event loss");
    await cols.races.updateOne({_id:oid(race._id)},{$set:{status:"completed"}});
    const final=await cols.race_participants.aggregate([
      {$match:{raceId:oid(race._id),status:"finished"}},
      {$sort:{finalRank:1}},
      {$lookup:{from:"athletes",localField:"athleteId",foreignField:"_id",as:"athlete"}},
      {$unwind:"$athlete"},
      {$project:{_id:0,bibNumber:1,finalRank:1,country:"$athlete.country",lastName:"$athlete.lastName",
        totalTimeMs:1,seconds:{$divide:["$totalTimeMs",1000]}}}
    ]).toArray();
    const base=final[0].totalTimeMs;
    final.forEach(r=>{r.gapMs=r.totalTimeMs-base;});
    const summary={runId,raceId:race._id,finishCheckpointId:finishCp,db:DBNAME,host:os.hostname(),
      simulationSpeed:scale,athletes:count,checkpoints:4,startIntervalSeconds:30,
      eventsExpected:data.events.length,eventsProcessed:processed,peakQueueDepth:peakDepth,
      wallDurationMs:performance.now()-wallStart,eventLatencyMeanMs:avg(latency),eventLatencyP95Ms:percentile(latency,.95),
      eventLatencyMaxMs:Math.max(...latency),targetP95Ms:1000,producerDelayP95Ms:percentile(producerLags,.95),
      synthetic:true,latencyDefinition:"wall time from enqueue to completion of MongoDB writes for the event (including queue wait)",
      producerDelayDefinition:"delay relative to accelerated event schedule"};
    console.log("\n===== FINAL LEADERBOARD (MongoDB Aggregation) =====");
    console.table(final);
    console.log("Events processed:",processed,"/",data.events.length,
      "| p95 processing latency:",summary.eventLatencyP95Ms.toFixed(3),"ms | maximum queue depth:",peakDepth);
    console.log("p95 target <= 1000 ms:",summary.eventLatencyP95Ms<=1000?"MET":"NOT MET");
    fs.writeFileSync("results/live-events.csv",csv(logs));
    fs.writeFileSync("results/live-summary.json",JSON.stringify(summary,null,2));
    fs.writeFileSync("results/leaderboard.json",JSON.stringify(final,null,2));
    fs.writeFileSync("results/latest-run.json",JSON.stringify({raceId:race._id,runId,finishCheckpointId:finishCp,athletes:count,checkpoints:4},null,2));
    console.log("Saved live-events.csv, live-summary.json, leaderboard.json and latest-run.json.");
  } finally {await mongo.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
