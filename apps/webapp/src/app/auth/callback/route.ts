import { NextRequest, NextResponse } from "next/server";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/g;

function cleanParam(raw: string | null, maxLen: number): string {
  if (!raw) return "";
  return raw.replace(CONTROL_CHARS_RE, "").trim().slice(0, maxLen);
}

export async function GET(request: NextRequest) {
  const code = cleanParam(request.nextUrl.searchParams.get("code"), 512);
  const state = cleanParam(request.nextUrl.searchParams.get("state"), 512);
  const error = cleanParam(request.nextUrl.searchParams.get("error"), 120);

  if (error) {
    return NextResponse.redirect(
      new URL(`/?auth_error=${encodeURIComponent(error)}`, request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/?auth_error=missing_code", request.url)
    );
  }

  if (!state) {
    return NextResponse.redirect(
      new URL("/?auth_error=missing_state", request.url)
    );
  }

  const target = new URL("/api/auth/callback", API_URL);
  target.searchParams.set("code", code);
  target.searchParams.set("state", state);

  return NextResponse.redirect(target);
}
