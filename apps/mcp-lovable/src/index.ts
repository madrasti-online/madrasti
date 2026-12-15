import "dotenv/config";
import express, { type Request, type Response, type NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./server.js";
import { closePool, pingDb } from "./db.js";

const PORT = Number(process.env.PORT || 8030);
const HOST = process.env.HOST || "127.0.0.1";
const AUTH_TOKEN = (process.env.AUTH_TOKEN || "").trim();
/** Public path prefix when reverse-proxied (e.g. /mcp-lovable). No trailing slash. */
const BASE_PATH = (process.env.BASE_PATH || "").replace(/\/$/, "");

if (!AUTH_TOKEN || AUTH_TOKEN.length < 24) {
  console.error("AUTH_TOKEN is required and must be at least 24 characters.");
  process.exit(1);
}

if (!process.env.DATABASE_URL?.trim()) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: "4mb" }));

function extractBearer(req: Request): string | null {
  const header = req.header("authorization") || req.header("Authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token || token !== AUTH_TOKEN) {
    res.status(401).json({ error: "Unauthorized — send Authorization: Bearer <AUTH_TOKEN>" });
    return;
  }
  next();
}

app.get("/health", async (_req, res) => {
  const dbOk = await pingDb();
  res.status(dbOk ? 200 : 503).json({
    ok: dbOk,
    service: "madrasti-mcp-lovable",
    transport: ["sse", "streamable-http"],
    db: dbOk ? "up" : "down",
  });
});

// ---- Legacy SSE transport (GET /sse + POST /messages) ----
const sseSessions = new Map<string, SSEServerTransport>();

app.get("/sse", requireAuth, async (_req, res) => {
  const messagesPath = `${BASE_PATH}/messages` || "/messages";
  const transport = new SSEServerTransport(messagesPath, res);
  sseSessions.set(transport.sessionId, transport);
  transport.onclose = () => {
    sseSessions.delete(transport.sessionId);
  };
  const server = createMcpServer();
  await server.connect(transport);
});

app.post("/messages", requireAuth, async (req, res) => {
  const sessionId = req.query.sessionId;
  if (typeof sessionId !== "string") {
    res.status(400).send("Missing sessionId query parameter");
    return;
  }
  const transport = sseSessions.get(sessionId);
  if (!transport) {
    res.status(404).send("Session not found");
    return;
  }
  await transport.handlePostMessage(req, res, req.body);
});

// ---- Streamable HTTP (preferred by Lovable) at /mcp ----
const streamSessions = new Map<string, StreamableHTTPServerTransport>();

app.all("/mcp", requireAuth, async (req, res) => {
  const sessionIdHeader = req.header("mcp-session-id");

  try {
    if (req.method === "POST" && !sessionIdHeader) {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
      });
      const server = createMcpServer();
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      if (transport.sessionId) {
        streamSessions.set(transport.sessionId, transport);
        transport.onclose = () => {
          if (transport.sessionId) streamSessions.delete(transport.sessionId);
        };
      }
      return;
    }

    if (sessionIdHeader && streamSessions.has(sessionIdHeader)) {
      const transport = streamSessions.get(sessionIdHeader)!;
      await transport.handleRequest(req, res, req.body);
      return;
    }

    res.status(400).json({
      error:
        "Invalid or missing MCP session. POST /mcp without mcp-session-id to initialize, or use GET /sse for SSE transport.",
    });
  } catch (err) {
    console.error("MCP /mcp error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal MCP error" });
    }
  }
});

app.get("/", (_req, res) => {
  res.json({
    name: "madrasti-mcp-lovable",
    health: "/health",
    lovable_url_hint: "/mcp (Streamable HTTP) or /sse (SSE)",
    auth: "Authorization: Bearer <AUTH_TOKEN>",
    tools: [
      "get_database_schema",
      "get_sample_data",
      "get_quran_structure",
      "get_ayah_sample",
      "get_lesson_curriculum",
      "get_lesson_detail",
      "get_mobile_app_models",
      "get_design_system",
    ],
  });
});

const httpServer = app.listen(PORT, HOST, () => {
  const publicHint = BASE_PATH
    ? `${BASE_PATH}/mcp`
    : "/mcp";
  console.log(`Madrasti Lovable MCP listening on http://${HOST}:${PORT}`);
  console.log(`  Health:  GET  /health`);
  console.log(`  Lovable: POST ${publicHint}  (Streamable HTTP)`);
  console.log(`  SSE:     GET  /sse  + POST /messages?sessionId=…`);
  if (BASE_PATH) console.log(`  BASE_PATH=${BASE_PATH}`);
});

async function shutdown() {
  httpServer.close();
  await closePool();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
