import type { BrainStatusInfo } from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import {
  getAgentModelSettings,
  getRuntimeCoreBrainApiKey,
} from "../workers/modelConfig.js";

export type GeminiTransport =
  | "gemini_direct"
  | "sprite_connector"
  | "local_fallback";

export type GeminiModelTier = "primary" | "advanced" | "fallback";

export interface GeminiGenerateOptions {
  model?: string;
  systemInstruction?: string;
  prompt: string;
  responseMimeType?: "application/json" | "text/plain";
  temperature?: number;
  maxOutputTokens?: number;
  /** Keep thinking minimal/low for fast Freefall decision checks & streaming dispatch */
  disableThinking?: boolean;
  /** Optional callback for streaming text deltas when direct SSE streaming is active */
  onChunk?: (chunkText: string) => void;
}

export interface GeminiGenerateResult {
  text: string;
  model: string;
  transport: GeminiTransport;
  latencyMs: number;
  usage?: {
    promptTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

interface GeminiRawPart {
  text?: string;
  thought?: boolean;
}

interface GeminiRawResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiRawPart[];
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

const DEFAULT_PRIMARY_MODEL = "gemini-helium";
const DEFAULT_ADVANCED_MODEL = "gemini-4-neon";
const DEFAULT_FALLBACK_MODEL = "gemini-4-hydrogen";

let cachedConnector: {
  gatewayUrl: string;
  name: string;
  expiresAt: number;
} | null = null;

function estimateGeminiCostUsd(
  model: string,
  promptTokens: number,
  outputTokens: number
): number {
  const isAdvanced = /neon|pro/i.test(model);
  const isHelium = /helium|lite/i.test(model);
  const inputRate = isAdvanced ? 1.25 : isHelium ? 0.15 : 0.35;
  const outputRate = isAdvanced ? 5.0 : isHelium ? 0.6 : 1.5;
  const cost =
    (promptTokens / 1_000_000) * inputRate +
    (outputTokens / 1_000_000) * outputRate;
  return Number(Math.max(0.0001, cost).toFixed(4));
}

function buildRequestBody(
  opts: GeminiGenerateOptions,
  model: string
): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.25,
    maxOutputTokens: opts.maxOutputTokens ?? 4096,
    ...(opts.responseMimeType
      ? { responseMimeType: opts.responseMimeType }
      : {}),
  };

  if (opts.disableThinking) {
    if (/helium/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
    } else if (/gemini-4/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    } else if (/gemini-2\.5-flash$/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
  } else if (/gemini-4/i.test(model)) {
    // Keep Gemini 4 structured planning fast & reliable without excessive hidden thought tokens
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: opts.prompt }],
      },
    ],
    generationConfig,
  };

  if (opts.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: opts.systemInstruction }],
    };
  }
  return body;
}

