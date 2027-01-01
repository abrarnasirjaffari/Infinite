import type { BrainStatusInfo } from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import {
  getAgentModelSettings,
  getCurrentUserScope,
  getRuntimeCoreBrainApiKey,
} from "../workers/modelConfig.js";
import { resolveProviderMetaSync } from "./providerCatalog.js";

export type GeminiTransport =
  | "gemini_direct"
  | "anthropic_direct"
  | "openai_direct"
  | "openai_compatible_direct"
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

const cachedConnectorByScope = new Map<
  string,
  {
    gatewayUrl: string;
    name: string;
    expiresAt: number;
  }
>();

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
    return getRuntimeCoreBrainApiKey("gemini");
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
    const scopeKey = getCurrentUserScope();
    const existing = cachedConnectorByScope.get(scopeKey);
    if (
      !forceRefresh &&
      existing &&
      existing.expiresAt > Date.now()
    ) {
      return {
        gatewayUrl: existing.gatewayUrl,
        name: existing.name,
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

    const fresh = {
      gatewayUrl: match.gatewayUrl.replace(/\/+$/, ""),
      name: match.name,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    cachedConnectorByScope.set(scopeKey, fresh);

    return {
      gatewayUrl: fresh.gatewayUrl,
      name: fresh.name,
    };
  }

  async getStatus(): Promise<BrainStatusInfo> {
    const checkedAt = new Date().toISOString();
    const modelSettings = getAgentModelSettings();
    const activeProvider = (modelSettings.coreBrain.provider || "gemini").toLowerCase();
    const providerMeta = resolveProviderMetaSync(
      activeProvider,
      modelSettings.coreBrain.baseUrl
    );
    const activeProviderKey = getRuntimeCoreBrainApiKey(activeProvider);
    const hasGeminiDirectKey = this.directApiKey.length > 0;
    const isOllamaLocal =
      activeProvider === "ollama" && Boolean(providerMeta.baseUrl);
    const hasActiveProviderAuth = activeProviderKey.length > 0 || isOllamaLocal;

    const base = {
      primaryModel:
        activeProvider === "gemini"
          ? this.primaryModel
          : modelSettings.coreBrain.model,
      advancedModel:
        activeProvider === "gemini"
          ? this.advancedModel
          : modelSettings.coreBrain.model,
      fallbackModel: this.fallbackModel,
      plannerModel:
        activeProvider === "gemini"
          ? this.advancedModel
          : modelSettings.coreBrain.model,
      fastCheckModel:
        activeProvider === "gemini"
          ? this.primaryModel
          : modelSettings.coreBrain.model,
      coreProvider: activeProvider,
      coreModel: modelSettings.coreBrain.model,
      coreBaseUrl: providerMeta.baseUrl,
      coreThinkingEffort: modelSettings.coreBrain.thinkingEffort || "medium",
      apiKeyConfigured:
        modelSettings.coreBrain.apiKeyConfigured ||
        hasActiveProviderAuth ||
        (activeProvider === "gemini" && hasGeminiDirectKey),
      apiKeyHint: modelSettings.coreBrain.apiKeyHint,
      keysOutsideSprite: true,
      checkedAt,
    };

    if (providerMeta.protocol === "anthropic" && activeProviderKey.length > 0) {
      return {
        ready: true,
        transport: "anthropic_direct",
        ...base,
      };
    }

    if (
      providerMeta.protocol === "openai-compatible" &&
      hasActiveProviderAuth &&
      (providerMeta.baseUrl || activeProvider === "openai")
    ) {
      return {
        ready: true,
        transport:
          activeProvider === "openai"
            ? "openai_direct"
            : "openai_compatible_direct",
        ...base,
      };
    }

    if (hasGeminiDirectKey && !this.preferSpriteConnector) {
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

    if (hasGeminiDirectKey) {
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

  private async callAnthropicDirect(
    model: string,
    opts: GeminiGenerateOptions,
    apiKey: string,
    baseUrl = "https://api.anthropic.com"
  ): Promise<GeminiGenerateResult> {
    const started = Date.now();
    const cleanBase = baseUrl.replace(/\/+$/, "");
    const url = cleanBase.endsWith("/v1/messages")
      ? cleanBase
      : cleanBase.endsWith("/v1")
        ? `${cleanBase}/messages`
        : `${cleanBase}/v1/messages`;

    const systemParts: string[] = [];
    if (opts.systemInstruction) systemParts.push(opts.systemInstruction);
    if (opts.responseMimeType === "application/json") {
      systemParts.push(
        "Respond with valid raw JSON only. Do not wrap in markdown fences or add extra commentary."
      );
    }

    const body: Record<string, unknown> = {
      model,
      max_tokens: opts.maxOutputTokens ?? 4096,
      temperature: opts.temperature ?? 0.25,
      messages: [{ role: "user", content: opts.prompt }],
      ...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
      ...(opts.onChunk ? { stream: true } : {}),
    };

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Anthropic API failed (${res.status}): ${errText || res.statusText}`
      );
    }

    if (opts.onChunk && res.body) {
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
            const evt = JSON.parse(payload) as {
              type?: string;
              delta?: { type?: string; text?: string };
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
            };
            if (evt.type === "message_start" && evt.message?.usage?.input_tokens) {
              promptTokens = evt.message.usage.input_tokens;
            }
            if (evt.type === "content_block_delta" && evt.delta?.text) {
              fullText += evt.delta.text;
              opts.onChunk(evt.delta.text);
            }
            if (evt.type === "message_delta" && evt.usage?.output_tokens) {
              outputTokens = evt.usage.output_tokens;
            }
          } catch {
            // ignore partial SSE line
          }
        }
      }

      const finalText = fullText.trim();
      if (!finalText) {
        throw new Error(`Anthropic model "${model}" returned empty streamed text`);
      }

      return {
        text: finalText,
        model,
        transport: "anthropic_direct",
        latencyMs: Date.now() - started,
        usage: {
          promptTokens,
          outputTokens,
          estimatedCostUsd: estimateGeminiCostUsd(model, promptTokens, outputTokens),
        },
      };
    }

    const raw = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      error?: { message?: string };
    };
    if (raw.error?.message) {
      throw new Error(`Anthropic API error: ${raw.error.message}`);
    }
    const text = (raw.content || [])
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text || "")
      .join("")
      .trim();
    if (!text) {
      throw new Error(`Anthropic model "${model}" returned empty text`);
    }
    const promptTokens = raw.usage?.input_tokens ?? 0;
    const outputTokens = raw.usage?.output_tokens ?? 0;
    return {
      text,
      model,
      transport: "anthropic_direct",
      latencyMs: Date.now() - started,
      usage: {
        promptTokens,
        outputTokens,
        estimatedCostUsd: estimateGeminiCostUsd(model, promptTokens, outputTokens),
      },
    };
  }

  private async callOpenAICompatibleDirect(
    providerId: string,
    model: string,
    opts: GeminiGenerateOptions,
    apiKey: string,
    baseUrl = "https://api.openai.com/v1"
  ): Promise<GeminiGenerateResult> {
    const started = Date.now();
    const cleanBase = baseUrl.replace(/\/+$/, "");
    const url = cleanBase.endsWith("/chat/completions")
      ? cleanBase
      : `${cleanBase}/chat/completions`;
    const transport: GeminiTransport =
      providerId === "openai" ? "openai_direct" : "openai_compatible_direct";

    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    const systemParts: string[] = [];
    if (opts.systemInstruction) systemParts.push(opts.systemInstruction);
    if (opts.responseMimeType === "application/json") {
      systemParts.push(
        "Respond with valid raw JSON only. Do not wrap in markdown fences."
      );
    }
    if (systemParts.length > 0) {
      messages.push({ role: "system", content: systemParts.join("\n\n") });
    }
    messages.push({ role: "user", content: opts.prompt });

    const effort = getAgentModelSettings().coreBrain.thinkingEffort || "medium";
    const isOpenAIReasoning =
      providerId === "openai" && /^(o1|o3|o4|gpt-5)/i.test(model);
    const maxTokens = opts.maxOutputTokens ?? 4096;
    const openAiReasoningEffort =
      effort === "max"
        ? "xhigh"
        : effort === "xhigh" || effort === "high" || effort === "medium" || effort === "low"
          ? effort
          : "medium";

    const buildBody = (includeJsonFormat: boolean): Record<string, unknown> => ({
      model,
      messages,
      ...(isOpenAIReasoning
        ? {
            max_completion_tokens: maxTokens,
            ...(!opts.disableThinking ? { reasoning_effort: openAiReasoningEffort } : {}),
          }
        : {
            max_tokens: maxTokens,
            temperature: opts.temperature ?? 0.25,
          }),
      ...(includeJsonFormat && opts.responseMimeType === "application/json"
        ? { response_format: { type: "json_object" } }
        : {}),
      ...(opts.onChunk ? { stream: true } : {}),
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (providerId === "openrouter") {
      headers["HTTP-Referer"] = "https://infiniteagent.site";
      headers["X-Title"] = "Infinite";
    }

    let res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(buildBody(true)),
      signal: AbortSignal.timeout(45_000),
    });

    // Some OpenAI-compatible endpoints reject response_format: json_object — retry cleanly without it
    if (!res.ok && res.status === 400 && opts.responseMimeType === "application/json") {
      res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(buildBody(false)),
        signal: AbortSignal.timeout(45_000),
      });
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `${providerId} API failed (${res.status}): ${errText || res.statusText}`
      );
    }

    if (opts.onChunk && res.body) {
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
            const evt = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
            };
            const deltaText = evt.choices?.[0]?.delta?.content;
            if (deltaText) {
              fullText += deltaText;
              opts.onChunk(deltaText);
            }
            if (evt.usage?.prompt_tokens) promptTokens = evt.usage.prompt_tokens;
            if (evt.usage?.completion_tokens) {
              outputTokens = evt.usage.completion_tokens;
            }
          } catch {
            // ignore partial SSE framing
          }
        }
      }

      const finalText = fullText.trim();
      if (!finalText) {
        throw new Error(`${providerId} model "${model}" returned empty streamed text`);
      }

      return {
        text: finalText,
        model,
        transport,
        latencyMs: Date.now() - started,
        usage: {
          promptTokens,
          outputTokens,
          estimatedCostUsd: estimateGeminiCostUsd(model, promptTokens, outputTokens),
        },
      };
    }

    const raw = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | Array<{ text?: string }> };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      error?: { message?: string };
    };
    if (raw.error?.message) {
      throw new Error(`${providerId} API error: ${raw.error.message}`);
    }
    const content = raw.choices?.[0]?.message?.content;
    const text = (
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content.map((p) => p.text || "").join("")
          : ""
    ).trim();
    if (!text) {
      throw new Error(`${providerId} model "${model}" returned empty text`);
    }
    const promptTokens = raw.usage?.prompt_tokens ?? 0;
    const outputTokens = raw.usage?.completion_tokens ?? 0;
    return {
      text,
      model,
      transport,
      latencyMs: Date.now() - started,
      usage: {
        promptTokens,
        outputTokens,
        estimatedCostUsd: estimateGeminiCostUsd(model, promptTokens, outputTokens),
      },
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
    const modelSettings = getAgentModelSettings();
    const activeProvider = (modelSettings.coreBrain.provider || "gemini").toLowerCase();
    const providerMeta = resolveProviderMetaSync(
      activeProvider,
      modelSettings.coreBrain.baseUrl
    );
    const activeProviderKey = getRuntimeCoreBrainApiKey(activeProvider);
    const isOllamaLocal =
      activeProvider === "ollama" && Boolean(providerMeta.baseUrl);
    const requestedExplicitGemini =
      Boolean(opts.model) && /^gemini-/i.test(opts.model || "");

    // Route directly to Anthropic or any OpenAI-compatible provider (OpenAI, Moonshot/Kimi, DeepSeek, Groq, OpenRouter, etc.)
    if (!requestedExplicitGemini && providerMeta.protocol === "anthropic" && activeProviderKey) {
      const targetModel = opts.model || modelSettings.coreBrain.model || "claude-sonnet-4-5";
      return this.callAnthropicDirect(
        targetModel,
        opts,
        activeProviderKey,
        providerMeta.baseUrl || "https://api.anthropic.com"
      );
    }

    if (
      !requestedExplicitGemini &&
      providerMeta.protocol === "openai-compatible" &&
      (activeProviderKey || isOllamaLocal)
    ) {
      const targetModel = opts.model || modelSettings.coreBrain.model;
      const baseUrl =
        providerMeta.baseUrl ||
        (activeProvider === "openai" ? "https://api.openai.com/v1" : "");
      if (!baseUrl) {
        throw new Error(
          `Provider "${activeProvider}" requires an OpenAI-compatible API Base URL.`
        );
      }
      return this.callOpenAICompatibleDirect(
        activeProvider,
        targetModel,
        opts,
        activeProviderKey,
        baseUrl
      );
    }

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
