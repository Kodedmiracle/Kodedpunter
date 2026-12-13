import test from "node:test";
import assert from "node:assert/strict";
import { BOOK_OPTIONS } from "../src/footballOptions.js";
import {
  STAT_OPTIONS,
  emptyStatMessage,
  statOutcomesForMatches,
} from "../src/statBook.js";
import { statMarketsFromExpectedGoals } from "../src/engine/statMarkets.cjs";

const NOW = Date.parse("2026-11-29T08:00:00Z");
const LATER = "2026-11-29T18:00:00Z";

function match(home, away, homeXG, awayXG, kickoff = LATER) {
  return {
    homeTeam: home,
    awayTeam: away,
    kickoff,
    prediction: { expectedGoals: { home: homeXG, away: awayXG } },
  };
}

function pricedEvent(home, away, stats) {
  const odds = {
    "800829||74": 2.4,
    "800829||76": 1.45,
  };
  for (const pick of Object.values(stats.counts)) {
    odds[pick.marketId + "|" + pick.specifier + "|12"] = pick.side === "over" ? 1.55 : 2.3;
    odds[pick.marketId + "|" + pick.specifier + "|13"] = pick.side === "under" ? 1.55 : 2.3;
  }
  return { eventId: "sr:match:9", home, away, odds };
}

test("new booking options do not reorder the existing goal markets", () => {
  assert.deepEqual(
    BOOK_OPTIONS.map((option) => option.key),
    ["1h_u35", "1h_u25", "1h_u15", "ft_u45", "dc_hd_u45", "dc_ha_u45", "dc_da_u45"]
  );
  assert.ok(STAT_OPTIONS.some((option) => option.key === "gk_no"));
  assert.ok(STAT_OPTIONS.some((option) => option.key === "shots"));
  assert.ok(STAT_OPTIONS.some((option) => option.key === "home_shots"));
  assert.ok(STAT_OPTIONS.some((option) => option.key === "shots_on_target"));
  assert.ok(STAT_OPTIONS.some((option) => option.key === "offsides"));
  assert.ok(STAT_OPTIONS.some((option) => option.key === "away_offsides"));
});

test("books the goalkeeper side and the priced shots line", () => {
  const fixture = match("Arsenal", "Bournemouth", 1.7, 0.9);
  const stats = statMarketsFromExpectedGoals(1.7, 0.9, 80);
  const event = pricedEvent("Arsenal", "Bournemouth", stats);
  const gk = STAT_OPTIONS.find((option) => option.key === "gk_no");
  const booked = statOutcomesForMatches([fixture], [event], gk, 60, NOW);
  assert.equal(booked.outcomes.length, 1);
  assert.equal(booked.outcomes[0].marketId, "800829");
  assert.equal(booked.outcomes[0].outcomeId, "76");

  const shots = STAT_OPTIONS.find((option) => option.key === "shots");
  const shotBook = statOutcomesForMatches([fixture], [event], shots, 80, NOW);
  assert.equal(shotBook.outcomes.length, 1);
  assert.equal(shotBook.outcomes[0].marketId, "900394");
  assert.equal(shotBook.outcomes[0].specifier, stats.counts.shots.specifier);
  assert.ok(shotBook.labels[0].includes(String(stats.counts.shots.line)));

  const homeShots = STAT_OPTIONS.find((option) => option.key === "home_shots");
  const homeBook = statOutcomesForMatches([fixture], [event], homeShots, 80, NOW);
  assert.equal(homeBook.outcomes[0].marketId, "900552");
  assert.ok(homeBook.labels[0].startsWith("Arsenal"));
});

test("a line SportyBet does not price is skipped, and so is a chance under the target", () => {
  const fixture = match("Lyon", "Monaco", 1.4, 1.1);
  const shots = STAT_OPTIONS.find((option) => option.key === "offsides");
  const event = { eventId: "sr:match:2", home: "Lyon", away: "Monaco", odds: { "1||1": 2.1 } };
  const missedPrice = statOutcomesForMatches([fixture], [event], shots, 80, NOW);
  assert.equal(missedPrice.outcomes.length, 0);
  assert.match(missedPrice.missed[0], /not priced/);
  assert.match(emptyStatMessage(missedPrice.missed, 80, "Total offsides"), /not priced on SportyBet/);

  const tooHigh = statOutcomesForMatches([fixture], [event], shots, 99, NOW);
  assert.equal(tooHigh.outcomes.length, 0);
  assert.match(tooHigh.missed[0], /is below 99%/);
});
