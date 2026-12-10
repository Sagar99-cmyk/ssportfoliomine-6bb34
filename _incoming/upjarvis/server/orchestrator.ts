import {
  Content,
  FunctionDeclaration,
  GoogleGenAI,
  Part,
  Type,
} from "@google/genai";
import { AdaptiveBrowser } from "./modules/adaptiveBrowser.ts";
import { CacheManager } from "./modules/cacheManager.ts";
import { ClockScheduler } from "./modules/clockScheduler.ts";
import { EfficiencyMonitor } from "./modules/efficiencyMonitor.ts";
import { HandoffManager } from "./modules/handoffManager.ts";
import { InputRouter } from "./modules/inputRouter.ts";
import { MemoryRetriever } from "./modules/memoryRetriever.ts";
import { ModelRouter } from "./modules/modelRouter.ts";
import { PrivacyFilter } from "./modules/privacyFilter.ts";
import { ProofSaveManager } from "./modules/proofSaveManager.ts";
import { ReportOptimizer } from "./modules/reportOptimizer.ts";
import { ResearchRouter } from "./modules/researchRouter.ts";
import { TokenOptimizer } from "./modules/tokenOptimizer.ts";
import { JarvisAction, ProofReceipt } from "./types.ts";

export interface OrchestratorCommandInput {
  message: string;
  language?: "en" | "fr" | "auto";
  history?: Array<{ role: "user" | "model"; text: string }>;
  notes?: Array<{ title: string; content: string; updatedAt?: string }>;
  timezone?: string;
  confirmSensitive?: boolean;
}

export interface OrchestratorCommandOutput {
  reply: string;
  actions: JarvisAction[];
  detectedLanguage: "en" | "fr";
  proofId: string;
  requiresConfirmation?: boolean;
  confirmationReason?: string;
  meta?: {
    model: string;
    provider: string;
    cacheHit: boolean;
    savedTokens: number;
    latencyMs: number;
    redactions: number;
  };
}

export const JARVIS_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_wikipedia",
    description:
      "Search Wikipedia in English or French for an article summary about a person, topic, event, science concept, or place.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "The topic or entity to look up on Wikipedia.",
        },
        lang: {
          type: Type.STRING,
          description: "Wikipedia language edition: 'en' or 'fr'.",
        },
      },
      required: ["query", "lang"],
    },
  },
  {
    name: "get_time_and_date",
    description:
      "Get the exact current local time, weekday, and calendar date in English or French.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lang: {
          type: Type.STRING,
          description: "Output language: 'en' or 'fr'.",
        },
      },
      required: ["lang"],
    },
  },
  {
    name: "schedule_task",
    description:
      "Schedule a reminder or future task using the user's local timezone.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Short reminder or task title.",
        },
        whenText: {
          type: Type.STRING,
          description: "Natural time phrase like 'in 15 minutes' or 'tomorrow at 9:00'.",
        },
        offsetMinutes: {
          type: Type.NUMBER,
          description: "Optional offset in minutes from now.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "save_note",
    description:
      "Save a note or reminder for the user into their persistent Jarvis workspace.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Short descriptive title for the note.",
        },
        content: {
          type: Type.STRING,
          description: "Full text content of the note.",
        },
      },
      required: ["title", "content"],
    },
  },
  {
    name: "open_website",
    description:
      "Prepare a verified website launch card for YouTube, Google, Wikipedia, GitHub, or any requested web destination.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        siteName: {
          type: Type.STRING,
          description: "Human-readable name of the website, e.g. 'YouTube' or 'Google'.",
        },
        url: {
          type: Type.STRING,
          description: "Full HTTPS URL to open, e.g. 'https://www.youtube.com'.",
        },
      },
      required: ["siteName", "url"],
    },
  },
  {
    name: "control_music",
    description:
      "Control the built-in Jarvis media player (play, pause, next track, previous track).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "One of: 'play', 'pause', 'next', 'previous'.",
        },
        trackHint: {
          type: Type.STRING,
          description: "Optional track name or mood requested by the user.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "take_screenshot",
    description:
      "Trigger a workspace or screen capture in the browser and save it to the user's captures list.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: "Short label for the screenshot capture.",
        },
      },
      required: ["label"],
    },
  },
  {
    name: "system_power_command",
    description:
      "Handle requests to shut down, restart, or sleep the computer. Returns the exact Linux/Windows command since web browsers cannot directly power off host hardware.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: "One of: 'shutdown', 'restart', 'sleep'.",
        },
      },
      required: ["command"],
    },
  },
  {
    name: "virtual_computer_task",
    description:
      "Operate the JARVIS Virtual Computer live browser window to search the web, open a URL, scroll/read a page, and extract content visually.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: "One of: 'search', 'open_url'.",
        },
        target: {
          type: Type.STRING,
          description: "The search query (when mode='search') or HTTPS URL (when mode='open_url').",
        },
      },
      required: ["mode", "target"],
    },
  },
  {
    name: "generate_research_report",
    description:
      "Conduct deep multi-source research and build a structured report with verified citations.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: "Research topic or comparison question.",
        },
      },
      required: ["topic"],
    },
  },
];

