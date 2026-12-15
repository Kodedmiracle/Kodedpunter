const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildGameMarkets,
  matchBook,
  parseSportyEvent,
  coverProbability,
  pickBalanced,
} = require("../src/basketball/markets.cjs");
const { gradePick, statsFromBoxScore, loggablePicks } = require("../src/basketball/grade.cjs");
const {
  playerKey,
  priceProp,
  buildPlayerProps,
  parsePlayerLadders,
  averageFromSeason,
} = require("../src/basketball/playerProps.cjs");
const { formFromLastFive } = require("../src/basketball/formFromLastFive.cjs");

const kick = "2026-12-16T00:00:00.000Z";
const start = new Date(kick).getTime();

function book() {
  return {
    eventId: "sr:match:1",
    league: "NBA",
    home: "Charlotte Hornets",
    away: "Toronto Raptors",
    start,
    moneyline: { home: 1.95, away: 1.93 },
    total: [
      { line: 230.5, over: 1.4, under: 2.9, specifier: "total=230.5", marketId: "225" },
      { line: 220.5, over: 1.9, under: 1.92, specifier: "total=220.5", marketId: "225" },
    ],
    spread: [
      {
        line: -1.5,
        home: 1.91,
        away: 1.91,
        specifier: "hcp=-1.5",
        marketId: "223",
        homeOutcomeId: "1714",
        awayOutcomeId: "1715",
      },
      {
        line: -12.5,
        home: 4.6,
        away: 1.2,
        specifier: "hcp=-12.5",
        marketId: "223",
        homeOutcomeId: "1714",
        awayOutcomeId: "1715",
      },
    ],
    homeTotal: [
      { line: 112.5, over: 1.87, under: 1.95, specifier: "total=112.5", marketId: "227" },
    ],
    awayTotal: [
      { line: 108.5, over: 1.9, under: 1.9, specifier: "total=108.5", marketId: "228" },
    ],
    halfWinner: { home: 1.95, draw: 15, away: 1.95, specifier: "", homeOutcomeId: "1", awayOutcomeId: "3", drawOutcomeId: "2" },
    halfTotal: [
      { line: 108.5, over: 1.87, under: 1.95, specifier: "total=108.5", marketId: "68" },
    ],
    quarterWinner: {
      home: 1.96,
      draw: 17,
      away: 1.95,
      specifier: "quarternr=1",
      homeOutcomeId: "1",
      awayOutcomeId: "3",
      drawOutcomeId: "2",
    },
    quarterTotal: [
      {
        line: 54.5,
        over: 1.9,
        under: 1.9,
        specifier: "total=54.5|quarternr=1",
        marketId: "236",
      },
    ],
    margin: {
      specifier: "variant=sr:winning_margin_no_draw:11+",
      outcomes: {
        home_11: { odds: 3.4, outcomeId: "sr:winning_margin_no_draw:11+:137" },
        home_6_10: { odds: 6, outcomeId: "sr:winning_margin_no_draw:11+:138" },
        home_1_5: { odds: 5.3, outcomeId: "sr:winning_margin_no_draw:11+:139" },
        away_1_5: { odds: 5.3, outcomeId: "sr:winning_margin_no_draw:11+:140" },
        away_6_10: { odds: 6, outcomeId: "sr:winning_margin_no_draw:11+:141" },
        away_11: { odds: 3.4, outcomeId: "sr:winning_margin_no_draw:11+:142" },
      },
    },
  };
}

test("a real total far from the projection is not a coin flip, and the balanced line is used", () => {
  const markets = buildGameMarkets({
    expHome: 120,
    expAway: 112,
    competition: "NBA",
    book: book(),
  });
  assert.equal(markets.totalPoints.noLine, false);
  assert.equal(markets.totalPoints.line, 220.5);
  assert.equal(markets.totalPoints.side, "Over");
  assert.ok(markets.totalPoints.probability > 52);
  assert.equal(markets.totalPoints.sporty.specifier, "total=220.5");
});

test("a modest gap versus the book is not a high-confidence over", () => {
  const markets = buildGameMarkets({
    expHome: 116,
    expAway: 112,
    competition: "NBA",
    book: book(),
  });
  assert.equal(markets.totalPoints.line, 220.5);
  assert.ok(markets.totalPoints.projected < 228);
  assert.notEqual(markets.totalPoints.confidence, "HIGH");
});

