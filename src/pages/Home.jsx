import { useEffect, useState, useMemo } from "react";
import MatchCard from "../MatchCard";
import MatchDetail from "../MatchDetail";
import BestPicks from "../BestPicks";
import BookToday from "../BookToday";
import FilterBar from "../FilterBar";
import { extractBestPicks, getRecommendedMarket } from "../bestPicks.js";
import { hasKickedOff } from "../kickoff.js";
import { applyMarketToMatches } from "../applyMarket.js";
import { withStatMarketsList } from "../withStatMarkets.js";
import HandicapList from "../HandicapList";
import "../App.css";

function statSortScore(match, sortBy) {
  const stats = match.prediction && match.prediction.statMarkets;
  if (!stats) return null;
  if (sortBy === "gkSaves") {
    return Math.max(stats.goalkeeperSaves.yes.probability, stats.goalkeeperSaves.no.probability);
  }
  const key = sortBy === "shots" ? "shots" : "offsides";
  const pick = stats.counts && stats.counts[key];
  return pick ? pick.probability : null;
}

function timeAgo(isoString) {
  if (!isoString) return null;
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function Home() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [generatedAt, setGeneratedAt] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [competitionFilter, setCompetitionFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("default");
  const [dateFilter, setDateFilter] = useState("TODAY");
  const [marketEvents, setMarketEvents] = useState(null);
  const [handicapTarget, setHandicapTarget] = useState(80);

  useEffect(() => {
    Promise.all([
      fetch("/predictions.json").then((res) => {
        if (!res.ok) throw new Error("Could not load predictions");
        return res.json();
      }),
      fetch("/extra-predictions.json")
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []),
    ])
      .then(([main, extra]) => {
        setMatches([...main, ...extra]);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/sporty-book")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive) return;
        if (data && data.ok && Array.isArray(data.events)) setMarketEvents(data.events);
        else setMarketEvents([]);
      })
      .catch(() => {
        if (alive) setMarketEvents([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    fetch("/meta.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.generatedAt) setGeneratedAt(data.generatedAt);
      })
      .catch(() => {});
  }, []);

  const competitions = useMemo(() => {
    const set = new Set(matches.map((m) => m.competition).filter(Boolean));
    return [...set];
  }, [matches]);

  const pricedMatches = useMemo(
    () => withStatMarketsList(applyMarketToMatches(matches, marketEvents), marketEvents),
    [matches, marketEvents]
  );

  const filteredMatches = useMemo(() => {
    let result = pricedMatches.filter((m) => !hasKickedOff(m.kickoff));

    if (dateFilter === "TODAY") {
      const watNow = new Date(Date.now() + 60 * 60 * 1000);
      const watToday = watNow.toISOString().slice(0, 10);
      result = result.filter((m) => {
        if (!m.kickoff) return false;
        const watKickoff = new Date(new Date(m.kickoff).getTime() + 60 * 60 * 1000);
        return watKickoff.toISOString().slice(0, 10) === watToday;
      });
    }

    if (competitionFilter !== "ALL") {
      result = result.filter((m) => m.competition === competitionFilter);
    }

    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      result = result.filter(
        (m) =>
          m.homeTeam.toLowerCase().includes(term) ||
          m.awayTeam.toLowerCase().includes(term) ||
          (m.competition && m.competition.toLowerCase().includes(term))
      );
    }

    if (sortBy === "homeWin") {
      result.sort(
        (a, b) =>
          b.prediction.matchResult.homeWin.probability -
          a.prediction.matchResult.homeWin.probability
      );
    } else if (sortBy === "btts") {
      result.sort(
        (a, b) => b.prediction.btts.yes.probability - a.prediction.btts.yes.probability
      );
    } else if (sortBy === "over25") {
      result.sort(
        (a, b) =>
          b.prediction.overUnder.over25.probability -
          a.prediction.overUnder.over25.probability
      );
    } else if (sortBy === "gkSaves" || sortBy === "shots" || sortBy === "offsides") {
      const score = (match) => statSortScore(match, sortBy);
      result = result.filter((match) => score(match) != null);
      result.sort((a, b) => score(b) - score(a));
    }

    return result;
  }, [pricedMatches, competitionFilter, searchTerm, sortBy, dateFilter]);

  if (selectedMatch) {
    return (
      <MatchDetail match={selectedMatch} onBack={() => setSelectedMatch(null)} />
    );
  }

  const bestPicks = extractBestPicks(filteredMatches, 40);

  return (
    <div style={styles.app}>
      <div style={styles.headerRow}>
        <div style={styles.logoMark}>⚽</div>
        <div>
          <h1 style={styles.title}>Kodedpunter</h1>
          <p style={styles.subtitle}>Statistical match predictions</p>
        </div>
      </div>

      {generatedAt && (
        <p style={styles.status}>Model updated {timeAgo(generatedAt)}</p>
      )}

      {loading && <p style={styles.status}>Loading predictions...</p>}
      {error && <p style={styles.status}>Error: {error}</p>}

      {!loading && !error && matches.length === 0 && (
        <p style={styles.status}>No predictions available yet.</p>
      )}

      {!loading && !error && matches.length > 0 && (
        <>
          <FilterBar
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            competitionFilter={competitionFilter}
            onCompetitionChange={setCompetitionFilter}
            competitions={competitions}
            sortBy={sortBy}
            onSortChange={setSortBy}
            dateFilter={dateFilter}
            onDateFilterChange={setDateFilter}
          />

          <BestPicks picks={bestPicks} />

          <BookToday
            matches={filteredMatches}
            allMatches={pricedMatches}
            handicapTarget={handicapTarget}
            onHandicapTargetChange={setHandicapTarget}
          />

          <HandicapList
            matches={filteredMatches}
            events={marketEvents}
            target={handicapTarget}
            onTargetChange={setHandicapTarget}
          />

          {filteredMatches.length === 0 && dateFilter === "TODAY" && (
            <p style={styles.status}>
              No matches still to kick off today. Switch to All Upcoming for the rest of the week.
            </p>
          )}
          {filteredMatches.length === 0 && dateFilter !== "TODAY" && (
            <p style={styles.status}>No matches found.</p>
          )}
        </>
      )}

      {filteredMatches.map((match, i) => (
        <MatchCard
          key={i}
          competition={match.competition}
          homeTeam={match.homeTeam}
          matchId={match.matchId}
          awayTeam={match.awayTeam}
          homeCrest={match.homeCrest}
          awayCrest={match.awayCrest}
          kickoff={match.kickoff}
          prediction={match.prediction}
          recommendedMarket={getRecommendedMarket(match, pricedMatches)}
          onSelect={setSelectedMatch}
        />
      ))}

    </div>
  );
}

const styles = {
  app: {
    background: "radial-gradient(circle at 20% 0%, #1c0f38 0%, #0a0510 55%)",
    minHeight: "100vh",
    padding: "20px",
    fontFamily: "sans-serif",
  },
  headerRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "10px",
  },
  logoMark: {
    width: "40px",
    height: "40px",
    borderRadius: "12px",
    background: "linear-gradient(145deg, #8b5cf6, #ec4899)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "20px",
    boxShadow: "0 4px 14px rgba(236,72,153,0.35)",
  },
  title: {
    color: "#fff",
    fontSize: "22px",
    fontWeight: 900,
    margin: 0,
  },
  subtitle: {
    color: "#a191c4",
    fontSize: "12px",
    margin: 0,
  },
  disclaimer: {
    color: "#fbbf24",
    fontSize: "12px",
    marginBottom: "20px",
    maxWidth: "500px",
  },
  status: {
    color: "#a191c4",
    fontSize: "14px",
  },
  footer: {
    marginTop: "24px",
    paddingTop: "20px",
    borderTop: "1px solid rgba(255,255,255,0.08)",
  },
  footerTitle: {
    fontSize: "13px",
    fontWeight: 800,
    color: "#c9baE4",
    marginBottom: "8px",
  },
  footerText: {
    fontSize: "12px",
    color: "#6b5c8a",
    lineHeight: 1.6,
  },
};

export default Home;
