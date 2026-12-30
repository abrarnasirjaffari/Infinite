"use client";

import { useEffect, useRef, useState } from "react";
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

    const barHeights = [0.35, 0.75, 1, 0.65, 0.4];

    return (
      <div
        role="dialog"
        aria-label="Live Call with Infinite"
        className="fixed bottom-[70px] left-1/2 z-50 w-[min(660px,calc(100vw-24px))] -translate-x-1/2 rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-3.5 shadow-2xl sm:bottom-6 sm:w-[min(660px,calc(100vw-32px))] sm:p-4"
      >
        {/* Live Call Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`relative flex size-10 shrink-0 items-center justify-center rounded-full text-white transition-colors ${
                callPhase === "speaking"
                  ? "bg-[var(--accent-blue)]"
                  : callPhase === "thinking"
                    ? "bg-amber-500"
                    : callPhase === "error"
                      ? "bg-[var(--accent-red)]"
                      : "bg-[var(--accent-green)]"
              }`}
            >
              <Phone className="size-4" />
              {(callPhase === "listening" || callPhase === "speaking") && (
                <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[var(--bg-card)] bg-[var(--accent-green)]" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  Live Call with Infinite
                </span>
                <span className="rounded-full bg-[var(--bg-success-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-green)]">
                  {callProvider === "deepgram_voice_agent"
                    ? `Deepgram Flux v2 · ${formattedCallTime}`
                    : `Live Fallback · ${formattedCallTime}`}
                </span>
              </div>
              <p className="truncate text-[11.5px] text-[var(--ink-secondary)]">
                {phaseLabel[callPhase]}
              </p>
            </div>
          </div>

          {/* Live Audio Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Compact 5-bar Live Waveform */}
            <div
              className="mr-1 hidden h-6 items-center gap-[2.5px] sm:flex"
              aria-hidden="true"
            >
              {barHeights.map((weight, idx) => {
                const activeScale =
                  callPhase === "speaking"
                    ? 0.55 + ((idx % 2) * 0.35)
                    : !micMuted && micAvailable
                      ? Math.max(0.18, Math.min(1, micLevel * weight * 1.4))
                      : 0.16;
                return (
                  <span
                    key={idx}
                    style={{
                      height: `${Math.round(activeScale * 22)}px`,
                    }}
                    className={`w-[3px] rounded-full transition-all duration-75 ${
                      callPhase === "speaking"
                        ? "animate-pulse bg-[var(--accent-blue)]"
                        : "bg-[var(--accent-green)]"
                    }`}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={toggleCallMicMute}
              disabled={!micAvailable}
              title={micMuted ? "Unmute microphone" : "Mute microphone"}
              aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
              className={`flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
                micMuted
                  ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              {micMuted ? (
                <MicOff className="size-3.5" />
              ) : (
                <Mic className="size-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleCallSpeakerMute}
              title={speakerMuted ? "Unmute speaker" : "Mute speaker"}
              aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
              className={`flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors ${
                speakerMuted
                  ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              {speakerMuted ? (
                <VolumeX className="size-3.5" />
              ) : (
                <Volume2 className="size-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="End live call"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--bg-danger-soft)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-red)] hover:opacity-85"
            >
              <PhoneOff className="size-3.5" />
              End call
            </button>
          </div>
        </div>

        {/* Live Scrolling Call Transcript & Tool Actions */}
        {(callTurns.length > 0 || callTools.length > 0) && (
          <div className="mt-3 max-h-[156px] space-y-1.5 overflow-y-auto rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-2.5">
            {callTurns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${
                  turn.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-[14px] px-3 py-1.5 text-[12.5px] leading-[1.45] ${
                    turn.role === "user"
                      ? "bg-[var(--bg-user-bubble)] text-[var(--ink-bubble-user)]"
                      : "bg-[var(--bg-card)] text-[var(--ink-primary)] border border-[var(--border-subtle)]"
                  }`}
                >
                  {turn.content}
                </div>
              </div>
            ))}
            {callTools.map((tool) => (
              <div
                key={tool.id}
                className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]"
              >
                {tool.name === "decide_approval_firewall" ? (
                  <Shield className="size-3 shrink-0 text-[var(--accent-blue)]" />
                ) : (
                  <CheckCircle2 className="size-3 shrink-0 text-[var(--accent-green)]" />
                )}
                <span className="font-medium text-[var(--ink-primary)]">
                  {tool.name.replace(/_/g, " ")}:
                </span>
                <span className="truncate">{tool.summary}</span>
              </div>
            ))}
            <div ref={callFeedEndRef} />
          </div>
        )}

        {/* Mid-Call Text Injection Input */}
        <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2">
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
            placeholder="Speak naturally or type mid-call (Infinite answers aloud)..."
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
          />
          <button
            type="button"
            disabled={!callInput.trim() || callPhase === "connecting" || callPhase === "error"}
            onClick={() => handleSendLiveCallText()}
            className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-45"
          >
            Send
          </button>
        </div>

        {/* Hands-Free 1-Tap Firewall Sign-Off Chips during Call */}
        {hasPendingApproval && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
              <Shield className="size-3 text-[var(--accent-blue)]" />
              Approval Firewall:
            </span>
            <button
              type="button"
              onClick={() => handleQuickCallApproval("approve_once")}
              className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
            >
              Approve once
            </button>
            <button
              type="button"
              onClick={() => handleQuickCallApproval("approve_for_task")}
              className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
            >
              Approve for task
            </button>
            <button
              type="button"
              onClick={() => handleQuickCallApproval("reject_undo")}
              className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-red)] hover:border-[var(--accent-red)]"
            >
              Reject &amp; undo
            </button>
          </div>
        )}
      </div>
    );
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
