"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-[100dvh] w-full items-center justify-center bg-[var(--bg-app)] p-6 text-[var(--ink-primary)]"
    >
      <div className="flex w-full max-w-md flex-col gap-4 rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-danger-soft)] text-[var(--accent-red)]">
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h1 className="text-[17px] font-semibold">
              Something went wrong in Infinite
            </h1>
            <p className="text-[13px] text-[var(--ink-secondary)]">
              Reset the view to reconnect to your Control Plane cleanly.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-blue)] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[var(--accent-blue-hover)]"
          >
            <RotateCcw className="size-3.5" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
