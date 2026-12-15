// Basketball markets priced against a real book line.
//
// Full-game totals and spreads use a normal curve around the model's
// projected points. NBA total error is about 13 points (a 12–14 band).
// College totals are a little tighter because the games score fewer points.
// Half and quarter curves scale with the share of the game.
//
// When last-five games include a period-by-period score, those shares are
// used. Otherwise the fallback is a documented league split of the full-game
// projection (see PERIOD_SPLIT). Period markets stay at MEDIUM or lower
// unless both teams have a real split, because a fixed fraction is not a
// measured pace.

const { teamMatch } = require("./teamNames.cjs");
const { normalCdf, totalOverProbability } = require("./totals.cjs");

const PERIOD_SPLIT = {
  // Share of a team's full-game points. NBA first quarters are a bit light
  // and the second half (plus the occasional overtime already inside the
  // full-game average) carries slightly more than half. College games are
  // two 20-minute halves, with the second half usually a bit higher.
  NBA: { half: 0.492, quarter: 0.246 },
  NCAAB: { half: 0.485, quarter: null },
};

const SD = {
  NBA: {
    total: 13,
    margin: 12,
    team: 9,
    halfTotal: 9,
    halfMargin: 8.5,
    quarterTotal: 6.5,
    quarterMargin: 6,
  },
  NCAAB: {
    total: 11.5,
    margin: 10.5,
    team: 8,
    halfTotal: 8,
    halfMargin: 7.5,
  },
};

const MATCH_WINDOW_MS = 6 * 60 * 60 * 1000;

const MARGIN_BANDS = [
  { key: "home_11", label: "Home by 11+", side: "home", lo: 10.5, hi: Infinity },
  { key: "home_6_10", label: "Home by 6-10", side: "home", lo: 5.5, hi: 10.5 },
  { key: "home_1_5", label: "Home by 1-5", side: "home", lo: 0.5, hi: 5.5 },
  { key: "away_1_5", label: "Away by 1-5", side: "away", lo: -5.5, hi: -0.5 },
  { key: "away_6_10", label: "Away by 6-10", side: "away", lo: -10.5, hi: -5.5 },
  { key: "away_11", label: "Away by 11+", side: "away", lo: -Infinity, hi: -10.5 },
];

function r1(x) {
  return Math.round(Number(x) * 10) / 10;
}

function sdFor(competition) {
  return SD[competition] || SD.NBA;
}

function splitFor(competition) {
  return PERIOD_SPLIT[competition] || PERIOD_SPLIT.NBA;
}

function fairPair(oddsA, oddsB) {
  const a = Number(oddsA);
  const b = Number(oddsB);
  if (!(a > 1) || !(b > 1)) return null;
  const ia = 1 / a;
  const ib = 1 / b;
  const s = ia + ib;
  if (!(s > 0)) return null;
  return { a: ia / s, b: ib / s };
}

// Keep this fraction of the gap between the model and the book. The rest is
// pulled to the line, so a few points of pace or home-court bias is not a
// HIGH total.
const MARKET_KEEP = 0.4;

function twoWayConfidence(modelPct, edgePp, conservative) {
  let conf = "LOW";
  if (edgePp != null && Number.isFinite(edgePp)) {
    if (edgePp >= 10 && modelPct >= 66) conf = "HIGH";
    else if (edgePp >= 5 && modelPct >= 58) conf = "MEDIUM";
  } else if (modelPct >= 70) conf = "HIGH";
  else if (modelPct >= 60) conf = "MEDIUM";
  if (conservative && conf === "HIGH") conf = "MEDIUM";
  return conf;
}

function anchorScores(expHome, expAway, book) {
  let home = Number(expHome);
  let away = Number(expAway);
  if (!book || !(home + away > 0)) return { expHome: home, expAway: away };
  // One pull, on the game total. Team totals, the spread, and the half and
  // quarter markets are scaled with it, so they are not shrunk a second time.
  const totalLine = balancedLine(book.total, (row) => [row.over, row.under]);
  if (totalLine == null) return { expHome: home, expAway: away };
  const model = home + away;
  const anchored = totalLine + MARKET_KEEP * (model - totalLine);
  const scale = anchored / model;
  return { expHome: home * scale, expAway: away * scale };
}

function balancedLine(rows, readOdds) {
  const row = pickBalanced(rows, readOdds);
  return row && Number.isFinite(Number(row.line)) ? Number(row.line) : null;
}

