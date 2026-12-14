// Store a fixture start as ISO UTC. A missing or unreadable value stays null
// so the page can still list the game without a tip-off time.

function toIsoUtc(value) {
  if (value == null || value === "") return null;
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

module.exports = { toIsoUtc };
