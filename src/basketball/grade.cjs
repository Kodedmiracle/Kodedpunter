// Grade a logged basketball pick from the final score, and from period
// scores when the market is a half or a quarter.
//
// Market strings:
//   home_win, away_win
//   total_over@229.5, total_under@229.5
//   spread_home@-3.5, spread_away@-3.5     (the number is the home spread)
//   home_total_over@112.5, away_total_under@104.5
//   1h_home, 1h_away, 1h_draw
//   1h_total_over@110.5, 1h_total_under@110.5
//   q1_home, q1_away, q1_draw
//   q1_total_over@54.5, q1_total_under@54.5
//   margin_home_11, margin_home_6_10, margin_home_1_5,
//   margin_away_1_5, margin_away_6_10, margin_away_11
//   player_points@22@paul george

const { playerKey } = require("./playerProps.cjs");

function nums(value) {
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) {
      const n = Number(item);
      if (!Number.isFinite(n)) return null;
      out.push(n);
    }
    return out;
  }
  const n = Number(value);
  return Number.isFinite(n) ? [n] : null;
}

function sum(arr) {
  return arr.reduce((s, n) => s + n, 0);
}

function finalPair(score) {
  const home = nums(score && (score.home != null ? score.home : score.homeTeam));
  const away = nums(score && (score.away != null ? score.away : score.awayTeam));
  if (!home || !away) return null;
  return { home, away, h: sum(home), a: sum(away) };
}

function firstHalf(pair, competition) {
  if (!pair) return null;
  const comp = String(competition || "NBA").toUpperCase();
  if (comp === "NCAAB" || comp === "NCAA") {
    if (pair.home.length < 2 || pair.away.length < 2) return null;
    return { h: pair.home[0], a: pair.away[0] };
  }
  if (pair.home.length >= 4 && pair.away.length >= 4) {
    return { h: pair.home[0] + pair.home[1], a: pair.away[0] + pair.away[1] };
  }
  if (pair.home.length === 2 && pair.away.length === 2) {
    return { h: pair.home[0], a: pair.away[0] };
  }
  return null;
}

function firstQuarter(pair, competition) {
  const comp = String(competition || "NBA").toUpperCase();
  if (comp === "NCAAB" || comp === "NCAA") return null;
  if (!pair || pair.home.length < 4 || pair.away.length < 4) return null;
  return { h: pair.home[0], a: pair.away[0] };
}

function ou(actual, line, over) {
  if (!Number.isFinite(actual) || !Number.isFinite(line)) return { skip: true };
  if (actual === line) return { push: true, actual: String(actual) };
  const won = over ? actual > line : actual < line;
  return { correct: won, actual: String(actual) };
}

function covers(home, away, homeSpread, wantHome) {
  const adjusted = home + homeSpread;
  if (adjusted === away) return { push: true, actual: home + "-" + away };
  const homeCovers = adjusted > away;
  return { correct: wantHome ? homeCovers : !homeCovers, actual: home + "-" + away };
}

function marginKey(diff) {
  const n = Number(diff);
  if (n >= 11) return "home_11";
  if (n >= 6) return "home_6_10";
  if (n >= 1) return "home_1_5";
  if (n <= -11) return "away_11";
  if (n <= -6) return "away_6_10";
  if (n <= -1) return "away_1_5";
  return null;
}

function winnerResult(pair, side) {
  if (!pair) return { skip: true };
  if (pair.h === pair.a) {
    return side === "draw"
      ? { correct: true, actual: pair.h + "-" + pair.a }
      : { push: true, actual: pair.h + "-" + pair.a };
  }
  const home = pair.h > pair.a;
  if (side === "draw") return { correct: false, actual: pair.h + "-" + pair.a };
  if (side === "home") return { correct: home, actual: pair.h + "-" + pair.a };
  return { correct: !home, actual: pair.h + "-" + pair.a };
}

function gradePick(market, score, competition, extra) {
  const text = String(market || "");
  const bits = text.split("@");
  const head = bits[0];
  const line = bits.length > 1 ? Number(bits[1]) : null;
  const pair = finalPair(score);
  if (!pair && !head.startsWith("player_")) return { skip: true };

  if (head === "home_win" || head === "away_win") {
    if (pair.h === pair.a) return { push: true, actual: pair.h + "-" + pair.a };
    const homeWon = pair.h > pair.a;
    return {
      correct: head === "home_win" ? homeWon : !homeWon,
      actual: pair.h + "-" + pair.a,
    };
  }

  if (head === "total_over" || head === "total_under") {
    const graded = ou(pair.h + pair.a, line, head === "total_over");
    graded.actual = pair.h + "-" + pair.a;
    return graded;
  }
  if (head === "spread_home" || head === "spread_away") {
    return covers(pair.h, pair.a, line, head === "spread_home");
  }
  if (head === "home_total_over" || head === "home_total_under") {
    return ou(pair.h, line, head.endsWith("over"));
  }
  if (head === "away_total_over" || head === "away_total_under") {
    return ou(pair.a, line, head.endsWith("over"));
  }
  if (head === "1h_home" || head === "1h_away" || head === "1h_draw") {
    const half = firstHalf(pair, competition);
    const graded = winnerResult(half, head.slice(3));
    if (graded.actual && half) graded.actual = "1h " + graded.actual;
    return graded;
  }
  if (head === "1h_total_over" || head === "1h_total_under") {
    const half = firstHalf(pair, competition);
    if (!half) return { skip: true };
    const graded = ou(half.h + half.a, line, head.endsWith("over"));
    graded.actual = "1h " + half.h + "-" + half.a;
    return graded;
  }
  if (head === "q1_home" || head === "q1_away" || head === "q1_draw") {
    const quarter = firstQuarter(pair, competition);
    const graded = winnerResult(quarter, head.slice(3));
    if (graded.actual && quarter) graded.actual = "q1 " + graded.actual;
    return graded;
  }
  if (head === "q1_total_over" || head === "q1_total_under") {
    const quarter = firstQuarter(pair, competition);
    if (!quarter) return { skip: true };
    const graded = ou(quarter.h + quarter.a, line, head.endsWith("over"));
    graded.actual = "q1 " + quarter.h + "-" + quarter.a;
    return graded;
  }
  if (head.startsWith("margin_")) {
    const band = head.slice("margin_".length);
    if (pair.h === pair.a) return { push: true, actual: pair.h + "-" + pair.a };
    const got = marginKey(pair.h - pair.a);
    return { correct: got === band, actual: pair.h + "-" + pair.a };
  }
  if (head.startsWith("player_")) {
    const stat = head.slice("player_".length);
    const who = bits.slice(2).join("@");
    const bag = playerBag(extra, who);
    if (!bag) return { skip: true };
    if (bag.minutes === 0) return { push: true, actual: "dnp " + who };
    const value = Number(bag[stat]);
    if (!Number.isFinite(value) || !Number.isFinite(line)) return { skip: true };
    return { correct: value >= line, actual: who + " " + value };
  }
  return { skip: true };
}

