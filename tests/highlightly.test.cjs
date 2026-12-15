const test = require("node:test");
const assert = require("node:assert/strict");
const {
  highlightlyGet,
  configureHighlightly,
  highlightlyUsage,
  isQuotaError,
} = require("../src/basketball/highlightly.cjs");

function response(status, body, headers) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get(name) {
        return headers ? headers[name.toLowerCase()] : null;
      },
    },
    json: async () => body,
  };
}

test("a 429 is retried, then the body is returned", async () => {
  configureHighlightly({ budget: 5 });
  let calls = 0;
  const body = await highlightlyGet("/standings", {
    waits: [0, 0, 0],
    sleep: async () => {},
    fetch: async () => {
      calls++;
      if (calls < 3) return response(429, {}, { "x-ratelimit-requests-remaining": "12" });
      return response(200, { ok: true }, { "x-ratelimit-requests-remaining": "11" });
    },
  });
  assert.equal(body.ok, true);
  assert.equal(calls, 3);
  assert.equal(highlightlyUsage().used, 1);
});

test("a daily remainder of zero is not retried", async () => {
  configureHighlightly({ budget: 5 });
  let calls = 0;
  await assert.rejects(
    () =>
      highlightlyGet("/standings?leagueType=NBA&abbreviation=EAST&limit=20", {
        waits: [0, 0, 0, 0],
        sleep: async () => {},
        fetch: async () => {
          calls++;
          return response(429, {}, { "x-ratelimit-requests-remaining": "0" });
        },
      }),
    (err) => {
      assert.equal(isQuotaError(err), true);
      assert.match(err.message, /HTTP 429/);
      return true;
    }
  );
  assert.equal(calls, 1);
});

test("the per-run budget stops further calls", async () => {
  configureHighlightly({ budget: 1 });
  const fetch = async () => response(200, { ok: true }, {});
  await highlightlyGet("/standings", { waits: [0], sleep: async () => {}, fetch });
  await assert.rejects(
    () => highlightlyGet("/standings", { waits: [0], sleep: async () => {}, fetch }),
    (err) => err.code === "BUDGET"
  );
});
