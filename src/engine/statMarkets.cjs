// Shots, shots on target, offsides and "each goalkeeper 1+ save in each half".
//
// football-data.org only sends goals scored and conceded, so these counts are
// not in the fixture feed. They are estimated from the goal model's expected
// goals with long-run top-division rates, then blended with a SportyBet price
// when that match actually has one. The rates are not counted team stats.
//
// About 32% of shots on target become goals, and about 34% of shots are on
// target (roughly 9 shots and 3 shots on target per goal). A side scoring at
// the league rate of about 1.35 goals is caught offside about 1.9 times.
// A save is a shot on target that does not become a goal. "Yes" needs every
// keeper to record at least one save in each half; "No" wins if either keeper
// has a blank half. The weaker attack's expected shots on target drives that:
// fewer of them make a blank half, and therefore "No", more likely.
// Halves use the same 45/55 split as the first-half goal markets.

const { confidenceLabel } = require("./marketOdds.cjs");

const GOALS_PER_SHOT_ON_TARGET = 0.32;
const SHOTS_ON_TARGET_PER_SHOT = 0.34;
const OFFSIDES_PER_GOAL = 1.9 / 1.35;
const FIRST_HALF_SHARE = 0.45;
const MARKET_WEIGHT = 0.5;
const DEFAULT_TARGET = 80;

const SPORTY_IDS = {
  goalkeeperEachHalf: "800829",
  shots: "900394",
  shotsOnTarget: "900393",
  homeShots: "900552",
  awayShots: "900553",
  homeShotsOnTarget: "900546",
  awayShotsOnTarget: "900547",
  offsides: "900396",
  homeOffsides: "900568",
  awayOffsides: "900569",
};

const YES_OUTCOME = "74";
const NO_OUTCOME = "76";
const OVER_OUTCOME = "12";
const UNDER_OUTCOME = "13";

const COUNT_NAMES = {
  shots: "shots",
  shotsOnTarget: "shots on target",
  homeShots: "home shots",
  awayShots: "away shots",
  homeShotsOnTarget: "home shots on target",
  awayShotsOnTarget: "away shots on target",
  offsides: "offsides",
  homeOffsides: "home offsides",
  awayOffsides: "away offsides",
};

function halfLines(fromWhole, toWhole) {
  const lines = [];
  for (let n = fromWhole; n <= toWhole; n += 1) lines.push(n + 0.5);
  return lines;
}

const LINE_SETS = {
  shots: halfLines(12, 36),
  shotsOnTarget: halfLines(2, 16),
  homeShots: halfLines(3, 24),
  awayShots: halfLines(3, 24),
  homeShotsOnTarget: halfLines(0, 12),
  awayShotsOnTarget: halfLines(0, 12),
  offsides: halfLines(0, 8),
  homeOffsides: halfLines(0, 6),
  awayOffsides: halfLines(0, 6),
};

const LIMITATION =
  "Shots, shots on target, offsides and goalkeeper saves are estimated from expected goals. The fixture feed does not include those counts.";

function poissonCdf(k, mu) {
  if (!Number.isFinite(mu) || mu < 0) return 0;
  if (k < 0) return 0;
  let term = Math.exp(-mu);
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term = (term * mu) / i;
    sum += term;
  }
  return Math.min(1, Math.max(0, sum));
}

function roundPct(p) {
  return Math.round(p * 1000) / 10;
}

function roundCount(n) {
  return Math.round(n * 100) / 100;
}

function sideWord(side) {
  return side === "over" ? "Over" : "Under";
}

function expectedShotsOnTarget(xg) {
  return xg / GOALS_PER_SHOT_ON_TARGET;
}

function expectedShots(xg) {
  return xg / (GOALS_PER_SHOT_ON_TARGET * SHOTS_ON_TARGET_PER_SHOT);
}

function expectedOffsides(xg) {
  return xg * OFFSIDES_PER_GOAL;
}

function atLeastOne(lambda) {
  if (!(lambda > 0)) return 0;
  return 1 - Math.exp(-lambda);
}

