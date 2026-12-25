"use strict";
const crypto = require("node:crypto");

function id(key) {
  return crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 24);
}
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildDataset({runId, races=1, athletes=12, checkpoints=4,
  seed=42, startAtMs=Date.UTC(2026,0,1,10,0,0), sportType="cross-country skiing"}) {
  if (!Number.isInteger(races) || races < 1 || !Number.isInteger(athletes) || athletes < 2 ||
      !Number.isInteger(checkpoints) || checkpoints < 2) throw new Error("Invalid dataset dimensions");
  const rng = seededRandom(seed);
  const namespace = "lr4|" + runId;
  const countries = ["UKR", "NOR", "SWE", "FIN", "GER", "FRA"];
  const athleteDocs = Array.from({length:athletes}, (_,i)=>({
    _id:id(namespace+"|athlete|"+i), firstName:"Simulated", lastName:"Athlete_"+String(i+1).padStart(3,"0"),
    country:countries[i % countries.length], birthDate:null, lab4Synthetic:true,
  }));
  const competition = {
    _id:id(namespace+"|competition"), name:"LR4 synthetic interval-start race", sportType,
    startDateMs:startAtMs, endDateMs:startAtMs, lab4Synthetic:true,
  };
  const racesDocs=[], checkpointDocs=[], participants=[], events=[];
  for(let r=0;r<races;r++) {
    const raceId=id(namespace+"|race|"+r);
    const raceStart=startAtMs+r*86400000;
    const race={_id:raceId, competitionId:competition._id, distanceMeters:checkpoints*2500,
      startTimeMs:raceStart, startIntervalSeconds:30, status:"scheduled", lab4Synthetic:true};
    racesDocs.push(race);
    const cps=Array.from({length:checkpoints},(_,c)=>({
      _id:id(namespace+"|race|"+r+"|cp|"+c), raceId, sequenceNumber:c+1,
      distanceFromStartMeters:2500*(c+1), lab4Synthetic:true,
    }));
    checkpointDocs.push(...cps);
    for(let a=0;a<athletes;a++) {
      const athlete=athleteDocs[a];
      const participantId=id(namespace+"|race|"+r+"|participant|"+a);
      const startTimeMs=raceStart+a*30000;
      let previousPassedAtMs=startTimeMs;
      const participant={_id:participantId, raceId, athleteId:athlete._id, bibNumber:a+1,
        startTimeMs, finishTimeMs:null, totalTimeMs:null, finalRank:null, status:"registered", lab4Synthetic:true};
      participants.push(participant);
      // Differences in ability and random segment variations are deterministic.
      const ability=rng()*90;
      for(let c=0;c<checkpoints;c++) {
        const segmentMs=Math.round(360000+ability*1000+rng()*95000);
        const passedAtMs=previousPassedAtMs+segmentMs;
        events.push({
          eventId:id(participantId+"|"+cps[c]._id), raceId, athleteId:athlete._id,
          raceParticipantId:participantId, bibNumber:a+1, checkpointId:cps[c]._id,
          checkpointSequence:c+1, isFinish:c===checkpoints-1, passedAtMs, startTimeMs,
          previousPassedAtMs, segmentDistanceM:2500, lab4Synthetic:true,
        });
        previousPassedAtMs=passedAtMs;
        competition.endDateMs=Math.max(competition.endDateMs,passedAtMs);
      }
    }
  }
  events.sort((a,b)=>a.passedAtMs-b.passedAtMs || a.eventId.localeCompare(b.eventId));
  return {competition, athletes:athleteDocs, races:racesDocs, checkpoints:checkpointDocs, participants, events};
}

function calculate(event) {
  const elapsedTimeMs=event.passedAtMs-event.startTimeMs;
  const segmentTimeMs=event.passedAtMs-event.previousPassedAtMs;
  if (!Number.isFinite(elapsedTimeMs) || !Number.isFinite(segmentTimeMs) ||
      elapsedTimeMs<=0 || segmentTimeMs<=0 || segmentTimeMs>elapsedTimeMs || !(event.segmentDistanceM>0)) {
    throw new Error("Invalid event timestamps or distance: "+event.eventId);
  }
  return {
    eventId:event.eventId, raceParticipantId:event.raceParticipantId, athleteId:event.athleteId,
    checkpointId:event.checkpointId, raceId:event.raceId, bibNumber:event.bibNumber,
    passedAtMs:event.passedAtMs, elapsedTimeMs, segmentTimeMs,
    segmentSpeedKmh:Number((event.segmentDistanceM/segmentTimeMs*3600).toFixed(2)),
    lab4Synthetic:true
  };
}

class Leaderboard {
  constructor(checkpointId) {
    this.checkpointId=checkpointId;
    this.entries=new Map();
  }
  add(event) {
    if (event.checkpointId!==this.checkpointId) throw new Error("Routing error");
    const row=calculate(event);
    const existing=this.entries.get(event.raceParticipantId);
    // Duplicate delivery does not increment result count.
    if(existing && (existing.eventId!==row.eventId || existing.passedAtMs!==row.passedAtMs)) {
      throw new Error("Conflicting event for participant/checkpoint");
    }
    this.entries.set(event.raceParticipantId,row);
    const sorted=Array.from(this.entries.values()).sort((a,b)=>
      a.elapsedTimeMs-b.elapsedTimeMs || a.bibNumber-b.bibNumber || a.raceParticipantId.localeCompare(b.raceParticipantId));
    const leader=sorted[0].elapsedTimeMs;
    return sorted.map((r,i)=>({...r,position:i+1,gapToLeaderMs:r.elapsedTimeMs-leader}));
  }
}
function partition(events) {
  const map=new Map();
  for(const event of events) {
    if(!map.has(event.checkpointId)) map.set(event.checkpointId,[]);
    map.get(event.checkpointId).push(event);
  }
  return Array.from(map.entries()).sort((a,b)=>a[0].localeCompare(b[0]));
}
function processGroups(groups) {
  return groups.map(([groupId,events])=>{
    const board=new Leaderboard(groupId);
    let last=[], updates=0, eventsSeen=0;
    for(const event of events) {
      last=board.add(event);
      updates+=last.length; eventsSeen++;
    }
    // Same ranking logic as the live stream; preserve intermediate revision count.
    const digest=crypto.createHash("sha256").update(JSON.stringify(last)).digest("hex");
    return {groupId,eventsSeen,updates,digest};
  });
}
function digestGroups(groups) {
  const ordered=[...groups].sort((a,b)=>a.groupId.localeCompare(b.groupId));
  return crypto.createHash("sha256").update(JSON.stringify(ordered)).digest("hex");
}
function percentile(values, p) {
  if (!values.length) return null;
  const a=[...values].sort((x,y)=>x-y), pos=(a.length-1)*p, lo=Math.floor(pos), hi=Math.ceil(pos);
  return a[lo]+(a[hi]-a[lo])*(pos-lo);
}
function avg(values) {return values.reduce((a,b)=>a+b,0)/values.length;}
function csv(rows) { return rows.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\n")+"\n"; }

module.exports={buildDataset,calculate,Leaderboard,partition,processGroups,digestGroups,percentile,avg,csv};
