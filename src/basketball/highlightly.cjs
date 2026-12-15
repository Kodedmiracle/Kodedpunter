// One Highlightly client for the generators and for settlement.
//
// The published Basic plan is 100 requests per day. A plan bought on
// Highlightly resets at midnight UTC. This client keeps a single run well
// under that, retries a 429 that is only a short throttle, and stops at once
// when the daily remainder is already zero.

const BASE = "https://nba.highlightly.net";
const DEFAULT_BUDGET = Number(process.env.HIGHLIGHTLY_RUN_BUDGET || 28);
const DEFAULT_WAITS = [0, 4000, 12000, 30000];

let used = 0;
let budget = DEFAULT_BUDGET;
let remaining = null;

function configureHighlightly(options) {
  const opts = options || {};
  used = 0;
  remaining = null;
  budget = opts.budget != null ? opts.budget : DEFAULT_BUDGET;
}

function highlightlyUsage() {
  return { used, budget, remaining };
}

function isQuotaError(err) {
  return !!(err && (err.status === 429 || err.code === "QUOTA" || err.code === "BUDGET"));
}

function quotaError(path) {
  const err = new Error(path + " → HTTP 429");
  err.status = 429;
  err.code = "QUOTA";
  return err;
}

function budgetError() {
  const err = new Error("Highlightly per-run budget of " + budget + " reached");
  err.code = "BUDGET";
  err.status = 429;
  return err;
}

async function highlightlyGet(path, deps) {
  const fetchImpl = (deps && deps.fetch) || fetch;
  const sleep = (deps && deps.sleep) || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const waits = (deps && deps.waits) || DEFAULT_WAITS;
  if (used >= budget) throw budgetError();
  if (remaining === 0) throw quotaError(path);

  let last = quotaError(path);
  for (let attempt = 0; attempt < waits.length; attempt++) {
    if (waits[attempt]) {
      console.log("Highlightly 429, waiting", waits[attempt] + "ms before", path);
      await sleep(waits[attempt]);
    }
    const res = await fetchImpl(BASE + path, {
      headers: { "x-rapidapi-key": process.env.HIGHLIGHTLY_API_KEY || "" },
    });
    const leftHeader = res.headers && res.headers.get && res.headers.get("x-ratelimit-requests-remaining");
    const limitHeader = res.headers && res.headers.get && res.headers.get("x-ratelimit-requests-limit");
    if (leftHeader != null && leftHeader !== "" && Number.isFinite(Number(leftHeader))) {
      remaining = Number(leftHeader);
    }
    if (res.status === 429) {
      last = quotaError(path);
      if (limitHeader) console.log("Highlightly quota", remaining, "of", limitHeader, "remaining");
      if (remaining === 0) break;
      continue;
    }
    used++;
    if (!res.ok) {
      const err = new Error(path + " → HTTP " + res.status);
      err.status = res.status;
      throw err;
    }
    if (remaining != null && used === 1) {
      console.log("Highlightly requests remaining:", remaining, limitHeader ? "of " + limitHeader : "");
    }
    return res.json();
  }
  used++;
  throw last;
}

module.exports = {
  highlightlyGet,
  configureHighlightly,
  highlightlyUsage,
  isQuotaError,
  DEFAULT_BUDGET,
};
