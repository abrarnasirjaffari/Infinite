"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

const AUTH_HINT_KEY = "infinite:authHint";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface AuthHint {
  loggedIn: boolean;
  expiresAt: number;
}

function readAuthHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(AUTH_HINT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<AuthHint>;
    if (
      parsed.loggedIn === true &&
      typeof parsed.expiresAt === "number" &&
      Date.now() < parsed.expiresAt
    ) {
      return true;
    }
    window.localStorage.removeItem(AUTH_HINT_KEY);
    return false;
  } catch {
    return false;
  }
}

function writeAuthHint(loggedIn: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (loggedIn) {
      const hint: AuthHint = {
        loggedIn: true,
        expiresAt: Date.now() + SESSION_MAX_AGE_MS,
      };
      window.localStorage.setItem(AUTH_HINT_KEY, JSON.stringify(hint));
    } else {
      window.localStorage.removeItem(AUTH_HINT_KEY);
    }
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function HeaderAuthActions({
  apiUrl,
  webappUrl,
}: {
  apiUrl: string;
  webappUrl: string;
}) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const checkSession = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(
        `${apiUrl}/api/auth/session`,
        {
          credentials: "include",
          cache: "no-store",
        },
        10_000
      );
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        authenticated?: boolean;
        mode?: string;
        user?: { id?: string } | null;
      } | null;
      const authenticated = Boolean(
        data?.authenticated && data?.user && data?.mode === "workos_live"
      );
      setIsLoggedIn(authenticated);
      writeAuthHint(authenticated);
    } catch {
      // Keep cached hint while API is temporarily unreachable
      setIsLoggedIn(readAuthHint());
    }
  }, [apiUrl]);

  useEffect(() => {
    setIsLoggedIn(readAuthHint());
    void checkSession();

    const onFocus = () => {
      void checkSession();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkSession();
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === AUTH_HINT_KEY) {
        setIsLoggedIn(readAuthHint());
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
    };
  }, [checkSession]);

  if (isLoggedIn) {
    return (
      <a
        href={webappUrl}
        className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-[#23221d] px-3.5 py-2 text-[12.5px] font-medium text-[#f7f6f2] shadow-[0_2px_8px_rgba(28,27,24,0.12)] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#34322b] hover:shadow-[0_6px_16px_rgba(28,27,24,0.18)] active:translate-y-0 active:scale-[0.98] sm:px-[18px] sm:py-[9px] sm:text-[13.5px]"
      >
        Dashboard
      </a>
    );
  }

  return (
    <>
      <Link
        href="/login"
        className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-2 text-[12.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7] hover:text-[#0064d4] sm:px-3.5 sm:text-[13.5px]"
      >
        Login
      </Link>
      <Link
        href="/signup"
        className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-[#23221d] px-3.5 py-2 text-[12.5px] font-medium text-[#f7f6f2] shadow-[0_2px_8px_rgba(28,27,24,0.12)] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#34322b] hover:shadow-[0_6px_16px_rgba(28,27,24,0.18)] active:translate-y-0 active:scale-[0.98] sm:px-[18px] sm:py-[9px] sm:text-[13.5px]"
      >
        Sign up
      </Link>
    </>
  );
}

export function HeroAuthCta({
  apiUrl,
  webappUrl,
}: {
  apiUrl: string;
  webappUrl: string;
}) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const checkSession = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(
        `${apiUrl}/api/auth/session`,
        {
          credentials: "include",
          cache: "no-store",
        },
        10_000
      );
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        authenticated?: boolean;
        mode?: string;
        user?: { id?: string } | null;
      } | null;
      const authenticated = Boolean(
        data?.authenticated && data?.user && data?.mode === "workos_live"
      );
      setIsLoggedIn(authenticated);
      writeAuthHint(authenticated);
    } catch {
      setIsLoggedIn(readAuthHint());
    }
  }, [apiUrl]);

  useEffect(() => {
    setIsLoggedIn(readAuthHint());
    void checkSession();
  }, [checkSession]);

  if (isLoggedIn) {
    return (
      <a
        href={webappUrl}
        className="inline-flex items-center justify-center rounded-full bg-[#1c1b18] px-6 py-3 text-[15px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-[1.5px] hover:bg-[#32302a] hover:shadow-[0_8px_20px_rgba(28,27,24,0.2)] active:translate-y-0 active:scale-[0.98]"
      >
        Dashboard
      </a>
    );
  }

  return (
    <>
      <Link
        href="/signup"
        className="inline-flex items-center justify-center rounded-full bg-[#1c1b18] px-6 py-3 text-[15px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-[1.5px] hover:bg-[#32302a] hover:shadow-[0_8px_20px_rgba(28,27,24,0.2)] active:translate-y-0 active:scale-[0.98]"
      >
        Sign up
      </Link>
      <Link
        href="/login"
        className="inline-flex items-center justify-center rounded-full border border-[#dcd8cc] bg-white px-5 py-3 text-[15px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
      >
        Login
      </Link>
    </>
  );
}