export class CentralOrchestrator {
  readonly inputRouter: InputRouter;
  readonly tokenOptimizer: TokenOptimizer;
  readonly cacheManager: CacheManager;
  readonly clockScheduler: ClockScheduler;
  readonly browser: AdaptiveBrowser;
  readonly researchRouter: ResearchRouter;
  readonly modelRouter: ModelRouter;
  readonly reportOptimizer: ReportOptimizer;
  readonly proofManager: ProofSaveManager;
  readonly privacyFilter: PrivacyFilter;
  readonly memoryRetriever: MemoryRetriever;
  readonly efficiencyMonitor: EfficiencyMonitor;

  constructor(ai: GoogleGenAI) {
    this.inputRouter = new InputRouter();
    this.tokenOptimizer = new TokenOptimizer();
    this.cacheManager = new CacheManager();
    this.clockScheduler = new ClockScheduler();
    this.browser = new AdaptiveBrowser(this.cacheManager);
    this.researchRouter = new ResearchRouter(
      this.browser,
      this.cacheManager,
      this.tokenOptimizer
    );
    this.modelRouter = new ModelRouter(ai);
    this.reportOptimizer = new ReportOptimizer(this.modelRouter);
    this.proofManager = new ProofSaveManager();
    this.privacyFilter = new PrivacyFilter();
    this.memoryRetriever = new MemoryRetriever();
    this.efficiencyMonitor = new EfficiencyMonitor();
  }