test("a total sitting on the book line stays near 50 and low confidence", () => {
  const markets = buildGameMarkets({
    expHome: 110.25,
    expAway: 110.25,
    competition: "NBA",
    book: book(),
  });
  assert.ok(Math.abs(markets.totalPoints.over.probability - 50) < 1);
  assert.equal(markets.totalPoints.confidence, "LOW");
});

test("missing book line is marked no line and has no 50/50 side", () => {
  const markets = buildGameMarkets({
    expHome: 110,
    expAway: 108,
    competition: "NBA",
    book: null,
  });
  assert.equal(markets.totalPoints.noLine, true);
  assert.equal(markets.totalPoints.side, null);
  assert.equal(markets.totalPoints.probability, null);
  assert.equal(markets.totalPoints.confidence, "NO_LINE");
  assert.equal(markets.handicap.noLine, true);
  assert.equal(markets.teamTotals.home.noLine, true);
  assert.equal(markets.teamTotals.away.noLine, true);
  assert.equal(markets.firstHalf.totalPoints.noLine, true);
  assert.equal(markets.firstQuarter.totalPoints.noLine, true);
});

test("spread, team totals, half, quarter, and margin use the book", () => {
  const markets = buildGameMarkets({
    expHome: 120,
    expAway: 100,
    competition: "NBA",
    book: book(),
  });
  assert.equal(markets.handicap.line, -1.5);
  assert.equal(markets.handicap.side, "Home");
  assert.ok(markets.handicap.probability > 55);
  assert.equal(markets.handicap.sporty.specifier, "hcp=-1.5");
  assert.equal(markets.teamTotals.home.line, 112.5);
  assert.equal(markets.teamTotals.home.side, "Over");
  assert.equal(markets.teamTotals.away.marketId || markets.teamTotals.away.sporty.marketId, "228");
  assert.equal(markets.firstHalf.winner.sporty.marketId, "60");
  assert.equal(markets.firstHalf.shareSource, "league-split");
  assert.notEqual(markets.firstHalf.winner.confidence, "HIGH");
  assert.equal(markets.firstQuarter.available, true);
  assert.equal(markets.firstQuarter.totalPoints.line, 54.5);
  assert.equal(markets.firstQuarter.totalPoints.sporty.specifier, "total=54.5|quarternr=1");
  assert.equal(markets.firstQuarter.winner.sporty.specifier, "quarternr=1");
  const mass = markets.margin.bands.reduce((s, b) => s + b.probability, 0);
  assert.ok(Math.abs(mass - 100) < 0.6);
  assert.equal(markets.margin.key, "home_11");
});

test("college games have a half and no quarter", () => {
  const markets = buildGameMarkets({
    expHome: 78,
    expAway: 70,
    competition: "NCAAB",
    book: book(),
  });
  assert.equal(markets.firstQuarter.available, false);
  assert.equal(markets.firstHalf.totalPoints.noLine, false);
  assert.ok(markets.totalPoints.line);
});

test("a flipped SportyBet listing reverses the spread", () => {
  const markets = buildGameMarkets({
    expHome: 100,
    expAway: 120,
    competition: "NBA",
    book: book(),
    flipped: true,
  });
  assert.equal(markets.handicap.line, 1.5);
  assert.equal(markets.handicap.sporty.specifier, "hcp=-1.5");
  assert.equal(markets.handicap.sporty.homeOutcomeId, "1715");
  assert.equal(markets.teamTotals.home.sporty.marketId, "228");
});

test("recent quarter splits replace the league fraction", () => {
  const markets = buildGameMarkets({
    expHome: 100,
    expAway: 100,
    competition: "NBA",
    book: null,
    period: {
      halfHome: 0.6,
      halfAway: 0.6,
      halfGamesHome: 4,
      halfGamesAway: 4,
      quarterHome: 0.3,
      quarterAway: 0.3,
      quarterGamesHome: 4,
      quarterGamesAway: 4,
    },
  });
  assert.equal(markets.firstHalf.shareSource, "last-five");
  assert.equal(markets.firstHalf.winner.projected.home, 60);
  assert.equal(markets.firstQuarter.shareSource, "last-five");
  assert.equal(markets.firstQuarter.totalPoints.projected, 60);
});

