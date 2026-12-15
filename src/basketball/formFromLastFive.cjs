// formFromLastFive.cjs — shared by NBA / NCAAB generators

function sumQuarters(arr) {
  if (typeof arr === "number" && Number.isFinite(arr)) return arr;
  if (typeof arr === "string" && arr.trim() && Number.isFinite(Number(arr))) return Number(arr);
  if (!Array.isArray(arr)) return null;
  let s = 0;
  for (const x of arr) {
    const n = Number(x);
    if (!Number.isFinite(n)) return null;
    s += n;
  }
  return s;
}

function periodShares(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const nums = [];
  for (const value of arr) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    nums.push(n);
  }
  const all = nums.reduce((sum, n) => sum + n, 0);
  if (!(all > 0)) return null;
  const halfPts = nums.length >= 4 ? nums[0] + nums[1] : nums[0];
  return {
    halfShare: halfPts / all,
    quarterShare: nums.length >= 4 ? nums[0] / all : null,
  };
}

function scorePair(game) {
  const state = game && game.state;
  const score = state && state.score;
  let home = score && sumQuarters(score.homeTeam);
  let away = score && sumQuarters(score.awayTeam);
  if (home == null) home = sumQuarters(game.homeScore);
  if (away == null) away = sumQuarters(game.awayScore);
  if (home == null && score) home = sumQuarters(score.home);
  if (away == null && score) away = sumQuarters(score.away);
  if (home == null || away == null) return null;
  return { home, away };
}

/** From Highlightly last-five payload (array of matches). */
function formFromLastFive(teamId, games) {
  const rows = Array.isArray(games) ? games : games && games.data;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  let scored = 0;
  let conceded = 0;
  let n = 0;
  let wins = 0;
  let last = 0;
  let halfSum = 0;
  let halfN = 0;
  let quarterSum = 0;
  let quarterN = 0;
  const recent = [];

  for (const g of rows) {
    const homeId = g.homeTeam && g.homeTeam.id;
    const awayId = g.awayTeam && g.awayTeam.id;
    const pair = scorePair(g);
    if (!pair) continue;

    let forPts;
    let againstPts;
    if (homeId === teamId) {
      forPts = pair.home;
      againstPts = pair.away;
    } else if (awayId === teamId) {
      forPts = pair.away;
      againstPts = pair.home;
    } else continue;

    scored += forPts;
    conceded += againstPts;
    n++;
    const state = g.state;
    const score = state && state.score;
    const raw =
      homeId === teamId
        ? (score && score.homeTeam) || g.homeScore || (score && score.home)
        : (score && score.awayTeam) || g.awayScore || (score && score.away);
    const shares = periodShares(raw);
    if (shares) {
      halfSum += shares.halfShare;
      halfN++;
      if (shares.quarterShare != null) {
        quarterSum += shares.quarterShare;
        quarterN++;
      }
    }
    if (forPts > againstPts) wins++;
    const playedAt = new Date(g.date).getTime();
    if (Number.isFinite(playedAt)) last = Math.max(last, playedAt);
    recent.push({
      date: g.date,
      for: forPts,
      against: againstPts,
      opp:
        homeId === teamId
          ? (g.awayTeam && (g.awayTeam.displayName || g.awayTeam.name)) || "?"
          : (g.homeTeam && (g.homeTeam.displayName || g.homeTeam.name)) || "?",
    });
  }

  if (n === 0) return null;
  return {
    games: n,
    n,
    ppg: Math.round((scored / n) * 10) / 10,
    oppPpg: Math.round((conceded / n) * 10) / 10,
    wins,
    last,
    recent,
    halfShare: halfN ? halfSum / halfN : null,
    halfGames: halfN,
    quarterShare: quarterN ? quarterSum / quarterN : null,
    quarterGames: quarterN,
  };
}

function blendPpg(seasonPpg, form, seasonW, formW) {
  if (!form) return seasonPpg;
  return (
    Math.round((seasonW * seasonPpg + formW * form.ppg) * 10) / 10
  );
}

function blendOpp(seasonOpp, form, seasonW, formW) {
  if (!form) return seasonOpp;
  return (
    Math.round((seasonW * seasonOpp + formW * form.oppPpg) * 10) / 10
  );
}

module.exports = {
  formFromLastFive,
  blendPpg,
  blendOpp,
  sumQuarters,
  periodShares,
};
