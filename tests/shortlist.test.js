import test from "node:test";
import assert from "node:assert/strict";
import { buildBestPicks } from "../src/basketball/shortlist.js";

const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
const past = "2020-01-01T00:00:00Z";

function game(over) {
  return {
    competition: over.competition || "NBA",
    matchId: over.matchId,
    homeTeam: over.home,
    awayTeam: over.away,
    kickoff: over.kickoff || future,
    prediction: {
      noBet: over.noBet || false,
      noBetReason: over.reason || null,
      moneyline: {
        home: { probability: over.homeP || 60, confidence: over.conf || "MEDIUM" },
        away: { probability: 100 - (over.homeP || 60), confidence: "LOW" },
      },
      expectedPoints: { total: over.total || 220 },
      totalPoints: { line: over.line || 220 },
    },
  };
}

test("the NBA shortlist keeps NBA games and drops college and started games", () => {
  const picks = buildBestPicks(
    [
      game({ matchId: "nba1", home: "Boston Celtics", away: "Miami Heat" }),
      game({
        matchId: "ncaa1",
        competition: "NCAAB",
        home: "Duke",
        away: "UNC",
        homeP: 80,
      }),
      game({
        matchId: "old",
        home: "Lakers",
        away: "Suns",
        kickoff: past,
        homeP: 90,
      }),
      game({
        matchId: "close",
        home: "Knicks",
        away: "Nets",
        noBet: true,
        reason: "projected gap is under 3.5 points",
        homeP: 70,
      }),
      game({
        matchId: "noform",
        home: "Bulls",
        away: "Pistons",
        noBet: true,
        reason: "no recent-form data yet",
        homeP: 64,
        conf: "NO BET",
      }),
    ],
    20,
    { competition: "NBA" }
  );

  const ids = picks.map((p) => String(p.matchId));
  assert.ok(ids.some((id) => id.startsWith("nba1")));
  assert.ok(ids.some((id) => id.startsWith("noform")));
  assert.equal(ids.some((id) => id.startsWith("ncaa1")), false);
  assert.equal(ids.some((id) => id.startsWith("old")), false);
  assert.equal(ids.some((id) => id.startsWith("close")), false);
  assert.ok(picks.every((p) => p.competition === "NBA"));
});

test("a priced total is listed and a market with no line is not", () => {
  const picks = buildBestPicks(
    [
      game({
        matchId: "edge",
        home: "Boston Celtics",
        away: "Miami Heat",
        homeP: 61,
      }),
    ],
    10,
    { competition: "NBA" }
  );
  const withLine = buildBestPicks(
    [
      {
        ...game({ matchId: "edge2", home: "Boston Celtics", away: "Miami Heat" }),
        prediction: {
          moneyline: {
            home: { probability: 61, confidence: "MEDIUM" },
            away: { probability: 39, confidence: "LOW" },
          },
          expectedPoints: { total: 230 },
          totalPoints: {
            noLine: false,
            line: 220.5,
            side: "Over",
            probability: 70,
            confidence: "HIGH",
            projected: 230,
            sporty: {
              marketId: "225",
              specifier: "total=220.5",
              overOutcomeId: "12",
              underOutcomeId: "13",
            },
          },
          handicap: { noLine: true, confidence: "NO_LINE" },
        },
      },
    ],
    10,
    { competition: "NBA" }
  );
  assert.equal(picks.some((p) => p.marketType === "total"), false);
  assert.ok(withLine.some((p) => p.marketType === "total" && p.sporty.specifier === "total=220.5"));
  assert.equal(withLine.some((p) => p.marketType === "spread"), false);
});
