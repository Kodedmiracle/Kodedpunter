import test from "node:test";
import assert from "node:assert/strict";
import { BOOK_OPTIONS } from "../src/footballOptions.js";
import {
  belowTargetText,
  emptyHandicapMessage,
  emptySlipMessage,
  handicapOutcomesForMatches,
  handicapSummary,
} from "../src/handicapBook.js";
import { choosePositiveHandicap, favouredSide } from "../src/engine/handicap.cjs";

const NOW = Date.parse("2026-11-29T08:00:00Z");
const LATER = "2026-11-29T18:00:00Z";
const EARLIER = "2026-11-29T07:00:00Z";

// Home win 70%, draw 15%, away win 15%. Home +1 clears 80%. Away needs +3.
const homeFavourite = [
  [0.15, 0.15],
  [0, 0],
  [0.7, 0],
];

function match(home, away, matrix, kickoff = LATER) {
  return {
    homeTeam: home,
    awayTeam: away,
    kickoff,
    prediction: matrix ? { scoreMatrix: matrix } : {},
  };
}

function euro(specifier, home, draw, away) {
  return {
    ["14|" + specifier + "|1711"]: home,
    ["14|" + specifier + "|1712"]: draw,
    ["14|" + specifier + "|1713"]: away,
  };
}

test("existing booking markets stay in the same order", () => {
  assert.deepEqual(
    BOOK_OPTIONS.map((option) => option.key),
    ["1h_u35", "1h_u25", "1h_u15", "ft_u45", "dc_hd_u45", "dc_ha_u45", "dc_da_u45"]
  );
});

test("an empty slip keeps the previous message for the other markets", () => {
  assert.equal(
    emptySlipMessage(["Arsenal vs Chelsea (not offered on SportyBet)"], 80),
    "No match qualified. 1 not offered on SportyBet. Try another market."
  );
  assert.equal(
    emptySlipMessage(["Arsenal vs Chelsea (70% is below 80%)"], 80),
    "No match qualified. 1 below 80%. Try another market or a lower percentage."
  );
  assert.equal(
    emptySlipMessage(
      ["Arsenal vs Chelsea (not offered on SportyBet)", "Roma vs Lazio (60% is below 65%)"],
      65
    ),
    "No match qualified. 1 not offered on SportyBet. 1 below 65%. Try another market or a lower percentage."
  );
  assert.equal(emptySlipMessage(["Arsenal vs Chelsea"], 80), "No match qualified. Try another market.");
});

test("books the favoured side's smallest priced European line", () => {
  assert.equal(favouredSide(homeFavourite), "home");
  assert.equal(choosePositiveHandicap(homeFavourite, "home", 80).line, 1);
  assert.equal(choosePositiveHandicap(homeFavourite, "away", 80).line, 3);

  const event = {
    eventId: "sr:match:1",
    home: "Arsenal",
    away: "Chelsea",
    odds: {
      ...euro("hcp=1:0", 1.4, 4.2, 7),
      ...euro("hcp=0:3", 6, 4, 1.45),
    },
  };
  const result = handicapOutcomesForMatches(
    [match("Arsenal", "Chelsea", homeFavourite)],
    [event],
    80,
    NOW
  );
  assert.deepEqual(result.outcomes, [
    {
      eventId: "sr:match:1",
      marketId: "14",
      outcomeId: "1711",
      specifier: "hcp=1:0",
    },
  ]);
  assert.deepEqual(result.labels, ["Arsenal +1"]);
  assert.equal(result.missed.length, 0);
  assert.equal(result.combined, 1.4);
});

test("a wider priced line does not replace the unpriced smallest line", () => {
  const event = {
    eventId: "sr:match:2",
    home: "Arsenal",
    away: "Chelsea",
    odds: euro("hcp=2:0", 1.15, 6, 9),
  };
  const result = handicapOutcomesForMatches(
    [match("Arsenal", "Chelsea", homeFavourite)],
    [event],
    80,
    NOW
  );
  assert.deepEqual(result.outcomes, []);
  assert.deepEqual(result.missed, ["Arsenal vs Chelsea (+1 not priced on SportyBet)"]);
});

