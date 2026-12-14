// A match has kicked off when its start time is now or earlier.
// Missing or unreadable times are treated as still upcoming so a blank
// field does not hide an otherwise valid fixture.

// West Africa Time is UTC+1 year-round. Football's Today filter uses this
// fixed offset, and basketball uses the same day boundary.
export const WAT_OFFSET_MS = 60 * 60 * 1000;

export function hasKickedOff(kickoff, now = Date.now()) {
  if (!kickoff) return false;
  const t = new Date(kickoff).getTime();
  return Number.isFinite(t) && t <= now;
}

export function isUpcoming(kickoff, now = Date.now()) {
  return !hasKickedOff(kickoff, now);
}

export function watCalendarDate(instant) {
  if (instant == null || instant === "") return null;
  const t = new Date(instant).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + WAT_OFFSET_MS).toISOString().slice(0, 10);
}

export function isWatToday(kickoff, now = Date.now()) {
  const day = watCalendarDate(kickoff);
  if (!day) return false;
  return day === watCalendarDate(now);
}

// Same date and clock the football match card prints. The browser's local
// zone is used, so a phone set to West Africa Time shows WAT.
export function formatKickoff(kickoff) {
  if (!kickoff) return "";
  const d = new Date(kickoff);
  if (!Number.isFinite(d.getTime())) return "";
  const date = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return date + " \u00b7 " + time;
}

function kickoffMs(kickoff) {
  if (kickoff == null || kickoff === "") return Number.POSITIVE_INFINITY;
  const t = new Date(kickoff).getTime();
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

function byKickoff(a, b) {
  return kickoffMs(a && a.kickoff) - kickoffMs(b && b.kickoff);
}

// Started games are left out, matching the football lists. Games with no
// usable start time stay in upcoming so an older row is not dropped.
export function splitTodayAndUpcoming(games, now = Date.now()) {
  const today = [];
  const upcoming = [];
  for (const game of games || []) {
    if (!game || hasKickedOff(game.kickoff, now)) continue;
    if (isWatToday(game.kickoff, now)) today.push(game);
    else upcoming.push(game);
  }
  today.sort(byKickoff);
  upcoming.sort(byKickoff);
  return { today, upcoming };
}