test("games match on names and start time", () => {
  const parsed = parseSportyEvent(
    {
      eventId: "sr:match:9",
      homeTeamName: "Philadelphia 76ers",
      awayTeamName: "Boston Celtics",
      estimateStartTime: start,
      markets: [
        {
          id: "225",
          specifier: "total=220.5",
          outcomes: [
            { id: "12", desc: "Over 220.5", odds: "1.91", isActive: 1 },
            { id: "13", desc: "Under 220.5", odds: "1.91", isActive: 1 },
          ],
        },
        {
          id: "290",
          specifier: "variant=sr:winning_margin_no_draw:11+",
          outcomes: [
            { id: "sr:winning_margin_no_draw:11+:137", desc: "Home by 11+", odds: "3.2", isActive: 1 },
            { id: "sr:winning_margin_no_draw:11+:142", desc: "Away by 11+", odds: "3.2", isActive: 1 },
          ],
        },
      ],
    },
    "NBA"
  );
  const hit = matchBook(
    { homeTeam: "Boston Celtics", awayTeam: "76ers", kickoff: kick },
    [parsed]
  );
  assert.equal(hit.flipped, true);
  assert.equal(hit.book.total[0].line, 220.5);
  assert.equal(hit.book.margin.outcomes.home_11.outcomeId.endsWith(":137"), true);
  const late = matchBook(
    {
      homeTeam: "Philadelphia 76ers",
      awayTeam: "Boston Celtics",
      kickoff: new Date(start + 30 * 60 * 60 * 1000).toISOString(),
    },
    [parsed]
  );
  assert.equal(late, null);
});

test("cover probability leans to the side that has the points", () => {
  const fav = coverProbability(8, -3.5, 12);
  const dog = coverProbability(1, -8.5, 12);
  assert.ok(fav > 60);
  assert.ok(dog < 45);
  const balanced = pickBalanced(
    [
      { line: 230, over: 1.3, under: 3 },
      { line: 220, over: 1.9, under: 1.92 },
    ],
    (row) => [row.over, row.under]
  );
  assert.equal(balanced.line, 220);
});

test("last-five form keeps quarter shares", () => {
  const parsed = formFromLastFive(7, [
    {
      date: "2026-12-01T00:00:00Z",
      homeTeam: { id: 7 },
      awayTeam: { id: 8 },
      state: { score: { homeTeam: [30, 28, 22, 20], awayTeam: [20, 22, 24, 24] } },
    },
    {
      date: "2026-12-03T00:00:00Z",
      homeTeam: { id: 9 },
      awayTeam: { id: 7 },
      state: { score: { homeTeam: [25, 25, 25, 25], awayTeam: [40, 10, 20, 20] } },
    },
    {
      date: "2026-12-05T00:00:00Z",
      homeTeam: { id: 7 },
      awayTeam: { id: 4 },
      homeScore: 100,
      awayScore: 90,
    },
  ]);
  assert.equal(parsed.games, 3);
  assert.equal(parsed.halfGames, 2);
  assert.ok(parsed.halfShare > 0.5);
  assert.ok(parsed.quarterShare > 0);
});

function nbaScore() {
  return {
    home: [30, 28, 26, 26, 8],
    away: [22, 24, 20, 22],
  };
}

