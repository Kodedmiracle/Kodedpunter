import test from "node:test";
import assert from "node:assert/strict";
import {
  formatKickoff,
  hasKickedOff,
  isUpcoming,
  isWatToday,
  splitTodayAndUpcoming,
  watCalendarDate,
} from "../src/kickoff.js";

test("a kickoff in the past counts as started", () => {
  const now = Date.parse("2026-11-26T12:00:00Z");
  assert.equal(hasKickedOff("2026-11-26T11:00:00Z", now), true);
  assert.equal(hasKickedOff("2026-11-26T13:00:00Z", now), false);
  assert.equal(isUpcoming("2026-11-26T13:00:00Z", now), true);
  assert.equal(hasKickedOff("", now), false);
  assert.equal(hasKickedOff("not-a-date", now), false);
});

test("West Africa Time today matches football's UTC+1 calendar day", () => {
  const now = Date.parse("2026-12-14T23:30:00Z");
  assert.equal(watCalendarDate(now), "2026-12-15");
  assert.equal(isWatToday("2026-12-15T20:00:00Z", now), true);
  assert.equal(isWatToday("2026-12-14T22:30:00Z", now), false);
  assert.equal(isWatToday("2026-12-15T23:30:00Z", now), false);
  assert.equal(isWatToday("", now), false);
  assert.equal(isWatToday("not-a-date", now), false);
  assert.equal(isWatToday(null, now), false);
});

test("formatKickoff uses the same local date and time as the football card", () => {
  const kickoff = "2026-12-15T20:00:00Z";
  const d = new Date(kickoff);
  const expected =
    d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    " \u00b7 " +
    d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  assert.equal(formatKickoff(kickoff), expected);
  assert.equal(formatKickoff(""), "");
  assert.equal(formatKickoff("not-a-date"), "");
  assert.equal(formatKickoff(null), "");
});

test("games split into today and later, and a missing time stays visible", () => {
  const now = Date.parse("2026-12-14T23:30:00Z");
  const games = [
    { matchId: "started", kickoff: "2026-12-14T22:00:00Z" },
    { matchId: "today-late", kickoff: "2026-12-15T21:00:00Z" },
    { matchId: "today-early", kickoff: "2026-12-14T23:45:00Z" },
    { matchId: "later", kickoff: "2026-12-16T18:00:00Z" },
    { matchId: "no-time", kickoff: null },
    { matchId: "bad-time", kickoff: "not-a-date" },
  ];
  const split = splitTodayAndUpcoming(games, now);
  assert.deepEqual(
    split.today.map((g) => g.matchId),
    ["today-early", "today-late"]
  );
  assert.deepEqual(
    split.upcoming.map((g) => g.matchId),
    ["later", "no-time", "bad-time"]
  );
});
