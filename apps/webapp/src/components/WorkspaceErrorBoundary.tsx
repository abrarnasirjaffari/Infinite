"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface State {
  hasError: boolean;
}

export class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    // Log cleanly without crashing the whole browser tab
    console.error("[Infinite WorkspaceErrorBoundary]", error?.message || error);
  }

  handleReset = () => {
    try {
      window.sessionStorage.removeItem("infinite:activeScreen");
      window.sessionStorage.removeItem("infinite:selectedTaskId");
    } catch {
      // ignore storage errors
    }
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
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
                  Workspace hit an unexpected error
                </h1>
                <p className="text-[13px] text-[var(--ink-secondary)]">
                  Your Fly.io Sprite tasks and checkpoints are safe on the Control Plane.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-blue)] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[var(--accent-blue-hover)]"
              >
                <RotateCcw className="size-3.5" />
                Recover workspace
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
