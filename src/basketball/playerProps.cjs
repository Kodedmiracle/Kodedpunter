// Player points, rebounds, and assists.
//
// SportyBet Nigeria lists these as "N+" ladders (market 768 points, 772
// rebounds, 770 assists), verified on live NBA events. A rung is priced
// only when a season per-game average is supplied. The average comes from
// Highlightly player statistics. Without that number the rung is skipped
// rather than given a made-up line.
//
// Game-to-game noise is wide, and the average ignores minutes and opponent,
// so a prop is never marked HIGH.

const { totalOverProbability } = require("./totals.cjs");

const MARKET_IDS = {
  "768": "points",
  "772": "rebounds",
  "770": "assists",
};

const STAT_LABEL = {
  points: "pts",
  rebounds: "reb",
  assists: "ast",
};

function playerKey(name) {
  const text = String(name || "").trim();
  if (!text) return "";
  let firstLast = text;
  if (text.indexOf(",") !== -1) {
    const parts = text.split(",");
    const last = parts[0].trim();
    const first = parts.slice(1).join(" ").trim();
    firstLast = (first + " " + last).trim();
  }
  return firstLast
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function displayName(name) {
  const key = playerKey(name);
  if (!key) return "";
  return key.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function propSd(stat, mean) {
  const m = Number(mean);
  if (stat === "rebounds") return Math.max(2.2, Math.min(5, 1.15 * Math.sqrt(m)));
  if (stat === "assists") return Math.max(1.8, Math.min(4.5, 1.2 * Math.sqrt(m)));
  return Math.max(4.5, Math.min(9, 1.6 * Math.sqrt(m)));
}

function parsePlayerLadders(markets) {
  const grouped = new Map();
  for (const market of markets || []) {
    const stat = MARKET_IDS[String(market.id)];
    if (!stat) continue;
    const spec = market.specifier || "";
    for (const outcome of market.outcomes || []) {
      const name = outcome.playerName || nameFromDesc(outcome.desc || outcome.name);
      const key = playerKey(name);
      const line = lineFromDesc(outcome.desc || outcome.name, outcome.playerScore);
      const odds = parseFloat(outcome.odds);
      if (!key || !Number.isFinite(line) || !(odds > 1)) continue;
      const id = stat + "|" + key;
      if (!grouped.has(id)) {
        grouped.set(id, {
          stat,
          player: displayName(name),
          key,
          marketId: String(market.id),
          thresholds: [],
        });
      }
      grouped.get(id).thresholds.push({
        line,
        odds,
        outcomeId: String(outcome.id),
        specifier: spec,
        active: outcome.isActive == null || Number(outcome.isActive) === 1,
      });
    }
  }
  return Array.from(grouped.values());
}

function nameFromDesc(desc) {
  const text = String(desc || "");
  const cut = text.replace(/\s+\d+\+\s*$/, "").trim();
  return cut;
}

function lineFromDesc(desc, playerScore) {
  const match = /(\d+)\+/.exec(String(desc || ""));
  if (match) return Number(match[1]);
  const score = Number(playerScore);
  return Number.isFinite(score) ? score : null;
}

function priceProp(ladder, average) {
  const mean = average && Number(average[ladder.stat]);
  const games = average && Number(average.games);
  if (!(mean > 0)) return null;
  const active = (ladder.thresholds || []).filter((row) => row.active && row.odds > 1);
  if (!active.length) return null;
  active.sort((a, b) => Math.abs(a.odds - 1.91) - Math.abs(b.odds - 1.91));
  const rung = active[0];
  const sd = propSd(ladder.stat, mean);
  const probability = totalOverProbability(mean, rung.line - 0.5, sd);
  if (probability == null) return null;
  const implied = 100 / rung.odds;
  const edge = probability - implied;
  let confidence = "LOW";
  if (edge >= 6 && probability >= 58 && !(games > 0 && games < 8)) confidence = "MEDIUM";
  return {
    player: ladder.player,
    key: ladder.key,
    stat: ladder.stat,
    label: ladder.player + " " + rung.line + "+ " + STAT_LABEL[ladder.stat],
    line: rung.line,
    side: rung.line + "+",
    projected: Math.round(mean * 10) / 10,
    probability,
    confidence,
    edge: Math.round(edge * 10) / 10,
    odds: rung.odds,
    games: Number.isFinite(games) ? games : null,
    sporty: {
      marketId: ladder.marketId,
      outcomeId: rung.outcomeId,
      specifier: rung.specifier,
    },
  };
}

function buildPlayerProps(ladders, averages) {
  const rows = [];
  const missed = [];
  for (const ladder of ladders || []) {
    const average = averages && (averages.get ? averages.get(ladder.key) : averages[ladder.key]);
    const priced = priceProp(ladder, average);
    if (!priced) {
      missed.push(ladder.player);
      continue;
    }
    rows.push(priced);
  }
  rows.sort((a, b) => b.edge - a.edge || b.probability - a.probability);
  const shown = rows.filter((row) => row.confidence === "MEDIUM").slice(0, 4);
  return {
    available: shown.length > 0,
    picks: shown,
    considered: (ladders || []).length,
    priced: rows.length,
    unmatched: missed.length,
  };
}

function statNumber(stats, patterns, avoid) {
  for (const row of stats || []) {
    const name = String(row.name || "").toLowerCase();
    if (avoid && avoid.some((word) => name.includes(word))) continue;
    if (patterns.every((word) => name.includes(word))) {
      const value = Number(row.value);
      if (Number.isFinite(value)) return value;
    }
  }
  return null;
}

function averageFromSeason(stats) {
  const points = statNumber(stats, ["avg", "points", "per game"], ["48", "40", "36"]);
  const rebounds = statNumber(stats, ["avg", "rebounds", "per game"], [
    "offensive",
    "defensive",
    "48",
    "40",
    "36",
  ]);
  const assists = statNumber(stats, ["avg", "assists", "per game"], ["48", "40", "36", "ratio"]);
  const games =
    statNumber(stats, ["games played"]) ||
    statNumber(stats, ["total games"]) ||
    statNumber(stats, ["games"], ["started", "48", "40"]);
  if (points == null && rebounds == null && assists == null) return null;
  return {
    points,
    rebounds,
    assists,
    games: games == null ? null : games,
  };
}

function pickSeason(perSeason, league) {
  const rows = (perSeason || []).filter((row) => {
    if (!league) return true;
    return String(row.league || "").toUpperCase().indexOf(String(league).toUpperCase()) !== -1;
  });
  const pool = rows.length ? rows : perSeason || [];
  const ranked = pool.slice().sort((a, b) => Number(b.season) - Number(a.season));
  const top = ranked[0] && Number(ranked[0].season);
  const same = ranked.filter((row) => Number(row.season) === top);
  return (
    same.find((row) => String(row.seasonBreakdown || "").toLowerCase() === "season") ||
    same[0] ||
    null
  );
}

function seasonsFromBody(body) {
  const row = Array.isArray(body) ? body[0] : body && body.data && !body.perSeason ? body.data : body;
  const list = Array.isArray(row) ? row[0] : row;
  if (!list) return [];
  return list.perSeason || [];
}

async function loadAverages(names, options) {
  const opts = options || {};
  const get = opts.get;
  const averages = new Map();
  if (!get) return averages;
  const wanted = [];
  const seen = new Set();
  for (const name of names || []) {
    const key = playerKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    wanted.push({ key, query: displayName(name) });
    if (wanted.length >= (opts.limit || 36)) break;
  }
  for (const person of wanted) {
    try {
      const found = await get("/players?name=" + encodeURIComponent(person.query) + "&limit=5");
      const list = Array.isArray(found) ? found : (found && found.data) || [];
      const hit = list.find((row) => playerKey(row.fullName) === person.key);
      if (!hit || hit.id == null) continue;
      if (opts.pause) await opts.pause();
      const statsBody = await get("/players/" + hit.id + "/statistics");
      const season = pickSeason(seasonsFromBody(statsBody), opts.league || "NBA");
      const avg = season && averageFromSeason(season.stats);
      if (avg) averages.set(person.key, avg);
    } catch (err) {
      if (opts.onError) opts.onError(person.key, err);
      if (err && err.status === 429) break;
    }
    if (opts.pause) await opts.pause();
  }
  return averages;
}

module.exports = {
  MARKET_IDS,
  playerKey,
  displayName,
  propSd,
  parsePlayerLadders,
  priceProp,
  buildPlayerProps,
  averageFromSeason,
  pickSeason,
  loadAverages,
  statNumber,
};
