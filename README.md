# Kodedpunter

Kodedpunter is a JavaScript web app that generates football and basketball predictions, shows them for upcoming matches, and grades logged picks after the games finish.

The interface is a React app (Vite). Football probabilities come from a Poisson goal model with a Dixon-Coles adjustment. Basketball probabilities come from season scoring rates, recent form, and a normal curve around the projected game total. Finished picks can be graded in Supabase.

## Features

### Football

The home page reads `public/predictions.json` and `public/extra-predictions.json`.

The main file covers seven competitions fetched from [football-data.org](https://www.football-data.org/): Premier League, La Liga, Serie A, Bundesliga, Ligue 1, the Champions League, and the Eredivisie. Each match has expected goals, match result (home / draw / away), double chance, both teams to score, over/under lines, top scorelines, and a score heatmap. Attack and defence strengths come from the season table, pulled toward the league average when a team has played few games. Recent matches are mixed in with exponential decay, so a game last week counts more than one last month.

Shots, shots on target, offsides, and whether each goalkeeper records at least one save in each half are estimated from those expected goals with long-run rates, then blended with a SportyBet price when that match has one. The fixture feed has no counted shots, offsides, or saves. The booked line is the tightest one that still clears the hit rate you set. Home and away counts are separate options from the match totals.

When the SportyBet feed answers, displayed win, draw, and loss chances are blended with the bookmaker margin removed, and a pick can be flagged when the model sits above that price. Positive handicaps are the smallest line on the same score grid that reaches a cover chance you set.

The home page can search by team or competition, filter to today (West Africa Time, UTC+1) or all upcoming kickoffs, and sort by home-win, both-teams-to-score, or over 2.5 probability. It also lists a short set of best picks and can send a selected slip, a handicap slip, or a shots, offsides, or goalkeeper-save slip to SportyBet Nigeria.

**Picks** (`/picks`) lists the main-file matches and filters them by match result, both teams to score, over/under, goalkeeper saves, shots, or offsides. **Leagues** (`/leagues`) groups those same matches by competition. The bottom navigation links Home, Picks, Basketball, Tracker, and Profile. Leagues is a route on its own.

### Basketball

The basketball page reads `public/nba-predictions.json` and `public/ncaa-predictions.json`.

NBA games show a moneyline (home and away) and a full-game total. The generator shrinks season scoring toward the league average, blends in last-five form when both teams have it, adds three points of home court, and nudges a team that is on a back-to-back. A game is marked `noBet` when either side has played fewer than six games, when the season table and recent form pick opposite winners, or when the projected margin is under 3.5 points. Totals use a normal curve around the projected point total.

NCAAB games are listed on their own. Fixtures come from Highlightly, and team scoring rates come from `public/ncaa-team-stats.json`. The same kind of shrunk points-per-game model produces a moneyline and a total, with a 3.5-point home-court adjustment and lower confidence when the sample is thin.

The page shortlists NBA and NCAAB leans and can book upcoming NBA picks on SportyBet Nigeria, either a fixed count or a combined-odds target.

### Tracking and grading

The app signs in an anonymous Supabase user. From a match card you can track a pick. **Tracker** lists your pending and settled picks and lets you mark one won or lost. **Profile** shows your tracked counts and an accuracy panel built from settled rows in the shared `pick_log` table.

Scheduled scripts grade logged football picks from football-data.org results and logged basketball picks from Highlightly results. Grading updates Supabase.

## Install and run locally

The GitHub Actions workflows use Node.js 22. Use that version locally.

```bash
git clone https://github.com/Kodedmiracle/Kodedpunter.git
cd Kodedpunter
npm install
```

Create a `.env` file in the project root. That file is gitignored.

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

The browser bundle reads those two variables. `src/supabaseClient.js` creates the Supabase client when the app loads, then signs in an anonymous user so the tracker can attach picks to a session. Set both values before `npm run dev`. The match lists themselves come from the JSON files already committed under `public/`.

```bash
npm run dev
```

Vite prints a local URL, usually `http://localhost:5173`.

```bash
npm run build
npm run preview
```

Booking buttons call `/api/sporty-book`, the Vercel serverless function in `api/sporty-book.js`. `npm run dev` serves the React app and the files in `public/`. To exercise booking, serve the project with the Vercel CLI so that function is available.

### Optional keys for regenerating predictions

| Variable | Used by |
| --- | --- |
| `FOOTBALL_API_KEY` | `generatePredictions.cjs`, `settlePredictions.cjs`. A [football-data.org](https://www.football-data.org/) token. |
| `API_FOOTBALL_KEY` | `collectResults.cjs`, `backfill2024.cjs`. An [API-Football](https://www.api-football.com/) key. If it is unset, collection skips and the existing data files stay as they are. |
| `HIGHLIGHTLY_API_KEY` | NBA and NCAAB generation, and `settleBasketball.mjs`. |
| `VITE_SUPABASE_URL` | The app, and the logging and settlement scripts. |
| `VITE_SUPABASE_ANON_KEY` | The app only. |
| `SUPABASE_SERVICE_ROLE_KEY` | `logPicks.mjs`, `logBasketball.mjs`, `settlePredictions.cjs`, `settleBasketball.mjs`. Keep this out of the browser bundle. |

```bash
node generatePredictions.cjs
```

That writes `public/predictions.json` and `public/meta.json`. It pauses between football-data.org calls, so a full run takes several minutes.

```bash
node collectResults.cjs
node buildRatings.cjs
node generateExtraPredictions.cjs
```

`collectResults.cjs` writes `data/upcoming.json` and appends finished matches to `data/results.json`. `buildRatings.cjs` writes `data/ratings.json` and `data/expected.json`. `generateExtraPredictions.cjs` writes `public/extra-predictions.json` for leagues outside the main seven, and it caps confidence when a team has a thin sample.

```bash
node src/basketball/generateNbaPredictions.cjs
node src/basketball/generateNcaaPredictions.cjs
```

Those write `public/nba-predictions.json`, `public/nba-meta.json`, `public/ncaa-predictions.json`, and `public/ncaa-meta.json`. The NCAAB script reads `public/ncaa-team-stats.json`.

`backfill2024.cjs` fills `data/history.json` for leagues already listed in `data/upcoming.json`. It needs `API_FOOTBALL_KEY`. Run it by hand when you want to extend that history file.

## Scheduled updates

Four GitHub Actions workflows run on a schedule. Each one can also be started by hand with `workflow_dispatch`. Times below are UTC.

| Workflow | Schedule | What it runs | What it commits |
| --- | --- | --- | --- |
| [Update Predictions](.github/workflows/update-predictions.yml) | Every 6 hours (`0 */6 * * *`) | `generatePredictions.cjs`, then `logPicks.mjs` | `public/predictions.json`, `public/meta.json` |
| [Update NBA Predictions](.github/workflows/update-nba.yml) | Daily at 15:15 (`15 15 * * *`) | NBA generation, NCAAB generation, `logBasketball.mjs`, `settleBasketball.mjs` | `public/nba-predictions.json`, `public/nba-meta.json`, `public/ncaa-predictions.json`, `public/ncaa-meta.json` |
| [Collect Results](.github/workflows/collect-results.yml) | 06:00 and 18:00 (`0 6,18 * * *`) | `collectResults.cjs`, `buildRatings.cjs`, `generateExtraPredictions.cjs` | Whatever those scripts changed |
| [Settle Predictions](.github/workflows/settle-predictions.yml) | Every 3 hours (`0 */3 * * *`) | `settlePredictions.cjs` | Nothing. Grades are written to Supabase. |

Repository secrets used by those workflows: `FOOTBALL_API_KEY`, `API_FOOTBALL_KEY`, `HIGHLIGHTLY_API_KEY`, `VITE_SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.

NCAAB generation, `logPicks.mjs`, `logBasketball.mjs`, and `settleBasketball.mjs` are marked `continue-on-error`, so a failure in one of those steps still lets that workflow commit the JSON it wrote. Football generation (`generatePredictions.cjs`) and football grading (`settlePredictions.cjs`) are required steps.

## Tests and backtests

```bash
npm test
```

That runs Node's built-in test runner on `tests/*.test.js` and `tests/*.test.cjs`. The suite runs offline. The files cover the goal model, market blending, handicaps, kickoff checks, the basketball shortlist, game totals, the shot, offside, and goalkeeper-save markets, and the note printed when the API-Football key is missing.

```bash
npm run backtest
npm run backtest:handicap
```

`npm run backtest` is a walk-forward check of the football home/draw/away model on `data/history.json` and `data/results.json`. Each fixture is scored from earlier matches in the same league only. It prints hit rate, Brier score, and log loss for the current model and a frozen legacy model, on a training window and a later window, and writes `data/backtest-summary.json`.

```bash
node backtestFootball.cjs --grid
```

`--grid` searches a small parameter grid on the training window and records the choice in the summary file. It leaves the constants in `src/engine/poissonModel.cjs` unchanged.

`npm run backtest:handicap` asks the same score grid whether each side covers European +1 through +5, prints calibration for the held-out window, and writes `data/handicap-backtest.json`.

`npm run lint` runs oxlint.

## Project structure

```
api/sporty-book.js          Vercel function: SportyBet football and basketball prices, and booking
src/                        React app (pages, match cards, slip, tracker)
src/engine/                 Football Poisson model, handicaps, football-data.org client
src/basketball/             NBA and NCAAB generators, totals, shortlist
public/                     Prediction JSON the app fetches
data/                       Historical results, ratings, and backtest output
tests/                      Unit tests
generatePredictions.cjs     Main seven leagues → public/predictions.json
collectResults.cjs          API-Football fixtures and results
buildRatings.cjs            Ratings and expected goals for extra leagues
generateExtraPredictions.cjs
backtestFootball.cjs
backtestHandicap.cjs
logPicks.mjs                Best football picks → Supabase
logBasketball.mjs
settlePredictions.cjs       Grade logged football picks
settleBasketball.mjs        Grade logged basketball picks
.github/workflows/          Scheduled generation, collection, and grading
```

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Copyright 2026 Akpan Miracle Sunday.

## Disclaimer

Predictions are for entertainment only and are not betting advice. They are statistical estimates. The profile page in the app says the same thing.