function emptyTwoWay(projected, extra) {
  return Object.assign(
    {
      line: null,
      noLine: true,
      projected: r1(projected),
      over: null,
      under: null,
      side: null,
      probability: null,
      confidence: "NO_LINE",
      odds: null,
      sporty: null,
    },
    extra || {}
  );
}

function pickBalanced(rows, readOdds) {
  let best = null;
  let bestScore = Infinity;
  for (const row of rows || []) {
    const pair = readOdds(row);
    if (!pair) continue;
    const a = Number(pair[0]);
    const b = Number(pair[1]);
    if (!(a > 1) || !(b > 1)) continue;
    const gap = Math.abs(a - b);
    const mid = Math.abs((a + b) / 2 - 1.91);
    const score = gap + mid * 0.001;
    if (score < bestScore) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}

function overUnderMarket(projected, rows, sigma, opts) {
  const options = opts || {};
  const main = pickBalanced(rows, (row) => [row.over, row.under]);
  if (!main || !Number.isFinite(Number(main.line))) {
    return emptyTwoWay(projected, { marketId: options.marketId || null });
  }
  const over = totalOverProbability(projected, main.line, sigma);
  if (over == null) return emptyTwoWay(projected);
  const under = r1(100 - over);
  const fair = fairPair(main.over, main.under);
  const side = over >= under ? "Over" : "Under";
  const probability = side === "Over" ? over : under;
  const edge = fair
    ? probability - 100 * (side === "Over" ? fair.a : fair.b)
    : null;
  const confidence = twoWayConfidence(probability, edge, !!options.conservative);
  const overEdge = fair ? over - 100 * fair.a : null;
  const underEdge = fair ? under - 100 * fair.b : null;
  return {
    line: main.line,
    noLine: false,
    projected: r1(projected),
    over: {
      probability: over,
      confidence: twoWayConfidence(over, overEdge, !!options.conservative),
      odds: main.over || null,
    },
    under: {
      probability: under,
      confidence: twoWayConfidence(under, underEdge, !!options.conservative),
      odds: main.under || null,
    },
    side,
    probability,
    confidence,
    odds: { over: main.over || null, under: main.under || null },
    sporty: {
      marketId: String(main.marketId || options.marketId),
      specifier: main.specifier,
      overOutcomeId: "12",
      underOutcomeId: "13",
    },
  };
}

function coverProbability(meanMargin, homeLine, sigma) {
  // Home covers when margin + homeLine > 0, i.e. margin > -homeLine.
  return totalOverProbability(meanMargin, -homeLine, sigma);
}

function spreadMarket(meanMargin, rows, sigma) {
  const main = pickBalanced(rows, (row) => [row.home, row.away]);
  if (!main || !Number.isFinite(Number(main.line))) {
    return {
      line: null,
      noLine: true,
      projected: r1(meanMargin),
      home: null,
      away: null,
      side: null,
      probability: null,
      confidence: "NO_LINE",
      odds: null,
      sporty: null,
    };
  }
  const homeP = coverProbability(meanMargin, main.line, sigma);
  const awayP = r1(100 - homeP);
  const fair = fairPair(main.home, main.away);
  const side = homeP >= awayP ? "Home" : "Away";
  const probability = side === "Home" ? homeP : awayP;
  const edge = fair
    ? probability - 100 * (side === "Home" ? fair.a : fair.b)
    : null;
  return {
    line: main.line,
    noLine: false,
    projected: r1(meanMargin),
    home: {
      probability: homeP,
      confidence: twoWayConfidence(
        homeP,
        fair ? homeP - 100 * fair.a : null,
        false
      ),
      odds: main.home || null,
    },
    away: {
      probability: awayP,
      confidence: twoWayConfidence(
        awayP,
        fair ? awayP - 100 * fair.b : null,
        false
      ),
      odds: main.away || null,
    },
    side,
    probability,
    confidence: twoWayConfidence(probability, edge, false),
    odds: { home: main.home || null, away: main.away || null },
    sporty: {
      marketId: "223",
      specifier: main.specifier,
      homeOutcomeId: main.homeOutcomeId || "1714",
      awayOutcomeId: main.awayOutcomeId || "1715",
    },
  };
}

function clip01(p) {
  return Math.min(0.9, Math.max(0.02, p));
}

function threeWay(meanMargin, sigma) {
  const home = clip01(1 - normalCdf((0.5 - meanMargin) / sigma));
  const away = clip01(normalCdf((-0.5 - meanMargin) / sigma));
  let draw = 1 - home - away;
  if (draw < 0.01) draw = 0.01;
  const s = home + away + draw;
  const h = r1((100 * home) / s);
  const a = r1((100 * away) / s);
  let d = r1(100 - h - a);
  if (d < 0) d = 0;
  return { home: h, away: a, draw: d };
}

function winnerMarket(expHome, expAway, sigma, prices, opts) {
  const options = opts || {};
  const probs = threeWay(expHome - expAway, sigma);
  const offered = prices && (prices.home || prices.away || prices.draw);
  const fair = prices ? fairTrio(prices) : null;
  function sideConf(pct, key) {
    const edge = fair ? pct - 100 * fair[key] : null;
    return twoWayConfidence(pct, edge, !!options.conservative || !offered);
  }
  const order = [
    { side: "Home", key: "home", probability: probs.home },
    { side: "Away", key: "away", probability: probs.away },
    { side: "Draw", key: "draw", probability: probs.draw },
  ].sort((a, b) => b.probability - a.probability);
  const pick = order[0];
  const ids = {
    Home: (prices && prices.homeOutcomeId) || "1",
    Draw: (prices && prices.drawOutcomeId) || "2",
    Away: (prices && prices.awayOutcomeId) || "3",
  };
  return {
    noLine: false,
    offered: !!offered,
    home: {
      probability: probs.home,
      confidence: sideConf(probs.home, "home"),
      odds: (prices && prices.home) || null,
    },
    away: {
      probability: probs.away,
      confidence: sideConf(probs.away, "away"),
      odds: (prices && prices.away) || null,
    },
    draw: {
      probability: probs.draw,
      confidence: sideConf(probs.draw, "draw"),
      odds: (prices && prices.draw) || null,
    },
    side: pick.side,
    probability: pick.probability,
    confidence: sideConf(pick.probability, pick.key),
    projected: { home: r1(expHome), away: r1(expAway) },
    sporty: offered
      ? {
          marketId: String(options.marketId || "60"),
          specifier: (prices && prices.specifier) || "",
          outcomeId: ids[pick.side],
          homeOutcomeId: ids.Home,
          drawOutcomeId: ids.Draw,
          awayOutcomeId: ids.Away,
        }
      : null,
  };
}

function fairTrio(prices) {
  const h = Number(prices.home);
  const d = Number(prices.draw);
  const a = Number(prices.away);
  if (!(h > 1) || !(d > 1) || !(a > 1)) return null;
  const ih = 1 / h;
  const id = 1 / d;
  const ia = 1 / a;
  const s = ih + id + ia;
  return { home: ih / s, draw: id / s, away: ia / s };
}

function bandMass(mean, sigma, lo, hi) {
  const upper = hi === Infinity ? 1 : normalCdf((hi - mean) / sigma);
  const lower = lo === -Infinity ? 0 : normalCdf((lo - mean) / sigma);
  return Math.max(0, upper - lower);
}

function marginMarket(meanMargin, sigma, bookMargin) {
  const raw = MARGIN_BANDS.map((band) => ({
    band,
    mass: bandMass(meanMargin, sigma, band.lo, band.hi),
  }));
  const sum = raw.reduce((s, row) => s + row.mass, 0) || 1;
  const outcomes = (bookMargin && bookMargin.outcomes) || {};
  const implied = {};
  let impSum = 0;
  for (const row of raw) {
    const quote = outcomes[row.band.key];
    const odds = quote && Number(quote.odds);
    if (odds > 1) {
      implied[row.band.key] = 1 / odds;
      impSum += 1 / odds;
    }
  }
  const bands = raw.map((row) => {
    const probability = r1((100 * row.mass) / sum);
    const quote = outcomes[row.band.key] || null;
    const fair = impSum > 0 && implied[row.band.key] ? implied[row.band.key] / impSum : null;
    return {
      key: row.band.key,
      label: row.band.label,
      probability,
      odds: quote ? quote.odds : null,
      outcomeId: quote ? quote.outcomeId : null,
      fair,
    };
  });
  const pick = bands.slice().sort((a, b) => b.probability - a.probability)[0];
  const edge = pick.fair != null ? pick.probability - 100 * pick.fair : null;
  let confidence = "LOW";
  if (edge != null) {
    if (edge >= 8 && pick.probability >= 34) confidence = "HIGH";
    else if (edge >= 4 && pick.probability >= 26) confidence = "MEDIUM";
  } else if (pick.probability >= 40) confidence = "HIGH";
  else if (pick.probability >= 28) confidence = "MEDIUM";
  return {
    noLine: false,
    projected: r1(meanMargin),
    bands,
    side: pick.label,
    key: pick.key,
    probability: pick.probability,
    confidence,
    sporty:
      bookMargin && pick.outcomeId
        ? {
            marketId: "290",
            specifier: bookMargin.specifier,
            outcomeId: pick.outcomeId,
          }
        : null,
  };
}

function useShare(share, games, fallback) {
  if (share != null && Number.isFinite(Number(share)) && games >= 3) {
    return { value: Number(share), empirical: true };
  }
  return { value: fallback, empirical: false };
}

function orientBook(book, flipped) {
  if (!book || !flipped) return book;
  const swapWinner = (w) =>
    w
      ? {
          home: w.away,
          away: w.home,
          draw: w.draw,
          specifier: w.specifier || "",
          homeOutcomeId: w.awayOutcomeId || "3",
          awayOutcomeId: w.homeOutcomeId || "1",
          drawOutcomeId: w.drawOutcomeId || "2",
        }
      : null;
  const spread = (book.spread || []).map((row) => ({
    line: -row.line,
    home: row.away,
    away: row.home,
    specifier: row.specifier,
    homeOutcomeId: row.awayOutcomeId || "1715",
    awayOutcomeId: row.homeOutcomeId || "1714",
    marketId: row.marketId,
  }));
  const margin = book.margin
    ? {
        specifier: book.margin.specifier,
        outcomes: flipMarginOutcomes(book.margin.outcomes),
      }
    : null;
  return {
    eventId: book.eventId,
    league: book.league,
    home: book.away,
    away: book.home,
    start: book.start,
    moneyline: book.moneyline
      ? { home: book.moneyline.away, away: book.moneyline.home }
      : null,
    total: book.total,
    spread,
    homeTotal: book.awayTotal,
    awayTotal: book.homeTotal,
    halfWinner: swapWinner(book.halfWinner),
    halfTotal: book.halfTotal,
    quarterWinner: swapWinner(book.quarterWinner),
    quarterTotal: book.quarterTotal,
    margin,
    players: book.players || null,
  };
}

function flipMarginOutcomes(outcomes) {
  const swap = {
    home_11: "away_11",
    home_6_10: "away_6_10",
    home_1_5: "away_1_5",
    away_1_5: "home_1_5",
    away_6_10: "home_6_10",
    away_11: "home_11",
  };
  const next = {};
  for (const key of Object.keys(outcomes || {})) {
    next[swap[key] || key] = outcomes[key];
  }
  return next;
}

function buildGameMarkets(input) {
  let expHome = Number(input.expHome);
  let expAway = Number(input.expAway);
  const competition = input.competition || "NBA";
  const sigma = sdFor(competition);
  const fallback = splitFor(competition);
  const period = input.period || {};
  const book = orientBook(input.book, !!input.flipped);
  const anchored = anchorScores(expHome, expAway, book);
  expHome = anchored.expHome;
  expAway = anchored.expAway;
  const halfHome = useShare(period.halfHome, period.halfGamesHome, fallback.half);
  const halfAway = useShare(period.halfAway, period.halfGamesAway, fallback.half);
  const halfConservative = !(halfHome.empirical && halfAway.empirical);
  const expHomeHalf = expHome * halfHome.value;
  const expAwayHalf = expAway * halfAway.value;

  const quarterShare = fallback.quarter;
  let firstQuarter = {
    available: false,
    reason: "NCAAB games are two halves, so there is no quarter market.",
  };
  if (competition === "NBA" && quarterShare != null) {
    const qHome = useShare(period.quarterHome, period.quarterGamesHome, quarterShare);
    const qAway = useShare(period.quarterAway, period.quarterGamesAway, quarterShare);
    const qConservative = !(qHome.empirical && qAway.empirical);
    const expHQ = expHome * qHome.value;
    const expAQ = expAway * qAway.value;
    firstQuarter = {
      available: true,
      shareSource: qConservative ? "league-split" : "last-five",
      winner: winnerMarket(expHQ, expAQ, sigma.quarterMargin, book && book.quarterWinner, {
        marketId: "235",
        conservative: qConservative,
      }),
      totalPoints: overUnderMarket(
        expHQ + expAQ,
        book && book.quarterTotal,
        sigma.quarterTotal,
        { marketId: "236", conservative: qConservative }
      ),
    };
  }

  return {
    totalPoints: overUnderMarket(expHome + expAway, book && book.total, sigma.total, {
      marketId: "225",
    }),
    handicap: spreadMarket(expHome - expAway, book && book.spread, sigma.margin),
    teamTotals: {
      home: overUnderMarket(expHome, book && book.homeTotal, sigma.team, {
        marketId: "227",
      }),
      away: overUnderMarket(expAway, book && book.awayTotal, sigma.team, {
        marketId: "228",
      }),
    },
    firstHalf: {
      shareSource: halfConservative ? "league-split" : "last-five",
      winner: winnerMarket(
        expHomeHalf,
        expAwayHalf,
        sigma.halfMargin,
        book && book.halfWinner,
        { marketId: "60", conservative: halfConservative }
      ),
      totalPoints: overUnderMarket(
        expHomeHalf + expAwayHalf,
        book && book.halfTotal,
        sigma.halfTotal,
        { marketId: "68", conservative: halfConservative }
      ),
    },
    firstQuarter,
    margin: marginMarket(expHome - expAway, sigma.margin, book && book.margin),
    moneylineOdds: book && book.moneyline ? book.moneyline : null,
  };
}

function specMap(specifier) {
  const out = {};
  for (const part of String(specifier || "").split("|")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    out[part.slice(0, idx)] = part.slice(idx + 1);
  }
  return out;
}

function activeOutcomes(market) {
  const rows = [];
  for (const o of market.outcomes || []) {
    if (o.isActive != null && Number(o.isActive) !== 1) continue;
    const odds = parseFloat(o.odds);
    if (!(odds > 1)) continue;
    rows.push({
      id: String(o.id),
      desc: o.desc || o.name || "",
      odds,
      playerName: o.playerName || null,
    });
  }
  return rows;
}

function pushTotal(bucket, marketId, specifier, outcomes) {
  const over = outcomes.find((o) => o.id === "12");
  const under = outcomes.find((o) => o.id === "13");
  const line = parseFloat(specMap(specifier).total);
  if (!over || !under || !Number.isFinite(line)) return;
  bucket.push({
    line,
    over: over.odds,
    under: under.odds,
    specifier: specifier || "",
    marketId: String(marketId),
  });
}

function parseSportyMarkets(markets) {
  const book = {
    moneyline: null,
    total: [],
    spread: [],
    homeTotal: [],
    awayTotal: [],
    halfWinner: null,
    halfTotal: [],
    quarterWinner: null,
    quarterTotal: [],
    margin: null,
  };
  const marginRows = [];
  for (const market of markets || []) {
    const id = String(market.id);
    const spec = market.specifier || "";
    const outcomes = activeOutcomes(market);
    if (!outcomes.length && id !== "290") continue;
    if (id === "219") {
      const home = outcomes.find((o) => o.id === "4");
      const away = outcomes.find((o) => o.id === "5");
      if (home && away) book.moneyline = { home: home.odds, away: away.odds };
    } else if (id === "225") pushTotal(book.total, id, spec, outcomes);
    else if (id === "227") pushTotal(book.homeTotal, id, spec, outcomes);
    else if (id === "228") pushTotal(book.awayTotal, id, spec, outcomes);
    else if (id === "68") pushTotal(book.halfTotal, id, spec, outcomes);
    else if (id === "236") {
      const parsed = specMap(spec);
      if (String(parsed.quarternr) === "1") pushTotal(book.quarterTotal, id, spec, outcomes);
    } else if (id === "223") {
      const home = outcomes.find((o) => o.id === "1714");
      const away = outcomes.find((o) => o.id === "1715");
      const line = parseFloat(specMap(spec).hcp);
      if (home && away && Number.isFinite(line)) {
        book.spread.push({
          line,
          home: home.odds,
          away: away.odds,
          specifier: spec,
          marketId: "223",
          homeOutcomeId: "1714",
          awayOutcomeId: "1715",
        });
      }
    } else if (id === "60") {
      const home = outcomes.find((o) => o.id === "1");
      const draw = outcomes.find((o) => o.id === "2");
      const away = outcomes.find((o) => o.id === "3");
      if (home && draw && away) {
        book.halfWinner = {
          home: home.odds,
          draw: draw.odds,
          away: away.odds,
          specifier: spec,
          homeOutcomeId: "1",
          drawOutcomeId: "2",
          awayOutcomeId: "3",
        };
      }
    } else if (id === "235" && String(specMap(spec).quarternr) === "1") {
      const home = outcomes.find((o) => o.id === "1");
      const draw = outcomes.find((o) => o.id === "2");
      const away = outcomes.find((o) => o.id === "3");
      if (home && draw && away) {
        book.quarterWinner = {
          home: home.odds,
          draw: draw.odds,
          away: away.odds,
          specifier: spec,
          homeOutcomeId: "1",
          drawOutcomeId: "2",
          awayOutcomeId: "3",
        };
      }
    } else if (id === "290" && spec.indexOf("winning_margin_no_draw:11+") !== -1) {
      marginRows.push({ spec, outcomes: market.outcomes || [] });
    }
  }
  if (marginRows.length) {
    const chosen = marginRows[0];
    const outcomes = {};
    for (const o of chosen.outcomes) {
      if (o.isActive != null && Number(o.isActive) !== 1) continue;
      const odds = parseFloat(o.odds);
      if (!(odds > 1)) continue;
      const desc = String(o.desc || o.name || "");
      const key = marginKeyFromDesc(desc);
      if (!key) continue;
      outcomes[key] = { odds, outcomeId: String(o.id) };
    }
    if (Object.keys(outcomes).length) {
      book.margin = { specifier: chosen.spec, outcomes };
    }
  }
  return book;
}

function marginKeyFromDesc(desc) {
  const text = String(desc || "").toLowerCase();
  if (/home by 11\+/.test(text)) return "home_11";
  if (/home by 6-10/.test(text)) return "home_6_10";
  if (/home by 1-5/.test(text)) return "home_1_5";
  if (/away by 1-5/.test(text)) return "away_1_5";
  if (/away by 6-10/.test(text)) return "away_6_10";
  if (/away by 11\+/.test(text)) return "away_11";
  return null;
}

function parseSportyEvent(ev, league) {
  const start = Number(ev && (ev.estimateStartTime || ev.start));
  const book = parseSportyMarkets((ev && ev.markets) || []);
  book.eventId = ev && ev.eventId;
  book.league = league || (ev && ev.league) || "";
  book.home = (ev && (ev.homeTeamName || ev.home)) || "";
  book.away = (ev && (ev.awayTeamName || ev.away)) || "";
  book.start = Number.isFinite(start) ? start : null;
  return book;
}

function matchBook(game, books) {
  const kick = new Date(game && game.kickoff).getTime();
  if (!Number.isFinite(kick)) return null;
  let best = null;
  let bestDt = Infinity;
  for (const book of books || []) {
    if (!book) continue;
    const direct =
      teamMatch(game.homeTeam, book.home) && teamMatch(game.awayTeam, book.away);
    const flipped =
      teamMatch(game.homeTeam, book.away) && teamMatch(game.awayTeam, book.home);
    if (!direct && !flipped) continue;
    if (book.start == null) continue;
    const dt = Math.abs(book.start - kick);
    if (dt > MATCH_WINDOW_MS) continue;
    if (dt < bestDt || (dt === bestDt && direct && best && best.flipped)) {
      best = { book, flipped: !direct, dt };
      bestDt = dt;
    }
  }
  return best;
}

function sportySide(market, side) {
  if (!market || !market.sporty || market.noLine) return null;
  const spec = market.sporty;
  if (side === "Over" || side === "Under") {
    const outcomeId = side === "Over" ? spec.overOutcomeId : spec.underOutcomeId;
    if (!outcomeId) return null;
    return {
      marketId: spec.marketId,
      outcomeId,
      specifier: spec.specifier || "",
    };
  }
  if (side === "Home" || side === "Away" || side === "Draw") {
    const map = {
      Home: spec.homeOutcomeId || spec.outcomeId,
      Away: spec.awayOutcomeId || spec.outcomeId,
      Draw: spec.drawOutcomeId || spec.outcomeId,
    };
    if (spec.outcomeId && (side === market.side || !spec.homeOutcomeId)) {
      return {
        marketId: spec.marketId,
        outcomeId: side === market.side ? spec.outcomeId : map[side],
        specifier: spec.specifier || "",
      };
    }
    if (!map[side]) return null;
    return {
      marketId: spec.marketId,
      outcomeId: map[side],
      specifier: spec.specifier || "",
    };
  }
  return null;
}

module.exports = {
  PERIOD_SPLIT,
  SD,
  MARGIN_BANDS,
  sdFor,
  r1,
  pickBalanced,
  overUnderMarket,
  coverProbability,
  spreadMarket,
  threeWay,
  winnerMarket,
  marginMarket,
  buildGameMarkets,
  parseSportyMarkets,
  parseSportyEvent,
  matchBook,
  sportySide,
  twoWayConfidence,
  anchorScores,
  MARKET_KEEP,
  marginKeyFromDesc,
  orientBook,
};
