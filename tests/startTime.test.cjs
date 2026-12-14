const test = require("node:test");
const assert = require("node:assert/strict");
const { toIsoUtc } = require("../src/basketball/startTime.cjs");

test("a game start is stored as ISO UTC", () => {
  assert.equal(toIsoUtc("2026-12-14T21:00:00+01:00"), "2026-12-14T20:00:00.000Z");
  assert.equal(toIsoUtc("2026-12-14T20:00:00.000Z"), "2026-12-14T20:00:00.000Z");
  assert.equal(toIsoUtc(""), null);
  assert.equal(toIsoUtc(null), null);
  assert.equal(toIsoUtc(undefined), null);
  assert.equal(toIsoUtc("not-a-date"), null);
});
