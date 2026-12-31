"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  DeepgramVoiceStatus,
  LiveCallAgentPhase,
  LiveCallToolEvent,
  LiveCallTranscriptTurn,
  VoicePartialPrewarmResult,
} from "@infinite/shared";
import {
  CheckCircle2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Shield,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { API_URL } from "@/lib/api";
import {
  LiveCallAudioPlayer,
  startLiveCallMic,
  type LiveMicController,
} from "@/lib/liveCallAudio";

interface VoiceAssistantBarProps {
  open: boolean;
  mode: "goal" | "approval" | "live_call";
  selectedTaskId?: string | null;
  apiConnected?: boolean;
  hasPendingApproval: boolean;
  voiceStatus: DeepgramVoiceStatus | null;
  onClose: () => void;
  onSelectTaskFromCall?: (taskId: string) => void;
  onPartialTranscript: (
    text: string
  ) => Promise<VoicePartialPrewarmResult | null>;
  onSubmitVoice: (input: {
    transcript: string;
    audioBase64?: string;
    mimeType?: string;
  }) => Promise<void>;
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((ev: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function SmoothCaption({
  text,
  msPerWord = 58,
  className = "",
}: {
  text: string;
  msPerWord?: number;
  className?: string;
}) {
  const words = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text]);
  const [visibleCount, setVisibleCount] = useState(1);

  useEffect(() => {
    setVisibleCount((prev) => Math.min(Math.max(1, prev), words.length));
  }, [words.length]);

  useEffect(() => {
    if (visibleCount >= words.length) return;
    const id = window.setTimeout(() => {
      setVisibleCount((c) => Math.min(words.length, c + 1));
    }, msPerWord);
    return () => window.clearTimeout(id);
  }, [visibleCount, words.length, msPerWord]);

  return (
    <span className={className}>
      {words.slice(0, visibleCount).join(" ")}
    </span>
  );
}

export function VoiceAssistantBar({
  open,
  mode,
  selectedTaskId = null,
  apiConnected = true,
  hasPendingApproval,
  voiceStatus,
  onClose,
  onSelectTaskFromCall,
  onPartialTranscript,
  onSubmitVoice,
}: VoiceAssistantBarProps) {
  // Single-shot Voice Input / Approval state
  const [recording, setRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [prewarm, setPrewarm] = useState<VoicePartialPrewarmResult | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [micNote, setMicNote] = useState<string>("");

  // Real-time Deepgram Voice Agent Live Call state
  const [callSeconds, setCallSeconds] = useState(0);
  const [callPhase, setCallPhase] = useState<LiveCallAgentPhase>("connecting");
  const [callNote, setCallNote] = useState<string>("");
  const [callProvider, setCallProvider] = useState<string>(
    "deepgram_voice_agent"
  );
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micAvailable, setMicAvailable] = useState(true);
  const [callTurns, setCallTurns] = useState<LiveCallTranscriptTurn[]>([]);
  const [callTools, setCallTools] = useState<LiveCallToolEvent[]>([]);
  const [callInput, setCallInput] = useState("");

  const isLiveCall = mode === "live_call";

  // Refs for single-shot capture
  const recognitionRef = useRef<SpeechRecLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lastPrewarmAtRef = useRef<number>(0);

  // Refs for real-time Deepgram Voice Agent Live Call
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveMicRef = useRef<LiveMicController | null>(null);
  const livePlayerRef = useRef<LiveCallAudioPlayer | null>(null);
  const callFeedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !isLiveCall) {
      setCallSeconds(0);
      return;
    }
    const id = setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [open, isLiveCall]);

  useEffect(() => {
    callFeedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [callTurns.length, callTools.length]);

  // Sync active task selection into an ongoing Live Call
  useEffect(() => {
    if (!open || !isLiveCall) return;
    const ws = liveWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: "select_task",
          taskId: selectedTaskId ?? null,
        })
      );
    }
  }, [selectedTaskId, open, isLiveCall]);

  // Lifecycle for Live Call (Deepgram Voice Agent API over /ws/live-call)
  useEffect(() => {
    if (!open || !isLiveCall) {
      cleanupLiveCall();
      return;
    }

    let cancelled = false;
    setCallPhase("connecting");
    setCallNote("Connecting to Deepgram Voice Agent (Flux v2)...");
    setCallTurns([]);
    setCallTools([]);
    setCallInput("");
    setMicMuted(false);
    setSpeakerMuted(false);
    setMicLevel(0);
    setMicAvailable(true);

    if (!apiConnected) {
      setCallPhase("error");
      setCallNote("Control Plane API offline — start `pnpm dev:api` first.");
      return;
    }

    const player = new LiveCallAudioPlayer();
    player.prime();
    livePlayerRef.current = player;

    const wsBase = API_URL.replace(/^http/, "ws");
    const wsUrl = selectedTaskId
      ? `${wsBase}/ws/live-call?taskId=${encodeURIComponent(selectedTaskId)}`
      : `${wsBase}/ws/live-call`;

    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    liveWsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) {
        ws.close();
        return;
      }
      void startLiveCallMic({
        onPcmChunk: (pcm16) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(pcm16);
          }
        },
        onLevel: (lvl) => {
          if (!cancelled) setMicLevel(lvl);
        },
      })
        .then((controller) => {
          if (cancelled) {
            controller.stop();
            return;
          }
          liveMicRef.current = controller;
        })
        .catch(() => {
          if (!cancelled) {
            setMicAvailable(false);
            setCallNote(
              "Mic unavailable — type below to talk live & hear Infinite reply."
            );
          }
        });
    };

    ws.onmessage = (ev) => {
      if (cancelled) return;
      if (ev.data instanceof ArrayBuffer) {
        livePlayerRef.current?.enqueuePcm24k(ev.data);
        return;
      }
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        const type = String(msg.type || "");

        if (type === "session_info") {
          setCallProvider(String(msg.provider || "deepgram_voice_agent"));
        } else if (type === "phase") {
          const nextPhase = msg.phase as LiveCallAgentPhase;
          setCallPhase(nextPhase);
          if (typeof msg.note === "string") setCallNote(msg.note);
        } else if (type === "barge_in") {
          livePlayerRef.current?.interrupt();
        } else if (type === "transcript" && msg.turn) {
          const turn = msg.turn as LiveCallTranscriptTurn;
          setCallTurns((prev) => {
            const idx = prev.findIndex((t) => t.id === turn.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = turn;
              return copy;
            }
            return [...prev.slice(-11), turn];
          });
        } else if (type === "tool_event" && msg.event) {
          const event = msg.event as LiveCallToolEvent;
          setCallTools((prev) => [...prev.slice(-5), event]);
        } else if (type === "task_bound" && typeof msg.taskId === "string") {
          onSelectTaskFromCall?.(msg.taskId);
        } else if (type === "error" && typeof msg.message === "string") {
          setCallNote(msg.message);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onerror = () => {
      if (!cancelled) {
        setCallPhase("error");
        setCallNote("Live Call connection interrupted.");
      }
    };

    ws.onclose = () => {
      if (!cancelled) {
        liveMicRef.current?.stop();
        liveMicRef.current = null;
      }
    };

    return () => {
      cancelled = true;
      cleanupLiveCall();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isLiveCall, apiConnected]);

  // Lifecycle for single-shot Voice Input / Approval
  useEffect(() => {
    if (!open || isLiveCall) {
      stopCapture();
      setLiveTranscript("");
      setPrewarm(null);
      setMicNote("");
      return;
    }
    startCapture();
    return () => stopCapture();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isLiveCall]);

  function cleanupLiveCall() {
    if (liveMicRef.current) {
      liveMicRef.current.stop();
      liveMicRef.current = null;
    }
    if (livePlayerRef.current) {
      livePlayerRef.current.close();
      livePlayerRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        if (liveWsRef.current.readyState === WebSocket.OPEN) {
          liveWsRef.current.send(JSON.stringify({ type: "end_call" }));
        }
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
  }

  function stopCapture() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    setRecording(false);
  }

  function triggerPrewarmThrottled(text: string) {
    const now = Date.now();
    if (text.trim().length < 6 || now - lastPrewarmAtRef.current < 450) return;
    lastPrewarmAtRef.current = now;
    void onPartialTranscript(text).then((res) => {
      if (res) setPrewarm(res);
    });
  }

  function startCapture() {
    setMicNote("");
    chunksRef.current = [];
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        rec.onresult = (ev) => {
          let combined = "";
          for (let i = 0; i < ev.results.length; i++) {
            combined += ev.results[i][0].transcript;
          }
          const clean = combined.trim();
          setLiveTranscript(clean);
          triggerPrewarmThrottled(clean);
        };
        rec.onerror = (ev) => {
          if (ev.error === "not-allowed") {
            setMicNote(
              "Mic permission blocked — type or tap a voice phrase below."
            );
          }
          setRecording(false);
        };
        rec.onend = () => setRecording(false);
        rec.start();
        recognitionRef.current = rec;
        setRecording(true);
      } catch {
        setMicNote("Live mic unavailable — use voice phrases or type below.");
      }
    } else {
      setMicNote(
        "Browser speech API unavailable — tap a voice phrase or type below."
      );
    }

    if (
      voiceStatus?.configured &&
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.getUserMedia
    ) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          const mr = new MediaRecorder(stream);
          mr.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
          };
          mr.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
          };
          mr.start();
          recorderRef.current = mr;
        })
        .catch(() => undefined);
    }
  }

  async function handleFinishAndSend(explicitText?: string) {
    const text = (explicitText ?? liveTranscript).trim();
    if (!text && chunksRef.current.length === 0) return;
    stopCapture();
    setSubmitting(true);
    try {
      let audioBase64: string | undefined;
      let mimeType: string | undefined;
      if (
        !explicitText &&
        chunksRef.current.length > 0 &&
        voiceStatus?.configured
      ) {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const buf = await blob.arrayBuffer();
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i++)
          bin += String.fromCharCode(bytes[i]);
        audioBase64 = btoa(bin);
        mimeType = blob.type || "audio/webm";
      }
      await onSubmitVoice({ transcript: text, audioBase64, mimeType });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  function handleSendLiveCallText(explicit?: string) {
    const content = (explicit ?? callInput).trim();
    if (!content) return;
    const ws = liveWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    livePlayerRef.current?.interrupt();
    ws.send(JSON.stringify({ type: "text", content }));
    if (!explicit) setCallInput("");
  }

  function handleQuickCallApproval(
    decision: "approve_once" | "approve_for_task" | "reject_undo"
  ) {
    const ws = liveWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    livePlayerRef.current?.interrupt();
    ws.send(JSON.stringify({ type: "quick_approval", decision }));
  }

  function toggleCallMicMute() {
    const next = !micMuted;
    setMicMuted(next);
    liveMicRef.current?.setMuted(next);
  }

  function toggleCallSpeakerMute() {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    livePlayerRef.current?.setMuted(next);
  }

  if (!open) return null;

  const formattedCallTime = `${String(Math.floor(callSeconds / 60)).padStart(2, "0")}:${String(callSeconds % 60).padStart(2, "0")}`;

  // === REAL-TIME DEEPGRAM VOICE AGENT LIVE CALL PANEL ===
  if (isLiveCall) {
    const phaseLabel: Record<LiveCallAgentPhase, string> = {
      connecting: "Connecting to Deepgram Flux v2…",
      listening: micAvailable
        ? micMuted
          ? "Microphone muted — unmute or type below"
          : "Listening — speak naturally or interrupt anytime"
        : "Connected — type below to talk & hear Infinite",
      thinking: "Infinite is thinking…",
      speaking: "Infinite is speaking — start talking to interrupt",
      fallback: callNote || "Live text fallback active",
      error: callNote || "Connection error",
    };

    const orbScale =
      callPhase === "speaking"
        ? 1.05
        : !micMuted && micAvailable
          ? 1 + Math.min(0.14, micLevel * 0.22)
          : 1;

    const orbCoreGradient =
      callPhase === "error"
        ? "radial-gradient(circle at 34% 30%, #fda4af 0%, #ef4444 48%, #991b1b 100%)"
        : callPhase === "thinking"
          ? "radial-gradient(circle at 34% 30%, #c7d2fe 0%, #6366f1 46%, #312e81 100%)"
          : callPhase === "speaking"
            ? "radial-gradient(circle at 32% 28%, #bae6fd 0%, #2563eb 45%, #1d4ed8 76%, #1e3a8a 100%)"
            : "radial-gradient(circle at 32% 28%, #e0f2fe 0%, #38bdf8 34%, #0084ff 68%, #1d4ed8 100%)";

    const orbGlowColor =
      callPhase === "error"
        ? "rgba(239, 68, 68, 0.24)"
        : callPhase === "thinking"
          ? "rgba(99, 102, 241, 0.24)"
          : callPhase === "speaking"
            ? "rgba(37, 99, 235, 0.30)"
            : "rgba(0, 132, 255, 0.22)";

    const liveStatusShort: Record<LiveCallAgentPhase, string> = {
      connecting: "Connecting",
      listening: micMuted ? "Muted" : "Listening",
      thinking: "Thinking",
      speaking: "Speaking",
      fallback: "Live Text",
      error: "Disconnected",
    };

    const recentTurns = callTurns.slice(-4);
    const stageHost =
      typeof document !== "undefined"
        ? document.getElementById("infinite-live-call-stage")
        : null;

    const liveStageContent = (
      <div
        role="dialog"
        aria-label="Live Call with Infinite"
        className={
          stageHost
            ? "flex h-full w-full max-w-[680px] flex-col items-center justify-between py-8 sm:py-12"
            : "fixed inset-0 z-50 flex flex-col items-center justify-between bg-[var(--bg-app)]/95 px-6 py-12 backdrop-blur-md"
        }
      >
        {/* Quiet Top Meta Eyebrow */}
        <div className="flex items-center gap-2.5 text-[12px] font-medium tracking-[0.01em] text-[var(--ink-secondary)]">
          <span
            className={`size-2 rounded-full ${
              callPhase === "error"
                ? "bg-[var(--accent-red)]"
                : callPhase === "speaking"
                  ? "bg-[var(--accent-blue)] animate-pulse"
                  : callPhase === "thinking"
                    ? "bg-indigo-500 animate-pulse"
                    : "bg-[var(--accent-green)] animate-pulse"
            }`}
          />
          <span className="text-[var(--ink-primary)] font-semibold">
            {liveStatusShort[callPhase]}
          </span>
          <span className="opacity-40">·</span>
          <span>
            {callProvider === "deepgram_voice_agent"
              ? "Deepgram Flux v2"
              : "Live Voice"}
          </span>
          <span className="opacity-40">·</span>
          <span className="tabular-nums font-mono text-[11.5px]">
            {formattedCallTime}
          </span>
        </div>

        {/* Centerpiece: Sculpted Voice Orb + Borderless Live Captions */}
        <div className="my-auto flex w-full flex-col items-center gap-9 py-6">
          {/* ElevenLabs / Antigravity Sculpted Luminous Voice Orb */}
          <div className="relative flex size-[176px] items-center justify-center">
            {/* Soft outer breathing halo */}
            <div
              className="pointer-events-none absolute inset-[-18px] rounded-full blur-2xl transition-all duration-300"
              style={{
                background: orbGlowColor,
                animation: "infiniteOrbBreathe 3.4s ease-in-out infinite",
              }}
            />
            {/* Delicate concentric acoustic ring */}
            <div
              className="pointer-events-none absolute inset-[-4px] rounded-full border border-[var(--accent-blue)]/20 transition-transform duration-150"
              style={{
                transform: `scale(${(orbScale * 1.06).toFixed(3)})`,
              }}
            />
            {/* Main fluid sphere */}
            <div
              className="relative size-[144px] overflow-hidden rounded-full transition-transform duration-150 ease-out"
              style={{
                transform: `scale(${orbScale.toFixed(3)})`,
                background: orbCoreGradient,
                boxShadow: `0 22px 60px ${orbGlowColor}, inset 0 2px 18px rgba(255,255,255,0.62)`,
              }}
            >
              {/* Rotating fluid silk highlight */}
              <div
                className="pointer-events-none absolute inset-[-22%] rounded-full opacity-75 mix-blend-screen"
                style={{
                  background:
                    "conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.65) 0deg, rgba(125,211,252,0.12) 110deg, rgba(255,255,255,0.48) 210deg, rgba(59,130,246,0.08) 310deg, rgba(255,255,255,0.65) 360deg)",
                  filter: "blur(14px)",
                  animation:
                    callPhase === "speaking"
                      ? "infiniteOrbSpin 3.6s linear infinite"
                      : "infiniteOrbSpin 7.5s linear infinite",
                }}
              />
              {/* Crisp top-left glass specular */}
              <div
                className="pointer-events-none absolute left-[18%] top-[14%] h-[34%] w-[44%] rounded-full opacity-70 blur-[6px]"
                style={{
                  background:
                    "radial-gradient(ellipse at center, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0) 75%)",
                }}
              />
            </div>
          </div>

          {/* Borderless Editorial Live Captions */}
          <div className="flex min-h-[140px] w-full max-w-[560px] flex-col items-center justify-start gap-4 px-4 text-center">
            {recentTurns.length === 0 && callTools.length === 0 ? (
              <p className="text-[18px] font-medium tracking-[-0.015em] text-[var(--ink-secondary)]">
                {callPhase === "connecting"
                  ? "Connecting voice channel…"
                  : "Speak naturally — I'm listening."}
              </p>
            ) : (
              <>
                {recentTurns.map((turn, idx) => {
                  const isLatest = idx === recentTurns.length - 1;
                  const isUser = turn.role === "user";
                  return (
                    <div
                      key={turn.id}
                      style={{ animation: "infiniteCaptionFade 260ms ease-out both" }}
                      className={`flex max-w-[540px] flex-col items-center gap-1 transition-opacity duration-300 ${
                        isLatest ? "opacity-100" : "opacity-45"
                      }`}
                    >
                      <span
                        data-speaker={isUser ? "user" : "assistant"}
                        className={`text-[11px] font-medium tracking-[0.04em] uppercase ${
                          isUser
                            ? "text-[var(--accent-blue)]"
                            : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        {isUser ? "You" : "Infinite"}
                      </span>
                      <p
                        className={`leading-[1.48] tracking-[-0.012em] ${
                          isUser
                            ? "text-[19px] font-medium text-[var(--ink-primary)]"
                            : "text-[16.5px] font-normal text-[var(--ink-primary)]/85"
                        }`}
                      >
                        <SmoothCaption
                          text={turn.content}
                          msPerWord={isUser ? 48 : 56}
                        />
                      </p>
                    </div>
                  );
                })}
                {callTools.slice(-2).map((tool) => (
                  <div
                    key={tool.id}
                    style={{ animation: "infiniteCaptionFade 240ms ease-out both" }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[11.5px] text-[var(--ink-secondary)] shadow-2xs"
                  >
                    {tool.name === "decide_approval_firewall" ? (
                      <Shield className="size-3.5 shrink-0 text-[var(--accent-blue)]" />
                    ) : (
                      <CheckCircle2 className="size-3.5 shrink-0 text-[var(--accent-green)]" />
                    )}
                    <span className="font-medium text-[var(--ink-primary)]">
                      {tool.name.replace(/_/g, " ")}
                    </span>
                    <span className="max-w-[260px] truncate">{tool.summary}</span>
                  </div>
                ))}
                <div ref={callFeedEndRef} />
              </>
            )}
          </div>
        </div>

        {/* Minimal Floating Bottom Call Controls (ElevenLabs / Antigravity style) */}
        <div className="flex flex-col items-center gap-3">
          {!micAvailable && (
            <div className="flex w-[min(460px,calc(100vw-48px))] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 shadow-xs">
              <input
                type="text"
                value={callInput}
                onChange={(e) => setCallInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSendLiveCallText();
                  }
                }}
                placeholder="Mic unavailable — type mid-call..."
                className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!callInput.trim() || callPhase === "connecting" || callPhase === "error"}
                onClick={() => handleSendLiveCallText()}
                className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3.5 py-1 text-[12px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-45"
              >
                Send
              </button>
            </div>
          )}

          <div className="flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 px-3 py-2 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur-md">
            <button
              type="button"
              onClick={toggleCallMicMute}
              disabled={!micAvailable}
              title={micMuted ? "Unmute microphone" : "Mute microphone"}
              aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
              className={`flex size-10 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
                micMuted
                  ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              {micMuted ? (
                <MicOff className="size-[18px]" />
              ) : (
                <Mic className="size-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleCallSpeakerMute}
              title={speakerMuted ? "Unmute speaker" : "Mute speaker"}
              aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
              className={`flex size-10 cursor-pointer items-center justify-center rounded-full transition-colors ${
                speakerMuted
                  ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              {speakerMuted ? (
                <VolumeX className="size-[18px]" />
              ) : (
                <Volume2 className="size-[18px]" />
              )}
            </button>

            <div className="mx-0.5 h-5 w-px bg-[var(--border-subtle)]" />

            <button
              type="button"
              onClick={onClose}
              aria-label="End live call"
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-red)] px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <PhoneOff className="size-4" />
              <span>End</span>
            </button>
          </div>

          {hasPendingApproval && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
                <Shield className="size-3 text-[var(--accent-blue)]" />
                Firewall:
              </span>
              <button
                type="button"
                onClick={() => handleQuickCallApproval("approve_once")}
                className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
              >
                Approve once
              </button>
              <button
                type="button"
                onClick={() => handleQuickCallApproval("approve_for_task")}
                className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
              >
                Approve for task
              </button>
              <button
                type="button"
                onClick={() => handleQuickCallApproval("reject_undo")}
                className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-red)] hover:border-[var(--accent-red)]"
              >
                Reject &amp; undo
              </button>
            </div>
          )}
        </div>
      </div>
    );

    return stageHost ? createPortal(liveStageContent, stageHost) : liveStageContent;
  }

  // === SINGLE-SHOT VOICE INPUT / VOICE APPROVAL PANEL ===
  const approvalPhrases =
    mode === "approval" || hasPendingApproval
      ? ["Approve once", "Approve for task", "Reject and undo"]
      : [];

  return (
    <div
      role="dialog"
      aria-label="Deepgram Voice Panel"
      className="fixed bottom-[70px] left-1/2 z-50 w-[min(640px,calc(100vw-24px))] -translate-x-1/2 rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-3.5 shadow-2xl sm:bottom-6 sm:w-[min(640px,calc(100vw-32px))] sm:p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => (recording ? stopCapture() : startCapture())}
            className={`flex size-9 cursor-pointer items-center justify-center rounded-full text-white transition-colors ${
              recording
                ? "bg-[var(--accent-red)] animate-pulse"
                : "bg-[var(--accent-blue)]"
            }`}
            aria-label={recording ? "Stop microphone" : "Start microphone"}
          >
            {recording ? (
              <MicOff className="size-4" />
            ) : (
              <Mic className="size-4" />
            )}
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                Deepgram Voice {mode === "approval" ? "Approval" : "Input"}
              </span>
              <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-blue)]">
                {voiceStatus?.configured ? "Nova-3 Live" : "Live Hybrid"}
              </span>
            </div>
            <p className="text-[11.5px] text-[var(--ink-secondary)]">
              {recording
                ? "Listening…"
                : micNote || "Speak your message or approval"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close voice panel"
          className="cursor-pointer rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Live Editable Partial Transcript Box */}
      <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2">
        <Volume2 className="size-4 shrink-0 text-[var(--accent-blue)]" />
        <input
          type="text"
          value={liveTranscript}
          onChange={(e) => {
            setLiveTranscript(e.target.value);
            triggerPrewarmThrottled(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleFinishAndSend();
            }
          }}
          placeholder={
            mode === "approval"
              ? 'Say "Approve once", "Approve for task", or "Reject & undo"...'
              : "Speak or type your voice message..."
          }
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
        />
        <button
          type="button"
          disabled={submitting || !liveTranscript.trim()}
          onClick={() => void handleFinishAndSend()}
          className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
        >
          {submitting ? "Sending..." : "Run voice"}
        </button>
      </div>

      {/* Freefall Partial Pre-Warm Status Strip */}
      {prewarm && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)]">
            <Zap className="size-3" />
            Pre-warmed ({prewarm.latencyMs}ms):
          </span>
          <span>intent={prewarm.detectedIntent.replace(/_/g, " ")}</span>
          {prewarm.extractedBudgetUsd && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--ink-primary)]">
              ${prewarm.extractedBudgetUsd} cap
            </span>
          )}
          {prewarm.prewarmedMemoryCount > 0 && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--ink-primary)]">
              {prewarm.prewarmedMemoryCount} Pinecone memories ready
            </span>
          )}
        </div>
      )}

      {/* Quick Approval Voice Phrases */}
      {approvalPhrases.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {approvalPhrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              disabled={submitting}
              onClick={() => void handleFinishAndSend(phrase)}
              className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)] disabled:opacity-50"
            >
              “{phrase}”
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
