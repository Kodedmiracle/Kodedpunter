import test from "node:test";
import assert from "node:assert/strict";
import { resolvePickToOutcome, totalOdds } from "../src/sportyNba.js";
import { oddsKey } from "../src/sportyOddsKey.js";

test("a stored quarter total books the SportyBet specifier, including the quarter", () => {
  const ev = {
    eventId: "sr:match:1",
    home: "Boston Celtics",
    away: "Miami Heat",
    odds: {},
  };
  const specifier = "total=54.5|quarternr=1";
  ev.odds[oddsKey("236", specifier, "12")] = 1.87;
  const out = resolvePickToOutcome(
    {
      homeTeam: "Boston Celtics",
      awayTeam: "Miami Heat",
      marketType: "q1_total",
      sporty: { marketId: "236", outcomeId: "12", specifier },
    },
    ev
  );
  assert.equal(out.specifier, specifier);
  assert.equal(out.marketId, "236");
  assert.equal(totalOdds(ev, out), 1.87);
});

test("a spread books the home handicap outcome", () => {
  const ev = {
    eventId: "sr:match:2",
    home: "Boston Celtics",
    away: "Miami Heat",
    odds: { [oddsKey("223", "hcp=-3.5", "1714")]: 1.91 },
  };
  const out = resolvePickToOutcome(
    {
      homeTeam: "Boston Celtics",
      awayTeam: "Miami Heat",
      leanKey: "Home spread",
      marketType: "spread",
      sporty: { marketId: "223", outcomeId: "1714", specifier: "hcp=-3.5" },
    },
    ev
  );
  assert.equal(out.outcomeId, "1714");
  assert.equal(out.specifier, "hcp=-3.5");
});
