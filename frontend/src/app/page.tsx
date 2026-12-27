
"use client";

import { useEffect, useRef, useState } from "react";

type Score = {
  runs: number;
  wickets: number;
  balls: number;
};

type BallEvent = {
  type: string;
  matchId: string;
  seq: number;
  runs: number;
  totalRuns: number;
  wickets: number;
  balls: number;
  overs: string;
  legal: boolean;
  wicket: boolean;
  event: string;
  timestamp: string;
};

type LeaderboardPlayer = {
  rank: number;
  username: string;
  points: number;
  predictions: number;
  totalPredictions: number;
  exactPredictions: number;
  accuracy: number;
};

type Prediction = {
  username: string;
  predictedRuns: number;
  targetOver: number;
  actualRuns?: number;
  points: number;
  settled: boolean;
};

type RealMatchInnings = {
  runs?: number;
  wickets?: number;
  overs?: string | number;
  super_over?: boolean;
};

type RealCricketMatch = {
  home: string;
  away: string;
  home_logo?: string;
  away_logo?: string;
  home_score?: string | number;
  away_score?: string | number;
  home_score_text?: string;
  away_score_text?: string;
  home_innings?: RealMatchInnings[];
  away_innings?: RealMatchInnings[];
  status?: string;
  status_text?: string;
  competition?: string;
  result_text?: string;
  winner?: string;
  coverage_mlive?: boolean;
  time?: string;
  url?: string;
};

function formatInnings(innings?: RealMatchInnings[]) {
  if (!Array.isArray(innings) || innings.length === 0) return "";
  return innings
    .map((item) => {
      const score = `${item.runs ?? 0}/${item.wickets ?? 0}`;
      const overs = item.overs !== undefined ? ` (${item.overs} ov)` : "";
      return `${score}${overs}${item.super_over ? " • Super Over" : ""}`;
    })
    .join(" & ");
}

function getRealTeamScore(
  score: string | number | undefined,
  scoreText: string | undefined,
  innings: RealMatchInnings[] | undefined
) {
  if (scoreText) return scoreText;
  if (score !== undefined && score !== null && String(score).trim() !== "") {
    return String(score);
  }
  return formatInnings(innings) || "Score unavailable";
}

function getCommentary(ball: BallEvent) {
  switch (ball.event) {
    case "four":
      return "FOUR! Excellent shot to the boundary!";
    case "six":
      return "SIX! That is a huge hit!";
    case "wicket":
      return "OUT! The batter has been dismissed!";
    case "wide":
      return "Wide ball. Extra run for the batting team.";
    case "no-ball":
      return "No-ball! An extra run for the batting team.";
    case "dot":
      return "Dot ball. No run scored.";
    case "run":
      return `${ball.runs} run${ball.runs === 1 ? "" : "s"} taken.`;
    default:
      return `${ball.runs} run${ball.runs === 1 ? "" : "s"} scored.`;
  }
}

export default function Home() {
  const [activeTab, setActiveTab] = useState("Live Score");
  // AUTHENTICATION
const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
const [authUser, setAuthUser] = useState<any>(null);
const [authEmail, setAuthEmail] = useState("");
const [authPassword, setAuthPassword] = useState("");
const [authUsername, setAuthUsername] = useState("");
const [authError, setAuthError] = useState("");
const [authLoading, setAuthLoading] = useState(false);
  // FAN CHAT
const [chatMessages, setChatMessages] = useState<any[]>([]);
const [chatInput, setChatInput] = useState("");

// ASK AI
const [aiQuestion, setAiQuestion] = useState("");
const [aiAnswer, setAiAnswer] = useState("");
const [aiLoading, setAiLoading] = useState(false);
const [aiError, setAiError] = useState("");


async function askAI() {
  if (!aiQuestion.trim() || aiLoading) return;

  setAiLoading(true);
  setAiError("");
  setAiAnswer("");

  try {
    const response = await fetch("http://localhost:5000/api/ask-ai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        question: aiQuestion.trim(),
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "AI request failed");
    }

    setAiAnswer(data.answer || "No answer received.");
  } catch (error: any) {
    setAiError(error.message || "Unable to connect to AI.");
  } finally {
    setAiLoading(false);
  }
}
const socketRef = useRef<WebSocket | null>(null);
// AUTHENTICATION FUNCTIONS

