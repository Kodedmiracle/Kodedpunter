const test = require("node:test");
const assert = require("node:assert/strict");
const { teamMatch } = require("../src/basketball/teamNames.cjs");

const PAIRS = [
  ["Ohio State Buckeyes", "Ohio State"],
  ["Morehead State Eagles", "Morehead St Eagles"],
  ["McNeese Cowboys", "McNeese State Cowboys"],
  ["Seattle U Redhawks", "Seattle Redhawks"],
  ["Gardner-Webb Runnin' Bulldogs", "Gardner-Webb Runnin\u00b4 Bulldogs"],
  ["UNC Greensboro Spartans", "North Carolina Greensboro Spartans"],
  ["UT Rio Grande Valley Vaqueros", "Texas Rio Grande Valley Vaqueros"],
  ["Middle Tennessee Blue Raiders", "Middle Tennessee State Blue Raiders"],
  ["St. Thomas-Minnesota Tommies", "St. Thomas (MN) Tommies"],
  ["Texas A&M-Commerce Lions", "Texas A&M\u2013Commerce Lions"],
  ["College of Charleston Cougars", "Charleston Cougars"],
  ["76ers", "Philadelphia 76ers"],
  ["Celtics", "Boston Celtics"],
  ["Lakers", "Los Angeles Lakers"],
  ["Trail Blazers", "Portland Trail Blazers"],
];

const NOT_THE_SAME = [
  ["Ohio State Buckeyes", "Ohio Bobcats"],
  ["North Carolina Tar Heels", "NC State Wolfpack"],
  ["Ole Miss Rebels", "Mississippi State Bulldogs"],
  ["Charleston Cougars", "Charleston Southern Buccaneers"],
  ["Winthrop Eagles", "Morehead State Eagles"],
  ["Arizona State Sun Devils", "Arizona Wildcats"],
  ["Michigan Wolverines", "Michigan State Spartans"],
];

test("college and NBA names that differ in print still match", () => {
  for (const [a, b] of PAIRS) {
    assert.equal(teamMatch(a, b), true, a + " vs " + b);
  }
});

test("schools that only share a stem or a mascot stay apart", () => {
  for (const [a, b] of NOT_THE_SAME) {
    assert.equal(teamMatch(a, b), false, a + " vs " + b);
  }
});
