// Public SportyBet Nigeria basketball board. No login.
// Market ids were checked against live NBA and NCAAB events:
// 219 winner, 223 spread, 225 total, 227/228 team totals,
// 60 first-half 1x2, 68 first-half total, 235/236 first quarter,
// 290 winning margin, 768/772/770 player points, rebounds, assists.

const { parseSportyEvent } = require("./markets.cjs");
const { parsePlayerLadders } = require("./playerProps.cjs");

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/122.0.0.0 Mobile Safari/537.36",
  Accept: "application/json",
  Referer: "https://www.sportybet.com/ng/sport/basketball",
  Origin: "https://www.sportybet.com",
};

const TEAM_MARKETS = "219,223,225,227,228,60,68,235,236,290";
const PLAYER_MARKETS = "768,770,772";

function keepLeague(name) {
  const text = String(name || "");
  if (/women/i.test(text)) return false;
  if (text === "NBA") return true;
  if (/^NCAA\b/i.test(text)) return true;
  return false;
}

function listUrl(marketId, pageNum) {
  return (
    "https://www.sportybet.com/api/ng/factsCenter/pcUpcomingEvents" +
    "?sportId=sr:sport:2&marketId=" +
    marketId +
    "&pageSize=100&option=1&pageNum=" +
    pageNum +
    "&_t=" +
    Date.now()
  );
}

async function fetchPage(marketId, pageNum) {
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 3000));
    const res = await fetch(listUrl(marketId, pageNum), { headers: HEADERS });
    if (!res.ok) {
      last = new Error("SportyBet HTTP " + res.status);
      continue;
    }
    const json = await res.json();
    if (json.bizCode === 19411) {
      last = new Error("SportyBet rate limit");
      last.status = 429;
      continue;
    }
    if (json.bizCode !== 10000) {
      throw new Error("SportyBet bizCode " + json.bizCode);
    }
    return (json.data && json.data.tournaments) || [];
  }
  throw last || new Error("SportyBet request failed");
}

async function fetchSportyBasketball() {
  const byId = new Map();
  for (let page = 1; page <= 3; page++) {
    let tours = [];
    try {
      tours = await fetchPage(TEAM_MARKETS, page);
    } catch (err) {
      if (page === 1) throw err;
      break;
    }
    if (!tours.length) break;
    for (const tour of tours) {
      if (!keepLeague(tour.name)) continue;
      for (const ev of tour.events || []) {
        if (!ev || !ev.eventId || byId.has(ev.eventId)) continue;
        byId.set(ev.eventId, parseSportyEvent(ev, tour.name));
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  for (let page = 1; page <= 3; page++) {
    let tours = [];
    try {
      tours = await fetchPage(PLAYER_MARKETS, page);
    } catch (err) {
      console.log("Player props feed skipped:", err.message);
      break;
    }
    if (!tours.length) break;
    for (const tour of tours) {
      if (!keepLeague(tour.name)) continue;
      for (const ev of tour.events || []) {
        const book = byId.get(ev.eventId);
        const ladders = parsePlayerLadders(ev.markets || []);
        if (book) book.players = ladders;
        else if (ladders.length) {
          const created = parseSportyEvent(ev, tour.name);
          created.players = ladders;
          byId.set(ev.eventId, created);
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  return Array.from(byId.values());
}

async function loadSportyBooks() {
  try {
    const books = await fetchSportyBasketball();
    console.log("SportyBet basketball events matched to the feed:", books.length);
    return books;
  } catch (err) {
    console.log("SportyBet lines unavailable:", err.message);
    return [];
  }
}

module.exports = {
  fetchSportyBasketball,
  loadSportyBooks,
  keepLeague,
  TEAM_MARKETS,
  PLAYER_MARKETS,
};
