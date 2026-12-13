const test = require("node:test");
const assert = require("node:assert/strict");
const { predictMatch } = require("../src/engine/poissonModel.cjs");
const {
  SPORTY_IDS,
  LINE_SETS,
  poissonCdf,
  goalkeeperSaveEachHalf,
  chooseCountLine,
  statMarketsFromExpectedGoals,
  applyEventToStatMarkets,
  expectedShots,
  expectedOffsides,
} = require("../src/engine/statMarkets.cjs");

test("a weaker attack makes a blank goalkeeper half, and No, more likely", () => {
  const lopsided = goalkeeperSaveEachHalf(2.2, 0.55);
  const even = goalkeeperSaveEachHalf(1.45, 1.4);
  assert.ok(lopsided.weakerShotsOnTarget < even.weakerShotsOnTarget);
  assert.ok(lopsided.no > even.no);
  assert.ok(Math.abs(lopsided.yes + lopsided.no - 1) < 1e-12);
  assert.ok(lopsided.no > 0.5);
});

test("shot and offside expectations follow the goal rates", () => {
  assert.ok(expectedShots(1.35) > expectedShots(0.8));
  assert.ok(expectedOffsides(2) > expectedOffsides(1));
  const stats = statMarketsFromExpectedGoals(2.1, 0.7);
  assert.ok(stats.counts.homeShots.expected > stats.counts.awayShots.expected);
  assert.ok(stats.counts.homeOffsides.expected > stats.counts.awayOffsides.expected);
  assert.equal(stats.counts.shots.marketId, SPORTY_IDS.shots);
  assert.equal(stats.counts.shotsOnTarget.marketId, SPORTY_IDS.shotsOnTarget);
  assert.equal(stats.counts.homeShots.marketId, SPORTY_IDS.homeShots);
  assert.equal(stats.counts.offsides.marketId, SPORTY_IDS.offsides);
  assert.equal(stats.counts.homeOffsides.marketId, SPORTY_IDS.homeOffsides);
  assert.equal(stats.goalkeeperSaves.marketId, SPORTY_IDS.goalkeeperEachHalf);
});

test("the shots line is the closest one that still clears the hit rate", () => {
  const mu = 24;
  const pick = chooseCountLine(mu, LINE_SETS.shots, 80);
  assert.equal(pick.qualifies, true);
  assert.ok(pick.probability >= 0.8);
  for (const line of LINE_SETS.shots) {
    if (Math.abs(line - mu) + 1e-9 < Math.abs(pick.line - mu)) {
      const under = poissonCdf(Math.floor(line), mu);
      assert.ok(under < 0.8 && 1 - under < 0.8);
    }
  }
  const quiet = chooseCountLine(16, LINE_SETS.shots, 80);
  const busy = chooseCountLine(30, LINE_SETS.shots, 80);
  assert.ok(quiet.line < busy.line);
});

test("a SportyBet price pulls the goalkeeper chance toward the book", () => {
  const model = statMarketsFromExpectedGoals(1.2, 1.1);
  const blended = applyEventToStatMarkets(model, {
    odds: {
      "800829||74": 1.7,
      "800829||76": 2.05,
    },
  });
  assert.equal(blended.goalkeeperSaves.blended, true);
  const modelYes = model.goalkeeperSaves.yes.probability;
  const shown = blended.goalkeeperSaves.yes.probability;
  assert.notEqual(shown, modelYes);
  assert.ok(blended.goalkeeperSaves.yes.probability + blended.goalkeeperSaves.no.probability > 99);
  assert.equal(blended.goalkeeperSaves.yes.model, modelYes);
});

test("the chosen shots line blends when both sides are priced", () => {
  const model = statMarketsFromExpectedGoals(1.5, 1.2);
  const pick = model.counts.shots;
  const event = {
    odds: {
      ["900394|" + pick.specifier + "|12"]: pick.side === "over" ? 1.4 : 2.4,
      ["900394|" + pick.specifier + "|13"]: pick.side === "under" ? 1.4 : 2.4,
    },
  };
  const blended = applyEventToStatMarkets(model, event);
  assert.equal(blended.counts.shots.blended, true);
  assert.ok(blended.counts.shots.quote.odds > 1);
  assert.equal(blended.counts.shots.line, pick.line);
  assert.equal(blended.counts.shots.qualifies, pick.qualifies);
});

test("predictMatch keeps the 1X2 total and adds the new markets", () => {
  const pred = predictMatch({
    homeTeamStats: { goalsFor: 20, goalsAgainst: 16, playedGames: 12 },
    awayTeamStats: { goalsFor: 16, goalsAgainst: 18, playedGames: 12 },
    homeRecentMatches: [],
    awayRecentMatches: [],
    leagueAvg: { avgGoalsFor: 1.4, avgGoalsAgainst: 1.4 },
  });
  const sum =
    pred.matchResult.homeWin.probability +
    pred.matchResult.draw.probability +
    pred.matchResult.awayWin.probability;
  assert.ok(Math.abs(sum - 100) < 0.2);
  assert.ok(pred.statMarkets.goalkeeperSaves.no.probability > 0);
  assert.ok(pred.statMarkets.counts.shots.probability >= 80);
  assert.ok(pred.statMarkets.counts.offsides.line > 0);
});