// Yes: both keepers have at least one save in the first half and the second.
// No: either keeper has a half with zero saves.
function goalkeeperSaveEachHalf(homeXG, awayXG) {
  const homeAttack = expectedShotsOnTarget(homeXG);
  const awayAttack = expectedShotsOnTarget(awayXG);
  const homeKeeperSaves = awayAttack * (1 - GOALS_PER_SHOT_ON_TARGET);
  const awayKeeperSaves = homeAttack * (1 - GOALS_PER_SHOT_ON_TARGET);

  function bothHalves(saves) {
    const first = atLeastOne(saves * FIRST_HALF_SHARE);
    const second = atLeastOne(saves * (1 - FIRST_HALF_SHARE));
    return first * second;
  }

  const yes = bothHalves(homeKeeperSaves) * bothHalves(awayKeeperSaves);
  return {
    yes,
    no: 1 - yes,
    homeShotsOnTarget: homeAttack,
    awayShotsOnTarget: awayAttack,
    weakerShotsOnTarget: Math.min(homeAttack, awayAttack),
  };
}

function chooseCountLine(mu, lines, targetPercent = DEFAULT_TARGET) {
  const target = Number(targetPercent) / 100;
  if (!Number.isFinite(mu) || mu < 0 || !Number.isFinite(target) || !lines || !lines.length) {
    return null;
  }
  const ranked = lines.slice().sort((a, b) => {
    const gap = Math.abs(a - mu) - Math.abs(b - mu);
    if (Math.abs(gap) > 1e-9) return gap;
    return a - b;
  });

  let fallback = null;
  for (const line of ranked) {
    const under = poissonCdf(Math.floor(line), mu);
    const over = 1 - under;
    const side = over >= under ? "over" : "under";
    const probability = side === "over" ? over : under;
    const candidate = { side, line, probability, qualifies: probability + 1e-12 >= target, expected: mu };
    if (!fallback) fallback = { ...candidate, qualifies: false };
    if (candidate.qualifies) return candidate;
  }
  return fallback;
}

function rated(probability) {
  const shown = roundPct(probability);
  return { probability: shown, confidence: confidenceLabel(shown) };
}

function buildCountPick(key, mu, targetPercent) {
  const chosen = chooseCountLine(mu, LINE_SETS[key], targetPercent);
  if (!chosen) return null;
  const model = rated(chosen.probability);
  return {
    key,
    side: chosen.side,
    line: chosen.line,
    label: sideWord(chosen.side) + " " + chosen.line + " " + COUNT_NAMES[key],
    probability: model.probability,
    confidence: model.confidence,
    model: model.probability,
    qualifies: chosen.qualifies,
    expected: roundCount(mu),
    marketId: SPORTY_IDS[key],
    outcomeId: chosen.side === "over" ? OVER_OUTCOME : UNDER_OUTCOME,
    specifier: "total=" + chosen.line,
    blended: false,
    quote: null,
  };
}

function statMarketsFromExpectedGoals(homeXG, awayXG, targetPercent = DEFAULT_TARGET) {
  const home = Number(homeXG);
  const away = Number(awayXG);
  if (!(home >= 0) || !(away >= 0)) return null;

  const keeper = goalkeeperSaveEachHalf(home, away);
  const yes = rated(keeper.yes);
  const no = rated(keeper.no);
  const counts = {};
  const means = {
    shots: expectedShots(home) + expectedShots(away),
    shotsOnTarget: expectedShotsOnTarget(home) + expectedShotsOnTarget(away),
    homeShots: expectedShots(home),
    awayShots: expectedShots(away),
    homeShotsOnTarget: expectedShotsOnTarget(home),
    awayShotsOnTarget: expectedShotsOnTarget(away),
    offsides: expectedOffsides(home) + expectedOffsides(away),
    homeOffsides: expectedOffsides(home),
    awayOffsides: expectedOffsides(away),
  };
  for (const key of Object.keys(means)) {
    counts[key] = buildCountPick(key, means[key], targetPercent);
  }

  return {
    limitation: LIMITATION,
    goalkeeperSaves: {
      yes: { ...yes, model: yes.probability },
      no: { ...no, model: no.probability },
      homeShotsOnTarget: roundCount(keeper.homeShotsOnTarget),
      awayShotsOnTarget: roundCount(keeper.awayShotsOnTarget),
      weakerShotsOnTarget: roundCount(keeper.weakerShotsOnTarget),
      blended: false,
      marketId: SPORTY_IDS.goalkeeperEachHalf,
      yesOutcomeId: YES_OUTCOME,
      noOutcomeId: NO_OUTCOME,
    },
    counts,
  };
}

