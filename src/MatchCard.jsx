import { useState, useEffect } from "react";
import TeamCrest from "./TeamCrest";
import { trackPrediction, getTrackedMarkets } from "./trackPrediction";
import { useSlip } from "./SlipContext";
import { statPills } from "./withStatMarkets.js";

function confidenceColor(confidence) {
  switch (confidence) {
    case "VERY HIGH":
      return "#22e584";
    case "HIGH":
      return "#4ade80";
    case "MEDIUM":
      return "#fbbf24";
    case "LOW":
      return "#fb923c";
    default:
      return "#f5445c";
  }
}

const PILL_TO_LEAN = {
  home_win: "Home Win",
  draw: "Draw",
  away_win: "Away Win",
  btts_yes: "BTTS Yes",
  btts_no: "BTTS No",
  over_1_5: "Over 1.5",
  over_2_5: "Over 2.5",
  under_2_5: "Under 2.5",
  under_3_5: "Under 3.5",
};

export default function MatchCard({
  competition,
  homeTeam,
  awayTeam,
  homeCrest,
  awayCrest,
  kickoff,
  matchId,
  prediction,
  recommendedMarket,
  onSelect,
}) {
  const { matchResult, btts, overUnder, expectedGoals } = prediction;
  const [trackedMarkets, setTrackedMarkets] = useState([]);
  const [showPicker, setShowPicker] = useState(false);
  const { toggleLeg, isSelected } = useSlip();

  const matchInfo = { homeTeam, awayTeam, competition, kickoff, matchId };

  const pills = [
    { key: "home_win", label: "Home Win", value: matchResult.homeWin, icon: "🏠" },
    { key: "draw", label: "Draw", value: matchResult.draw, icon: "🤝" },
    { key: "away_win", label: "Away Win", value: matchResult.awayWin, icon: "✈️" },
    { key: "btts_yes", label: "BTTS Yes", value: btts.yes, icon: "⚽" },
    { key: "over_1_5", label: "Over 1.5", value: overUnder.over15, icon: "📈" },
    { key: "over_2_5", label: "Over 2.5", value: overUnder.over25, icon: "📈" },
    { key: "under_2_5", label: "Under 2.5", value: overUnder.under25, icon: "📉" },
    { key: "under_3_5", label: "Under 3.5", value: overUnder.under35, icon: "📉" },
  ];
  const extra = statPills(prediction);
  const headline = extra.filter((pill) => pill.headline);
  const trackable = [
    ...pills,
    ...extra.map((pill) => ({
      key: pill.key,
      label: pill.label,
      value: pill.data,
      icon: pill.icon,
      leanKey: pill.leanKey,
      sporty: pill.sporty,
    })),
  ];

  useEffect(() => {
    getTrackedMarkets(matchInfo).then(setTrackedMarkets);
  }, [homeTeam, awayTeam, kickoff]);

  async function handleTrack(e, pill) {
    e.stopPropagation();
    if (trackedMarkets.includes(pill.key)) return;

    setTrackedMarkets((prev) => [...prev, pill.key]);

    const result = await trackPrediction(
      matchInfo,
      pill.key,
      pill.label,
      pill.value.probability
    );

    if (result.error && !result.duplicate) {
      setTrackedMarkets((prev) => prev.filter((k) => k !== pill.key));
    }
  }

  function handleSelectPill(e, pill) {
    e.stopPropagation();
    const leanKey = pill.leanKey || PILL_TO_LEAN[pill.key];
    if (!leanKey) return;
    toggleLeg({
      homeTeam,
      awayTeam,
      competition,
      kickoff,
      matchId,
      leanKey,
      market: `${pill.icon} ${pill.label || leanKey}`,
      matchLabel: `${homeTeam} vs ${awayTeam}`,
      probability: pill.value.probability,
      confidence: pill.value.confidence,
      sporty: pill.sporty,
    });
  }

  function handleSelectLean(e) {
    e.stopPropagation();
    if (!recommendedMarket) return;
    toggleLeg({
      homeTeam,
      awayTeam,
      competition,
      kickoff,
      matchId,
      leanKey: recommendedMarket.key,
      market: `${recommendedMarket.icon} ${recommendedMarket.key}`,
      matchLabel: `${homeTeam} vs ${awayTeam}`,
      probability: recommendedMarket.data.probability,
      confidence: recommendedMarket.data.confidence,
    });
  }

  return (
    <div
      style={styles.card}
      onClick={() =>
        onSelect({
          competition,
          homeTeam,
          awayTeam,
          homeCrest,
          awayCrest,
          kickoff,
          prediction,
        })
      }
    >
      <div style={styles.topRow}>
        {competition && <div style={styles.competitionTag}>{competition}</div>}
        {kickoff && (
          <div style={styles.kickoff}>
            {new Date(kickoff).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}{" "}
            ·{" "}
            {new Date(kickoff).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            })}
          </div>
        )}
      </div>

      <div style={styles.header}>
        <div style={styles.teamBlock}>
          <TeamCrest src={homeCrest} name={homeTeam} size={26} />
          <span style={styles.team}>{homeTeam}</span>
        </div>
        <span style={styles.vs}>VS</span>
        <div style={{ ...styles.teamBlock, justifyContent: "flex-end" }}>
          <span style={{ ...styles.team, textAlign: "right" }}>{awayTeam}</span>
          <TeamCrest src={awayCrest} name={awayTeam} size={26} />
        </div>
      </div>

      <div style={styles.summaryLine}>
        Model exp. goals {expectedGoals.home} – {expectedGoals.away} · BTTS{" "}
        {btts.yes.probability.toFixed(0)}% · O2.5{" "}
        {overUnder.over25.probability.toFixed(0)}%
      </div>

      {prediction.value && (
        <div style={styles.valueFlag}>
          Model is {prediction.value.edge} points above the bookmaker on{" "}
          {prediction.value.selection}
        </div>
      )}

      {recommendedMarket && (
        <div
          role="button"
          onClick={handleSelectLean}
          style={{
            ...styles.recommended,
            ...(isSelected({
              homeTeam,
              awayTeam,
              kickoff,
              matchId,
              leanKey: recommendedMarket.key,
            })
              ? styles.pillSelected
              : {}),
          }}
        >
          <span style={styles.recommendedLabel}>🔥 Model Lean · tap to slip</span>
          <span style={styles.recommendedMarket}>
            {recommendedMarket.icon} {recommendedMarket.key}
          </span>
          <span style={styles.recommendedProb}>
            {recommendedMarket.data.probability.toFixed(1)}%
          </span>
        </div>
      )}

      <div style={styles.grid}>
        {pills.map((p, i) => {
          const selected = isSelected({
            homeTeam,
            awayTeam,
            kickoff,
            matchId,
            leanKey: PILL_TO_LEAN[p.key],
          });
          return (
            <div
              key={i}
              role="button"
              onClick={(e) => handleSelectPill(e, p)}
              style={{
                ...styles.pill,
                borderTop: `2px solid ${confidenceColor(p.value.confidence)}`,
                ...(selected ? styles.pillSelected : {}),
              }}
            >
              <div style={styles.pillTop}>
                <span>
                  {p.icon} {p.label}
                </span>
              </div>
              <div style={styles.pillBottom}>
                <span style={styles.pillValue}>{p.value.probability}%</span>
                <span
                  style={{
                    ...styles.pillDot,
                    background: confidenceColor(p.value.confidence),
                  }}
                />
              </div>
              {selected && <div style={styles.pillCheck}>✓</div>}
            </div>
          );
        })}
      </div>

      {headline.length > 0 && (
        <>
          <div style={styles.statTitle}>Shots, offsides and goalkeeper saves</div>
          <div style={styles.grid}>
            {headline.map((pill) => {
              const selected = isSelected({
                homeTeam,
                awayTeam,
                kickoff,
                matchId,
                leanKey: pill.leanKey,
              });
              return (
                <div
                  key={pill.key}
                  role="button"
                  onClick={(e) =>
                    handleSelectPill(e, {
                      ...pill,
                      value: pill.data,
                    })
                  }
                  style={{
                    ...styles.pill,
                    borderTop: `2px solid ${confidenceColor(pill.data.confidence)}`,
                    ...(selected ? styles.pillSelected : {}),
                  }}
                >
                  <div style={{ ...styles.pillTop, whiteSpace: "normal" }}>
                    <span>
                      {pill.icon} {pill.label}
                    </span>
                  </div>
                  <div style={styles.pillBottom}>
                    <span style={styles.pillValue}>{pill.data.probability}%</span>
                    <span
                      style={{
                        ...styles.pillDot,
                        background: confidenceColor(pill.data.confidence),
                      }}
                    />
                  </div>
                  {selected && <div style={styles.pillCheck}>✓</div>}
                </div>
              );
            })}
          </div>
          <div style={styles.statNote}>
            Estimated from expected goals
            {prediction.statMarkets && prediction.statMarkets.goalkeeperSaves.blended
              ? ", with the goalkeeper market blended to the SportyBet price"
              : ""}
            . Team shots and team offsides are in the match analysis.
          </div>
        </>
      )}

      <div style={styles.footerHint}>
        Tap a market or Model Lean to add to slip · card body opens analysis
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          setShowPicker((s) => !s);
        }}
        style={styles.trackToggleBtn}
      >
        📌 {showPicker ? "Hide markets" : "Track a pick"}
      </button>

      {showPicker && (
        <div style={styles.pickerPanel}>
          {trackable.map((p, i) => {
            const isTracked = trackedMarkets.includes(p.key);
            return (
              <button
                key={i}
                onClick={(e) => handleTrack(e, p)}
                disabled={isTracked}
                style={{
                  ...styles.pickerItem,
                  ...(isTracked ? styles.pickerItemDone : {}),
                }}
              >
                <span>
                  {p.icon} {p.label} · {p.value.probability}%
                </span>
                <span>{isTracked ? "✓" : "Track"}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const styles = {
  card: {
    background: "linear-gradient(160deg, #1a0f33, #120a22)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "18px",
    padding: "16px",
    marginBottom: "14px",
    color: "#fff",
    fontFamily: "sans-serif",
  },
  topRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  },
  competitionTag: {
    fontSize: "10px",
    fontWeight: 800,
    letterSpacing: "0.4px",
    textTransform: "uppercase",
    background: "linear-gradient(90deg, #8b5cf6, #ec4899)",
    borderRadius: "999px",
    padding: "4px 10px",
  },
  kickoff: { fontSize: "11px", color: "#a191c4" },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    marginBottom: "10px",
  },
  teamBlock: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  team: {
    fontSize: "15px",
    fontWeight: 800,
    lineHeight: 1.2,
  },
  vs: {
    color: "#ec4899",
    fontSize: "11px",
    fontWeight: 800,
  },
  summaryLine: {
    fontSize: "12px",
    color: "#a191c4",
    marginBottom: "12px",
  },
  valueFlag: {
    fontSize: "12px",
    color: "#fbbf24",
    marginBottom: "10px",
    fontWeight: 700,
  },
  recommended: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "6px 10px",
    background:
      "linear-gradient(90deg, rgba(139,92,246,0.18), rgba(236,72,153,0.18))",
    border: "1px solid rgba(236,72,153,0.4)",
    borderRadius: "12px",
    padding: "10px 12px",
    marginBottom: "14px",
    boxShadow: "0 0 20px rgba(236,72,153,0.12)",
    cursor: "pointer",
  },
  recommendedLabel: {
    fontSize: "10px",
    color: "#e0c4ff",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    fontWeight: 800,
  },
  recommendedMarket: {
    fontSize: "13px",
    fontWeight: 800,
    color: "#fff",
  },
  recommendedProb: {
    fontSize: "16px",
    fontWeight: 900,
    color: "#22e584",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
    marginBottom: "10px",
  },
  pill: {
    background: "rgba(255,255,255,0.03)",
    borderRadius: "10px",
    padding: "8px 10px",
    position: "relative",
    cursor: "pointer",
  },
  pillSelected: {
    background: "rgba(139,92,246,0.25)",
    boxShadow: "0 0 0 1px rgba(139,92,246,0.7)",
  },
  pillCheck: {
    position: "absolute",
    top: "4px",
    right: "6px",
    fontSize: "11px",
    color: "#22e584",
    fontWeight: 900,
  },
  pillTop: {
    fontSize: "10px",
    color: "#a191c4",
    marginBottom: "4px",
    whiteSpace: "nowrap",
  },
  pillBottom: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pillValue: { fontSize: "16px", fontWeight: 900, color: "#fff" },
  pillDot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
  },
  statTitle: {
    fontSize: "11px",
    fontWeight: 800,
    letterSpacing: "0.4px",
    textTransform: "uppercase",
    color: "#c4b5fd",
    margin: "4px 0 8px",
  },
  statNote: {
    fontSize: "11px",
    color: "#6b5c8a",
    margin: "-2px 0 10px",
    lineHeight: 1.4,
  },
  footerHint: {
    fontSize: "11px",
    color: "#6b5c8a",
    textAlign: "center",
  },
  trackToggleBtn: {
    width: "100%",
    marginTop: "12px",
    background: "rgba(139,92,246,0.15)",
    border: "1px solid rgba(139,92,246,0.4)",
    color: "#c9baE4",
    borderRadius: "10px",
    padding: "10px",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  pickerPanel: {
    marginTop: "10px",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  pickerItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: "10px",
    padding: "10px 12px",
    color: "#fff",
    fontSize: "13px",
    cursor: "pointer",
  },
  pickerItemDone: {
    color: "#22e584",
    cursor: "default",
  },
};
