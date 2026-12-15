// src/basketball/generateNbaPredictions.cjs
// Phase A: standings + last-five form blend + NO_BET band
const fs = require("fs");
const { formFromLastFive } = require("./formFromLastFive.cjs");
const { toIsoUtc } = require("./startTime.cjs");
const { buildGameMarkets, matchBook } = require("./markets.cjs");
const { loadSportyBooks } = require("./fetchSporty.cjs");
const { buildPlayerProps, loadAverages, playerKey } = require("./playerProps.cjs");
const { highlightlyGet, configureHighlightly, isQuotaError } = require("./highlightly.cjs");

const KEY = process.env.HIGHLIGHTLY_API_KEY;

const MATCH_DAYS = 4;
const FORM_CAP = 10;
const PROP_CAP = 4;
const HOME_ADV = 3.0;
const SHRINK_GAMES = 15;
const SEASON_W = 0.4;
const FORM_W = 0.6;
// NO_BET if favourite side is inside this band (too close)
const NO_BET_LOW = 52;
const NO_BET_HIGH = 58;

function get(path) {
  return highlightlyGet(path);
}

function statMap(statistics) {
  const m = {};
  for (const s of statistics || []) {
    m[s.displayName] = s.value;
  }
  return m;
}

function num(v, fallback) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function buildTeamTable(standingsBody) {
  const byId = new Map();
  const rank = (b) =>
    (b.year || 0) * 10 +
    (/pre/i.test(b.seasonType || "")
      ? 0
      : /post/i.test(b.seasonType || "")
        ? 1
        : 2);
  const blocks = [...(standingsBody.data || [])].sort(
    (a, b) => rank(a) - rank(b)
  );
  for (const block of blocks) {
    for (const row of block.data || []) {
      const t = row.team;
      if (!t || t.id == null) continue;
      const s = statMap(row.statistics);
      const gp = num(s["Wins"], 0) + num(s["Losses"], 0);
      if (gp === 0 && byId.has(t.id)) continue;
      byId.set(t.id, {
        id: t.id,
        name: t.displayName || t.name,
        abbreviation: t.abbreviation,
        logo: t.logo || null,
        ppg: num(s["Points Per Game"], 112),
        oppPpg: num(s["Opponent Points Per Game"], 112),
        wins: num(s["Wins"], 0),
        losses: num(s["Losses"], 0),
        winPct: num(s["Win Percentage"], 0.5),
        form: null,
      });
    }
  }
  return byId;
}

function leagueAvgPpg(teams) {
  let sum = 0;
  let n = 0;
  for (const t of teams.values()) {
    if (t.wins + t.losses > 0) {
      sum += t.ppg;
      n++;
    }
  }
  return n ? sum / n : 112;
}

function homeWinProb(expectedMargin) {
  const p = 1 / (1 + Math.exp(-expectedMargin / 7));
  const capped = Math.min(0.85, Math.max(0.15, p));
  return Math.round(capped * 1000) / 10;
}