function readPrice(event, marketId, specifier, outcomeId) {
  if (!event || !event.odds) return null;
  const value = Number(event.odds[marketId + "|" + (specifier || "") + "|" + outcomeId]);
  return value > 1 ? value : null;
}

function demarginPair(leftOdds, rightOdds) {
  const left = 1 / leftOdds;
  const right = 1 / rightOdds;
  const sum = left + right;
  if (!(sum > 0)) return null;
  return { left: left / sum, right: right / sum };
}

function blendPair(modelLeft, marketLeft, weight = MARKET_WEIGHT) {
  const w = Math.min(1, Math.max(0, weight));
  const left = (1 - w) * modelLeft + w * marketLeft;
  const right = (1 - w) * (1 - modelLeft) + w * (1 - marketLeft);
  const sum = left + right;
  return { left: left / sum, right: right / sum };
}

function goalkeeperPrices(event) {
  return {
    yes: readPrice(event, SPORTY_IDS.goalkeeperEachHalf, "", YES_OUTCOME),
    no: readPrice(event, SPORTY_IDS.goalkeeperEachHalf, "", NO_OUTCOME),
  };
}

function applyEventToStatMarkets(stats, event) {
  if (!stats) return stats;
  const next = {
    ...stats,
    goalkeeperSaves: { ...stats.goalkeeperSaves },
    counts: { ...stats.counts },
  };

  const prices = goalkeeperPrices(event);
  if (prices.yes && prices.no) {
    const market = demarginPair(prices.yes, prices.no);
    const modelYes = stats.goalkeeperSaves.yes.model / 100;
    const blended = blendPair(modelYes, market.left);
    const yes = rated(blended.left);
    const no = rated(blended.right);
    next.goalkeeperSaves = {
      ...stats.goalkeeperSaves,
      yes: { ...yes, model: stats.goalkeeperSaves.yes.model },
      no: { ...no, model: stats.goalkeeperSaves.no.model },
      blended: true,
      yesOdds: prices.yes,
      noOdds: prices.no,
    };
  } else {
    next.goalkeeperSaves = {
      ...stats.goalkeeperSaves,
      yesOdds: prices.yes,
      noOdds: prices.no,
    };
  }

  for (const key of Object.keys(next.counts)) {
    const pick = stats.counts[key];
    if (!pick) continue;
    const over = readPrice(event, pick.marketId, pick.specifier, OVER_OUTCOME);
    const under = readPrice(event, pick.marketId, pick.specifier, UNDER_OUTCOME);
    const odds = pick.side === "over" ? over : under;
    let blended = false;
    let probability = pick.model;
    let confidence = pick.confidence;
    let quote = null;
    if (over && under) {
      const market = demarginPair(over, under);
      const marketP = pick.side === "over" ? market.left : market.right;
      const mixed = blendPair(pick.model / 100, marketP);
      const shown = rated(mixed.left);
      probability = shown.probability;
      confidence = shown.confidence;
      blended = true;
      quote = {
        odds,
        implied: roundPct(marketP),
      };
    } else if (odds) {
      quote = { odds, implied: null };
    }
    next.counts[key] = { ...pick, probability, confidence, blended, quote };
  }

  return next;
}

module.exports = {
  GOALS_PER_SHOT_ON_TARGET,
  SHOTS_ON_TARGET_PER_SHOT,
  OFFSIDES_PER_GOAL,
  FIRST_HALF_SHARE,
  MARKET_WEIGHT,
  DEFAULT_TARGET,
  SPORTY_IDS,
  LINE_SETS,
  LIMITATION,
  COUNT_NAMES,
  poissonCdf,
  expectedShots,
  expectedShotsOnTarget,
  expectedOffsides,
  goalkeeperSaveEachHalf,
  chooseCountLine,
  statMarketsFromExpectedGoals,
  applyEventToStatMarkets,
  goalkeeperPrices,
  readPrice,
};
