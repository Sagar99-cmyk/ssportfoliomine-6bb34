import {
  Content,
  FunctionDeclaration,
  GenerateContentResponse,
  GoogleGenAI,
  Part,
  ThinkingLevel,
} from "@google/genai";
import { ComplexityTier } from "../types.ts";

export interface ModelSelection {
  provider: "gemini" | "openrouter";
  model: string;
  thinkingLevel: ThinkingLevel;
}

export interface RoutedGenerationResult {
  text: string;
  response?: GenerateContentResponse;
  provider: "gemini" | "openrouter";
  model: string;
  thinkingLevel: string;
  recoveryUsed: boolean;
  recoveryNote?: string;
}

const SLEEP = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ModelRouter {
  private readonly ai: GoogleGenAI;

  constructor(ai: GoogleGenAI) {
    this.ai = ai;
  }

  selectForTask(complexity: ComplexityTier, needsTools: boolean): ModelSelection {
    // Use fast lightweight flash-lite for simple conversational / single-shot tasks without multi-step tools
    if (complexity === "simple" && !needsTools) {
      return {
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        thinkingLevel: ThinkingLevel.MINIMAL,
      };
    }
    if (complexity === "deep") {
      return {
        provider: "gemini",
        model: "gemini-4-hydrogen",
        thinkingLevel: ThinkingLevel.HIGH,
      };
    }
    return {
      provider: "gemini",
      model: "gemini-4-hydrogen",
      thinkingLevel: ThinkingLevel.LOW,
    };
  }

  async generateWithFallback(params: {
    complexity: ComplexityTier;
    contents: Content[];
    systemInstruction: string;
    tools?: FunctionDeclaration[];
    responseMimeType?: string;
    responseSchema?: unknown;
  }): Promise<RoutedGenerationResult> {
    const primary = this.selectForTask(
      params.complexity,
      Boolean(params.tools && params.tools.length > 0)
    );

    const candidates: ModelSelection[] = [
      primary,
      primary.model === "gemini-3.1-flash-lite"
        ? {
            provider: "gemini",
            model: "gemini-4-hydrogen",
            thinkingLevel: ThinkingLevel.LOW,
          }
        : {
            provider: "gemini",
            model: "gemini-3.1-flash-lite",
            thinkingLevel: ThinkingLevel.LOW,
          },
    ];

    let lastError: unknown;
    let attemptCount = 0;

    if (process.env.GEMINI_API_KEY) {
      for (const candidate of candidates) {
        for (let retry = 0; retry < 2; retry++) {
          attemptCount += 1;
          try {
            const response = await this.ai.models.generateContent({
              model: candidate.model,
              contents: params.contents,
              config: {
                systemInstruction: params.systemInstruction,
                thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
                ...(params.tools && params.tools.length > 0
                  ? { tools: [{ functionDeclarations: params.tools }] }
                  : {}),
                ...(params.responseMimeType
                  ? { responseMimeType: params.responseMimeType }
                  : {}),
                ...(params.responseSchema
                  ? { responseSchema: params.responseSchema }
                  : {}),
              },
            });

            return {
              text: (response.text ?? "").trim(),
              response,
              provider: "gemini",
              model: candidate.model,
              thinkingLevel: String(candidate.thinkingLevel),
              recoveryUsed: attemptCount > 1,
              recoveryNote:
                attemptCount > 1
                  ? `Recovered via ${candidate.model} on attempt ${attemptCount}.`
                  : undefined,
            };
          } catch (err) {
            lastError = err;
            await SLEEP(250 * (retry + 1));
          }
        }
      }
    }

    // Optional OpenRouter provider fallback if GEMINI_API_KEY failed or is absent
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    if (openrouterKey) {
      const openrouterModel =
        process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash";
      try {
        const promptMessages = [
          { role: "system", content: params.systemInstruction },
          ...params.contents.map((c) => ({
            role: c.role === "model" ? "assistant" : "user",
            content: (c.parts ?? [])
              .map((p: Part) => ("text" in p && p.text ? p.text : ""))
              .join("\n"),
          })),
        ];

        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openrouterKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: openrouterModel,
            messages: promptMessages,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const text = json.choices?.[0]?.message?.content?.trim() ?? "";
          if (text) {
            return {
              text,
              provider: "openrouter",
              model: openrouterModel,
              thinkingLevel: "DEFAULT",
              recoveryUsed: true,
              recoveryNote: "Recovered using OpenRouter fallback provider.",
            };
          }
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (!process.env.GEMINI_API_KEY && !openrouterKey) {
      throw new Error(
        "GEMINI_API_KEY is not configured in environment secrets."
      );
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("All model providers failed to generate a response.");
  }
}
