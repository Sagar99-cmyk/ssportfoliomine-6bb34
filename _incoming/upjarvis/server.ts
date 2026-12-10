import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { WebSocket, WebSocketServer } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Session,
  Type,
} from "@google/genai";
import {
  CentralOrchestrator,
  JARVIS_TOOL_DECLARATIONS,
} from "./server/orchestrator.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const orchestrator = new CentralOrchestrator(ai);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "jarvis-assistant" });
  });

  app.post("/api/jarvis/command", async (req, res) => {
    try {
      const {
        message,
        language = "auto",
        history = [],
        notes = [],
        timezone,
        confirmSensitive = false,
      } = req.body as {
        message?: string;
        language?: "en" | "fr" | "auto";
        history?: Array<{ role: "user" | "model"; text: string }>;
        notes?: Array<{ title: string; content: string; updatedAt?: string }>;
        timezone?: string;
        confirmSensitive?: boolean;
      };

      if (!message || !message.trim()) {
        return res.status(400).json({ error: "Command message is required." });
      }

      const result = await orchestrator.processCommand({
        message,
        language,
        history,
        notes,
        timezone,
        confirmSensitive,
      });

      res.json(result);
    } catch (error) {
      console.error("Jarvis command error:", error);
      const errMsg =
        error instanceof Error ? error.message : "Failed to process Jarvis command.";
      res.status(500).json({ error: errMsg });
    }
  });

  app.get("/api/jarvis/efficiency", (_req, res) => {
    const snapshot = orchestrator.efficiencyMonitor.getSnapshot(
      orchestrator.privacyFilter.getTotalRedactions(),
      orchestrator.memoryRetriever.count()
    );
    const cache = orchestrator.cacheManager.stats();
    res.json({ snapshot, cache });
  });

  app.post("/api/jarvis/cache/clear", (_req, res) => {
    orchestrator.cacheManager.clear();
    res.json({ ok: true });
  });

  app.get("/api/jarvis/schedule", (_req, res) => {
    res.json({ tasks: orchestrator.clockScheduler.listTasks() });
  });

  app.post("/api/jarvis/schedule/:id", (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status?: "completed" | "cancelled" };
    if (status !== "completed" && status !== "cancelled") {
      return res.status(400).json({ error: "Valid status ('completed' | 'cancelled') is required." });
    }
    const updated = orchestrator.clockScheduler.updateStatus(id, status);
    if (!updated) {
      return res.status(404).json({ error: "Scheduled task not found." });
    }
    res.json({ task: updated });
  });

  app.get("/api/jarvis/proofs", (_req, res) => {
    res.json({ receipts: orchestrator.proofManager.listReceipts(30) });
  });

  app.get("/api/jarvis/proofs/:id", (req, res) => {
    const receipt = orchestrator.proofManager.getReceipt(req.params.id);
    if (!receipt) {
      return res.status(404).json({ error: "Proof receipt not found." });
    }
    res.json({ receipt });
  });

  app.post("/api/jarvis/tts", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: "GEMINI_API_KEY is not configured in environment secrets.",
        });
      }

      const { text, language = "en", voiceName = "Charon" } = req.body as {
        text?: string;
        language?: "en" | "fr";
        voiceName?: string;
      };

      if (!text || !text.trim()) {
        return res
          .status(400)
          .json({ error: "Text is required for speech synthesis." });
      }

      const cleanText = text.replace(/[*_`#]/g, "").slice(0, 750);
      const style =
        language === "fr"
          ? "Assistant personnel français calme, articulé et courtois"
          : "Composed, articulate British personal assistant";

      const ttsResponse = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleanText,
                speechMetadata: { style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voiceName || "Charon",
              },
            },
          },
        },
      });

      const base64Audio =
        ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        return res.status(502).json({ error: "No audio returned by TTS model." });
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      });
    } catch (error) {
      console.error("Jarvis TTS error:", error);
      const errMsg =
        error instanceof Error ? error.message : "Speech synthesis failed.";
      res.status(500).json({ error: errMsg });
    }
  });

  app.post("/api/jarvis/transcribe", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: "GEMINI_API_KEY is not configured in environment secrets.",
        });
      }

      const { audioBase64, mimeType = "audio/webm" } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64) {
        return res.status(400).json({ error: "Audio payload is required." });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this spoken voice command accurately in English or French. Output only the spoken words.",
            },
          ],
        },
      });

      res.json({
        text: (response.text ?? "").trim(),
      });
    } catch (error) {
      console.error("Jarvis transcribe error:", error);
      const errMsg =
        error instanceof Error ? error.message : "Audio transcription failed.";
      res.status(500).json({ error: errMsg });
    }
  });

  app.post("/api/vc/navigate", async (req, res) => {
    try {
      const { url } = req.body as { url?: string };
      if (!url || !url.trim()) {
        return res.status(400).json({ error: "URL is required." });
      }
      const { data } = await orchestrator.browser.fetchPublicWebpage(url);
      res.json(data);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to load webpage.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/vc/search", async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || !query.trim()) {
        return res.status(400).json({ error: "Search query is required." });
      }
      const { data } = await orchestrator.browser.searchPublicWeb(query.trim());
      res.json(data);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Search failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/vc/plan", async (req, res) => {
    try {
      const { command, currentUrl, currentTitle, pageText } = req.body as {
        command?: string;
        currentUrl?: string;
        currentTitle?: string;
        pageText?: string;
      };
      if (!command || !command.trim()) {
        return res.status(400).json({ error: "Command is required." });
      }

      const trimmedPageText = pageText
        ? orchestrator.tokenOptimizer.trimContextText(pageText, 1200)
        : "";

      const planPrompt = [
        "You are the JARVIS Virtual Computer AI Planner.",
        `Current browser URL: ${currentUrl || "about:blank"}`,
        `Current page title: ${currentTitle || "None"}`,
        trimmedPageText ? `Current page text excerpt: ${trimmedPageText}` : "",
        `User command: "${command.trim()}"`,
        "Decide the exact structured browser action to execute: either 'search' (with query), 'open_url' (with url), 'scroll' (with direction 'up'|'down'), or 'summarize' (with summary of current page).",
      ]
        .filter(Boolean)
        .join("\n");

      const routed = await orchestrator.modelRouter.generateWithFallback({
        complexity: "standard",
        contents: [{ role: "user", parts: [{ text: planPrompt }] }],
        systemInstruction: "Plan exact browser automation steps in strict JSON.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            action: {
              type: Type.STRING,
              description: "One of: search, open_url, scroll, summarize",
            },
            target: {
              type: Type.STRING,
              description:
                "Search query, HTTPS URL, or scroll direction ('up'/'down').",
            },
            narration: {
              type: Type.STRING,
              description: "Short concise summary or narration for the user.",
            },
          },
          required: ["action", "target", "narration"],
        },
      });

      const parsed = JSON.parse(routed.text || "{}") as {
        action?: string;
        target?: string;
        narration?: string;
      };
      res.json(parsed);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Failed to plan virtual computer task.";
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/vc/python-files", (_req, res) => {
    try {
      const jarvisRoot = path.resolve(__dirname, "JARVIS");
      const files: Array<{ path: string; content: string }> = [];

      const walk = (dir: string) => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (
            entry.name === "__pycache__" ||
            entry.name === ".venv" ||
            entry.name === "data"
          ) {
            continue;
          }
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else {
            const rel = path.relative(jarvisRoot, full).replace(/\\/g, "/");
            files.push({
              path: `JARVIS/${rel}`,
              content: fs.readFileSync(full, "utf-8"),
            });
          }
        }
      };

      walk(jarvisRoot);
      files.sort((a, b) => a.path.localeCompare(b.path));
      res.json({ files });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "Could not load JARVIS Python files.",
      });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });

    // Vite 6's built-in @vite/client still opens an HMR WebSocket even when hmr: false.
    // Serve a clean no-WebSocket @vite/client shim before vite.middlewares so CSS injection
    // and import.meta.hot guards work without unhandled WebSocket rejections.
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript");
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("/{*path}", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "/", "http://localhost");
    if (url.pathname === "/api/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs, request) => {
    const url = new URL(request.url || "/api/live", "http://localhost");
    const rawLang = url.searchParams.get("lang");
    const lang: "auto" | "en" | "fr" =
      rawLang === "fr" ? "fr" : rawLang === "en" ? "en" : "auto";
    const voiceName = url.searchParams.get("voice") || "Charon";
    const timezone = url.searchParams.get("timezone") || "UTC";

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!process.env.GEMINI_API_KEY) {
      sendToClient({
        type: "error",
        message: "GEMINI_API_KEY is not configured in environment secrets.",
      });
      clientWs.close();
      return;
    }

    const timeCtx = orchestrator.clockScheduler.getTimeContext(
      lang === "fr" ? "fr" : "en",
      timezone
    );
    const langInstruction =
      lang === "fr"
        ? "Speak strictly in French unless the user switches to English."
        : lang === "en"
          ? "Speak strictly in English unless the user switches to French."
          : "Detect seamlessly whether the user speaks English or French and reply naturally in that exact language.";

    const systemInstruction = [
      "You are Jarvis, an intelligent, composed, bilingual (English & French) live voice assistant on a real-time phone call.",
      langInstruction,
      `Current local context: ${timeCtx.date}, ${timeCtx.time} (${timeCtx.timezone}).`,
      "Keep spoken responses natural, warm, and conversational (1-3 crisp sentences per turn unless asked for more detail) so dialogue flows fluidly like a live voice call.",
      "Always call your tools when the user asks to search Wikipedia, check the time/date, schedule a reminder, save a note, open a website, browse/search in the Virtual Computer, generate a research report, control music, take a screenshot, or run a system power command.",
      "Never use markdown formatting, bullet points, or robotic status codes in your spoken speech.",
    ].join("\n");

    let liveSession: Session | null = null;
    let isClosing = false;

    try {
      liveSession = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
          tools: [{ functionDeclarations: JARVIS_TOOL_DECLARATIONS }],
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            sendToClient({ type: "ready" });
          },
          onmessage: async (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendToClient({
                type: "input_transcript",
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendToClient({
                type: "output_transcript",
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendToClient({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              sendToClient({ type: "interrupted" });
            }

            if (content?.turnComplete) {
              sendToClient({ type: "turn_complete" });
            }

            const fnCalls = message.toolCall?.functionCalls;
            if (fnCalls && fnCalls.length > 0 && liveSession) {
              const responses = [];
              for (const call of fnCalls) {
                const fnName = call.name ?? "";
                const fnArgs = (call.args ?? {}) as Record<string, unknown>;
                const { result, action } = await orchestrator.executeToolCall(
                  fnName,
                  fnArgs,
                  lang,
                  timezone
                );
                if (action) {
                  sendToClient({ type: "action", action });
                }
                responses.push({
                  id: call.id,
                  name: fnName,
                  response: { result },
                });
              }
              liveSession.sendToolResponse({ functionResponses: responses });
            }
          },
          onerror: (err) => {
            console.error("Gemini Live session error:", err);
            sendToClient({
              type: "error",
              message: err?.message || "Live voice connection error.",
            });
          },
          onclose: () => {
            if (!isClosing) {
              sendToClient({ type: "closed" });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            }
          },
        },
      });

      liveSession.sendRealtimeInput({
        text:
          lang === "fr"
            ? "L'appel vocal vient de démarrer. Salue brièvement l'utilisateur selon l'heure et demande comment l'aider."
            : "The live voice call has just connected. Greet the user briefly based on the local time of day and ask how you can help.",
      });
    } catch (error) {
      console.error("Failed to connect Gemini Live:", error);
      sendToClient({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to initialize Gemini Live session.",
      });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (!liveSession || isClosing) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
        };
        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "text" && msg.text) {
          const safe = orchestrator.privacyFilter.sanitize(msg.text).sanitized;
          liveSession.sendRealtimeInput({ text: safe });
        }
      } catch {
        // Ignore malformed WebSocket frames
      }
    });

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    };

    clientWs.on("close", cleanup);
    clientWs.on("error", cleanup);
  });

  const PORT = 3000;
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Jarvis Assistant server running on http://localhost:${PORT}`);
  });
}

startServer();
