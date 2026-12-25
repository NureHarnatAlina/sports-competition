"use strict";
const assert=require("node:assert/strict");
const {buildDataset,calculate,Leaderboard,partition,processGroups,digestGroups}=require("./core.cjs");
const d=buildDataset({runId:"test",races:2,athletes:6,checkpoints:4,seed:42});
assert.equal(d.events.length,48);
assert.equal(d.participants.length,12);
assert.equal(d.checkpoints.length,8);
assert.equal(d.participants[1].startTimeMs-d.participants[0].startTimeMs,30000);
const groups=partition(d.events);
assert.equal(groups.length,8);
const [group,events]=groups[0];
const board=new Leaderboard(group);
let rows;
for(const event of events)rows=board.add(event);
assert.equal(rows.length,6);
assert.equal(rows[0].gapToLeaderMs,0);
for(let i=0;i<rows.length;i++){
  assert.equal(rows[i].position,i+1);
  assert.equal(rows[i].gapToLeaderMs,rows[i].elapsedTimeMs-rows[0].elapsedTimeMs);
  assert.ok(rows[i].segmentSpeedKmh>0);
}
assert.equal(board.add(events[0]).length,6);
assert.throws(()=>calculate({...events[0],passedAtMs:events[0].startTimeMs}));
const ordered=processGroups(groups);
const split=processGroups(groups.slice(3)).concat(processGroups(groups.slice(0,3)));
assert.equal(digestGroups(ordered),digestGroups(split));
console.log("PASS: staggered starts; valid speed; correct ranks/gaps; duplicate detection; partition equivalence");
