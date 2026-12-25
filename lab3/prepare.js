// Builds a common analytical input from the migrated database copy.
// Optional synthetic records are explicitly labelled and are added ONLY to the LAB3 copy.
const fs = require("fs");
const crypto = require("crypto");
const { performance } = require("perf_hooks");
const { keyOf, normalized, seasonOf, seasonLabel, validDate } = require("/lab3/common.js");
const cfg = JSON.parse(fs.readFileSync("/lab3/config.json", "utf8"));
const lab = db.getSiblingDB("sports_competition_lab3");
const startMonth = cfg.seasonStartMonth;
if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) throw new Error("Invalid seasonStartMonth");
if (typeof cfg.addSynthetic !== "boolean") throw new Error("addSynthetic must be a boolean.");
if (cfg.syntheticFirstSeason !== null && (!Number.isInteger(cfg.syntheticFirstSeason) || cfg.syntheticFirstSeason < 1900 || cfg.syntheticFirstSeason > 2090)) throw new Error("Invalid syntheticFirstSeason");
const started = performance.now();

const athletes = lab.athletes.find({}).toArray().sort((a,b) => keyOf(a._id).localeCompare(keyOf(b._id)));
let competitions = lab.competitions.find({}).toArray();
let races = lab.races.find({}).toArray();
if (!athletes.length || !competitions.length || !races.length || !lab.race_participants.countDocuments({})) {
  throw new Error("The restored LAB2 database is missing data; import the real dump before preparing LAB3.");
}
const realSports = [...new Set(competitions.filter(c => !c.lab3Synthetic)
  .map(c => String(c.sportType ?? "").trim()).filter(Boolean))].sort();
if (cfg.sportType === null && realSports.length !== 1) {
  throw new Error("Select the exact sportType in /lab3/config.json. Found: " + JSON.stringify(realSports));
}
const sport = cfg.sportType === null ? realSports[0] : String(cfg.sportType).trim();
if (!realSports.includes(sport)) throw new Error("Unknown sportType: " + sport + ". Options: " + JSON.stringify(realSports));

function stableId(label) {
  return ObjectId(crypto.createHash("sha256").update("htsd-lr3-fixture-v1|" + sport + "|" + startMonth + "|" + label).digest("hex").slice(0, 24));
}
function safeUpsert(collection, document) {
  const existing = collection.findOne({ _id: document._id });
  if (existing && existing.lab3Synthetic !== true) throw new Error("Unexpected ID collision; no original record overwritten.");
  collection.replaceOne({ _id: document._id }, document, { upsert: true });
}

if (cfg.addSynthetic) {
  const previous = lab.races.countDocuments({ lab3Synthetic: true });
  const selectedComp = new Map(competitions.filter(c => c.sportType === sport).map(c => [keyOf(c._id), c]));
  const seasons = races.filter(r => !r.lab3Synthetic && selectedComp.has(keyOf(r.competitionId)))
    .map(r => seasonOf(r.startTime ?? selectedComp.get(keyOf(r.competitionId)).startDate, startMonth))
    .filter(x => x !== null).sort((a,b) => a-b);
  const firstSeason = cfg.syntheticFirstSeason ?? seasons[0] ?? 2022;
  const selectedAthletes = athletes.filter(a => a.country && a.lastName).slice(0, 30);
  if (selectedAthletes.length < 8) throw new Error("At least 8 athletes with valid country and lastName are needed.");
  // A separate synthetic series: five interval-start races each season, four consecutive seasons.
  // Stable high-ranked participants make all three research queries non-empty.
  for (let season = firstSeason; season < firstSeason + 4; season++) {
    const compId = stableId("competition|" + season);
    const base = new Date(Date.UTC(season, startMonth - 1, 5, 10, 0, 0));
    const end = new Date(base.getTime() + 4 * 86400000 + 4 * 3600000);
    safeUpsert(lab.competitions, {
      _id: compId, name: "LAB3 SIMULATED " + seasonLabel(season, startMonth),
      sportType: sport, startDate: base, endDate: end, lab3Synthetic: true,
    });
    for (let i = 0; i < 5; i++) {
      const raceId = stableId("race|" + season + "|" + i);
      const raceTime = new Date(base.getTime() + i * 86400000);
      safeUpsert(lab.races, {
        _id: raceId, competitionId: compId, distanceMeters: 10000,
        startTime: raceTime, startIntervalSeconds: 30, status: "completed", lab3Synthetic: true,
      });
      // Rotate the podium within its three members. Other ranks stay unique.
      for (let a = 0; a < selectedAthletes.length; a++) {
        const athlete = selectedAthletes[a];
        const rank = a < 3 ? (a + i) % 3 + 1 : a + 1;
        const atStart = new Date(raceTime.getTime() + a * 30000);
        const total = 1200000 + rank * 8700 + i * 113;
        safeUpsert(lab.race_participants, {
          _id: stableId("participant|" + season + "|" + i + "|" + keyOf(athlete._id)),
          raceId, athleteId: athlete._id, bibNumber: a + 1, startTime: atStart,
          finishTime: new Date(atStart.getTime() + total),
          totalTimeMs: total, finalRank: rank, status: "finished", lab3Synthetic: true,
        });
      }
    }
  }
  print("Synthetic series (educational simulation, not real results): " + seasonLabel(firstSeason, startMonth) +
    " through " + seasonLabel(firstSeason + 3, startMonth) + "; previous synthetic races: " + previous);
  competitions = lab.competitions.find({}).toArray();
  races = lab.races.find({}).toArray();
}

