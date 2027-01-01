/**
 * Safe browser fetch wrapper using AbortController + clearTimeout.
 * Avoids Chromium / Next.js 15 unhandled "Runtime TimeoutError: signal timed out"
 * from AbortSignal.timeout() when slow API calls exceed short deadlines.
 */
export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit = {},
  timeoutMs = 15_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    globalThis.clearTimeout(timer);
  }
}