function confLabel(prob, noBet) {
  if (noBet) return "NO_BET";
  if (prob >= 65) return "HIGH";
  if (prob >= 55) return "MEDIUM";
  return "LOW";
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const r1 = (x) => Math.round(x * 10) / 10;
const MIN_GAMES = 6;
const SEASON_WEIGHT = 0.6;
const MIN_MARGIN = 3.5;

async function loadForm(scheduled) {
  const soon = Date.now() + 36 * 60 * 60 * 1000;
  const ids = [];
  for (const m of scheduled) {
    if (new Date(m.date).getTime() > soon) continue;
    for (const t of [m.homeTeam, m.awayTeam]) {
      if (t && t.id != null && !ids.includes(t.id)) ids.push(t.id);
    }
  }
  const wanted = ids.slice(0, FORM_CAP);
  console.log("Loading recent form for", wanted.length, "of", ids.length, "teams in the next 36 hours…");
  const form = new Map();
  for (const id of wanted) {
    try {
      const body = await get("/last-five-games?teamId=" + id);
      const parsed = formFromLastFive(id, body);
      if (parsed && parsed.games >= 3) form.set(id, parsed);
    } catch (e) {
      console.log("form failed for team", id, e.message);
      if (isQuotaError(e)) break;
    }
    await pause(350);
  }
  console.log("Form loaded for", form.size, "teams");
  return form;
}

function propCandidates(books, leagueOk) {
  const names = [];
  for (const book of books || []) {
    if (!leagueOk(book.league || "")) continue;
    for (const ladder of book.players || []) {
      const priced = (ladder.thresholds || []).some(
        (row) => row.active && row.odds >= 1.6 && row.odds <= 2.4
      );
      if (priced && ladder.player) names.push(ladder.player);
    }
  }
  return names;
}

function periodContext(fh, fa) {
  return {
    halfHome: fh && fh.halfShare,
    halfAway: fa && fa.halfShare,
    halfGamesHome: (fh && fh.halfGames) || 0,
    halfGamesAway: (fa && fa.halfGames) || 0,
    quarterHome: fh && fh.quarterShare,
    quarterAway: fa && fa.quarterShare,
    quarterGamesHome: (fh && fh.quarterGames) || 0,
    quarterGamesAway: (fa && fa.quarterGames) || 0,
  };
}

function predictGame(match, teams, form, options) {
  const home = teams.get(match.homeTeam && match.homeTeam.id);
  const away = teams.get(match.awayTeam && match.awayTeam.id);
  if (!home || !away) return null;

  const lg = leagueAvgPpg(teams);
  const sh = (t, v) => {
    const g = t.wins + t.losses;
    const w = g / (g + SHRINK_GAMES);
    return w * v + (1 - w) * lg;
  };
  // Season points already include a mix of home and road games, so home court
  // is applied as a margin split. Adding it only to the home total was
  // pushing every game total about three points over the market.
  const halfCourt = HOME_ADV / 2;
  const expHomeS = (sh(home, home.ppg) + sh(away, away.oppPpg)) / 2 + halfCourt;
  const expAwayS = (sh(away, away.ppg) + sh(home, home.oppPpg)) / 2 - halfCourt;
  const marginS = expHomeS - expAwayS;

  const fh = form ? form.get(home.id) : null;
  const fa = form ? form.get(away.id) : null;
  let expHome = expHomeS;
  let expAway = expAwayS;
  let marginF = null;
  let hb = false;
  let ab = false;
  const risks = [];
  let noBetReason = null;

  const played = Math.min(home.wins + home.losses, away.wins + away.losses);
  let formMissing = false;
  if (played < MIN_GAMES) {
    noBetReason = "fewer than " + MIN_GAMES + " games played this season";
  } else if (!fh || !fa) {
    // Missing form is not a reason to hide the game. Season ratings still produce a lean.
    formMissing = true;
    risks.push("recent form unavailable, using season stats");
  } else {
    const expHomeF = (fh.ppg + fa.oppPpg) / 2 + halfCourt;
    const expAwayF = (fa.ppg + fh.oppPpg) / 2 - halfCourt;
    marginF = expHomeF - expAwayF;
    expHome = SEASON_WEIGHT * expHomeS + (1 - SEASON_WEIGHT) * expHomeF;
    expAway = SEASON_WEIGHT * expAwayS + (1 - SEASON_WEIGHT) * expAwayF;
    const kick = new Date(match.date).getTime();
    hb = !!fh.last && kick - fh.last < 31 * 3600 * 1000;
    ab = !!fa.last && kick - fa.last < 31 * 3600 * 1000;
    if (hb && !ab) {
      expHome -= 1;
      expAway += 1;
      risks.push(home.name + " is on a back-to-back");
    }
    if (ab && !hb) {
      expAway -= 1;
      expHome += 1;
      risks.push(away.name + " is on a back-to-back");
    }
  }

  const margin = expHome - expAway;
  if (!noBetReason && !formMissing) {
    if (marginF != null && Math.sign(marginS) !== Math.sign(marginF) && Math.sign(marginS) !== 0 && Math.sign(marginF) !== 0) {
      noBetReason = "season stats and recent form disagree";
    } else if (Math.abs(margin) < MIN_MARGIN) {
      noBetReason = "projected gap is under " + MIN_MARGIN + " points";
    }
  }

  const total = expHome + expAway;
  const homePct = homeWinProb(margin);
  const awayPct = Math.round((100 - homePct) * 10) / 10;
  const favB2B = margin >= 0 ? hb : ab;
  const conf = (pct) => {
    if (noBetReason) return "NO BET";
    if (formMissing) return pct >= 58 ? "MEDIUM" : "LOW";
    if (pct >= 70) return favB2B ? "MEDIUM" : "HIGH";
    return pct >= 58 ? "MEDIUM" : "LOW";
  };
  const fmt = (f) => (f ? { ppg: r1(f.ppg), oppPpg: r1(f.oppPpg), wins: f.wins, games: f.games || f.n } : null);
  const opts = options || {};
  const hit = matchBook(
    { homeTeam: home.name, awayTeam: away.name, kickoff: match.date },
    opts.books || []
  );
  const markets = buildGameMarkets({
    expHome,
    expAway,
    competition: "NBA",
    book: hit && hit.book,
    flipped: hit && hit.flipped,
    period: periodContext(fh, fa),
  });
  const ladders = (hit && hit.book && hit.book.players) || [];
  const playerProps = buildPlayerProps(ladders, opts.averages || null);

  return {
    competition: "NBA",
    matchId: match.id,
    homeTeam: home.name,
    awayTeam: away.name,
    homeCrest: home.logo,
    awayCrest: away.logo,
    kickoff: toIsoUtc(match.date),
    prediction: {
      noBet: !!noBetReason,
      noBetReason: noBetReason,
      risks: risks,
      evidence: {
        seasonMargin: r1(marginS),
        formMargin: marginF == null ? null : r1(marginF),
        homeForm: fmt(fh),
        awayForm: fmt(fa),
        notChecked: ["injuries", "lineups", "travel"],
      },
      expectedPoints: {
        home: Math.round(expHome * 10) / 10,
        away: Math.round(expAway * 10) / 10,
        total: Math.round(total * 10) / 10,
      },
      moneyline: {
        home: {
          probability: homePct,
          confidence: conf(homePct),
          odds: markets.moneylineOdds ? markets.moneylineOdds.home : null,
        },
        away: {
          probability: awayPct,
          confidence: conf(awayPct),
          odds: markets.moneylineOdds ? markets.moneylineOdds.away : null,
        },
      },
      totalPoints: markets.totalPoints,
      handicap: markets.handicap,
      teamTotals: markets.teamTotals,
      firstHalf: markets.firstHalf,
      firstQuarter: markets.firstQuarter,
      margin: markets.margin,
      playerProps,
      lineSource: hit ? "sportybet" : null,
    },
    book: hit
      ? {
          source: "sportybet",
          eventId: hit.book.eventId,
          league: hit.book.league,
          flipped: !!hit.flipped,
        }
      : null,
  };
}

async function main() {
  if (!KEY) {
    console.error("Set HIGHLIGHTLY_API_KEY first");
    process.exit(1);
  }
  configureHighlightly({ budget: 28 });
  console.log("Fetching standings EAST + WEST…");
  let east;
  let west;
  try {
    east = await get("/standings?leagueType=NBA&abbreviation=EAST&limit=20");
    west = await get("/standings?leagueType=NBA&abbreviation=WEST&limit=20");
  } catch (err) {
    if (isQuotaError(err)) {
      console.error(err.message);
      console.error("Highlightly quota or rate limit. Keeping the prediction files already in the checkout.");
      process.exit(0);
    }
    throw err;
  }
  const teams = buildTeamTable(east);
  for (const [id, t] of buildTeamTable(west)) teams.set(id, t);
  console.log("Teams loaded:", teams.size);

  console.log("Fetching matches for next", MATCH_DAYS, "days…");
  const matches = [];
  const seen = new Set();
  const start = new Date();
  for (let i = 0; i < MATCH_DAYS; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const day = d.toISOString().slice(0, 10);
    let body;
    try {
      body = await get("/matches?league=NBA&date=" + day + "&limit=30");
    } catch (err) {
      console.log("matches skipped", day, err.message);
      if (isQuotaError(err)) break;
      continue;
    }
    for (const m of body.data || []) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      matches.push(m);
    }
  }
  const scheduled = matches.filter(function (m) {
    const desc = ((m.state && m.state.description) || "").toLowerCase();
    return desc.indexOf("schedule") !== -1;
  });
  console.log("Scheduled games:", scheduled.length);
  const form = await loadForm(scheduled);
  const formOk = form.size;
  const books = await loadSportyBooks();
  const propNames = propCandidates(books, (league) => league === "NBA");
  let averages = new Map();
  if (propNames.length) {
    console.log("Loading season averages for", new Set(propNames.map(playerKey)).size, "players…");
    averages = await loadAverages(propNames, {
      league: "NBA",
      limit: PROP_CAP,
      get,
      pause: () => pause(300),
      onError: (name, err) => console.log("player stats skipped", name, err.message),
    });
    console.log("Player averages loaded:", averages.size);
  }

  const predictions = [];
  let noBetCount = 0;
  let lined = 0;
  for (const m of scheduled) {
    const p = predictGame(m, teams, form, { books, averages });
    if (p) {
      if (p.prediction && p.prediction.noBet) noBetCount++;
      if (p.prediction && p.prediction.totalPoints && !p.prediction.totalPoints.noLine) lined++;
      predictions.push(p);
    }
  }

  fs.mkdirSync("public", { recursive: true });
  fs.writeFileSync(
    "public/nba-predictions.json",
    JSON.stringify(predictions, null, 2)
  );
  fs.writeFileSync(
    "public/nba-meta.json",
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        matchCount: predictions.length,
        formTeams: formOk,
        noBetCount: noBetCount,
        linesMatched: lined,
        lineSource: "sportybet",
        phase: "markets-v2",
      },
      null,
      2
    )
  );

  console.log(
    "Saved",
    predictions.length,
    "NBA predictions · form teams",
    formOk,
    "· NO_BET",
    noBetCount,
    "· SportyBet totals",
    lined
  );
  if (predictions[0]) {
    const s = predictions[0];
    console.log(
      "Sample:",
      s.awayTeam,
      "@",
      s.homeTeam,
      "| home",
      s.prediction.moneyline.home.probability + "%",
      "| total",
      s.prediction.totalPoints && s.prediction.totalPoints.noLine
        ? "no line"
        : (s.prediction.totalPoints && s.prediction.totalPoints.side) +
          " " +
          (s.prediction.totalPoints && s.prediction.totalPoints.line) +
          " " +
          (s.prediction.totalPoints && s.prediction.totalPoints.probability) +
          "%",
      "| spread",
      s.prediction.handicap && s.prediction.handicap.noLine
        ? "no line"
        : (s.prediction.handicap && s.prediction.handicap.side) +
          " " +
          (s.prediction.handicap && s.prediction.handicap.line)
    );
    if (s.form && s.form.home) {
      console.log(
        "  home L5 ppg",
        s.form.home.ppg,
        "opp",
        s.form.home.oppPpg
      );
    }
  }
}

if (require.main === module) main().catch(function (e) {
  console.error(e.message);
  process.exit(1);
});

module.exports = { predictGame };
