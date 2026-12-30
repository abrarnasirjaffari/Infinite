import type express from "express";

export const DANGEROUS_PROTO_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

export function stripPrototypePollutionKeys(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = stripPrototypePollutionKeys(value[i], depth + 1);
    }
    return value;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_PROTO_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    obj[key] = stripPrototypePollutionKeys(obj[key], depth + 1);
  }
  return obj;
}

export const STRUCTURED_INVISIBLE_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

export function validateStructuredStringField(
  raw: unknown,
  options: { fieldName: string; maxLength: number; required: boolean }
):
  | { ok: true; value: string | undefined }
  | { ok: false; status: number; error: string } {
  if (raw === undefined || raw === null) {
    if (options.required) {
      return {
        ok: false,
        status: 400,
        error: `${options.fieldName} is required and must be a non-empty string.`,
      };
    }
    return { ok: true, value: undefined };
  }
  if (typeof raw !== "string") {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} must be a string.`,
    };
  }
  if (raw.length > options.maxLength * 2) {
    return {
      ok: false,
      status: 413,
      error: `${options.fieldName} is too long (max ${options.maxLength.toLocaleString()} characters).`,
    };
  }
  const cleaned = raw.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim();
  if (!cleaned) {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} cannot be empty or invisible characters only.`,
    };
  }
  if (cleaned.length > options.maxLength) {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} cannot exceed ${options.maxLength.toLocaleString()} characters.`,
    };
  }
  return { ok: true, value: cleaned };
}

export function validateStringTags(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : null;
  if (!list) return undefined;
  const cleaned: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const tag = item
      .replace(STRUCTURED_INVISIBLE_CHARS_RE, "")
      .trim()
      .slice(0, 48);
    if (tag && cleaned.length < 12) cleaned.push(tag);
  }
  return cleaned;
}

export const SAFE_ID_SEGMENT_RE = /^[A-Za-z0-9._-]{1,64}$/;
export const SAFE_SPRITE_FORK_NAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
export const SAFE_REPO_SLUG_RE =
  /^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,100}$/;
export const SAFE_EMAIL_RE = /^[^\s@<>'"\\]{1,64}@[^\s@<>'"\\]{1,189}$/;
export const SAFE_PLAYBOOK_SLUG_DELETE_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const SAFE_TELEMETRY_EVENT_RE = /^[a-zA-Z0-9._:-]{1,80}$/;

export const MIN_BUDGET_CAP_USD = 1;
export const MAX_BUDGET_CAP_USD = 500;

export function parseStrictBudgetCapUsd(
  raw: unknown,
  defaultVal?: number
): number | null {
  if (raw === undefined || raw === null || raw === "") {
    return defaultVal !== undefined ? defaultVal : null;
  }
  if (typeof raw === "boolean" || typeof raw === "object") {
    return null;
  }
  const n = Number(raw);
  if (
    !Number.isFinite(n) ||
    n < MIN_BUDGET_CAP_USD ||
    n > MAX_BUDGET_CAP_USD
  ) {
    return null;
  }
  return Math.round(n * 100) / 100;
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  label: string;
}): express.RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    if (buckets.size > 1000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const clientIp =
      (typeof req.ip === "string" && req.ip) ||
      req.socket?.remoteAddress ||
      "local";
    const key = `${options.label}:${clientIp}`;
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader("X-RateLimit-Limit", String(options.max));
      res.setHeader("X-RateLimit-Remaining", String(options.max - 1));
      next();
      return;
    }
    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("X-RateLimit-Limit", String(options.max));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.status(429).json({
        error: `Rate limit exceeded for ${options.label}. Retry in ${retryAfterSec}s.`,
        retryAfterSec,
      });
      return;
    }
    existing.count += 1;
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.max - existing.count))
    );
    next();
  };
}

export const tsNow = () =>
  new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
