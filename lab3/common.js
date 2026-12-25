"use strict";

const QUERIES = [
  { id: "Q1", group: "athleteId", maxRank: 8, minCount: 3, minSeasons: 3 },
  { id: "Q2", group: "athleteId", maxRank: 3, minCount: 2, minSeasons: 2 },
  { id: "Q3", group: "country", maxRank: 8, minCount: 5, minSeasons: 3 },
];

function keyOf(id) {
  return id === null || id === undefined ? "" :
    typeof id.toHexString === "function" ? id.toHexString() : String(id);
}

function normalized(value) {
  return String(value ?? "").trim().toLowerCase();
}

function validDate(value) {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

function seasonOf(value, startMonth) {
  const d = validDate(value);
  if (!d) return null;
  return d.getUTCFullYear() - (d.getUTCMonth() + 1 < startMonth ? 1 : 0);
}

function seasonLabel(season, startMonth) {
  return startMonth === 1 ? String(season) : season + "/" + (season + 1);
}

function selectRuns(grouped, query, athletes, startMonth) {
  const byEntity = new Map();
  for (const row of grouped) {
    const entity = String(row._id.entity);
    const season = Number(row._id.season);
    const count = Number(row.value);
    if (!Number.isInteger(season) || count < query.minCount) continue;
    if (!byEntity.has(entity)) byEntity.set(entity, []);
    byEntity.get(entity).push({ season, count });
  }

  const output = [];
  function flush(entity, run) {
    if (run.length < query.minSeasons) return;
    const athlete = query.group === "athleteId" ? athletes.get(entity) : null;
    if (query.group === "athleteId" && !athlete) {
      throw new Error("Missing athlete metadata: " + entity);
    }
    for (const record of run) {
      const row = {
        ...(athlete ? {
          athleteId: entity, lastName: athlete.lastName,
          firstName: athlete.firstName, country: athlete.country,
        } : { country: entity }),
        seasonStart: record.season,
        season: seasonLabel(record.season, startMonth),
        count: record.count,
      };
      output.push(row);
    }
  }

  for (const entity of Array.from(byEntity.keys()).sort()) {
    const seasons = byEntity.get(entity).sort((a, b) => a.season - b.season);
    let run = [];
    for (const entry of seasons) {
      if (run.length && entry.season !== run[run.length - 1].season + 1) {
        flush(entity, run);
        run = [];
      }
      run.push(entry);
    }
    flush(entity, run);
  }
  return output;
}

function percentile(values, p) {
  if (!values.length) throw new Error("No measurements");
  const a = [...values].sort((x, y) => x - y);
  const pos = (a.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

function stats(values) {
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    median: percentile(values, .5),
    p99: percentile(values, .99),
  };
}

function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}

function csv(rows) {
  return rows.map(row => row.map(csvCell).join(",")).join("\n") + "\n";
}

module.exports = { QUERIES, keyOf, normalized, validDate, seasonOf, seasonLabel,
  selectRuns, percentile, stats, csv };
