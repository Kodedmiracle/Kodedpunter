// Public SportyBet Nigeria basketball board. No login.
// The all-sport list only returns about 10 NCAA games (showViewAll). The full
// board is the tournament query: NBA sr:tournament:132, NCAAB sr:tournament:648.
// One process writes a short-lived cache so the college run does not hit the
// rate limit that wiped every NCAAB line.

const fs = require("fs");
const os = require("os");
const path = require("path");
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
const TOURNAMENTS = [
  { id: "sr:tournament:132", name: "NBA", markets: TEAM_MARKETS + "," + PLAYER_MARKETS },
  { id: "sr:tournament:648", name: "NCAA, Regular Season", markets: TEAM_MARKETS },
];
const CACHE = path.join(os.tmpdir(), "kodedpunter-sporty-basketball.json");
const CACHE_TTL_MS = 20 * 60 * 1000;

function listUrl(marketId, pageNum, tournamentId) {
  return (
    "https://www.sportybet.com/api/ng/factsCenter/pcUpcomingEvents" +
    "?sportId=sr:sport:2&marketId=" +
    marketId +
    "&tournamentId=" +
    encodeURIComponent(tournamentId) +
    "&pageSize=100&pageNum=" +
    pageNum +
    "&_t=" +
    Date.now()
  );
}

async function fetchPage(marketId, pageNum, tournamentId) {
  let last = null;
  const waits = [0, 5000, 12000, 25000];
  for (let attempt = 0; attempt < waits.length; attempt++) {
    if (waits[attempt]) await new Promise((r) => setTimeout(r, waits[attempt]));
    const res = await fetch(listUrl(marketId, pageNum, tournamentId), { headers: HEADERS });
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

function readCache() {
  try {
    const stat = fs.statSync(CACHE);
    if (Date.now() - stat.mtimeMs > CACHE_TTL_MS) return null;
    const rows = JSON.parse(fs.readFileSync(CACHE, "utf8"));
    if (!Array.isArray(rows) || !rows.length) return null;
    return rows;
  } catch (err) {
    return null;
  }
}

function writeCache(books) {
  try {
    fs.writeFileSync(CACHE, JSON.stringify(books));
  } catch (err) {
    console.log("SportyBet cache not written:", err.message);
  }
}

async function fetchTournament(tour) {
  const seen = new Set();
  const events = [];
  for (let page = 1; page <= 5; page++) {
    const tours = await fetchPage(tour.markets, page, tour.id);
    let added = 0;
    for (const block of tours) {
      for (const ev of block.events || []) {
        if (!ev || !ev.eventId || seen.has(ev.eventId)) continue;
        seen.add(ev.eventId);
        events.push(ev);
        added++;
      }
    }
    if (!added) break;
    if (page < 5) await new Promise((r) => setTimeout(r, 400));
  }
  return events;
}

async function fetchSportyBasketball() {
  const cached = readCache();
  if (cached) {
    console.log("SportyBet cache:", cached.length, "events");
    return cached;
  }
  const books = [];
  for (const tour of TOURNAMENTS) {
    let events = [];
    try {
      events = await fetchTournament(tour);
    } catch (err) {
      console.log(tour.name, "board skipped:", err.message);
      continue;
    }
    console.log(tour.name, "events", events.length);
    for (const ev of events) {
      const book = parseSportyEvent(ev, tour.name);
      book.players = parsePlayerLadders(ev.markets || []);
      books.push(book);
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  if (books.length) writeCache(books);
  return books;
}

async function loadSportyBooks() {
  try {
    const books = await fetchSportyBasketball();
    const props = books.reduce((n, book) => n + ((book.players && book.players.length) || 0), 0);
    console.log("SportyBet basketball events:", books.length, "· player ladders", props);
    return books;
  } catch (err) {
    console.log("SportyBet lines unavailable:", err.message);
    return [];
  }
}

module.exports = {
  fetchSportyBasketball,
  loadSportyBooks,
  TEAM_MARKETS,
  PLAYER_MARKETS,
  TOURNAMENTS,
  CACHE,
};