const compById = new Map(competitions.map(c => [keyOf(c._id), c]));
const athleteById = new Map(athletes.map(a => [keyOf(a._id), a]));
const eligible = new Map();
const raceExclusions = { wrongSportOrMissingCompetition: 0, notCompleted: 0, noPositiveInterval: 0, noDate: 0, syntheticDisabled: 0 };
for (const race of races) {
  const comp = compById.get(keyOf(race.competitionId));
  if (!comp || comp.sportType !== sport) { raceExclusions.wrongSportOrMissingCompetition++; continue; }
  if (!cfg.addSynthetic && race.lab3Synthetic) { raceExclusions.syntheticDisabled++; continue; }
  if (normalized(race.status) !== "completed") { raceExclusions.notCompleted++; continue; }
  if (!(Number(race.startIntervalSeconds) > 0)) { raceExclusions.noPositiveInterval++; continue; }
  const season = seasonOf(race.startTime ?? comp.startDate, startMonth);
  if (season === null) { raceExclusions.noDate++; continue; }
  eligible.set(keyOf(race._id), { race, season });
}
const rows = new Map();
const excluded = { otherRace: 0, invalidRank: 0, notFinished: 0, missingAthlete: 0, syntheticDisabled: 0, duplicate: 0 };
let legacyStatus = 0;
for (const p of lab.race_participants.find({}).toArray()) {
  if (!cfg.addSynthetic && p.lab3Synthetic) { excluded.syntheticDisabled++; continue; }
  const info = eligible.get(keyOf(p.raceId));
  if (!info) { excluded.otherRace++; continue; }
  const rank = Number(p.finalRank);
  if (!Number.isInteger(rank) || rank < 1) { excluded.invalidRank++; continue; }
  const status = normalized(p.status);
  if (status && status !== "finished") { excluded.notFinished++; continue; }
  if (!status) legacyStatus++;
  const athlete = athleteById.get(keyOf(p.athleteId));
  if (!athlete?.country || !athlete?.lastName) { excluded.missingAthlete++; continue; }
  const key = keyOf(p.raceId) + "|" + keyOf(p.athleteId);
  const doc = {
    _id: p._id, raceId: keyOf(p.raceId), athleteId: keyOf(p.athleteId),
    firstName: String(athlete.firstName ?? ""), lastName: String(athlete.lastName),
    country: String(athlete.country).trim(), season: info.season, finalRank: rank,
    lab3Synthetic: p.lab3Synthetic === true || info.race.lab3Synthetic === true,
  };
  if (rows.has(key)) {
    excluded.duplicate++;
    const old = rows.get(key);
    // Duplicate athlete/race records are not additional results. Conflicting ranks require inspection.
    if (old.finalRank !== doc.finalRank) throw new Error("Conflicting ranks for duplicate athlete/race: " + key);
    continue;
  }
  rows.set(key, doc);
}
const records = [...rows.values()];
const seasonStats = new Map();
for (const doc of records) {
  if (!seasonStats.has(doc.season)) seasonStats.set(doc.season, { records: 0, races: new Set(), synthetic: 0 });
  const s = seasonStats.get(doc.season);
  s.records++; s.races.add(doc.raceId); if (doc.lab3Synthetic) s.synthetic++;
}
print("===== INPUT DATA AUDIT =====");
print("Sport: " + sport + "; season starts in month " + startMonth);
print("Eligible races: " + eligible.size);
print("Race exclusions: " + JSON.stringify(raceExclusions));
print("Participant exclusions: " + JSON.stringify(excluded));
print("Legacy results with missing participant status (positive rank, completed race): " + legacyStatus);
for (const [season, s] of [...seasonStats].sort((a,b) => a[0] - b[0])) {
  print(seasonLabel(season, startMonth) + ": races=" + s.races.size + ", results=" + s.records + ", synthetic=" + s.synthetic);
}
if (!records.length || seasonStats.size < 4) {
  throw new Error("Fewer than 4 seasons with eligible results. Verify sport/status/dates/interval or explicitly set addSynthetic=true and choose syntheticFirstSeason.");
}
// Only the derived experiment collection is replaced, never an original collection.
const collection = lab.getCollection("lab3_race_results");
if (lab.getCollectionNames().includes("lab3_race_results")) collection.drop();
lab.createCollection("lab3_race_results");
for (let i=0; i<records.length; i+=500) collection.insertMany(records.slice(i,i+500));
const synthetic = records.filter(r=>r.lab3Synthetic).length;
const preparationMs = performance.now() - started;
const report = {
  sourceDb: lab.getName(), sport, seasonStartMonth: startMonth, originalRows: records.length - synthetic,
  syntheticRows: synthetic, records: records.length, eligibleRaces: eligible.size,
  seasonStats: [...seasonStats].sort((a,b)=>a[0]-b[0]).map(([s,v])=>({ season: seasonLabel(s,startMonth), races:v.races.size, rows:v.records, synthetic:v.synthetic })),
  raceExclusions, excluded, legacyStatus, preparationMs,
  indexes: collection.getIndexes().map(i => i.name),
};
fs.mkdirSync("/lab3/results", { recursive: true });
fs.writeFileSync("/lab3/results/preparation.json", JSON.stringify(report,null,2));
print("===== ANALYTICAL COLLECTION =====");
printjson(report);
