import { oddsKey } from "./sportyOddsKey.js";
import {
  normalizeNba,
  canonNba,
  teamMatch,
  sameNbaMatch,
} from "./basketball/teamNames.cjs";

export { normalizeNba, canonNba, teamMatch, sameNbaMatch };

export function resolveNbaMoneyline(pick, ev) {
  const direct =
    teamMatch(pick.homeTeam, ev.home) && teamMatch(pick.awayTeam, ev.away);
  const flipped =
    teamMatch(pick.homeTeam, ev.away) && teamMatch(pick.awayTeam, ev.home);
  if (!direct && !flipped) return null;
  const wantHome = pick.leanKey.indexOf("Home") === 0;
  if (direct) {
    return { marketId: "219", outcomeId: wantHome ? "4" : "5" };
  }
  return { marketId: "219", outcomeId: wantHome ? "5" : "4" };
}

function splitKey(key) {
  const parts = String(key).split("|");
  if (parts.length < 3) return null;
  return {
    marketId: parts[0],
    specifier: parts.slice(1, -1).join("|").replace(/~/g, "|"),
    outcomeId: parts[parts.length - 1],
  };
}

function linesForMarket(ev, marketId) {
  const found = new Map();
  for (const key of Object.keys(ev.odds || {})) {
    const parsed = splitKey(key);
    if (!parsed || parsed.marketId !== String(marketId)) continue;
    const match = /^total=([\d.]+)/.exec(parsed.specifier || "");
    if (!match) continue;
    const line = parseFloat(match[1]);
    if (!found.has(line)) found.set(line, parsed.specifier);
  }
  return Array.from(found.keys()).sort((a, b) => a - b);
}

/**
 * Closest total line to a projection, used only when a pick has no stored line.
 * 225 full game, 68 first half, 236 first quarter. 227/228 are team totals.
 */
export function resolveNbaTotal(ev, projected, marketId, preferSide) {
  const lines = linesForMarket(ev, marketId);
  if (!lines.length || !Number.isFinite(projected)) return null;

  let best = lines[0];
  let bestDist = Math.abs(lines[0] - projected);
  for (const line of lines) {
    const d = Math.abs(line - projected);
    if (d < bestDist) {
      best = line;
      bestDist = d;
    }
  }

  let side = preferSide;
  if (!side) side = projected >= best ? "Over" : "Under";

  return {
    marketId: String(marketId),
    specifier: "total=" + best,
    outcomeId: side === "Over" ? "12" : "13",
    line: best,
    side,
  };
}

export function moneylineOdds(ev, pick) {
  const lean = resolveNbaMoneyline(pick, ev);
  if (!lean || !ev.odds) return null;
  return ev.odds[oddsKey(lean.marketId, "", lean.outcomeId)] || null;
}

export function totalOdds(ev, resolved) {
  if (!resolved || !ev.odds) return null;
  return ev.odds[oddsKey(resolved.marketId, resolved.specifier, resolved.outcomeId)] || null;
}

function fromSporty(pick, ev) {
  const sporty = pick && pick.sporty;
  if (!sporty || !sporty.marketId || !sporty.outcomeId) return null;
  const payload = {
    eventId: ev.eventId,
    marketId: String(sporty.marketId),
    outcomeId: String(sporty.outcomeId),
  };
  if (sporty.specifier) payload.specifier = sporty.specifier;
  if (ev.odds && !ev.odds[oddsKey(payload.marketId, payload.specifier, payload.outcomeId)]) {
    return null;
  }
  return payload;
}

export function resolvePickToOutcome(pick, ev) {
  if (!pick || !ev) return null;
  const direct =
    teamMatch(pick.homeTeam, ev.home) && teamMatch(pick.awayTeam, ev.away);
  const flipped =
    teamMatch(pick.homeTeam, ev.away) && teamMatch(pick.awayTeam, ev.home);
  if (!direct && !flipped) return null;

  const stored = fromSporty(pick, ev);
  if (stored) return stored;

  const mt = pick.marketType || "moneyline";
  if (mt === "moneyline") {
    const lean = resolveNbaMoneyline(pick, ev);
    if (!lean) return null;
    return {
      eventId: ev.eventId,
      marketId: lean.marketId,
      outcomeId: lean.outcomeId,
    };
  }
  const marketId =
    mt === "total"
      ? "225"
      : mt === "1h_total"
        ? "68"
        : mt === "q1_total"
          ? "236"
          : null;
  if (!marketId) return null;
  const projected = Number(pick.projected);
  const side = pick.totalSide;
  const resolved = resolveNbaTotal(ev, projected, marketId, side);
  if (!resolved) return null;
  return {
    eventId: ev.eventId,
    marketId: resolved.marketId,
    outcomeId: resolved.outcomeId,
    specifier: resolved.specifier,
  };
}
