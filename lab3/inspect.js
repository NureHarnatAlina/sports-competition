// Run with mongosh on the restored working database.
const cfg = JSON.parse(require("fs").readFileSync("/lab3/config.json", "utf8"));
const { keyOf, normalized, seasonOf, seasonLabel } = require("/lab3/common.js");
const lab = db.getSiblingDB("sports_competition_lab3");
if (!Number.isInteger(cfg.seasonStartMonth) || cfg.seasonStartMonth < 1 || cfg.seasonStartMonth > 12) {
  throw new Error("seasonStartMonth must be an integer from 1 to 12.");
}
print("===== DATABASE: " + lab.getName() + " | MongoDB: " + lab.version() + " =====");
let sum = 0;
for (const name of lab.getCollectionNames().sort()) {
  const n = lab.getCollection(name).countDocuments({});
  print(name + ": " + n);
  sum += n;
}
print("TOTAL: " + sum);
const competitions = lab.competitions.find({}).toArray();
const races = lab.races.find({}).toArray();
const byCompetition = new Map(competitions.map(c => [keyOf(c._id), c]));
const counts = new Map();
for (const race of races) {
  const comp = byCompetition.get(keyOf(race.competitionId));
  const season = seasonOf(race.startTime ?? comp?.startDate, cfg.seasonStartMonth);
  const key = JSON.stringify({
    sport: comp?.sportType ?? "(missing)",
    season: season === null ? "(missing)" : seasonLabel(season, cfg.seasonStartMonth),
    raceStatus: race.status ?? "(missing)",
    interval: race.startIntervalSeconds ?? "(missing)",
  });
  counts.set(key, (counts.get(key) ?? 0) + 1);
}
print("\n===== SPORTS / SEASONS / RACE STATUS / START INTERVAL (seconds) =====");
for (const [k,v] of [...counts].sort((a,b) => a[0].localeCompare(b[0]))) print(k + " -> " + v);
print("\n===== PARTICIPANT STATUS =====");
for (const doc of lab.race_participants.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray()) {
  printjson(doc);
}
print("\n===== SCHEMA EXAMPLES (one document each) =====");
for (const name of ["competitions", "races", "race_participants", "athletes"]) {
  print(name); printjson(lab.getCollection(name).findOne({}));
}