  async executeToolCall(
    name: string,
    args: Record<string, unknown>,
    preferredLanguage: "en" | "fr" | "auto",
    timezone?: string
  ): Promise<{ result: Record<string, unknown>; action?: JarvisAction }> {
    const fallbackLang: "en" | "fr" = preferredLanguage === "fr" ? "fr" : "en";

    switch (name) {
      case "search_wikipedia": {
        const query = String(args.query ?? "").trim();
        const lang: "en" | "fr" = args.lang === "fr" ? "fr" : fallbackLang;
        const { data: wiki } = await this.researchRouter.fetchWikipediaSummary(
          query,
          lang
        );
        return {
          result: wiki ?? { found: false, title: query },
          action: {
            type: "wikipedia",
            payload: (wiki ?? { found: false, title: query }) as Record<string, unknown>,
          },
        };
      }
      case "get_time_and_date": {
        const lang: "en" | "fr" = args.lang === "fr" ? "fr" : fallbackLang;
        return { result: this.clockScheduler.getTimeContext(lang, timezone) };
      }
      case "schedule_task": {
        const title = String(args.title ?? "").trim();
        const whenText = String(args.whenText ?? title).trim();
        const offsetMinutes =
          typeof args.offsetMinutes === "number" ? args.offsetMinutes : undefined;
        const scheduled = this.clockScheduler.scheduleFromText(
          whenText,
          fallbackLang,
          timezone,
          title,
          offsetMinutes
        );
        return {
          result: { scheduled: true, ...scheduled },
          action: {
            type: "schedule",
            payload: { ...scheduled },
          },
        };
      }
      case "save_note": {
        const title = String(args.title ?? "Voice Note").trim();
        const content = String(args.content ?? "").trim();
        this.memoryRetriever.rememberFact(title, content, "note");
        return {
          result: { saved: true, title, content },
          action: {
            type: "save_note",
            payload: { title, content },
          },
        };
      }
      case "open_website": {
        const siteName = String(args.siteName ?? "Website").trim();
        let safeUrl = "https://www.google.com";
        try {
          safeUrl = this.browser.validatePublicUrl(
            String(args.url ?? "https://www.google.com")
          );
        } catch {
          safeUrl = "https://www.google.com";
        }
        return {
          result: { ready: true, siteName, url: safeUrl },
          action: {
            type: "open_website",
            payload: { siteName, url: safeUrl },
          },
        };
      }
      case "control_music": {
        const actionName = String(args.action ?? "play");
        const trackHint = args.trackHint ? String(args.trackHint) : "";
        return {
          result: { executed: true, action: actionName, trackHint },
          action: {
            type: "control_music",
            payload: { action: actionName, trackHint },
          },
        };
      }
      case "take_screenshot": {
        const label = String(args.label ?? "Workspace Capture").trim();
        return {
          result: { triggered: true, label },
          action: {
            type: "take_screenshot",
            payload: { label },
          },
        };
      }
      case "system_power_command": {
        const command = String(args.command ?? "restart");
        const linuxCmd =
          command === "shutdown"
            ? "systemctl poweroff"
            : command === "sleep"
              ? "systemctl suspend"
              : "systemctl reboot";
        const winCmd =
          command === "shutdown"
            ? "shutdown /s /t 5"
            : command === "sleep"
              ? "rundll32.exe powrprof.dll,SetSuspendState 0,1,0"
              : "shutdown /r /t 5";
        return {
          result: {
            browserRestricted: true,
            command,
            linuxCmd,
            winCmd,
          },
          action: {
            type: "system_command",
            payload: { command, linuxCmd, winCmd },
          },
        };
      }
      case "virtual_computer_task": {
        const mode =
          String(args.mode ?? "search") === "open_url" ? "open_url" : "search";
        const target = String(args.target ?? "").trim();
        try {
          if (mode === "open_url") {
            const { data: pageData } = await this.browser.fetchPublicWebpage(target);
            return {
              result: {
                ok: true,
                mode,
                title: pageData.title,
                url: pageData.url,
                summary: pageData.summaryText.slice(0, 1200),
              },
              action: {
                type: "virtual_computer",
                payload: { mode, target, pageData },
              },
            };
          }
          const { data: searchData } = await this.browser.searchPublicWeb(target);
          return {
            result: {
              ok: true,
              mode,
              query: target,
              topResults: searchData.results.slice(0, 4),
            },
            action: {
              type: "virtual_computer",
              payload: { mode, target, pageData: searchData },
            },
          };
        } catch (err) {
          return {
            result: {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : "Virtual computer navigation error.",
            },
          };
        }
      }
      case "generate_research_report": {
        const topic = String(args.topic ?? "").trim();
        const research = await this.researchRouter.executeResearch(
          topic,
          "deep_research",
          fallbackLang
        );
        const report = await this.reportOptimizer.buildReport(
          topic,
          research,
          fallbackLang
        );
        const receipt = this.proofManager.saveReceipt({
          category: "report",
          query: topic,
          summary: report.executiveSummary,
          references: report.sources,
          handoffs: [
            {
              from: "ResearchRouter",
              to: "ReportOptimizer",
              reason: "Deep research tool invocation",
              timestamp: new Date().toISOString(),
              ok: true,
            },
          ],
          permissionChecked: true,
          recoveryUsed: false,
          usage: {
            provider: "gemini",
            model: "gemini-4-hydrogen",
            thinkingLevel: "HIGH",
            cacheHit: research.cacheHit,
            originalTokens: 0,
            optimizedTokens: 0,
            savedTokens: 0,
            latencyMs: 0,
          },
          report,
        });
        report.proofId = receipt.id;
        return {
          result: {
            ok: true,
            title: report.title,
            executiveSummary: report.executiveSummary,
            sources: report.sources,
            proofId: receipt.id,
          },
          action: {
            type: "report",
            payload: { ...report },
          },
        };
      }
      default:
        return { result: { error: `Unknown tool: ${name}` } };
    }
  }