async function handleAuth() {
  setAuthError("");

  if (!authEmail.trim() || !authPassword) {
    setAuthError("Please enter email and password.");
    return;
  }

  if (authMode === "register" && !authUsername.trim()) {
    setAuthError("Please enter your username.");
    return;
  }

  setAuthLoading(true);

  try {
    const endpoint =
      authMode === "register" ? "register" : "login";

    const response = await fetch(
      `http://localhost:5000/api/auth/${endpoint}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          authMode === "register"
            ? {
                username: authUsername.trim(),
                email: authEmail.trim(),
                password: authPassword,
              }
            : {
                email: authEmail.trim(),
                password: authPassword,
              }
        ),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Authentication failed");
    }

    localStorage.setItem("krikbuzz_token", data.token);

    setAuthUser(data.user);
    setUsername(data.user.username);
    setAuthMode(null);
    setAuthPassword("");
    setAuthError("");

  } catch (error: any) {
    setAuthError(error.message || "Unable to connect to server.");
  } finally {
    setAuthLoading(false);
  }
}

function logout() {
  localStorage.removeItem("krikbuzz_token");
  setAuthUser(null);
  setUsername("");
}

  const [score, setScore] = useState<Score>({
    runs: 0,
    wickets: 0,
    balls: 0,
  });

  const [status, setStatus] = useState("CONNECTING");
  const [connected, setConnected] = useState(false);
  const [ballHistory, setBallHistory] = useState<BallEvent[]>([]);

  // REAL CRICKET MATCHES (SportScore API)
  const [realMatches, setRealMatches] = useState<RealCricketMatch[]>([]);
  const [realMatchesUpdated, setRealMatchesUpdated] = useState("");
  const [realMatchesError, setRealMatchesError] = useState("");
  const [realMatchesLoading, setRealMatchesLoading] = useState(true);

  // LEADERBOARD

  const [leaderboard, setLeaderboard] = useState<LeaderboardPlayer[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");

  // PREDICTIONS

  const [username, setUsername] = useState("");
  const [predictedRuns, setPredictedRuns] = useState("");
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [predictionLoading, setPredictionLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [predictionMessage, setPredictionMessage] = useState("");
  const [predictionError, setPredictionError] = useState("");
// FAN CHAT
// FAN CHAT
function sendChatMessage() {
  const message = chatInput.trim();

  if (!message) return;

  if (!username.trim()) {
    alert("Please enter your username.");
    return;
  }

  if (
    !socketRef.current ||
    socketRef.current.readyState !== WebSocket.OPEN
  ) {
    alert("Not connected to chat server.");
    return;
  }

  socketRef.current.send(
    JSON.stringify({
      type: "chat",
      username: username.trim(),
      message: message,
    })
  );

  setChatInput("");
}
  // LIVE SCORE AND WEBSOCKET
  

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;

    async function loadMatch() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/matches"
        );

        if (!response.ok) {
          throw new Error("Match request failed");
        }

        const matches = await response.json();

        const match = matches.find(
          (item: { id: string }) => item.id === "demo"
        );

        if (active && match) {
          setScore({
            runs: match.runs,
            wickets: match.wickets,
            balls: match.balls,
          });

          setStatus(match.status);
        }
      } catch (error) {
        console.error("Match loading error:", error);
      }
    }

    async function loadHistory() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/matches/demo/balls"
        );

        if (!response.ok) return;

        const data = await response.json();

        if (active) {
          setBallHistory(
            [...data.balls].sort((a, b) => b.seq - a.seq)
          );
        }
      } catch (error) {
        console.error("History loading error:", error);
      }
    }

  socket = new WebSocket("ws://localhost:5000");
socketRef.current = socket;

    socket.onopen = () => {
      if (!active) return;

      setConnected(true);
      loadMatch();
      loadHistory();
    };

    socket.onmessage = (message) => {
      if (!active) return;

      try {
        const data = JSON.parse(message.data);
        if (data.type === "chat") {
  setChatMessages((prev) => [
    ...prev,
    data,
  ].slice(-100));

  return;
}

        if (data.type === "real_matches" && Array.isArray(data.matches)) {
          setRealMatches(data.matches);
          setRealMatchesUpdated(data.updated || "");
          setRealMatchesError("");
          setRealMatchesLoading(false);
          return;
        }

        if (data.type === "match" && data.match) {
          setScore({
            runs: data.match.runs,
            wickets: data.match.wickets,
            balls: data.match.balls,
          });

          setStatus(data.match.status);
          return;
        }

        if (data.type === "ball" && data.matchId === "demo") {
          const ball = data as BallEvent;

          setScore({
            runs: ball.totalRuns,
            wickets: ball.wickets,
            balls: ball.balls,
          });

          if (ball.balls >= 120 || ball.wickets >= 10) {
            setStatus("COMPLETED");
          }

          setBallHistory((previous) =>
            [ball, ...previous.filter(
              (item) => item.seq !== ball.seq
            )].sort((a, b) => b.seq - a.seq)
          );
        }
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    };

    socket.onclose = () => {
      if (active) setConnected(false);
    };

    socket.onerror = () => {
      if (active) setConnected(false);
    };

    return () => {
      active = false;
      socket?.close();
    };
  }, []);

  // LOAD REAL SPORT SCORE MATCHES
  useEffect(() => {
    let active = true;

    async function loadRealMatches() {
      try {
        const response = await fetch("http://localhost:5000/api/real-matches");

        if (!response.ok) {
          throw new Error(`Real matches request failed (${response.status})`);
        }

        const data = await response.json();

        if (!active) return;

        setRealMatches(
          Array.isArray(data.matches) ? data.matches : []
        );
        setRealMatchesUpdated(data.updated || "");
        setRealMatchesError(data.error || "");
      } catch (error) {
        if (active) {
          setRealMatchesError(
            error instanceof Error
              ? error.message
              : "Unable to load real matches."
          );
        }
      } finally {
        if (active) setRealMatchesLoading(false);
      }
    }

    loadRealMatches();
    const interval = setInterval(loadRealMatches, 60000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // LEADERBOARD API

  useEffect(() => {
    if (activeTab !== "Leaderboard") return;

    let active = true;

    async function loadLeaderboard() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/predictions/leaderboard"
        );

        if (!response.ok) {
          throw new Error("Failed to load leaderboard");
        }

        const data = await response.json();

        if (active) {
          setLeaderboard(
            Array.isArray(data) ? data : data ? [data] : []
          );

          setLeaderboardError("");
        }
      } catch (error) {
        if (active) {
          setLeaderboardError("Unable to load leaderboard.");
          console.error(error);
        }
      } finally {
        if (active) {
          setLeaderboardLoading(false);
        }
      }
    }

    setLeaderboardLoading(leaderboard.length === 0);
    loadLeaderboard();

    const interval = setInterval(loadLeaderboard, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeTab]);

  // LOAD PREDICTIONS

  useEffect(() => {
    if (activeTab !== "Predictions") return;

    let active = true;

    async function loadPredictions() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/predictions"
        );

        if (!response.ok) {
          throw new Error("Failed to load predictions");
        }

        const data = await response.json();

        if (active) {
          setPredictions(Array.isArray(data) ? data : []);
          setPredictionError("");
        }
      } catch (error) {
        if (active) {
          setPredictionError("Unable to load predictions.");
          console.error(error);
        }
      } finally {
        if (active) {
          setPredictionLoading(false);
        }
      }
    }

    setPredictionLoading(true);
    loadPredictions();

    const interval = setInterval(loadPredictions, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeTab]);

  // SUBMIT PREDICTION

  async function submitPrediction() {
    setPredictionMessage("");
    setPredictionError("");

    const cleanUsername = username.trim();
    const runs = Number(predictedRuns);

    if (!cleanUsername) {
      setPredictionError("Please enter your username.");
      return;
    }

    if (
      predictedRuns.trim() === "" ||
      !Number.isInteger(runs) ||
      runs < 0 ||
      runs > 36
    ) {
      setPredictionError("Enter a valid prediction between 0 and 36 runs.");
      return;
    }

    if (status !== "LIVE") {
      setPredictionError("The match is not currently live.");
      return;
    }

    try {
      setSubmitting(true);

      const response = await fetch(
        "http://localhost:5000/api/predictions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            username: cleanUsername,
            predictedRuns: runs,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Prediction submission failed."
        );
      }

      setPredictionMessage(
        data.message ||
          `Prediction submitted for Over ${data.targetOver}.`
      );

      setPredictedRuns("");

      // Refresh predictions

      const refreshResponse = await fetch(
        "http://localhost:5000/api/predictions"
      );

      if (refreshResponse.ok) {
        const updatedPredictions = await refreshResponse.json();

        setPredictions(
          Array.isArray(updatedPredictions)
            ? updatedPredictions
            : []
        );
      }
    } catch (error) {
      setPredictionError(
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const tabs = [
    "Live Score",
    "Commentary",
    "Predictions",
    "Leaderboard",
    "Fan Chat",
    "Ask AI",
  ];

  const overs = `${Math.floor(score.balls / 6)}.${score.balls % 6}`;

  const runRate =
    score.balls > 0
      ? ((score.runs * 6) / score.balls).toFixed(2)
      : "0.00";

 const targetOver = Math.ceil(score.balls / 6) + 1;

  const canPredict =
  status === "LIVE" && targetOver <= 20;

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      {/* HEADER */}
      <header className="bg-blue-700 p-6 text-center">
        <h1 className="text-3xl font-bold">Krikbuzz Live</h1>
        <p className="mt-2">Real-Time Cricket Experience</p>

        <div className="mt-4 flex justify-center gap-3">
          {authUser ? (
            <>
              <span className="rounded-lg bg-blue-900 px-4 py-2">
                Welcome, {authUser.username}
              </span>
              <button
                onClick={logout}
                className="rounded-lg bg-red-600 px-4 py-2 font-bold"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
                className="rounded-lg bg-white px-5 py-2 font-bold text-blue-700"
              >
                Sign In
              </button>
              <button
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
                className="rounded-lg bg-slate-900 px-5 py-2 font-bold text-white"
              >
                Sign Up
              </button>
            </>
          )}
        </div>
      </header>

      {authMode && (
        <div className="mx-auto max-w-md p-5">
          <div className="rounded-xl bg-slate-800 p-6 shadow-xl">
            <h2 className="mb-4 text-2xl font-bold">
              {authMode === "login" ? "Sign In" : "Create Account"}
            </h2>
            <div className="space-y-4">
              {authMode === "register" && (
                <input
                  type="text"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="Username"
                  maxLength={20}
                  className="w-full rounded-lg bg-slate-900 p-3 text-white"
                />
              )}
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-lg bg-slate-900 p-3 text-white"
              />
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password (minimum 8 characters)"
                className="w-full rounded-lg bg-slate-900 p-3 text-white"
              />
              {authError && (
                <p className="rounded-lg bg-red-900 p-3 text-red-200">
                  {authError}
                </p>
              )}
              <button
                type="button"
                onClick={handleAuth}
                disabled={authLoading}
                className="w-full rounded-lg bg-blue-600 p-3 font-bold hover:bg-blue-500 disabled:opacity-50"
              >
                {authLoading
                  ? "Please wait..."
                  : authMode === "login"
                  ? "Sign In"
                  : "Create Account"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === "login" ? "register" : "login");
                  setAuthError("");
                }}
                className="w-full rounded-lg bg-slate-700 p-3"
              >
                {authMode === "login"
                  ? "Need an account? Sign Up"
                  : "Already have an account? Sign In"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode(null);
                  setAuthError("");
                }}
                className="w-full p-2 text-gray-400"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="mx-auto max-w-5xl p-5">

        {/* MATCH SCORE CARD */}

        <section className="rounded-xl bg-slate-800 p-6 shadow-lg">

          <div className="flex justify-between gap-3">
            <span className="rounded bg-red-600 px-3 py-1">
              {status === "COMPLETED"
                ? "MATCH COMPLETED"
                : "LIVE DEMO"}
            </span>

            <span
              className={
                connected
                  ? "text-green-400"
                  : "text-red-400"
              }
            >
              {connected ? "Connected" : "Disconnected"}
            </span>
          </div>

          <h2 className="mt-5 text-center text-2xl font-bold">
            India vs Australia
          </h2>

          <div className="mt-6 grid grid-cols-2 gap-4 text-center">

            <div>
              <h3 className="text-xl">IND</h3>

              <p className="mt-2 text-3xl font-bold">
                {score.runs}/{score.wickets}
              </p>

              <p className="text-gray-400">
                {overs} Overs
              </p>
            </div>

            <div>
              <h3 className="text-xl">AUS</h3>

              <p className="mt-2 text-2xl font-bold">
                Yet to Bat
              </p>

              <p className="text-gray-400">
                First Innings
              </p>
            </div>

          </div>

          <p className="mt-6 text-center text-green-400">
            India Batting | Run Rate: {runRate}
          </p>

        </section>

        {/* NAVIGATION */}

        <nav className="mt-6 flex flex-wrap gap-3">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`rounded-lg px-4 py-2 ${
                activeTab === tab
                  ? "bg-blue-600"
                  : "bg-slate-800 hover:bg-slate-700"
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {/* CONTENT */}

        <section className="mt-6 rounded-xl bg-slate-800 p-6">

          <h2 className="mb-4 text-xl font-bold">
            {activeTab}
          </h2>

          {/* LIVE SCORE */}

          {activeTab === "Live Score" && (
            <div>

              <h3 className="mb-4 font-semibold">
                Live Cricket Matches
              </h3>

              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="text-gray-400">
                  Matches supplied by SportScore
                  {realMatchesUpdated
                    ? ` • Updated ${new Date(realMatchesUpdated).toLocaleTimeString()}`
                    : ""}
                </p>
                <span className="rounded bg-slate-700 px-3 py-1 text-gray-300">
                  {realMatches.length} matches
                </span>
              </div>

              {realMatchesLoading && realMatches.length === 0 ? (
                <p className="mb-5 rounded-lg bg-slate-700 p-4 text-gray-300">
                  Loading real cricket matches...
                </p>
              ) : realMatches.length === 0 ? (
                <div className="mb-5 rounded-lg bg-slate-700 p-4">
                  <p className="text-gray-300">
                    No real matches are available right now.
                  </p>
                  {realMatchesError && (
                    <p className="mt-2 text-sm text-red-300">
                      {realMatchesError}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mb-7 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {realMatches.map((match, index) => {
                    const homeScore = getRealTeamScore(
                      match.home_score,
                      match.home_score_text,
                      match.home_innings
                    );
                    const awayScore = getRealTeamScore(
                      match.away_score,
                      match.away_score_text,
                      match.away_innings
                    );

                    return (
                      <article
                        key={`${match.home}-${match.away}-${index}`}
                        className="rounded-xl border border-slate-600 bg-slate-700 p-4"
                      >
                        <div className="mb-3 flex items-start justify-between gap-3">
                          <p className="min-w-0 text-xs text-gray-400">
                            {match.competition || "Cricket"}
                          </p>
                          <span className="shrink-0 rounded bg-slate-900 px-2 py-1 text-xs font-semibold text-green-300">
                            {(match.status_text || match.status || "SCHEDULED").toString()}
                          </span>
                        </div>

                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {match.home_logo ? (
                                <img
                                  src={match.home_logo}
                                  alt={`${match.home} logo`}
                                  className="h-8 w-8 object-contain"
                                />
                              ) : (
                                <div className="h-8 w-8 rounded-full bg-slate-600" />
                              )}
                              <span className="font-semibold">{match.home}</span>
                            </div>
                            <span className="text-right font-bold">
                              {homeScore}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {match.away_logo ? (
                                <img
                                  src={match.away_logo}
                                  alt={`${match.away} logo`}
                                  className="h-8 w-8 object-contain"
                                />
                              ) : (
                                <div className="h-8 w-8 rounded-full bg-slate-600" />
                              )}
                              <span className="font-semibold">{match.away}</span>
                            </div>
                            <span className="text-right font-bold">
                              {awayScore}
                            </span>
                          </div>
                        </div>

                        {(match.result_text || match.winner) && (
                          <p className="mt-3 border-t border-slate-600 pt-3 text-sm text-blue-200">
                            {match.result_text || `Winner: ${match.winner}`}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  Demo Match Simulator
                </h3>
                <span className="rounded bg-red-900 px-3 py-1 text-xs text-red-200">
                  DEMO DATA
                </span>
              </div>

              <div className="mb-5 rounded-lg bg-slate-700 p-5">

                <p className="text-gray-400">
                  Current Score
                </p>

                <p className="mt-2 text-3xl font-bold">
                  {score.runs}/{score.wickets}
                </p>

                <p className="text-gray-300">
                  Overs: {overs} / 20
                </p>

                <p className="text-green-400">
                  Run Rate: {runRate}
                </p>

              </div>

              <h3 className="mb-3 font-semibold">
                Recent Deliveries
              </h3>

              {ballHistory.length === 0 ? (
                <p className="text-gray-400">
                  Waiting for ball updates...
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">

                  {[...ballHistory].reverse().map((ball) => (
                    <div
                      key={ball.seq}
                      className="rounded-lg bg-slate-700 px-4 py-3 text-center"
                    >
                      <p className="text-xs text-gray-400">
                        {ball.overs}
                      </p>

                      <p className="font-bold text-green-400">
                        {ball.event.toUpperCase()}
                      </p>
                    </div>
                  ))}

                </div>
              )}

            </div>
          )}

          {/* COMMENTARY */}

          {activeTab === "Commentary" && (
            <div>

              <h3 className="mb-4 font-semibold">
                Live Ball-by-Ball Commentary
              </h3>

              {ballHistory.length === 0 ? (
                <p className="text-gray-400">
                  Waiting for ball updates...
                </p>
              ) : (
                <div className="space-y-3">

                  {ballHistory.map((ball) => (
                    <div
                      key={ball.seq}
                      className="rounded-lg bg-slate-700 p-4"
                    >

                      <div className="flex justify-between gap-3">

                        <span className="font-semibold">
                          Over {ball.overs}
                        </span>

                        <span className="font-bold text-green-400">
                          {ball.event.toUpperCase()}
                        </span>

                      </div>

                      <p className="mt-2">
                        {getCommentary(ball)}
                      </p>

                      <p className="mt-2 text-sm text-gray-400">
                        Score: {ball.totalRuns}/{ball.wickets}
                      </p>

                    </div>
                  ))}

                </div>
              )}

            </div>
          )}

          {/* PREDICTIONS DASHBOARD */}

          {activeTab === "Predictions" && (
            <div className="space-y-6">

              <div>
                <h3 className="text-xl font-bold">
                  Over Prediction Dashboard
                </h3>

                <p className="mt-2 text-gray-400">
                  Predict the runs India will score in the next over
                  and earn points!
                </p>
              </div>

              {/* CURRENT MATCH INFORMATION */}

              <div className="grid grid-cols-2 gap-4">

                <div className="rounded-lg bg-slate-700 p-4">
                  <p className="text-sm text-gray-400">
                    Current Score
                  </p>

                  <p className="mt-2 text-2xl font-bold">
                    {score.runs}/{score.wickets}
                  </p>
                </div>

                <div className="rounded-lg bg-slate-700 p-4">
                  <p className="text-sm text-gray-400">
                    Current Overs
                  </p>

                  <p className="mt-2 text-2xl font-bold">
                    {overs}
                  </p>
                </div>

              </div>

              {/* NEXT OVER */}

              <div className="rounded-xl border border-blue-500 bg-slate-700 p-5">

                <p className="text-gray-400">
                  Prediction Target
                </p>

                <h3 className="mt-2 text-3xl font-bold text-blue-400">
                  Over {targetOver}
                </h3>

                <p className="mt-2 text-sm text-gray-300">
                  Predict total runs scored in this over.
                </p>

                <p className="mt-3 text-sm">
                 {canPredict
  ? "Prediction window available"
  : status !== "LIVE"
  ? "Match is not live"
  : "No upcoming over available"}
                </p>

              </div>

              {/* PREDICTION FORM */}

              <div className="rounded-xl bg-slate-700 p-5">

                <h3 className="mb-4 text-lg font-bold">
                  Submit Your Prediction
                </h3>

                <div className="space-y-4">

                  <div>
                    <label className="mb-2 block text-sm text-gray-300">
                      Your Username
                    </label>

                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter your username"
                      maxLength={30}
                      className="w-full rounded-lg border border-slate-500 bg-slate-800 p-3 text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm text-gray-300">
                      Predicted Runs (0-36)
                    </label>

                    <input
                      type="number"
                      min="0"
                      max="36"
                      step="1"
                      value={predictedRuns}
                      onChange={(e) => setPredictedRuns(e.target.value)}
                      placeholder="Example: 8"
                      className="w-full rounded-lg border border-slate-500 bg-slate-800 p-3 text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <button
                    onClick={submitPrediction}
                    disabled={submitting || !canPredict}
                    className="w-full rounded-lg bg-blue-600 p-3 font-bold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting
                      ? "Submitting..."
                      : "Submit Prediction"}
                  </button>

                  {predictionMessage && (
                    <p className="rounded-lg bg-green-900 p-3 text-green-300">
                       {predictionMessage}
                    </p>
                  )}

                  {predictionError && (
                    <p className="rounded-lg bg-red-900 p-3 text-red-300">
                      {predictionError}
                    </p>
                  )}

                </div>

              </div>

              {/* POINTS SYSTEM */}

              <div className="rounded-xl bg-slate-700 p-5">

                <h3 className="mb-4 font-bold">
                  Points System
                </h3>

                <div className="space-y-3 text-sm">

                  <div className="flex justify-between">
                    <span>Exact prediction</span>
                    <span className="font-bold text-green-400">
                      +10 points
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span>Difference of 1â€“2 runs</span>
                    <span className="font-bold text-green-400">
                      +5 points
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span>Difference of 3â€“5 runs</span>
                    <span className="font-bold text-yellow-400">
                      +2 points
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span>Difference above 5 runs</span>
                    <span className="font-bold text-red-400">
                      0 points
                    </span>
                  </div>

                </div>

              </div>

              {/* PREDICTION HISTORY */}

              <div>

                <h3 className="mb-4 text-lg font-bold">
                  Prediction History
                </h3>

                {predictionLoading ? (
                  <p className="text-gray-400">
                    Loading predictions...
                  </p>
                ) : predictionError && predictions.length === 0 ? (
                  <p className="text-red-400">
                    {predictionError}
                  </p>
                ) : predictions.length === 0 ? (
                  <p className="rounded-lg bg-slate-700 p-4 text-gray-400">
                    No predictions submitted yet.
                  </p>
                ) : (

                  <div className="space-y-3">

                    {predictions.map((prediction, index) => (
                      <div
                        key={`${prediction.username}-${prediction.targetOver}-${index}`}
                        className="rounded-lg bg-slate-700 p-4"
                      >

                        <div className="flex justify-between gap-3">

                          <div>
                            <p className="font-bold">
                              {prediction.username}
                            </p>

                            <p className="mt-1 text-sm text-gray-400">
                              Over {prediction.targetOver}
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="font-bold text-blue-400">
                              {prediction.predictedRuns} runs
                            </p>

                            <p className="text-sm text-gray-400">
                              {prediction.settled
                                ? "Settled"
                                : "Pending"}
                            </p>
                          </div>

                        </div>

                        {prediction.settled && (
                          <div className="mt-3 flex justify-between border-t border-slate-600 pt-3 text-sm">

                            <span>
                              Actual: {prediction.actualRuns} runs
                            </span>

                            <span className="font-bold text-green-400">
                              {prediction.points} points
                            </span>

                          </div>
                        )}

                      </div>
                    ))}

                  </div>

                )}

              </div>

            </div>
          )}

          {/* LEADERBOARD */}

          {activeTab === "Leaderboard" && (
            <div>

              <h3 className="mb-5 text-xl font-bold">
                Prediction Leaderboard
              </h3>

              {leaderboardLoading && leaderboard.length === 0 ? (
                <p className="text-gray-400">
                  Loading leaderboard...
                </p>
              ) : leaderboardError && leaderboard.length === 0 ? (
                <p className="text-red-400">
                  {leaderboardError}
                </p>
              ) : leaderboard.length === 0 ? (
                <p className="text-gray-400">
                  No predictions yet. Be the first player!
                </p>
              ) : (

                <div className="overflow-x-auto">

                  <table className="w-full text-left">

                    <thead className="bg-slate-700">
                      <tr>
                        <th className="p-3">Rank</th>
                        <th className="p-3">Player</th>
                        <th className="p-3">Points</th>
                        <th className="p-3">Predictions</th>
                        <th className="p-3">Exact</th>
                        <th className="p-3">Accuracy</th>
                      </tr>
                    </thead>

                    <tbody>

                      {leaderboard.map((player) => (
                        <tr
                          key={player.username}
                          className="border-b border-slate-700"
                        >

                          <td className="p-3 font-bold">
                            {player.rank === 1
                              ? "🥇"
                              : player.rank === 2
                              ? "🥈"
                              : player.rank === 3
                              ? "🥉"
                              : player.rank}
                          </td>

                          <td className="p-3 font-semibold">
                            {player.username}
                          </td>

                          <td className="p-3 font-bold text-green-400">
                            {player.points}
                          </td>

                          <td className="p-3">
                            {player.totalPredictions ??
                              player.predictions}
                          </td>

                          <td className="p-3">
                            {player.exactPredictions}
                          </td>

                          <td className="p-3 text-blue-400">
                            {player.accuracy}%
                          </td>

                        </tr>
                      ))}

                    </tbody>

                  </table>

                </div>
              )}

            </div>
          )}

     {/* FAN CHAT */}


{/* FAN CHAT */}

{activeTab === "Fan Chat" && (
  <div className="space-y-4">

    <h3 className="text-xl font-bold">
      Live Fan Chat
    </h3>

    {/* USERNAME */}
    <div>
      <label className="mb-2 block text-sm text-gray-300">
        Your Username
      </label>

      <input
        type="text"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder="Enter your username"
        maxLength={30}
        className="w-full rounded-lg bg-slate-700 p-3 text-white"
      />
    </div>

    {/* CHAT MESSAGES */}
    <div className="mb-4 h-80 overflow-y-auto rounded-lg bg-slate-900 p-4">

      {chatMessages.length === 0 ? (
        <p className="text-gray-400">
          No messages yet. Start chatting!
        </p>
      ) : (
        <div className="space-y-3">
          {chatMessages.map((msg, index) => (
            <div
              key={index}
              className="rounded-lg bg-slate-700 p-3"
            >
              <p className="font-bold text-blue-400">
                {msg.username}
              </p>

              <p>{msg.message}</p>
            </div>
          ))}
        </div>
      )}

    </div>

    {/* MESSAGE INPUT */}
    <div className="flex gap-2">

      <input
        type="text"
        value={chatInput}
        onChange={(e) => setChatInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") sendChatMessage();
        }}
        placeholder="Type your message..."
        className="flex-1 rounded-lg bg-slate-700 p-3 text-white"
      />

      <button
        onClick={sendChatMessage}
        disabled={!chatInput.trim() || !username.trim()}
        className="rounded-lg bg-blue-600 px-5 py-2 font-bold disabled:opacity-50"
      >
        Send
      </button>

    </div>

  </div>
)}


         
{/* ASK AI */}

{activeTab === "Ask AI" && (
  <div className="space-y-4">
    <h3 className="text-xl font-bold">
      Krikbuzz AI Assistant
    </h3>

    <p className="text-gray-400">
      Ask anything about cricket!
    </p>

    <textarea
      value={aiQuestion}
      onChange={(e) => setAiQuestion(e.target.value)}
      placeholder="Ask your cricket question..."
      className="w-full rounded-lg bg-slate-900 border border-slate-600 p-3 text-white"
      rows={3}
    />

    <button
      onClick={askAI}
      disabled={aiLoading || !aiQuestion.trim()}
      className="rounded-lg bg-blue-600 px-6 py-3 font-semibold hover:bg-blue-700 disabled:opacity-50"
    >
      {aiLoading ? "Thinking..." : "Ask AI"}
    </button>

    {aiError && (
      <p className="text-red-400">{aiError}</p>
    )}

    {aiAnswer && (
      <div className="rounded-lg bg-slate-800 p-5">
        <h4 className="mb-2 font-bold text-green-400">
          AI Answer
        </h4>

        <p className="whitespace-pre-wrap">
          {aiAnswer}
        </p>
      </div>
    )}
  </div>
)}


        </section>

      </div>

      {/* FOOTER */}

      <footer className="p-6 text-center text-gray-400">
        Krikbuzz Live | India AI Open Hackathon
      </footer>

    </main>
  );
}
