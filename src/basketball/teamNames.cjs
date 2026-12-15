// Team-name matching for NBA nicknames and college schools.
// SportyBet and Highlightly spell the same school differently: "St." versus
// "State", a dropped mascot, "Seattle" versus "Seattle U", accents, and
// "UNC Greensboro" versus "North Carolina Greensboro". "State" is kept when
// it tells two schools apart (Ohio versus Ohio State, North Carolina versus
// NC State).

const FILLER = new Set(["the", "of", "at", "and", "univ", "university"]);
const DISTINGUISHERS = new Set([
  "state",
  "tech",
  "southern",
  "northern",
  "eastern",
  "western",
  "central",
  "am",
  "saint",
]);
const SAINTS = new Set([
  "john",
  "johns",
  "mary",
  "marys",
  "thomas",
  "francis",
  "joseph",
  "louis",
  "peter",
  "bonaventure",
  "edward",
  "joe",
]);
const MASCOTS = new Set([
  "aggies", "anteaters", "aztecs", "badgers", "bearkats", "bears", "beavers",
  "bengals", "bisons", "bison", "blazers", "blue", "devils", "bluejays",
  "bobcats", "boilermakers", "broncos", "bruins", "buckeyes", "buccaneers",
  "buffaloes", "bulldogs", "bulls", "camels", "cardinal", "cardinals",
  "catamounts", "cavaliers", "chanticleers", "chippewas", "colonels",
  "commodores", "cornhuskers", "cougars", "cowboys", "crimson", "crusaders",
  "cyclones", "deacons", "demons", "devils", "dolphins", "dons", "dragons",
  "ducks", "dukes", "eagles", "falcons", "fighting", "flames", "flyers",
  "friars", "gators", "gaels", "gamecocks", "golden", "gophers", "governors",
  "grizzlies", "hawks", "hawkeyes", "hens", "highlanders", "hokies",
  "hoosiers", "hornets", "hurricanes", "huskies", "huskers", "illini",
  "jackrabbits", "jaguars", "jaspers", "jayhawks", "knights", "lancers",
  "lions", "lobos", "longhorns", "lumberjacks", "mavericks", "miners",
  "minutemen", "monarchs", "mountaineers", "musketeers", "mustangs", "norse",
  "owls", "pacers", "paladins", "panthers", "patriots", "peacocks",
  "penguins", "phoenix", "pirates", "privateers", "quakers", "ragin",
  "raiders", "rainbow", "ramblers", "rams", "rattlers", "razorbacks",
  "rebels", "red", "redbirds", "redhawks", "redstorm", "retrievers",
  "revolutionaries", "roadrunners", "rockets", "runnin", "running", "saints",
  "salukis", "scarlet", "seahawks", "seawolves", "seminoles", "shockers",
  "skyhawks", "sooners", "spartans", "spiders", "storm", "sun", "sycamores",
  "terrapins", "terriers", "tide", "tigers", "tommies", "titans", "toreros",
  "tribe", "tritons", "trojans", "utes", "vaqueros", "vikings", "volunteers",
  "warriors", "wave", "wildcats", "wolfpack", "wolverines", "yellowjackets",
  "zips", "49ers", "aces", "billikens", "bearcats", "celtics", "clippers",
  "heat", "jazz", "kings", "knicks", "lakers", "magic", "nets", "nuggets",
  "pelicans", "pistons", "raptors", "spurs", "suns", "thunder", "timberwolves",
  "trailblazers", "wizards", "hornets",
]);