  async processCommand(
    input: OrchestratorCommandInput
  ): Promise<OrchestratorCommandOutput> {
    const startMs = Date.now();
    const handoffs = new HandoffManager();

    // 0. Privacy Filter: sanitize sensitive credentials/tokens before routing or prompt building
    const privacy = this.privacyFilter.sanitize(input.message);
    const safeMessage = privacy.sanitized;
    const safeHistory = (input.history ?? []).map((h) => ({
      role: h.role,
      text: this.privacyFilter.sanitize(h.text).sanitized,
    }));
    if (privacy.redactionCount > 0) {
      handoffs.record(
        "UserInput",
        "PrivacyFilter",
        `Redacted ${privacy.redactionCount} sensitive token(s)`
      );
    }

    const route = this.inputRouter.route(safeMessage, input.language ?? "auto");
    handoffs.record("UserInput", "InputRouter", `Classified as ${route.category}`);

    // 1. Permission gate for sensitive actions (Approval Manager)
    if (route.permissionSensitive && !input.confirmSensitive) {
      const reply =
        route.language === "fr"
          ? `Cette action est sensible (${route.permissionReason}). Veuillez confirmer avant que je l'exécute.`
          : `This action involves sensitive operations (${route.permissionReason}). Please confirm before proceeding.`;

      const latencyMs = Date.now() - startMs;
      const receipt = this.proofManager.saveReceipt({
        category: route.category,
        query: route.extractedQuery,
        summary: reply,
        references: [],
        handoffs: handoffs.getTrace(),
        permissionChecked: true,
        permissionNote: route.permissionReason,
        recoveryUsed: false,
        usage: {
          provider: "local",
          model: "permission-gate",
          thinkingLevel: "NONE",
          cacheHit: false,
          originalTokens: 0,
          optimizedTokens: 0,
          savedTokens: 0,
          latencyMs,
        },
      });

      this.efficiencyMonitor.recordExecution({
        category: route.category,
        model: "permission-gate",
        provider: "local",
        cacheHit: false,
        originalTokens: 0,
        optimizedTokens: 0,
        savedTokens: 0,
        latencyMs,
        status: "blocked",
        summary: `Awaiting confirmation: ${route.extractedQuery}`,
      });

      return {
        reply,
        actions: [],
        detectedLanguage: route.language,
        proofId: receipt.id,
        requiresConfirmation: true,
        confirmationReason: route.permissionReason,
        meta: {
          model: "permission-gate",
          provider: "local",
          cacheHit: false,
          savedTokens: 0,
          latencyMs,
          redactions: privacy.redactionCount,
        },
      };
    }

    // 2a. Clock fast path for direct time/date/timezone questions (zero LLM tokens)
    if (route.category === "time_date") {
      const timeCtx = this.clockScheduler.getTimeContext(
        route.language,
        input.timezone
      );
      handoffs.record("InputRouter", "ClockScheduler", "Resolved local time & date");
      const reply =
        route.language === "fr"
          ? `Il est actuellement ${timeCtx.time}, ${timeCtx.date} (${timeCtx.timezone}).`
          : `It is currently ${timeCtx.time} on ${timeCtx.date} (${timeCtx.timezone}).`;

      const latencyMs = Date.now() - startMs;
      const receipt = this.proofManager.saveReceipt({
        category: "time_date",
        query: route.extractedQuery,
        summary: reply,
        references: [],
        handoffs: handoffs.getTrace(),
        permissionChecked: true,
        recoveryUsed: false,
        usage: {
          provider: "local",
          model: "clock-scheduler",
          thinkingLevel: "NONE",
          cacheHit: false,
          originalTokens: 0,
          optimizedTokens: 0,
          savedTokens: 0,
          latencyMs,
        },
      });

      this.efficiencyMonitor.recordExecution({
        category: "time_date",
        model: "clock-scheduler",
        provider: "local",
        cacheHit: false,
        originalTokens: 0,
        optimizedTokens: 0,
        savedTokens: 0,
        latencyMs,
        status: "ok",
        summary: reply,
      });

      return {
        reply,
        actions: [],
        detectedLanguage: route.language,
        proofId: receipt.id,
        meta: {
          model: "clock-scheduler",
          provider: "local",
          cacheHit: false,
          savedTokens: 0,
          latencyMs,
          redactions: privacy.redactionCount,
        },
      };
    }

    // 2b. Clock & Scheduler fast path for direct reminder scheduling (zero LLM tokens)
    if (route.category === "schedule") {
      const scheduled = this.clockScheduler.scheduleFromText(
        safeMessage,
        route.language,
        input.timezone
      );
      handoffs.record("InputRouter", "ClockScheduler", `Scheduled for ${scheduled.dueLocalLabel}`);
      const reply =
        route.language === "fr"
          ? `C'est planifié : « ${scheduled.title} » pour ${scheduled.dueLocalLabel} (${scheduled.timezone}).`
          : `Scheduled "${scheduled.title}" for ${scheduled.dueLocalLabel} (${scheduled.timezone}).`;

      const action: JarvisAction = {
        type: "schedule",
        payload: { ...scheduled },
      };

      const latencyMs = Date.now() - startMs;
      const receipt = this.proofManager.saveReceipt({
        category: "schedule",
        query: route.extractedQuery,
        summary: reply,
        references: [],
        handoffs: handoffs.getTrace(),
        permissionChecked: true,
        recoveryUsed: false,
        usage: {
          provider: "local",
          model: "clock-scheduler",
          thinkingLevel: "NONE",
          cacheHit: false,
          originalTokens: 0,
          optimizedTokens: 0,
          savedTokens: 0,
          latencyMs,
        },
      });

      this.efficiencyMonitor.recordExecution({
        category: "schedule",
        model: "clock-scheduler",
        provider: "local",
        cacheHit: false,
        originalTokens: 0,
        optimizedTokens: 0,
        savedTokens: 0,
        latencyMs,
        status: "ok",
        summary: reply,
      });

      return {
        reply,
        actions: [action],
        detectedLanguage: route.language,
        proofId: receipt.id,
        meta: {
          model: "clock-scheduler",
          provider: "local",
          cacheHit: false,
          savedTokens: 0,
          latencyMs,
          redactions: privacy.redactionCount,
        },
      };
    }

    // 3. Exact + Safe Semantic Cache check (skips time-sensitive, personal, and action queries)
    const canCacheResponse = CacheManager.isSafeForSemanticCache(
      route.category,
      route.extractedQuery
    );
    const exactCacheKey = CacheManager.makeKey(
      "command",
      route.language,
      route.category,
      route.extractedQuery
    );
    const semanticCacheKey = CacheManager.makeKey(
      "semantic",
      route.language,
      route.category,
      CacheManager.normalizeSemanticQuery(route.extractedQuery)
    );

    if (canCacheResponse && safeHistory.length <= 2) {
      const exactHit = this.cacheManager.get<{
        reply: string;
        actions: JarvisAction[];
        references: Array<{ title: string; url: string }>;
      }>(exactCacheKey, false);
      const semanticHit = !exactHit
        ? this.cacheManager.get<{
            reply: string;
            actions: JarvisAction[];
            references: Array<{ title: string; url: string }>;
          }>(semanticCacheKey, true)
        : undefined;
      const cached = exactHit || semanticHit;

      if (cached) {
        handoffs.record(
          "InputRouter",
          "SemanticCache",
          exactHit ? "Exact cache hit" : "Semantic cache hit"
        );
        const latencyMs = Date.now() - startMs;
        const estimatedSaved = Math.max(120, Math.ceil(cached.reply.length / 3) + 90);
        const receipt = this.proofManager.saveReceipt({
          category: route.category,
          query: route.extractedQuery,
          summary: cached.reply,
          references: cached.references,
          handoffs: handoffs.getTrace(),
          permissionChecked: true,
          recoveryUsed: false,
          usage: {
            provider: "cache",
            model: exactHit ? "cache-hit" : "semantic-cache-hit",
            thinkingLevel: "NONE",
            cacheHit: true,
            originalTokens: estimatedSaved,
            optimizedTokens: 0,
            savedTokens: estimatedSaved,
            latencyMs,
          },
        });

        this.efficiencyMonitor.recordExecution({
          category: route.category,
          model: exactHit ? "cache-hit" : "semantic-cache-hit",
          provider: "cache",
          cacheHit: true,
          semanticCacheHit: Boolean(semanticHit),
          originalTokens: estimatedSaved,
          optimizedTokens: 0,
          savedTokens: estimatedSaved,
          latencyMs,
          status: "ok",
          summary: cached.reply,
        });

        return {
          reply: cached.reply,
          actions: cached.actions,
          detectedLanguage: route.language,
          proofId: receipt.id,
          meta: {
            model: exactHit ? "cache-hit" : "semantic-cache-hit",
            provider: "cache",
            cacheHit: true,
            savedTokens: estimatedSaved,
            latencyMs,
            redactions: privacy.redactionCount,
          },
        };
      }
    }

    // 4. Deep Research Pipeline with Task Checkpointing
    if (route.category === "deep_research") {
      const cpId = `cp-${Date.now()}`;
      this.efficiencyMonitor.upsertCheckpoint(
        cpId,
        "deep_research",
        "search_sources",
        "running",
        route.extractedQuery
      );

      const { value: research, recovered: researchRecovered } =
        await handoffs.transfer(
          "InputRouter",
          "ResearchRouter",
          "Multi-source deep research",
          () =>
            this.researchRouter.executeResearch(
              route.extractedQuery,
              "deep_research",
              route.language
            ),
          () =>
            this.researchRouter.executeResearch(
              route.extractedQuery,
              "quick_lookup",
              route.language
            )
        );

      this.efficiencyMonitor.upsertCheckpoint(
        cpId,
        "deep_research",
        "build_report",
        researchRecovered ? "recovered" : "running",
        `Collected ${research.searchResults.length} source(s)`
      );

      const { value: report, recovered: reportRecovered } =
        await handoffs.transfer(
          "ResearchRouter",
          "ReportOptimizer",
          "Synthesize structured report",
          () =>
            this.reportOptimizer.buildReport(
              route.extractedQuery,
              research,
              route.language
            )
        );

      const action: JarvisAction = {
        type: "report",
        payload: { ...report },
      };

      const latencyMs = Date.now() - startMs;
      const receipt = this.proofManager.saveReceipt({
        category: "deep_research",
        query: route.extractedQuery,
        summary: report.executiveSummary,
        references: report.sources,
        handoffs: handoffs.getTrace(),
        permissionChecked: true,
        recoveryUsed: researchRecovered || reportRecovered,
        usage: {
          provider: "gemini",
          model: "gemini-4-hydrogen",
          thinkingLevel: "HIGH",
          cacheHit: research.cacheHit,
          originalTokens: 0,
          optimizedTokens: 0,
          savedTokens: 0,
          latencyMs,
        },
        report,
      });

      report.proofId = receipt.id;
      action.payload = { ...report };

      this.efficiencyMonitor.upsertCheckpoint(
        cpId,
        "deep_research",
        "completed",
        researchRecovered || reportRecovered ? "recovered" : "completed",
        report.title
      );

      this.efficiencyMonitor.recordExecution({
        category: "deep_research",
        model: "gemini-4-hydrogen",
        provider: "gemini",
        cacheHit: research.cacheHit,
        originalTokens: 0,
        optimizedTokens: 0,
        savedTokens: 0,
        latencyMs,
        status: researchRecovered || reportRecovered ? "recovered" : "ok",
        summary: report.title,
      });

      const cachePayload = {
        reply: report.executiveSummary,
        actions: [action],
        references: report.sources,
      };
      this.cacheManager.set(exactCacheKey, cachePayload, 5 * 60_000);
      if (canCacheResponse) {
        this.cacheManager.set(semanticCacheKey, cachePayload, 5 * 60_000);
      }

      return {
        reply: report.executiveSummary,
        actions: [action],
        detectedLanguage: route.language,
        proofId: receipt.id,
        meta: {
          model: "gemini-4-hydrogen",
          provider: "gemini",
          cacheHit: research.cacheHit,
          savedTokens: 0,
          latencyMs,
          redactions: privacy.redactionCount,
        },
      };
    }

    // 5. Standard & Fast Path: MemoryRetriever + TokenOptimizer -> ModelRouter -> EfficiencyMonitor
    const optimized = this.tokenOptimizer.optimizeHistory(
      safeHistory,
      route.complexity
    );
    const relevantMemories = this.memoryRetriever.retrieveRelevant(
      route.extractedQuery,
      input.notes ?? [],
      3
    );
    const memoryContext = this.tokenOptimizer.formatMemoryContext(relevantMemories);

    handoffs.record(
      "InputRouter",
      "TokenOptimizer",
      `Reduced ${optimized.originalTokens} -> ${optimized.optimizedTokens} tokens (${relevantMemories.length} memory hits)`
    );

    const timeCtx = this.clockScheduler.getTimeContext(
      route.language,
      input.timezone
    );
    const langDirective =
      input.language === "fr"
        ? "Respond strictly in French unless the user explicitly switches to English."
        : input.language === "en"
          ? "Respond strictly in English unless the user explicitly switches to French."
          : "Detect whether the user is speaking English or French and reply naturally in that exact same language.";

    // Keep stable core instructions first (Prompt Cache prefix stability), dynamic context last
    const stablePrefix = [
      "You are Jarvis, a composed, intelligent, bilingual (English & French) personal assistant.",
      "Always use your tools when the user asks to: search Wikipedia, check the time or date, schedule a reminder, save a note, open a website, browse/search in the Virtual Computer, generate a research report, control music playback, take a screenshot, or issue a system command.",
      "Never use markdown code fences or robotic status codes in conversational speech replies.",
    ];

    const dynamicTail = [
      langDirective,
      this.tokenOptimizer.buildResponseDirective(route.complexity),
      `Current local context: ${timeCtx.date}, ${timeCtx.time} (${timeCtx.timezone}).`,
      memoryContext ?? "",
      optimized.summaryNote ?? "",
    ];

    const systemInstruction = [...stablePrefix, ...dynamicTail]
      .filter(Boolean)
      .join("\n");

    const contents: Content[] = [
      ...optimized.history.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: "user",
        parts: [{ text: safeMessage.trim() }],
      },
    ];