function playerBag(extra, who) {
  const players = extra && extra.players;
  if (!players) return null;
  const key = playerKey(who);
  if (players[key]) return players[key];
  if (typeof players.get === "function" && players.get(key)) return players.get(key);
  return null;
}

function boxStat(statistics, name) {
  const want = String(name).toLowerCase();
  for (const row of statistics || []) {
    if (String(row.name || "").toLowerCase() === want) {
      const n = Number(row.value);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function statsFromBoxScore(body) {
  const teams = Array.isArray(body) ? body : body && (body.data || body.teams);
  const map = {};
  const list = Array.isArray(teams) ? teams : [];
  for (const team of list) {
    const rows = (team && (team.boxScores || (team.team && team.team.boxScores))) || [];
    for (const row of rows) {
      const name = row.player && (row.player.name || row.player.fullName);
      const key = playerKey(name);
      if (!key) continue;
      const stats = row.statistics || [];
      map[key] = {
        points: boxStat(stats, "Total Points Scored"),
        rebounds: boxStat(stats, "Total Rebounds"),
        assists: boxStat(stats, "Total Assists"),
        minutes: boxStat(stats, "Total Minutes Played"),
      };
    }
  }
  return map;
}

function loggablePicks(game) {
  const prediction = game && game.prediction;
  if (!prediction) return [];
  const rows = [];
  function add(market, probability, confidence) {
    if (confidence !== "HIGH" && confidence !== "MEDIUM") return;
    if (probability == null || !Number.isFinite(Number(probability))) return;
    rows.push({
      market,
      probability: Number(probability),
      confidence,
    });
  }

  const ml = prediction.moneyline;
  if (ml && ml.home && ml.away) {
    const homeFav = ml.home.probability >= ml.away.probability;
    const side = homeFav ? ml.home : ml.away;
    add(homeFav ? "home_win" : "away_win", side.probability, side.confidence);
  }

  const total = prediction.totalPoints;
  if (total && !total.noLine && total.side && total.line != null) {
    const key = total.side === "Over" ? "total_over" : "total_under";
    add(key + "@" + total.line, total.probability, total.confidence);
  }

  const spread = prediction.handicap;
  if (spread && !spread.noLine && spread.side && spread.line != null) {
    const key = spread.side === "Home" ? "spread_home" : "spread_away";
    add(key + "@" + spread.line, spread.probability, spread.confidence);
  }

  const teams = prediction.teamTotals || {};
  for (const which of ["home", "away"]) {
    const market = teams[which];
    if (!market || market.noLine || !market.side || market.line == null) continue;
    const dir = market.side === "Over" ? "over" : "under";
    add(which + "_total_" + dir + "@" + market.line, market.probability, market.confidence);
  }

  const half = prediction.firstHalf || {};
  if (half.winner && half.winner.side) {
    const side = String(half.winner.side).toLowerCase();
    add("1h_" + side, half.winner.probability, half.winner.confidence);
  }
  if (half.totalPoints && !half.totalPoints.noLine && half.totalPoints.side) {
    const dir = half.totalPoints.side === "Over" ? "over" : "under";
    add(
      "1h_total_" + dir + "@" + half.totalPoints.line,
      half.totalPoints.probability,
      half.totalPoints.confidence
    );
  }

  const quarter = prediction.firstQuarter;
  if (quarter && quarter.available && quarter.winner && quarter.winner.side) {
    add(
      "q1_" + String(quarter.winner.side).toLowerCase(),
      quarter.winner.probability,
      quarter.winner.confidence
    );
  }
  if (quarter && quarter.available && quarter.totalPoints && !quarter.totalPoints.noLine) {
    const dir = quarter.totalPoints.side === "Over" ? "over" : "under";
    add(
      "q1_total_" + dir + "@" + quarter.totalPoints.line,
      quarter.totalPoints.probability,
      quarter.totalPoints.confidence
    );
  }

  const margin = prediction.margin;
  if (margin && margin.key) {
    add("margin_" + margin.key, margin.probability, margin.confidence);
  }

  const props = (prediction.playerProps && prediction.playerProps.picks) || [];
  for (const prop of props) {
    add(
      "player_" + prop.stat + "@" + prop.line + "@" + prop.key,
      prop.probability,
      prop.confidence
    );
  }
  return rows;
}

module.exports = {
  gradePick,
  statsFromBoxScore,
  loggablePicks,
  firstHalf,
  firstQuarter,
  marginKey,
};
