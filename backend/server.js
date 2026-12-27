
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const WebSocket = require("ws");
const http = require("http");
const { GoogleGenAI } = require("@google/genai");

const connectDB = require("./database");
const authRoutes = require("./routes/auth");

// -------------------- CONFIGURATION --------------------

const PORT = process.env.PORT || 5000;
const MAX_HISTORY = 5000;
const MAX_OVERS = 20;
const MAX_CHAT_MESSAGES = 100;

const SPORTSCORE_BASE = "https://sportscore.com/api/v1";
const REAL_MATCH_REFRESH_MS = 60 * 1000;

// -------------------- AI CONFIGURATION --------------------

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    })
  : null;

// -------------------- EXPRESS APP --------------------

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);

// -------------------- DEMO MATCH --------------------

const match = {
  id: "demo",
  team1: "India",
  team2: "Australia",
  runs: 0,
  wickets: 0,
  balls: 0,
  status: "LIVE",
};

let sequence = 0;
const ballHistory = [];
let predictions = [];
let currentOverRuns = 0;
const chatHistory = [];

// -------------------- REAL CRICKET MATCHES --------------------

let realMatches = [];
let lastMatchesUpdate = null;
let realMatchesError = null;

async function fetchRealMatches() {
  try {
    const response = await fetch(
      `${SPORTSCORE_BASE}/cricket/live/`,
      {
        headers: {
          "User-Agent": "Krikbuzz-Live/1.0",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!response.ok) {
      throw new Error(`SportScore HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.matches)) {
      throw new Error("Invalid SportScore response");
    }

    realMatches = data.matches;
    lastMatchesUpdate = new Date().toISOString();
    realMatchesError = null;

    console.log(
      `Real cricket matches updated: ${realMatches.length}`
    );

    broadcast({
      type: "real_matches",
      matches: realMatches,
      updated: lastMatchesUpdate,
    });
  } catch (error) {
    realMatchesError = error.message;

    console.error(
      "SportScore API error:",
      error.message
    );

    // Keep the last successful match data if an update fails.
  }
}

// -------------------- HTTP SERVER --------------------

const server = http.createServer(app);

// -------------------- WEBSOCKET SERVER --------------------

const wss = new WebSocket.Server({ server });

// -------------------- LEADERBOARD --------------------

function getLeaderboard() {
  const players = new Map();

  predictions.forEach((p) => {
    const key = p.username.toLowerCase();

    if (!players.has(key)) {
      players.set(key, {
        username: p.username,
        points: 0,
        predictions: 0,
        totalPredictions: 0,
        exactPredictions: 0,
      });
    }

    const player = players.get(key);

    player.totalPredictions += 1;

    if (p.settled) {
      player.points += p.points;
      player.predictions += 1;

      if (p.points === 10) {
        player.exactPredictions += 1;
      }
    }
  });

  return Array.from(players.values())
    .map((player) => ({
      ...player,
      accuracy:
        player.predictions > 0
          ? Number(
              (
                (player.exactPredictions /
                  player.predictions) *
                100
              ).toFixed(1)
            )
          : 0,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.exactPredictions - a.exactPredictions ||
        a.username.localeCompare(b.username)
    )
    .map((player, index) => ({
      rank: index + 1,
      ...player,
    }));
}

// -------------------- WEBSOCKET HELPERS --------------------

function sendToClient(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(data) {
  wss.clients.forEach((client) => {
    sendToClient(client, data);
  });
}

function broadcastLeaderboard() {
  broadcast({
    type: "leaderboard",
    leaderboard: getLeaderboard(),
  });
}

// -------------------- HEALTH CHECK --------------------

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "Krikbuzz backend",
  });
});

// -------------------- REAL MATCH API --------------------

app.get("/api/real-matches", (req, res) => {
  res.json({
    sport: "cricket",
    matches: realMatches,
    count: realMatches.length,
    updated: lastMatchesUpdate,
    error: realMatchesError,
  });
});

// -------------------- GEMINI AI --------------------

app.post("/api/ask-ai", async (req, res) => {
  try {
    const { question } = req.body || {};

    if (!question || typeof question !== "string") {
      return res.status(400).json({
        error: "Please enter a question",
      });
    }

    if (!ai) {
      return res.status(503).json({
        error: "Gemini API key is not configured",
      });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `You are Krikbuzz AI, a helpful cricket expert.

Answer cricket questions in simple language.

Current demo match:
India vs Australia
Score: ${match.runs}/${match.wickets}
Overs: ${Math.floor(match.balls / 6)}.${match.balls % 6}

User question: ${question}`,
    });

    res.json({
      answer: response.text || "No answer generated.",
    });
  } catch (error) {
    console.error("Gemini error:", error.message);

    res.status(500).json({
      error: "Unable to generate response.",
      details: error.message,
    });
  }
});

// -------------------- DEMO MATCH API --------------------

app.get("/api/matches", (req, res) => {
  res.json([{ ...match }]);
});

// -------------------- SUBMIT PREDICTION --------------------

app.post("/api/predictions", (req, res) => {
  const { username, predictedRuns } = req.body || {};

  if (typeof username !== "string" || !username.trim()) {
    return res.status(400).json({
      error: "Enter your name",
    });
  }

  if (
    predictedRuns === undefined ||
    predictedRuns === null ||
    String(predictedRuns).trim() === ""
  ) {
    return res.status(400).json({
      error: "Enter predicted runs",
    });
  }

  if (
    typeof predictedRuns !== "number" &&
    typeof predictedRuns !== "string"
  ) {
    return res.status(400).json({
      error: "Invalid prediction",
    });
  }

  const runs = Number(predictedRuns);

  if (!Number.isInteger(runs) || runs < 0 || runs > 36) {
    return res.status(400).json({
      error: "Prediction must be between 0 and 36",
    });
  }

  if (match.status !== "LIVE") {
    return res.status(400).json({
      error: "Match is not live",
    });
  }

  const targetOver = Math.ceil(match.balls / 6) + 1;

  if (targetOver > MAX_OVERS) {
    return res.status(400).json({
      error: "No upcoming over available for prediction",
    });
  }

  const normalizedUsername = username.trim().toLowerCase();

  const alreadyPredicted = predictions.some(
    (p) =>
      p.username.toLowerCase() === normalizedUsername &&
      p.targetOver === targetOver
  );

  if (alreadyPredicted) {
    return res.status(400).json({
      error: "You already predicted this over",
    });
  }

  predictions.push({
    username: username.trim(),
    predictedRuns: runs,
    targetOver,
    points: 0,
    settled: false,
  });

  broadcastLeaderboard();

  res.json({
    message: "Prediction submitted successfully",
    targetOver,
  });
});

// -------------------- GET PREDICTIONS --------------------

app.get("/api/predictions", (req, res) => {
  res.json(predictions);
});

// -------------------- GET LEADERBOARD --------------------

app.get("/api/predictions/leaderboard", (req, res) => {
  res.json(getLeaderboard());
});

// -------------------- RESET DEMO MATCH --------------------

app.post("/api/matches/demo/reset", (req, res) => {
  match.runs = 0;
  match.wickets = 0;
  match.balls = 0;
  match.status = "LIVE";

  ballHistory.length = 0;
  predictions = [];
  currentOverRuns = 0;

  const update = {
    type: "match",
    reset: true,
    match: { ...match },
    latestSeq: sequence,
  };

  broadcast(update);
  broadcastLeaderboard();

  res.json({
    message: "Demo match reset successfully",
    match,
    latestSeq: sequence,
  });
});

// -------------------- GET BALL HISTORY --------------------

app.get("/api/matches/:id/balls", (req, res) => {
  if (req.params.id !== "demo") {
    return res.status(404).json({
      error: "Match not found",
    });
  }

  const since = Math.max(
    0,
    Number(req.query.since) || 0
  );

  res.json({
    balls: ballHistory.filter(
      (ball) => ball.seq > since
    ),
    latestSeq: sequence,
  });
});

// -------------------- REPLAY MISSED BALLS --------------------

function replayBalls(ws, since) {
  const missedBalls = ballHistory.filter(
    (ball) => ball.seq > since
  );

  sendToClient(ws, {
    type: "replay",
    balls: missedBalls,
    latestSeq: sequence,
  });
}

// -------------------- WEBSOCKET CONNECTION --------------------

wss.on("connection", (ws) => {
  console.log("Fan connected");

  // Previous chat messages
  chatHistory.forEach((chat) => {
    sendToClient(ws, chat);
  });

  // Demo match
  sendToClient(ws, {
    type: "match",
    match: { ...match },
    latestSeq: sequence,
  });

  // Real cricket matches
  sendToClient(ws, {
    type: "real_matches",
    matches: realMatches,
    updated: lastMatchesUpdate,
  });

  // Leaderboard
  sendToClient(ws, {
    type: "leaderboard",
    leaderboard: getLeaderboard(),
  });

  ws.on("message", (message) => {
    try {
      const data = JSON.parse(message.toString());

      // CHAT
      if (data && data.type === "chat") {
        const username = String(data.username || "")
          .trim()
          .slice(0, 20);

        const chatText = String(data.message || "")
          .trim()
          .slice(0, 500);

        if (!username || !chatText) return;

        const chatMessage = {
          type: "chat",
          username,
          message: chatText,
          timestamp: new Date().toISOString(),
        };

        chatHistory.push(chatMessage);

        if (chatHistory.length > MAX_CHAT_MESSAGES) {
          chatHistory.shift();
        }

        broadcast(chatMessage);
        return;
      }

      // REPLAY SUBSCRIPTION
      if (data && data.type === "subscribe") {
        const since = Math.max(
          0,
          Number(data.since) || 0
        );

        replayBalls(ws, since);
      }
    } catch (error) {
      console.error("Invalid WebSocket message");
    }
  });

  ws.on("close", () => {
    console.log("Fan disconnected");
  });

  ws.on("error", (error) => {
    console.error("WebSocket error:", error.message);
  });
});

// -------------------- DEMO BALL SIMULATOR --------------------

function simulateBall() {
  if (match.status !== "LIVE") return;

  const outcomes = [
    { runs: 0, legal: true, wicket: false, type: "dot" },
    { runs: 1, legal: true, wicket: false, type: "run" },
    { runs: 2, legal: true, wicket: false, type: "run" },
    { runs: 3, legal: true, wicket: false, type: "run" },
    { runs: 4, legal: true, wicket: false, type: "four" },
    { runs: 6, legal: true, wicket: false, type: "six" },
    { runs: 0, legal: true, wicket: true, type: "wicket" },
    { runs: 1, legal: false, wicket: false, type: "wide" },
    { runs: 1, legal: false, wicket: false, type: "no-ball" },
  ];

  const weights = [25, 30, 12, 2, 12, 5, 4, 7, 3];

  let random =
    Math.random() *
    weights.reduce((a, b) => a + b, 0);

  let outcome = outcomes[0];

  for (let i = 0; i < outcomes.length; i++) {
    random -= weights[i];

    if (random < 0) {
      outcome = outcomes[i];
      break;
    }
  }

  match.runs += outcome.runs;
  currentOverRuns += outcome.runs;

  if (outcome.wicket) {
    match.wickets += 1;
  }

  if (outcome.legal) {
    match.balls += 1;
  }

  const matchEnded =
    match.wickets >= 10 || match.balls >= 120;

  if (matchEnded) {
    match.status = "COMPLETED";
  }

  const overCompleted =
    outcome.legal && match.balls % 6 === 0;

  let leaderboardChanged = false;

  if (overCompleted || matchEnded) {
    const completedOver = overCompleted
      ? Math.floor(match.balls / 6)
      : Math.floor(match.balls / 6) + 1;

    predictions.forEach((p) => {
      if (
        p.targetOver === completedOver &&
        !p.settled
      ) {
        const difference = Math.abs(
          p.predictedRuns - currentOverRuns
        );

        if (difference === 0) {
          p.points = 10;
        } else if (difference <= 2) {
          p.points = 5;
        } else if (difference <= 5) {
          p.points = 2;
        } else {
          p.points = 0;
        }

        p.actualRuns = currentOverRuns;
        p.settled = true;

        leaderboardChanged = true;
      }
    });

    currentOverRuns = 0;
  }

  sequence += 1;

  const overs =
    `${Math.floor(match.balls / 6)}.${match.balls % 6}`;

  const ball = {
    type: "ball",
    matchId: "demo",
    seq: sequence,
    runs: outcome.runs,
    wickets: match.wickets,
    totalRuns: match.runs,
    balls: match.balls,
    overs,
    legal: outcome.legal,
    wicket: outcome.wicket,
    event: outcome.type,
    status: match.status,
    timestamp: new Date().toISOString(),
  };

  ballHistory.push(ball);

  if (ballHistory.length > MAX_HISTORY) {
    ballHistory.shift();
  }

  console.log("New demo ball:", ball);

  broadcast(ball);

  if (leaderboardChanged) {
    broadcastLeaderboard();
  }

  if (matchEnded) {
    broadcast({
      type: "match",
      match: { ...match },
      latestSeq: sequence,
    });
  }
}

// -------------------- START BACKEND --------------------

connectDB()
  .then(() => {
    server.listen(PORT, () => {
      console.log(
        `Krikbuzz backend running on port ${PORT}`
      );

      console.log(
        `Real matches endpoint: http://localhost:${PORT}/api/real-matches`
      );

      // Fetch real matches immediately
      fetchRealMatches();

      // Refresh real matches every 60 seconds
      setInterval(
        fetchRealMatches,
        REAL_MATCH_REFRESH_MS
      );

      // Existing demo simulator
   const DEMO_BALL_INTERVAL_MS = 20000;

setInterval(simulateBall, DEMO_BALL_INTERVAL_MS);

      console.log("Krikbuzz cricket engine initialized");
    });
  })
  .catch((error) => {
    console.error(
      "Backend startup failed:",
      error.message
    );

    process.exit(1);
  });