    const collectedActions: JarvisAction[] = [];
    const references: Array<{ title: string; url: string }> = [];

    const needsTools = route.category !== "chat" || route.requiresBrowser;
    const toolsList = needsTools ? JARVIS_TOOL_DECLARATIONS : undefined;

    let routed = await this.modelRouter.generateWithFallback({
      complexity: route.complexity,
      contents,
      systemInstruction,
      tools: toolsList,
    });
    let recoveryUsed = routed.recoveryUsed;
    let recoveryNote = routed.recoveryNote;

    handoffs.record("TokenOptimizer", "ModelRouter", `Routed to ${routed.model}`);

    let round = 0;
    while (
      routed.response?.functionCalls &&
      routed.response.functionCalls.length > 0 &&
      round < 3
    ) {
      round += 1;
      const modelContent = routed.response.candidates?.[0]?.content;
      if (!modelContent) break;
      contents.push(modelContent);

      const toolResponseParts: Part[] = [];
      for (const fnCall of routed.response.functionCalls) {
        const fnName = fnCall.name ?? "";
        const fnArgs = (fnCall.args ?? {}) as Record<string, unknown>;
        const { result, action } = await this.executeToolCall(
          fnName,
          fnArgs,
          input.language ?? "auto",
          input.timezone
        );
        handoffs.record("ModelRouter", `Tool:${fnName}`, "Executed tool call");
        if (action) {
          collectedActions.push(action);
          const url = typeof action.payload.url === "string" ? action.payload.url : "";
          const title =
            typeof action.payload.title === "string"
              ? action.payload.title
              : typeof action.payload.siteName === "string"
                ? action.payload.siteName
                : fnName;
          if (url) {
            references.push({ title, url });
          }
        }
        toolResponseParts.push({
          functionResponse: {
            id: fnCall.id,
            name: fnName,
            response: { result },
          },
        });
      }

      contents.push({
        role: "user",
        parts: toolResponseParts,
      });

      routed = await this.modelRouter.generateWithFallback({
        complexity: route.complexity,
        contents,
        systemInstruction,
        tools: toolsList,
      });
      if (routed.recoveryUsed) {
        recoveryUsed = true;
        recoveryNote = routed.recoveryNote;
      }
    }