const ALIASES = {
  "la clippers": "los angeles clippers",
  clippers: "los angeles clippers",
  "la lakers": "los angeles lakers",
  lakers: "los angeles lakers",
  "ny knicks": "new york knicks",
  knicks: "new york knicks",
  "gs warriors": "golden state warriors",
  warriors: "golden state warriors",
  "sa spurs": "san antonio spurs",
  spurs: "san antonio spurs",
  "no pelicans": "new orleans pelicans",
  pelicans: "new orleans pelicans",
  "phx suns": "phoenix suns",
  suns: "phoenix suns",
  "trail blazers": "portland trail blazers",
  blazers: "portland trail blazers",
  sixers: "philadelphia 76ers",
  "76ers": "philadelphia 76ers",
  celtics: "boston celtics",
  heat: "miami heat",
  bulls: "chicago bulls",
  nets: "brooklyn nets",
  magic: "orlando magic",
  hawks: "atlanta hawks",
  hornets: "charlotte hornets",
  raptors: "toronto raptors",
  wizards: "washington wizards",
  bucks: "milwaukee bucks",
  pacers: "indiana pacers",
  pistons: "detroit pistons",
  cavaliers: "cleveland cavaliers",
  cavs: "cleveland cavaliers",
  nuggets: "denver nuggets",
  thunder: "oklahoma city thunder",
  jazz: "utah jazz",
  kings: "sacramento kings",
  mavericks: "dallas mavericks",
  mavs: "dallas mavericks",
  rockets: "houston rockets",
  grizzlies: "memphis grizzlies",
  timberwolves: "minnesota timberwolves",
  wolves: "minnesota timberwolves",
  uconn: "connecticut",
  byu: "brigham young",
  vcu: "virginia commonwealth",
  uic: "illinois chicago",
  "ole miss": "ole miss",
  "nc state": "north carolina state",
  "unc greensboro": "north carolina greensboro",
  "ut rio grande valley": "texas rio grande valley",
  "college of charleston": "charleston",
  "mcneese state": "mcneese",
  "middle tennessee state": "middle tennessee",
  "seattle u": "seattle",
};

function stripAccents(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u00b4\u2019\u2018]/g, "");
}

function basic(name) {
  return stripAccents(name)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\ba\s+and\s+m\b/g, "am")
    .replace(/\s+/g, " ")
    .trim();
}

function expandToken(token, next) {
  if (token === "st" || token === "saint") {
    if (next && SAINTS.has(next)) return "saint";
    return "state";
  }
  return token;
}

function schoolKey(name) {
  let text = basic(name);
  if (ALIASES[text]) text = ALIASES[text];
  const raw = text.split(" ").filter(Boolean);
  const tokens = [];
  for (let i = 0; i < raw.length; i++) {
    const next = raw[i + 1];
    let token = expandToken(raw[i], next);
    if ((raw[i] === "st" || raw[i] === "saint") && token === "saint") {
      // keep going; saint name stays in the next token
    }
    if (token === "mn") token = "minnesota";
    if (FILLER.has(token) || MASCOTS.has(token)) continue;
    if (token === "u" && tokens.length) continue;
    tokens.push(token);
  }
  if (tokens[0] === "college" && tokens[1] === "of") tokens.splice(0, 2);
  let key = tokens.join(" ");
  if (ALIASES[key]) key = ALIASES[key];
  return key;
}

function tokenList(key) {
  return key ? key.split(" ").filter(Boolean) : [];
}

function noiseOnly(extra) {
  return extra.every((token) => !DISTINGUISHERS.has(token));
}

function teamMatch(a, b) {
  const ka = schoolKey(a);
  const kb = schoolKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const ta = tokenList(ka);
  const tb = tokenList(kb);
  const [shorter, longer] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (!shorter.length || !longer.length) return false;
  const long = longer.join(" ");
  const short = shorter.join(" ");
  if (long === short) return true;
  if (long.startsWith(short + " ")) {
    const extra = longer.slice(shorter.length);
    return noiseOnly(extra);
  }
  if (shorter.length === 1 && longer[longer.length - 1] === shorter[0] && !DISTINGUISHERS.has(shorter[0])) {
    return true;
  }
  return false;
}

function sameNbaMatch(ourHome, ourAway, sbHome, sbAway) {
  const direct = teamMatch(ourHome, sbHome) && teamMatch(ourAway, sbAway);
  const flipped = teamMatch(ourHome, sbAway) && teamMatch(ourAway, sbHome);
  return direct || flipped;
}

function normalizeNba(name) {
  return basic(name);
}

function canonNba(name) {
  return schoolKey(name);
}

module.exports = {
  normalizeNba,
  canonNba,
  schoolKey,
  teamMatch,
  sameNbaMatch,
  ALIASES,
};