function extractTextFromRaw(
  raw: GeminiRawResponse,
  preserveWhitespace = false
): {
  text: string;
  promptTokens: number;
  outputTokens: number;
} {
  if (raw.error) {
    throw new Error(
      `Gemini API error (${raw.error.code ?? "unknown"}): ${raw.error.message || raw.error.status}`
    );
  }
  const parts = raw.candidates?.[0]?.content?.parts || [];
  // Filter out Gemini 4 reasoning parts (`thought: true`) so structured JSON stays pristine
  const joined = parts
    .filter((p) => !p.thought)
    .map((p) => p.text || "")
    .join("");
  const text = preserveWhitespace ? joined : joined.trim();
  return {
    text,
    promptTokens: raw.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: raw.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

export class GeminiClient {
  /** Primary model for fast checks & standard planning (default: gemini-helium) */
  get primaryModel(): string {
    const settings = getAgentModelSettings();
    if (
      settings.coreBrain.provider === "gemini" &&
      settings.coreBrain.model &&
      !process.env.GEMINI_PRIMARY_MODEL?.trim()
    ) {
      return settings.coreBrain.model;
    }
    return (
      process.env.GEMINI_PRIMARY_MODEL?.trim() ||
      process.env.GEMINI_FAST_MODEL?.trim() ||
      DEFAULT_PRIMARY_MODEL
    );
  }

  /** Advanced model for complex/existing-project PM Brain planning (default: gemini-4-neon) */
  get advancedModel(): string {
    return (
      process.env.GEMINI_ADVANCED_MODEL?.trim() ||
      process.env.GEMINI_PLANNER_MODEL?.trim() ||
      DEFAULT_ADVANCED_MODEL
    );
  }

  /** Automatic fallback model when primary or advanced fails (default: gemini-4-hydrogen) */
  get fallbackModel(): string {
    return (
      process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL
    );
  }

  /** Convenience aliases kept for backwards compatibility */
  get plannerModel(): string {
    return this.advancedModel;
  }

  get fastModel(): string {
    return this.primaryModel;
  }

  private get directApiKey(): string {
    return (
      getRuntimeCoreBrainApiKey("gemini") ||
      (process.env.GEMINI_API_KEY || "").trim()
    );
  }

  private get preferSpriteConnector(): boolean {
    return (
      process.env.GEMINI_TRANSPORT?.trim().toLowerCase() === "sprite_connector"
    );
  }

  async resolveSpriteGeminiConnector(
    forceRefresh = false
  ): Promise<{ gatewayUrl: string; name: string } | null> {
    if (!spriteRuntime.isLive) return null;
    if (
      !forceRefresh &&
      cachedConnector &&
      cachedConnector.expiresAt > Date.now()
    ) {
      return {
        gatewayUrl: cachedConnector.gatewayUrl,
        name: cachedConnector.name,
      };
    }

    const status = await spriteRuntime.getStatus();
    const match = status.connectors.find(
      (c) =>
        c.status === "connected" &&
        (c.name.toLowerCase().includes("gemini") ||
          c.baseApiUrl.includes("generativelanguage.googleapis.com"))
    );

    if (!match) return null;

    cachedConnector = {
      gatewayUrl: match.gatewayUrl.replace(/\/+$/, ""),
      name: match.name,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };

    return {
      gatewayUrl: cachedConnector.gatewayUrl,
      name: cachedConnector.name,
    };
  }

  async getStatus(): Promise<BrainStatusInfo> {
    const checkedAt = new Date().toISOString();
    const hasDirectKey = this.directApiKey.length > 0;
    const modelSettings = getAgentModelSettings();
    const base = {
      primaryModel: this.primaryModel,
      advancedModel: this.advancedModel,
      fallbackModel: this.fallbackModel,
      plannerModel: this.advancedModel,
      fastCheckModel: this.primaryModel,
      coreProvider: modelSettings.coreBrain.provider,
      coreModel: modelSettings.coreBrain.model,
      apiKeyConfigured: modelSettings.coreBrain.apiKeyConfigured || hasDirectKey,
      apiKeyHint: modelSettings.coreBrain.apiKeyHint,
      keysOutsideSprite: true,
      checkedAt,
    };

    if (hasDirectKey && !this.preferSpriteConnector) {
      return {
        ready: true,
        transport: "gemini_direct",
        ...base,
      };
    }

    const connector = await this.resolveSpriteGeminiConnector().catch(
      () => null
    );
    if (connector) {
      return {
        ready: true,
        transport: "sprite_connector",
        connectorName: connector.name,
        connectorGatewayUrl: connector.gatewayUrl,
        ...base,
      };
    }

    if (hasDirectKey) {
      return {
        ready: true,
        transport: "gemini_direct",
        ...base,
      };
    }

    return {
      ready: false,
      transport: "local_fallback",
      ...base,
    };
  }

  private async callDirect(
    model: string,
    opts: GeminiGenerateOptions
  ): Promise<GeminiGenerateResult> {
    const started = Date.now();
    const body = buildRequestBody(opts, model);

    if (opts.onChunk) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:streamGenerateContent?alt=sse`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.directApiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "");
        throw new Error(
          `Gemini direct stream failed (${res.status}): ${errText || res.statusText}`
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let promptTokens = 0;
      let outputTokens = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload) as GeminiRawResponse;
            const extracted = extractTextFromRaw(parsed, true);
            if (extracted.text) {
              fullText += extracted.text;
              opts.onChunk(extracted.text);
            }
            if (extracted.promptTokens) promptTokens = extracted.promptTokens;
            if (extracted.outputTokens) outputTokens = extracted.outputTokens;
          } catch {
            // ignore partial SSE framing lines
          }
        }
      }

      const finalText = fullText.trim();
      if (!finalText) {
        throw new Error(`Gemini model "${model}" returned empty streamed text`);
      }

      return {
        text: finalText,
        model,
        transport: "gemini_direct",
        latencyMs: Date.now() - started,
        usage: {
          promptTokens,
          outputTokens,
          estimatedCostUsd: estimateGeminiCostUsd(
            model,
            promptTokens,
            outputTokens
          ),
        },
      };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": this.directApiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Gemini direct request failed (${res.status}): ${errText || res.statusText}`
      );
    }

    const raw = (await res.json()) as GeminiRawResponse;
    const extracted = extractTextFromRaw(raw);
    if (!extracted.text) {
      throw new Error(`Gemini model "${model}" returned empty text`);
    }

    return {
      text: extracted.text,
      model,
      transport: "gemini_direct",
      latencyMs: Date.now() - started,
      usage: {
        promptTokens: extracted.promptTokens,
        outputTokens: extracted.outputTokens,
        estimatedCostUsd: estimateGeminiCostUsd(
          model,
          extracted.promptTokens,
          extracted.outputTokens
        ),
      },
    };
  }

  private async callViaSpriteConnector(
    model: string,
    gatewayUrl: string,
    opts: GeminiGenerateOptions
  ): Promise<GeminiGenerateResult> {
    const started = Date.now();
    const bodyJson = JSON.stringify(buildRequestBody(opts, model));
    const b64 = Buffer.from(bodyJson, "utf8").toString("base64");
    const targetUrl = `${gatewayUrl}/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    // Safe base64 piping avoids shell quoting issues and leaves zero secrets inside Sprite
    const cmd = `printf '%s' '${b64}' | base64 -d | curl -sS --max-time 40 -X POST -H 'Content-Type: application/json' --data-binary @- '${targetUrl}'`;
    const execRes = await spriteRuntime.execCommand(cmd);

    if (execRes.exitCode !== 0 && !execRes.stdout.trim()) {
      throw new Error(
        `Sprite Gemini Connector exec failed (exit ${execRes.exitCode}): ${execRes.stderr}`
      );
    }

    const rawText = execRes.stdout.trim();
    let parsed: GeminiRawResponse;
    try {
      parsed = JSON.parse(rawText) as GeminiRawResponse;
    } catch {
      throw new Error(
        `Sprite Gemini Connector returned non-JSON response: ${rawText.slice(0, 260)}`
      );
    }

    const extracted = extractTextFromRaw(parsed);
    if (!extracted.text) {
      throw new Error(
        `Sprite Gemini Connector model "${model}" returned empty text`
      );
    }
    if (opts.onChunk) {
      opts.onChunk(extracted.text);
    }

    return {
      text: extracted.text,
      model,
      transport: "sprite_connector",
      latencyMs: Date.now() - started,
      usage: {
        promptTokens: extracted.promptTokens,
        outputTokens: extracted.outputTokens,
        estimatedCostUsd: estimateGeminiCostUsd(
          model,
          extracted.promptTokens,
          extracted.outputTokens
        ),
      },
    };
  }

  async generate(
    opts: GeminiGenerateOptions,
    tier: GeminiModelTier = "primary"
  ): Promise<GeminiGenerateResult> {
    const orderedModels = opts.model
      ? [opts.model, this.fallbackModel]
      : tier === "advanced"
        ? [this.advancedModel, this.fallbackModel, this.primaryModel]
        : tier === "fallback"
          ? [this.fallbackModel, this.primaryModel]
          : [this.primaryModel, this.fallbackModel];

    const candidates = Array.from(new Set(orderedModels));

    const hasDirect = this.directApiKey.length > 0;
    const useDirectFirst = hasDirect && !this.preferSpriteConnector;
    const connector = useDirectFirst
      ? null
      : await this.resolveSpriteGeminiConnector().catch(() => null);

    let lastError: unknown = null;

    for (const model of candidates) {
      try {
        if (useDirectFirst) {
          return await this.callDirect(model, opts);
        }
        if (connector) {
          return await this.callViaSpriteConnector(
            model,
            connector.gatewayUrl,
            opts
          );
        }
        if (hasDirect) {
          return await this.callDirect(model, opts);
        }
        throw new Error(
          "Neither GEMINI_API_KEY nor a live Fly.io Sprites Google Gemini Connector is available."
        );
      } catch (err) {
        lastError = err;
        // Automatically fail over to the next candidate (gemini-4-hydrogen fallback)
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(String(lastError || "Gemini generation failed"));
  }

  async listAvailableModels(): Promise<{
    transport: GeminiTransport;
    models: string[];
  }> {
    if (this.directApiKey && !this.preferSpriteConnector) {
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
        {
          headers: { "x-goog-api-key": this.directApiKey },
        }
      );
      if (!res.ok) {
        throw new Error(`Failed to list Gemini models (${res.status})`);
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string }>;
      };
      return {
        transport: "gemini_direct",
        models: (data.models || [])
          .map((m) => (m.name || "").replace(/^models\//, ""))
          .filter((n) => n.includes("gemini")),
      };
    }

    const connector = await this.resolveSpriteGeminiConnector();
    if (!connector) {
      return { transport: "local_fallback", models: [] };
    }

    const res = await spriteRuntime.execCommand(
      `curl -sS --max-time 20 '${connector.gatewayUrl}/v1beta/models?pageSize=200'`
    );
    const data = JSON.parse(res.stdout) as {
      models?: Array<{ name?: string }>;
    };
    return {
      transport: "sprite_connector",
      models: (data.models || [])
        .map((m) => (m.name || "").replace(/^models\//, ""))
        .filter((n) => n.includes("gemini")),
    };
  }
}

export const geminiClient = new GeminiClient();

export function parseJsonFromModelText<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("Model output did not contain valid JSON");
  }
}
