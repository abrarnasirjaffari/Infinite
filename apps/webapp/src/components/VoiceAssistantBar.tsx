"use client";

import { useEffect, useRef, useState } from "react";
import type {
  DeepgramVoiceStatus,
  VoicePartialPrewarmResult,
} from "@infinite/shared";
import { Mic, MicOff, Sparkles, Volume2, X } from "lucide-react";

interface VoiceAssistantBarProps {
  open: boolean;
  mode: "goal" | "approval";
  hasPendingApproval: boolean;
  voiceStatus: DeepgramVoiceStatus | null;
  onClose: () => void;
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
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceAssistantBar({
  open,
  mode,
  hasPendingApproval,
  voiceStatus,
  onClose,
  onPartialTranscript,
  onSubmitVoice,
}: VoiceAssistantBarProps) {
  const [recording, setRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [prewarm, setPrewarm] = useState<VoicePartialPrewarmResult | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [micNote, setMicNote] = useState<string>("");

  const recognitionRef = useRef<SpeechRecLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lastPrewarmAtRef = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      stopCapture();
      setLiveTranscript("");
      setPrewarm(null);
      setMicNote("");
      return;
    }
    startCapture();
    return () => stopCapture();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
            setMicNote("Mic permission blocked — type or tap a voice phrase below.");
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

    // When Deepgram Nova-3 API key is live, also record audio/webm for direct Deepgram transcription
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
      if (!explicitText && chunksRef.current.length > 0 && voiceStatus?.configured) {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const buf = await blob.arrayBuffer();
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        audioBase64 = btoa(bin);
        mimeType = blob.type || "audio/webm";
      }
      await onSubmitVoice({ transcript: text, audioBase64, mimeType });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  const quickPhrases =
    mode === "approval" || hasPendingApproval
      ? [
          "Approve once and publish live",
          "Approve for task",
          "Reject and undo deploy",
        ]
      : [
          "Create a SaaS pricing page with annual toggle, $15 budget",
          "Audit mobile responsiveness on my existing repo, $10 budget",
        ];

  return (
    <div className="fixed bottom-6 left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-4 shadow-2xl">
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
            {recording ? <MicOff className="size-4" /> : <Mic className="size-4" />}
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                Deepgram Voice {mode === "approval" ? "Approval" : "Goal"}
              </span>
              <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-blue)]">
                {voiceStatus?.configured ? "Nova-3 Live" : "Live Partial Hybrid"}
              </span>
            </div>
            <p className="text-[11.5px] text-[var(--ink-secondary)]">
              {recording
                ? "Listening… preparing plan & recalling Pinecone memory while you speak"
                : micNote || "Speak a goal or say \"Approve once\" / \"Reject & undo\""}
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
              : 'Say "Create my startup website like Stripe, $15 budget"...'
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
            <Sparkles className="size-3" />
            Pre-warmed ({prewarm.latencyMs}ms):
          </span>
          <span>intent={prewarm.detectedIntent.replace(/_/g, " ")}</span>
          {prewarm.extractedBudgetUsd && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--ink-primary)]">
              ${prewarm.extractedBudgetUsd} cap
            </span>
          )}
          {prewarm.prewarmedMemoryCount > 0 && (
            <span className="rounded-full bg-[var(--bg-success-soft)] px-2 py-0.5 text-[var(--accent-green)]">
              {prewarm.prewarmedMemoryCount} Pinecone memories recalled
            </span>
          )}
        </div>
      )}

      {/* Quick 1-Tap Voice Utterances (for mic-less testing/demo) */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {quickPhrases.map((phrase) => (
          <button
            key={phrase}
            type="button"
            disabled={submitting}
            onClick={() => {
              setLiveTranscript(phrase);
              void handleFinishAndSend(phrase);
            }}
            className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--ink-primary)]"
          >
            &ldquo;{phrase}&rdquo;
          </button>
        ))}
      </div>
    </div>
  );
}