test("an away favourite is mapped to the away European outcome", () => {
  const matrix = [
    [0.15, 0.7],
    [0.15, 0],
  ];
  assert.equal(favouredSide(matrix), "away");
  const event = {
    eventId: "sr:match:3",
    home: "Everton",
    away: "Liverpool",
    odds: euro("hcp=0:1", 6.5, 4.1, 1.42),
  };
  const result = handicapOutcomesForMatches(
    [match("Everton", "Liverpool", matrix)],
    [event],
    80,
    NOW
  );
  assert.equal(result.outcomes[0].outcomeId, "1713");
  assert.equal(result.outcomes[0].specifier, "hcp=0:1");
  assert.equal(result.outcomes[0].marketId, "14");
  assert.deepEqual(result.labels, ["Liverpool +1"]);
});

test("the underdog is skipped when the favourite never reaches the target", () => {
  const matrix = [
    [0.15, 0, 0, 0, 0, 0, 0.3],
    [0.55, 0, 0, 0, 0, 0, 0],
  ];
  assert.equal(favouredSide(matrix), "home");
  assert.equal(choosePositiveHandicap(matrix, "home", 80), null);
  assert.equal(choosePositiveHandicap(matrix, "away", 80).line, 2);
  const event = {
    eventId: "sr:match:4",
    home: "Arsenal",
    away: "Chelsea",
    odds: euro("hcp=0:2", 4, 3.4, 1.7),
  };
  const result = handicapOutcomesForMatches([match("Arsenal", "Chelsea", matrix)], [event], 80, NOW);
  assert.deepEqual(result.outcomes, []);
  assert.match(result.missed[0], /is below 80%/);
});

test("kicked-off, unlisted, and model-less matches are skipped", () => {
  const priced = {
    eventId: "sr:match:5",
    home: "Roma",
    away: "Monza",
    odds: euro("hcp=1:0", 1.55, 3.8, 5.5),
  };
  const result = handicapOutcomesForMatches(
    [
      match("Roma", "Monza", homeFavourite, EARLIER),
      match("Barcelona", "Deportivo", homeFavourite),
      match("Como", "Juventus", null),
    ],
    [priced],
    80,
    NOW
  );
  assert.deepEqual(result.outcomes, []);
  assert.deepEqual(result.missed, [
    "Roma vs Monza (already kicked off)",
    "Barcelona vs Deportivo",
    "Como vs Juventus (no model data)",
  ]);
  assert.equal(
    emptyHandicapMessage(result.missed, 80),
    "No match qualified for a handicap. 1 not listed on SportyBet. 1 had no model data. Try another market."
  );
});

test("percentage score grids still book the favoured line", () => {
  const percent = [
    [15, 15],
    [0, 0],
    [70, 0],
  ];
  const event = {
    eventId: "sr:match:6",
    home: "Lyon",
    away: "Monaco",
    odds: euro("hcp=1:0", 1.33, 4.4, 7.2),
  };
  const result = handicapOutcomesForMatches([match("Lyon", "Monaco", percent)], [event], 80, NOW);
  assert.equal(result.outcomes[0].specifier, "hcp=1:0");
  assert.equal(result.outcomes[0].outcomeId, "1711");
});

test("a chance just under the target is not rounded up to the target", () => {
  assert.equal(belowTargetText(0.9896, 99), "98.9% is below 99%");
  assert.equal(handicapSummary(1, 1.02), "1 handicap · combined odds ~1.02");
  assert.equal(handicapSummary(21, 12), "21 handicaps · combined odds ~12.00");
});

test("no qualifying handicap explains why instead of an empty slip", () => {
  const message = emptyHandicapMessage(
    ["A vs B (+1 not priced on SportyBet)", "C vs D (74% is below 80%)"],
    80
  );
  assert.equal(
    message,
    "No match qualified for a handicap. 1 not priced on SportyBet. 1 below 80%. Try another market or a lower percentage."
  );
});
