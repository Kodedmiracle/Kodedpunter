import { sameMatch } from "./sportyNames.js";
import {
  statMarketsFromExpectedGoals,
  applyEventToStatMarkets,
} from "./engine/statMarkets.cjs";

export function withStatMarkets(match, events) {
  const xg = match && match.prediction && match.prediction.expectedGoals;
  if (!xg || !(Number(xg.home) >= 0) || !(Number(xg.away) >= 0)) return match;
  let stats = statMarketsFromExpectedGoals(Number(xg.home), Number(xg.away));
  const event = (events || []).find((item) =>
    sameMatch(match.homeTeam, match.awayTeam, item.home, item.away)
  );
  if (event) stats = applyEventToStatMarkets(stats, event);
  return {
    ...match,
    prediction: {
      ...match.prediction,
      statMarkets: stats,
    },
  };
}

export function withStatMarketsList(matches, events) {
  return (matches || []).map((match) => withStatMarkets(match, events));
}

const COUNT_ICONS = {
  shots: "🎯",
  shotsOnTarget: "🎯",
  homeShots: "🏠",
  awayShots: "✈️",
  homeShotsOnTarget: "🏠",
  awayShotsOnTarget: "✈️",
  offsides: "🚩",
  homeOffsides: "🏠",
  awayOffsides: "✈️",
};

const HEADLINE_COUNTS = ["shots", "shotsOnTarget", "offsides"];

export function statPills(prediction) {
  const stats = prediction && prediction.statMarkets;
  if (!stats || !stats.goalkeeperSaves || !stats.counts) return [];
  const gk = stats.goalkeeperSaves;
  const pills = ["yes", "no"].map((side) => ({
    key: "gk_" + side,
    leanKey: "Each GK 1+ save each half " + (side === "yes" ? "Yes" : "No"),
    label: "GK save each half " + (side === "yes" ? "Yes" : "No"),
    icon: "🧤",
    data: gk[side],
    sporty: {
      marketId: gk.marketId,
      outcomeId: side === "yes" ? gk.yesOutcomeId : gk.noOutcomeId,
    },
    headline: false,
  }));
  const lean = gk.yes.probability >= gk.no.probability ? "gk_yes" : "gk_no";
  for (const pill of pills) {
    if (pill.key === lean) pill.headline = true;
  }
  for (const key of Object.keys(COUNT_ICONS)) {
    const pick = stats.counts[key];
    if (!pick) continue;
    pills.push({
      key,
      leanKey: pick.label,
      label: pick.label,
      icon: COUNT_ICONS[key],
      data: { probability: pick.probability, confidence: pick.confidence },
      sporty: {
        marketId: pick.marketId,
        outcomeId: pick.outcomeId,
        specifier: pick.specifier,
      },
      headline: HEADLINE_COUNTS.includes(key),
      quote: pick.quote,
      blended: pick.blended,
      expected: pick.expected,
    });
  }
  return pills;
}
