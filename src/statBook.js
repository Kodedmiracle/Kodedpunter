import { sameMatch } from "./sportyNames.js";
import { hasKickedOff } from "./kickoff.js";
import { belowTargetText } from "./handicapBook.js";
import {
  SPORTY_IDS,
  statMarketsFromExpectedGoals,
  applyEventToStatMarkets,
  goalkeeperPrices,
} from "./engine/statMarkets.cjs";

// Dropdown entries for Book Today's Games. Handicap and the older goal
// markets stay where they are; these are extra options beside them.
export const STAT_OPTIONS = [
  {
    key: "gk_yes",
    label: "Each GK 1+ save each half — Yes",
    group: "Goalkeeper saves",
    kind: "gk",
    side: "yes",
  },
  {
    key: "gk_no",
    label: "Each GK 1+ save each half — No",
    group: "Goalkeeper saves",
    kind: "gk",
    side: "no",
  },
  { key: "shots", label: "Total shots", group: "Shots", kind: "count", count: "shots" },
  {
    key: "shots_on_target",
    label: "Shots on target",
    group: "Shots",
    kind: "count",
    count: "shotsOnTarget",
  },
  { key: "home_shots", label: "Home team shots", group: "Shots", kind: "count", count: "homeShots" },
  { key: "away_shots", label: "Away team shots", group: "Shots", kind: "count", count: "awayShots" },
  {
    key: "home_sot",
    label: "Home team shots on target",
    group: "Shots",
    kind: "count",
    count: "homeShotsOnTarget",
  },
  {
    key: "away_sot",
    label: "Away team shots on target",
    group: "Shots",
    kind: "count",
    count: "awayShotsOnTarget",
  },
  { key: "offsides", label: "Total offsides", group: "Offsides", kind: "count", count: "offsides" },
  {
    key: "home_offsides",
    label: "Home team offsides",
    group: "Offsides",
    kind: "count",
    count: "homeOffsides",
  },
  {
    key: "away_offsides",
    label: "Away team offsides",
    group: "Offsides",
    kind: "count",
    count: "awayOffsides",
  },
];

export function statOptionGroups() {
  const groups = [];
  for (const option of STAT_OPTIONS) {
    let group = groups.find((item) => item.name === option.group);
    if (!group) {
      group = { name: option.group, options: [] };
      groups.push(group);
    }
    group.options.push(option);
  }
  return groups;
}

export function emptyStatMessage(missed, minProb, label) {
  const notPriced = missed.filter((x) => x.includes("not priced")).length;
  const below = missed.filter((x) => x.includes("is below")).length;
  const unlisted = missed.filter((x) => !x.includes("(")).length;
  const noModel = missed.filter((x) => x.includes("no model data")).length;
  return (
    "No match qualified for " +
    label +
    ". " +
    (notPriced ? notPriced + " not priced on SportyBet. " : "") +
    (below ? below + " below " + minProb + "%. " : "") +
    (unlisted ? unlisted + " not listed on SportyBet. " : "") +
    (noModel ? noModel + " had no model data. " : "") +
    "Try another market" +
    (below ? " or a lower percentage" : "") +
    "."
  );
}

function teamName(match, countKey) {
  if (countKey.startsWith("home")) return match.homeTeam;
  if (countKey.startsWith("away")) return match.awayTeam;
  return null;
}

function countBookingLabel(match, pick) {
  const team = teamName(match, pick.key);
  if (!team) return pick.label;
  const noun = pick.key.includes("ShotsOnTarget") || pick.key.includes("shotsOnTarget")
    ? "shots on target"
    : pick.key.includes("Offside") || pick.key.includes("offside")
      ? "offsides"
      : "shots";
  const word = pick.side === "over" ? "Over" : "Under";
  return team + " " + word + " " + pick.line + " " + noun;
}

export function statOutcomesForMatches(matches, events, option, targetPercent, now = Date.now()) {
  const outcomes = [];
  const missed = [];
  const labels = [];
  let combined = 1;
  const target = Number(targetPercent);

  for (const match of matches || []) {
    const label = match.homeTeam + " vs " + match.awayTeam;
    if (hasKickedOff(match.kickoff, now)) {
      missed.push(label + " (already kicked off)");
      continue;
    }

    const xg = match.prediction && match.prediction.expectedGoals;
    if (!xg || !(Number(xg.home) >= 0) || !(Number(xg.away) >= 0)) {
      missed.push(label + " (no model data)");
      continue;
    }

    const model = statMarketsFromExpectedGoals(Number(xg.home), Number(xg.away), target);
    const event = (events || []).find((item) =>
      sameMatch(match.homeTeam, match.awayTeam, item.home, item.away)
    );
    const stats = event ? applyEventToStatMarkets(model, event) : model;

    if (option.kind === "gk") {
      const side = stats.goalkeeperSaves[option.side];
      if (side.probability < target) {
        missed.push(label + " (" + belowTargetText(side.probability / 100, target) + ")");
        continue;
      }
      if (!event) {
        missed.push(label);
        continue;
      }
      const prices = goalkeeperPrices(event);
      const odds = prices[option.side];
      if (!odds) {
        missed.push(label + " (not priced on SportyBet)");
        continue;
      }
      combined *= odds;
      labels.push(label + " " + (option.side === "yes" ? "Yes" : "No"));
      outcomes.push({
        eventId: event.eventId,
        marketId: SPORTY_IDS.goalkeeperEachHalf,
        outcomeId: option.side === "yes" ? "74" : "76",
      });
      continue;
    }

    const pick = stats.counts[option.count];
    if (!pick || !pick.qualifies) {
      const best = pick ? pick.model : 0;
      missed.push(label + " (" + belowTargetText(best / 100, target) + ")");
      continue;
    }
    if (!event) {
      missed.push(label);
      continue;
    }
    const odds = pick.quote && pick.quote.odds;
    if (!odds) {
      missed.push(label + " (" + pick.label + " not priced on SportyBet)");
      continue;
    }
    combined *= odds;
    labels.push(countBookingLabel(match, pick));
    outcomes.push({
      eventId: event.eventId,
      marketId: pick.marketId,
      outcomeId: pick.outcomeId,
      specifier: pick.specifier,
    });
  }

  return { outcomes, missed, labels, combined };
}