test("settlement grades each full-game and period market", () => {
  const score = nbaScore();
  assert.equal(gradePick("home_win", score, "NBA").correct, true);
  assert.equal(gradePick("away_win", score, "NBA").correct, false);
  assert.equal(gradePick("total_over@200.5", score, "NBA").correct, true);
  assert.equal(gradePick("total_under@230.5", score, "NBA").correct, true);
  assert.equal(gradePick("spread_home@-3.5", score, "NBA").correct, true);
  assert.equal(gradePick("spread_away@-3.5", score, "NBA").correct, false);
  assert.equal(gradePick("spread_home@-30.5", score, "NBA").correct, false);
  assert.equal(gradePick("home_total_over@110.5", score, "NBA").correct, true);
  assert.equal(gradePick("away_total_under@80.5", score, "NBA").correct, false);
  assert.equal(gradePick("1h_home", score, "NBA").correct, true);
  assert.equal(gradePick("1h_total_over@100.5", score, "NBA").correct, true);
  assert.equal(gradePick("1h_total_under@120.5", score, "NBA").correct, true);
  assert.equal(gradePick("q1_home", score, "NBA").correct, true);
  assert.equal(gradePick("q1_away", score, "NBA").correct, false);
  assert.equal(gradePick("q1_total_over@50.5", score, "NBA").correct, true);
  assert.equal(gradePick("q1_total_under@60.5", score, "NBA").correct, true);
  assert.equal(gradePick("margin_home_11", score, "NBA").correct, true);
  assert.equal(gradePick("margin_home_6_10", score, "NBA").correct, false);
  assert.equal(gradePick("margin_away_11", score, "NBA").correct, false);
  assert.equal(gradePick("q1_home", { home: [40, 35], away: [30, 32] }, "NCAAB").skip, true);
  assert.equal(gradePick("1h_home", { home: [40, 35], away: [30, 32] }, "NCAAB").correct, true);
  assert.equal(gradePick("total_over@100", { home: [50], away: [50] }, "NBA").push, true);
});

test("player props need a season average and settle from the box score", () => {
  assert.equal(playerKey("George, Paul"), "paul george");
  const ladders = parsePlayerLadders([
    {
      id: "768",
      specifier: "variant=pre:playerprops:1:2",
      outcomes: [
        { id: "pre:1:22", desc: "George, Paul 22+", odds: "1.90", isActive: 1, playerName: "George, Paul" },
        { id: "pre:1:30", desc: "George, Paul 30+", odds: "3.40", isActive: 1, playerName: "George, Paul" },
      ],
    },
  ]);
  const thin = priceProp(ladders[0], { points: 18, games: 20 });
  assert.equal(thin.confidence, "LOW");
  const strong = priceProp(ladders[0], { points: 30, games: 40 });
  assert.equal(strong.line, 22);
  assert.equal(strong.confidence, "MEDIUM");
  assert.ok(strong.probability > 70);
  const built = buildPlayerProps(ladders, new Map([["paul george", { points: 30, games: 40 }]]));
  assert.equal(built.picks.length, 1);
  assert.equal(built.picks[0].sporty.marketId, "768");
  const none = buildPlayerProps(ladders, new Map());
  assert.equal(none.picks.length, 0);

  const players = statsFromBoxScore([
    {
      team: {
        boxScores: [
          {
            player: { name: "Paul George" },
            statistics: [
              { name: "Total Points Scored", value: 24 },
              { name: "Total Rebounds", value: 6 },
              { name: "Total Assists", value: 4 },
              { name: "Total Minutes Played", value: 32 },
            ],
          },
        ],
      },
    },
  ]);
  assert.equal(
    gradePick("player_points@22@paul george", { home: [1], away: [1] }, "NBA", { players }).correct,
    true
  );
  assert.equal(
    gradePick("player_rebounds@8@paul george", { home: [1], away: [1] }, "NBA", { players }).correct,
    false
  );
  const dnp = { "paul george": { points: 0, minutes: 0 } };
  assert.equal(gradePick("player_points@10@paul george", { home: [1], away: [1] }, "NBA", { players: dnp }).push, true);
  assert.equal(averageFromSeason([
    { name: "Avg. Points per Game", value: 24.2 },
    { name: "Avg. Rebounds per Game", value: 7.1 },
    { name: "Avg. Assists per Game", value: 5.4 },
    { name: "Games", value: 20 },
    { name: "Avg. Points per 48 Minutes", value: 30 },
  ]).points, 24.2);
});

test("logging skips low confidence and markets without a line", () => {
  const rows = loggablePicks({
    prediction: {
      moneyline: {
        home: { probability: 40, confidence: "LOW" },
        away: { probability: 60, confidence: "MEDIUM" },
      },
      totalPoints: { noLine: true, confidence: "NO_LINE" },
      handicap: { noLine: false, side: "Away", line: 4.5, probability: 63, confidence: "MEDIUM" },
      firstQuarter: { available: false },
      margin: { key: "away_6_10", side: "Away by 6-10", probability: 22, confidence: "LOW" },
    },
  });
  const markets = rows.map((r) => r.market);
  assert.deepEqual(markets.sort(), ["away_win", "spread_away@4.5"].sort());
});