    const replyText =
      routed.text ||
      (route.language === "fr" ? "Commande exécutée." : "Command completed.");

    if (canCacheResponse && (collectedActions.length > 0 || route.category === "chat")) {
      const cachePayload = { reply: replyText, actions: collectedActions, references };
      this.cacheManager.set(exactCacheKey, cachePayload, 5 * 60_000);
      this.cacheManager.set(semanticCacheKey, cachePayload, 5 * 60_000);
    }

    const latencyMs = Date.now() - startMs;
    const receipt: ProofReceipt = this.proofManager.saveReceipt({
      category: route.category,
      query: route.extractedQuery,
      summary: replyText,
      references,
      handoffs: handoffs.getTrace(),
      permissionChecked: true,
      recoveryUsed,
      recoveryNote,
      usage: {
        provider: routed.provider,
        model: routed.model,
        thinkingLevel: routed.thinkingLevel,
        cacheHit: false,
        originalTokens: optimized.originalTokens,
        optimizedTokens: optimized.optimizedTokens,
        savedTokens: optimized.savedTokens,
        latencyMs,
      },
    });

    this.efficiencyMonitor.recordExecution({
      category: route.category,
      model: routed.model,
      provider: routed.provider,
      cacheHit: false,
      originalTokens: optimized.originalTokens,
      optimizedTokens: optimized.optimizedTokens,
      savedTokens: optimized.savedTokens,
      latencyMs,
      status: recoveryUsed ? "recovered" : "ok",
      summary: replyText,
    });

    return {
      reply: replyText,
      actions: collectedActions,
      detectedLanguage: route.language,
      proofId: receipt.id,
      meta: {
        model: routed.model,
        provider: routed.provider,
        cacheHit: false,
        savedTokens: optimized.savedTokens,
        latencyMs,
        redactions: privacy.redactionCount,
      },
    };
  }
}
