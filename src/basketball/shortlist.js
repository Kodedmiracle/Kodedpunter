import { hasKickedOff } from "../kickoff.js";
import { sportySide } from "./markets.cjs";

function confFromProb(p) {
  if (p >= 65) return "HIGH";
  if (p >= 58) return "MEDIUM";
  return "LOW";
}

export function formOnlyNoBet(prediction) {
  if (!prediction || !prediction.noBet) return false;
  const reason = String(prediction.noBetReason || "").toLowerCase();
  return reason.includes("form") || reason.includes("recent");
}

export function hideFromShortlist(game) {
  const prediction = game && game.prediction;
  if (!prediction) return true;
  if (prediction.noBet && !formOnlyNoBet(prediction)) return true;
  return false;
}

function base(g, competition, label) {
  return {
    homeTeam: g.homeTeam,
    awayTeam: g.awayTeam,
    matchLabel: label,
    kickoff: g.kickoff,
    competition,
  };
}

function worthListing(market) {
  if (!market || market.noLine) return false;
  return market.confidence === "MEDIUM" || market.confidence === "HIGH";
}

export function buildBestPicks(games, limit = 30, options = {}) {
  const rows = [];
  const want = options.competition || null;

  for (const g of games || []) {
    if (!g || !g.prediction) continue;
    const competition = g.competition || "NBA";
    if (want && competition !== want) continue;
    if (hasKickedOff(g.kickoff)) continue;
    if (hideFromShortlist(g)) continue;

    const ml = g.prediction.moneyline;
    if (!ml || !ml.home || !ml.away) continue;
    const homeFav = ml.home.probability >= ml.away.probability;
    const probability = homeFav ? ml.home.probability : ml.away.probability;
    const raw = homeFav ? ml.home.confidence : ml.away.confidence;
    const confidence =
      raw === "NO BET" || raw === "NO_BET" ? confFromProb(probability) : raw || confFromProb(probability);
    const projected = Number(g.prediction.expectedPoints && g.prediction.expectedPoints.total) || 0;
    const label = g.awayTeam + " @ " + g.homeTeam;
    const sideName = homeFav ? "Home" : "Away";
    const team = homeFav ? g.homeTeam : g.awayTeam;
    const row = base(g, competition, label);

    rows.push({
      ...row,
      matchId: String(g.matchId),
      leanKey: sideName + " Win",
      market: sideName + " Win · " + team,
      probability,
      confidence,
      marketType: "moneyline",
      projected,
    });

    const total = g.prediction.totalPoints;
    if (worthListing(total)) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-tot",
        leanKey: total.side + " full",
        market: total.side + " " + total.line + " · proj " + total.projected,
        probability: total.probability,
        confidence: total.confidence,
        marketType: "total",
        totalSide: total.side,
        projected: total.projected,
        sporty: sportySide(total, total.side),
      });
    }

    const spread = g.prediction.handicap;
    if (worthListing(spread)) {
      const sign = spread.line > 0 ? "+" + spread.line : String(spread.line);
      const cover = spread.side === "Home" ? g.homeTeam : g.awayTeam;
      const shown = spread.side === "Home" ? sign : spread.line > 0 ? String(-spread.line) : "+" + -spread.line;
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-spread",
        leanKey: spread.side + " spread",
        market: cover + " " + shown,
        probability: spread.probability,
        confidence: spread.confidence,
        marketType: "spread",
        sporty: sportySide(spread, spread.side),
      });
    }

    const teams = g.prediction.teamTotals || {};
    for (const which of ["home", "away"]) {
      const market = teams[which];
      if (!worthListing(market)) continue;
      const name = which === "home" ? g.homeTeam : g.awayTeam;
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-" + which + "tot",
        leanKey: which + " total",
        market: name + " " + market.side + " " + market.line,
        probability: market.probability,
        confidence: market.confidence,
        marketType: which + "_total",
        sporty: sportySide(market, market.side),
      });
    }

    const half = g.prediction.firstHalf || {};
    if (worthListing(half.winner)) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-1hw",
        leanKey: "1H " + half.winner.side,
        market: "1st half " + half.winner.side,
        probability: half.winner.probability,
        confidence: half.winner.confidence,
        marketType: "1h_winner",
        sporty: sportySide(half.winner, half.winner.side),
      });
    }
    if (worthListing(half.totalPoints)) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-1ht",
        leanKey: "1H " + half.totalPoints.side,
        market: "1st half " + half.totalPoints.side + " " + half.totalPoints.line,
        probability: half.totalPoints.probability,
        confidence: half.totalPoints.confidence,
        marketType: "1h_total",
        sporty: sportySide(half.totalPoints, half.totalPoints.side),
      });
    }

    const quarter = g.prediction.firstQuarter;
    if (quarter && quarter.available && worthListing(quarter.winner)) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-q1w",
        leanKey: "Q1 " + quarter.winner.side,
        market: "1st quarter " + quarter.winner.side,
        probability: quarter.winner.probability,
        confidence: quarter.winner.confidence,
        marketType: "q1_winner",
        sporty: sportySide(quarter.winner, quarter.winner.side),
      });
    }
    if (quarter && quarter.available && worthListing(quarter.totalPoints)) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-q1t",
        leanKey: "Q1 " + quarter.totalPoints.side,
        market: "1st quarter " + quarter.totalPoints.side + " " + quarter.totalPoints.line,
        probability: quarter.totalPoints.probability,
        confidence: quarter.totalPoints.confidence,
        marketType: "q1_total",
        sporty: sportySide(quarter.totalPoints, quarter.totalPoints.side),
      });
    }

    const margin = g.prediction.margin;
    if (margin && (margin.confidence === "MEDIUM" || margin.confidence === "HIGH")) {
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-margin",
        leanKey: margin.side,
        market: "Margin " + margin.side,
        probability: margin.probability,
        confidence: margin.confidence,
        marketType: "margin",
        sporty: margin.sporty || null,
      });
    }

    const props = (g.prediction.playerProps && g.prediction.playerProps.picks) || [];
    for (const prop of props) {
      if (prop.confidence !== "MEDIUM" && prop.confidence !== "HIGH") continue;
      rows.push({
        ...row,
        matchId: String(g.matchId) + "-p-" + prop.stat + "-" + prop.key,
        leanKey: prop.label,
        market: prop.label,
        probability: prop.probability,
        confidence: prop.confidence,
        marketType: "player",
        sporty: prop.sporty || null,
      });
    }
  }

  return rows.sort((a, b) => b.probability - a.probability).slice(0, limit);
}
