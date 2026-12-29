"use client";

const TARGET_INPUT_SAMPLE_RATE = 16000;
const DEEPGRAM_OUTPUT_SAMPLE_RATE = 24000;
const CHUNK_SAMPLES_16K = 1280; // 80ms chunks at 16kHz (recommended for Deepgram Flux STT v2)

function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = s0 + (s1 - s0) * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export interface LiveMicController {
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

/**
 * Captures browser microphone audio and streams 16kHz linear16 PCM chunks (~80ms each)
 * directly for Deepgram Voice Agent Flux STT v2, with real-time RMS audio level reporting.
 */
export async function startLiveCallMic(opts: {
  onPcmChunk: (pcm16: ArrayBuffer) => void;
  onLevel?: (level: number) => void;
}): Promise<LiveMicController> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone capture is unavailable in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  if (ctx.state === "suspended") {
    await ctx.resume().catch(() => undefined);
  }

  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;

  let muted = false;
  let stopped = false;
  let sampleAccumulator: number[] = [];

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    const channelData = event.inputBuffer.getChannelData(0);

    if (muted) {
      opts.onLevel?.(0);
      return;
    }

    // Compute normalized RMS level for live waveform bars
    let sumSq = 0;
    for (let i = 0; i < channelData.length; i++) {
      sumSq += channelData[i] * channelData[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    opts.onLevel?.(Math.min(1, rms * 4.5));

    const pcm16 = downsampleFloat32ToInt16(
      channelData,
      ctx.sampleRate,
      TARGET_INPUT_SAMPLE_RATE
    );

    for (let i = 0; i < pcm16.length; i++) {
      sampleAccumulator.push(pcm16[i]);
    }

    while (sampleAccumulator.length >= CHUNK_SAMPLES_16K) {
      const slice = sampleAccumulator.splice(0, CHUNK_SAMPLES_16K);
      const chunk = new Int16Array(slice);
      opts.onPcmChunk(chunk.buffer);
    }
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);

  return {
    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      if (muted) {
        sampleAccumulator = [];
        opts.onLevel?.(0);
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        processor.disconnect();
        source.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore
      }
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
    },
  };
}

/**
 * Low-latency Web Audio PCM16 24kHz player for Deepgram Flux TTS v2 output frames,
 * supporting instant zero-delay barge-in interruption (`interrupt()`).
 */
export class LiveCallAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private speakerMuted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx({ sampleRate: DEEPGRAM_OUTPUT_SAMPLE_RATE });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.speakerMuted ? 0 : 1;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  prime() {
    this.ensureContext();
  }

  setMuted(muted: boolean) {
    this.speakerMuted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  enqueuePcm24k(buffer: ArrayBuffer) {
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return;
    if (buffer.byteLength < 2) return;

    const sampleCount = Math.floor(buffer.byteLength / 2);
    const view = new DataView(buffer);
    const audioBuffer = ctx.createBuffer(
      1,
      sampleCount,
      DEEPGRAM_OUTPUT_SAMPLE_RATE
    );
    const floatChannel = audioBuffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      floatChannel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.gainNode);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuffer.duration;

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
    src.start(startAt);
  }

  /** Immediately halts all queued & playing TTS audio on user barge-in */
  interrupt() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextPlayTime = this.ctx.currentTime;
    } else {
      this.nextPlayTime = 0;
    }
  }

  close() {
    this.interrupt();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.gainNode = null;
    }
  }
}
