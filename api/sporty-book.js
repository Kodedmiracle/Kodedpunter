import { oddsKey } from "../src/sportyOddsKey.js";

const SHARE_URL =
  "https://www.sportybet.com/api/ng/orders/share?throwInvalidEvent=true";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/122.0.0.0 Mobile Safari/537.36",
  Referer: "https://www.sportybet.com/ng/",
  Origin: "https://www.sportybet.com",
  Accept: "application/json, text/plain, */*",
};

function handicapSpecifiers() {
  const euro = new Set();
  const asian = new Set();
  for (let n = 1; n <= 5; n++) {
    euro.add("hcp=" + n + ":0");
    euro.add("hcp=0:" + n);
    const half = n - 0.5;
    asian.add("hcp=" + half);
    asian.add("hcp=-" + half);
  }
  return { euro, asian };
}

const HCP_SPECS = handicapSpecifiers();

const FOOTBALL = {
  sportId: "sr:sport:1",
  // 800829 each GK 1+ save each half. 900393/900394 shots on target and shots,
  // 900546/900547/900552/900553 team shots, 900396/900568/900569 offsides.
  marketId: "1,18,10,29,68,547,14,16,800829,900393,900394,900396,900546,900547,900552,900553,900568,900569",
  referer: "https://www.sportybet.com/ng/sport/football",
  keepLines: new Set(["", "total=0.5", "total=1.5", "total=2.5", "total=3.5", "total=4.5"]),
  keepBy: {
    "68": new Set(["total=1.5", "total=2.5", "total=3.5"]),
    "547": new Set(["total=4.5"]),
    // 14 = European 3-way handicap, 16 = Asian handicap (2-way).
    "14": HCP_SPECS.euro,
    "16": HCP_SPECS.asian,
  },
};

const BASKETBALL = {
  sportId: "sr:sport:2",
  // Checked on live NBA and NCAAB events, December 2026:
  // 219 winner, 223 spread, 225 total, 227/228 team totals,
  // 60 first-half winner, 68 first-half total, 235/236 first quarter,
  // 290 winning margin, 768/772/770 player points, rebounds, assists.
  marketId: "219,223,225,227,228,60,68,235,236,290,768,770,772",
  referer: "https://www.sportybet.com/ng/sport/basketball",
  keepLines: null,
};

const BASKETBALL_TOURNAMENTS = [
  { id: "sr:tournament:132", name: "NBA" },
  { id: "sr:tournament:648", name: "NCAA, Regular Season" },
];

function keepBasketballLeague(name) {
  const text = String(name || "");
  if (/women/i.test(text)) return false;
  if (text === "NBA") return true;
  if (/^NCAA\b/i.test(text)) return true;
  return false;
}

function oddsFor(ev, keepLines, keepBy) {
  const out = {};
  for (const m of ev.markets || []) {
    const spec = m.specifier || "";
    if (keepLines && m.id === "18" && !keepLines.has(spec)) continue;
    if (keepBy && keepBy[m.id] && !keepBy[m.id].has(spec)) continue;
    for (const o of m.outcomes || []) {
      if (o.isActive !== 1) continue;
      const v = parseFloat(o.odds);
      if (v > 1) out[oddsKey(m.id, spec, o.id)] = v;
    }
  }
  return out;
}

function listUrl(cfg, pageNum, tournamentId) {
  const tournament = tournamentId
    ? "&tournamentId=" + encodeURIComponent(tournamentId)
    : "&option=1";
  return (
    "https://www.sportybet.com/api/ng/factsCenter/pcUpcomingEvents" +
    "?sportId=" +
    cfg.sportId +
    "&marketId=" +
    cfg.marketId +
    "&pageSize=100" +
    tournament +
    "&pageNum=" +
    pageNum +
    "&_t=" +
    Date.now()
  );
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      const sport = (req.query.sport || "football").toLowerCase();
      const cfg = sport === "basketball" || sport === "nba" ? BASKETBALL : FOOTBALL;
      const headers = { ...HEADERS, Referer: cfg.referer };

      const events = [];
      const seen = new Set();
      const tours = cfg === BASKETBALL ? BASKETBALL_TOURNAMENTS : [null];
      const pages = cfg === BASKETBALL ? 3 : 12;

      for (const tourPick of tours) {
      for (let page = 1; page <= pages; page++) {
        const r = await fetch(listUrl(cfg, page, tourPick && tourPick.id), { headers });
        const json = await r.json();
        if (json.bizCode !== 10000) continue;
        const blocks = json.data.tournaments || [];
        if (!blocks.length) break;
        for (const tour of blocks) {
          for (const ev of tour.events || []) {
            if (seen.has(ev.eventId)) continue;
            if (cfg === BASKETBALL && !keepBasketballLeague(tour.name || (tourPick && tourPick.name))) continue;
            seen.add(ev.eventId);
            events.push({
              eventId: ev.eventId,
              league: tour.name,
              home: ev.homeTeamName,
              away: ev.awayTeamName,
              start: ev.estimateStartTime,
              odds: oddsFor(ev, cfg.keepLines, cfg.keepBy),
              marketsRaw: (cfg.keepRaw ? ev.markets || [] : []).map((m) => ({
                id: m.id,
                specifier: m.specifier || "",
                outcomes: (m.outcomes || [])
                  .filter((o) => o.isActive === 1)
                  .map((o) => ({ id: o.id, desc: o.desc || o.name, odds: o.odds })),
              })),
            });
          }
        }
      }
      }

      return res.status(200).json({
        ok: true,
        sport,
        count: events.length,
        events,
      });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const outcomes = body.outcomes;
      if (!Array.isArray(outcomes) || outcomes.length === 0) {
        return res.status(400).json({ ok: false, message: "outcomes array required" });
      }
      const r = await fetch(SHARE_URL, {
        method: "POST",
        headers: { ...HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({ selections: outcomes }),
      });
      const json = await r.json();
      if (json.bizCode !== 10000 || !json.data || !json.data.shareCode) {
        return res.status(502).json({
          ok: false,
          message: json.message || "SportyBet did not return a code",
          bizCode: json.bizCode,
        });
      }
      return res.status(200).json({
        ok: true,
        shareCode: json.data.shareCode,
        shareURL:
          json.data.shareURL ||
          "https://www.sportybet.com/ng/?shareCode=" + json.data.shareCode,
      });
    }

    return res.status(405).json({ ok: false, message: "GET or POST only" });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message });
  }
}
