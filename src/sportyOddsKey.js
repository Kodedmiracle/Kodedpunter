// SportyBet odds map key. Specifiers for quarter totals contain "|",
// so that character is stored as "~" and the real specifier is sent at booking.

export function encodeSpecifier(specifier) {
  return String(specifier || "").replace(/\|/g, "~");
}

export function decodeSpecifier(specifier) {
  return String(specifier || "").replace(/~/g, "|");
}

export function oddsKey(marketId, specifier, outcomeId) {
  return (
    String(marketId) +
    "|" +
    encodeSpecifier(specifier) +
    "|" +
    String(outcomeId)
  );
}
