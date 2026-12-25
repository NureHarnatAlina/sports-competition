"use strict";
const fs=require("node:fs");
const assert=require("node:assert/strict");
const {MongoClient,ObjectId}=require("mongodb");
const DBNAME="sports_competition_lab4";
const m=JSON.parse(fs.readFileSync("results/latest-run.json","utf8"));
const raceId=new ObjectId(m.raceId);
const client=new MongoClient(process.env.MONGO_URI??"mongodb://127.0.0.1:27017",{serverSelectionTimeoutMS:10000});
(async()=>{
  await client.connect();
  const db=client.db(DBNAME);
  const race=await db.collection("races").findOne({_id:raceId});
  assert.equal(race.status,"completed");
  const checkpoints=await db.collection("checkpoints").find({raceId}).sort({sequenceNumber:1}).toArray();
  const participants=await db.collection("race_participants").find({raceId}).sort({finalRank:1}).toArray();
  const eventCount=await db.collection("sensor_events").countDocuments({raceId});
  const resultCount=await db.collection("checkpoint_results").countDocuments({checkpointId:{$in:checkpoints.map(c=>c._id)}});
  assert.equal(checkpoints.length,m.checkpoints);assert.equal(participants.length,m.athletes);
  assert.equal(eventCount,m.athletes*m.checkpoints);assert.equal(resultCount,eventCount);
  for(let i=0;i<participants.length;i++){
    assert.equal(participants[i].status,"finished");
    assert.equal(participants[i].finalRank,i+1);
    assert.ok(participants[i].totalTimeMs>0);
    assert.equal(participants[i].finishTime.getTime()-participants[i].startTime.getTime(),participants[i].totalTimeMs);
  }
  for(const cp of checkpoints){
    const rows=await db.collection("checkpoint_results").find({checkpointId:cp._id}).sort({position:1}).toArray();
    assert.equal(rows.length,m.athletes);assert.equal(new Set(rows.map(r=>r.raceParticipantId.toString())).size,m.athletes);
    const leader=rows[0].elapsedTimeMs;
    for(let i=0;i<rows.length;i++){
      assert.equal(rows[i].position,i+1);assert.equal(rows[i].gapToLeaderMs,rows[i].elapsedTimeMs-leader);
      assert.ok(rows[i].segmentSpeedKmh>0);
      if(i)assert.ok(rows[i].elapsedTimeMs>=rows[i-1].elapsedTimeMs);
    }
    if(cp.sequenceNumber===m.checkpoints){
      for(let i=0;i<rows.length;i++){
        assert.equal(rows[i].raceParticipantId.toString(),participants[i]._id.toString());
        assert.equal(rows[i].elapsedTimeMs,participants[i].totalTimeMs);
      }
    }
  }
  const table=await db.collection("checkpoint_results").aggregate([
    {$match:{checkpointId:{$in:checkpoints.map(c=>c._id)}}},
    {$group:{_id:"$checkpointId",records:{$sum:1},avgSpeedKmh:{$avg:"$segmentSpeedKmh"},bestMs:{$min:"$elapsedTimeMs"}}},
    {$lookup:{from:"checkpoints",localField:"_id",foreignField:"_id",as:"cp"}},
    {$unwind:"$cp"},
    {$project:{_id:0,checkpoint:"$cp.sequenceNumber",records:1,avgSpeedKmh:{$round:["$avgSpeedKmh",2]},bestSeconds:{$divide:["$bestMs",1000]}}},
    {$sort:{checkpoint:1}}
  ]).toArray();
  console.log("===== MONGODB VERIFICATION =====");
  console.log("Database:",DBNAME,"race:",m.raceId,"status:",race.status);
  console.log("Athletes:",participants.length,"checkpoints:",checkpoints.length);
  console.log("Raw sensor events:",eventCount,"checkpoint results:",resultCount);
  console.table(table);
  console.log("PASS: no missing events, unique results, ranks and gaps correct; final standings agree.");
  fs.writeFileSync("results/mongodb-verification.json",JSON.stringify({raceId:m.raceId,status:race.status,participants:participants.length,
    checkpoints:checkpoints.length,eventCount,resultCount,allChecksPassed:true,checkpointAnalytics:table},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>client.close());
