import { sameMatch } from "./sportyNames.js";
import { hasKickedOff } from "./kickoff.js";
import {
  LINES,
  favouredSide,
  choosePositiveHandicap,
  europeanCoverProbability,
  europeanQuote,
} from "./engine/handicap.cjs";

// Same wording the other booking markets already show when nothing qualifies.
export function emptySlipMessage(missed, minProb) {
  const notOffered = missed.filter((x) => x.includes("not offered")).length;
  const below = missed.filter((x) => x.includes("is below")).length;
  return (
    "No match qualified. " +
      (notOffered ? notOffered + " not offered on SportyBet. " : "") +
      (below ? below + " below " + minProb + "%. " : "") +
      "Try another market" +
      (below ? " or a lower percentage" : "") +
      "."
  );
}

export function emptyHandicapMessage(missed, minProb) {
  const notPriced = missed.filter((x) => x.includes("not priced")).length;
  const below = missed.filter((x) => x.includes("is below")).length;
  const unlisted = missed.filter((x) => !x.includes("(")).length;
  const noModel = missed.filter((x) => x.includes("no model data")).length;
  return (
    "No match qualified for a handicap. " +
      (notPriced ? notPriced + " not priced on SportyBet. " : "") +
      (below ? below + " below " + minProb + "%. " : "") +
      (unlisted ? unlisted + " not listed on SportyBet. " : "") +
      (noModel ? noModel + " had no model data. " : "") +
      "Try another market" +
      (below ? " or a lower percentage" : "") +
      "."
  );
}

function teamName(match, side) {
  return side === "home" ? match.homeTeam : match.awayTeam;
}

// Floor to one decimal so a chance of 98.96% is not shown as "99% is below 99%".
export function belowTargetText(probability, target) {
  const shown = Math.floor(probability * 1000) / 10;
  return shown + "% is below " + target + "%";
}

export function handicapSummary(count, combined) {
  const noun = count === 1 ? "handicap" : "handicaps";
  return count + " " + noun + " · combined odds ~" + Number(combined).toFixed(2);
}

// One European handicap per match: the smallest +1..+5 on the side the
// model favours, and only when SportyBet prices that exact line.
export function handicapOutcomesForMatches(matches, events, targetPercent, now = Date.now()) {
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

    const matrix = match.prediction && match.prediction.scoreMatrix;
    const side = favouredSide(matrix);
    if (!side) {
      missed.push(label + " (no model data)");
      continue;
    }

    const pick = choosePositiveHandicap(matrix, side, target);
    if (!pick) {
      const best = europeanCoverProbability(matrix, side, LINES[LINES.length - 1]);
      missed.push(label + " (" + belowTargetText(best, target) + ")");
      continue;
    }

    const event = (events || []).find((item) =>
      sameMatch(match.homeTeam, match.awayTeam, item.home, item.away)
    );
    if (!event) {
      missed.push(label);
      continue;
    }

    const quote = europeanQuote(event, pick.side, pick.line);
    if (!quote) {
      missed.push(label + " (+" + pick.line + " not priced on SportyBet)");
      continue;
    }

    combined *= quote.odds;
    labels.push(teamName(match, pick.side) + " +" + pick.line);
    outcomes.push({
      eventId: event.eventId,
      marketId: quote.marketId,
      outcomeId: quote.outcomeId,
      specifier: quote.specifier,
    });
  }

  return { outcomes, missed, labels, combined };
}
