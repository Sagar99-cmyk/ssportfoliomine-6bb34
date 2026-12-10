import { useCallback, useEffect, useRef, useState } from "react";
import { JarvisAction, LanguageMode, VoicePersona } from "../types/jarvis";

export type LiveCallState = "idle" | "connecting" | "active" | "error";
export type LiveSpeakerState = "connecting" | "listening" | "speaking";

interface UseLiveCallOptions {
  languageMode: LanguageMode;
  voicePersona: VoicePersona;
  onUserTranscriptCommit: (text: string) => void;
  onJarvisTranscriptCommit: (text: string, actions: JarvisAction[]) => void;
  onActionReceived: (action: JarvisAction) => Promise<void> | void;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.floor(input.length / ratio);
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idx0 = Math.floor(srcIndex);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIndex - idx0;
    result[i] = input[idx0] * (1 - frac) + input[idx1] * frac;
  }
  return result;
}

function float32ToInt16Base64(samples: Float32Array): string {
  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Int16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

export function useLiveCall({
  languageMode,
  voicePersona,
  onUserTranscriptCommit,
  onJarvisTranscriptCommit,
  onActionReceived,
}: UseLiveCallOptions) {
  const [callState, setCallState] = useState<LiveCallState>("idle");
  const [speakerState, setSpeakerState] = useState<LiveSpeakerState>("connecting");
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [liveUserTranscript, setLiveUserTranscript] = useState("");
  const [liveJarvisTranscript, setLiveJarvisTranscript] = useState("");
  const [callError, setCallError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const mutedRef = useRef(false);
  const inputLevelRef = useRef(0);
  const outputLevelRef = useRef(0);
  const noiseFloorRef = useRef(0.008);
  const bargeInFramesRef = useRef(0);

  const userBufferRef = useRef("");
  const jarvisBufferRef = useRef("");
  const pendingActionsRef = useRef<JarvisAction[]>([]);

  const callbacksRef = useRef({
    onUserTranscriptCommit,
    onJarvisTranscriptCommit,
    onActionReceived,
  });
  callbacksRef.current = {
    onUserTranscriptCommit,
    onJarvisTranscriptCommit,
    onActionReceived,
  };

  useEffect(() => {
    mutedRef.current = isMuted;
    if (isMuted) {
      inputLevelRef.current = 0;
    }
  }, [isMuted]);

  useEffect(() => {
    if (callState !== "active") {
      setElapsedSeconds(0);
      return;
    }
    const start = Date.now();
    const id = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [callState]);

  const clearAudioQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already stopped source
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    outputLevelRef.current = 0;
  }, []);

  const teardownMedia = useCallback(() => {
    clearAudioQueue();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    inputLevelRef.current = 0;
    outputLevelRef.current = 0;
  }, [clearAudioQueue]);

  const flushTranscripts = useCallback(() => {
    const u = userBufferRef.current.trim();
    if (u) {
      callbacksRef.current.onUserTranscriptCommit(u);
      userBufferRef.current = "";
      setLiveUserTranscript("");
    }
    const j = jarvisBufferRef.current.trim();
    const acts = [...pendingActionsRef.current];
    if (j || acts.length > 0) {
      callbacksRef.current.onJarvisTranscriptCommit(j || "Action completed.", acts);
      jarvisBufferRef.current = "";
      pendingActionsRef.current = [];
      setLiveJarvisTranscript("");
    }
  }, []);

  const endCall = useCallback(() => {
    flushTranscripts();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    teardownMedia();
    setIsMuted(false);
    setCallState("idle");
    setSpeakerState("connecting");
  }, [flushTranscripts, teardownMedia]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }
      teardownMedia();
    };
  }, [teardownMedia]);

  const playOutputChunk = useCallback((base64Data: string) => {
    const outputCtx = outputCtxRef.current;
    if (!outputCtx) return;

    if (outputCtx.state === "suspended") {
      void outputCtx.resume();
    }

    const float32 = base64Int16ToFloat32(base64Data);
    if (float32.length === 0) return;

    let sumSq = 0;
    for (let i = 0; i < float32.length; i += 4) {
      sumSq += float32[i] * float32[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, Math.floor(float32.length / 4)));
    outputLevelRef.current = Math.min(1, rms * 4.2);

    const buffer = outputCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outputCtx.destination);

    const startAt = Math.max(outputCtx.currentTime + 0.01, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.add(source);
    setSpeakerState("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        outputLevelRef.current = 0;
        setSpeakerState("listening");
      }
    };

    source.start(startAt);
  }, []);

  const startCall = useCallback(async () => {
    if (callState === "connecting" || callState === "active") return;

    setCallError(null);
    setIsMuted(false);
    noiseFloorRef.current = 0.008;
    bargeInFramesRef.current = 0;
    userBufferRef.current = "";
    jarvisBufferRef.current = "";
    pendingActionsRef.current = [];
    setLiveUserTranscript("");
    setLiveJarvisTranscript("");
    setSpeakerState("connecting");
    setCallState("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      if (inputCtx.state === "suspended") await inputCtx.resume();
      if (outputCtx.state === "suspended") await outputCtx.resume();

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const tz = encodeURIComponent(
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      );
      const wsUrl = `${proto}//${window.location.host}/api/live?lang=${languageMode}&voice=${encodeURIComponent(
        voicePersona
      )}&timezone=${tz}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        processor.onaudioprocess = (event) => {
          if (ws.readyState !== WebSocket.OPEN || mutedRef.current) return;
          const raw = event.inputBuffer.getChannelData(0);

          let sumSq = 0;
          for (let i = 0; i < raw.length; i += 8) {
            sumSq += raw[i] * raw[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, Math.floor(raw.length / 8)));

          // Adaptive background noise floor estimation
          if (rms < noiseFloorRef.current * 1.6) {
            noiseFloorRef.current = noiseFloorRef.current * 0.92 + rms * 0.08;
          }
          const speechThreshold = Math.max(0.015, noiseFloorRef.current * 2.2);
          const isSpeakingNow = rms > speechThreshold;

          inputLevelRef.current = isSpeakingNow ? Math.min(1, rms * 5.2) : 0;

          // Client-side instant barge-in: interrupt playback queue immediately on sustained user voice
          if (activeSourcesRef.current.size > 0) {
            const bargeInThreshold = Math.max(0.036, noiseFloorRef.current * 3.4);
            if (rms > bargeInThreshold) {
              bargeInFramesRef.current += 1;
              if (bargeInFramesRef.current >= 2) {
                clearAudioQueue();
                setSpeakerState("listening");
                bargeInFramesRef.current = 0;
              }
            } else {
              bargeInFramesRef.current = 0;
            }
          } else {
            bargeInFramesRef.current = 0;
          }

          // Soft noise-floor attenuation below threshold keeps stream continuous for VAD without static hiss
          let processed = raw;
          if (!isSpeakingNow) {
            processed = new Float32Array(raw.length);
            for (let i = 0; i < raw.length; i++) {
              processed[i] = raw[i] * 0.15;
            }
          }

          const resampled = downsampleTo16k(processed, inputCtx.sampleRate);
          const base64 = float32ToInt16Base64(resampled);
          ws.send(JSON.stringify({ type: "audio", data: base64 }));
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);
        processorRef.current = processor;
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
            action?: JarvisAction;
          };

          if (msg.type === "ready") {
            setCallState("active");
            setSpeakerState("listening");
          } else if (msg.type === "audio" && msg.data) {
            playOutputChunk(msg.data);
          } else if (msg.type === "input_transcript" && msg.text) {
            // If Jarvis had finished speaking earlier, commit prior Jarvis turn before new user utterance
            if (jarvisBufferRef.current.trim()) {
              const prevJ = jarvisBufferRef.current.trim();
              const prevActs = [...pendingActionsRef.current];
              jarvisBufferRef.current = "";
              pendingActionsRef.current = [];
              setLiveJarvisTranscript("");
              callbacksRef.current.onJarvisTranscriptCommit(prevJ, prevActs);
            }
            userBufferRef.current += msg.text;
            setLiveUserTranscript(userBufferRef.current);
          } else if (msg.type === "output_transcript" && msg.text) {
            // Commit accumulated user speech once Jarvis starts answering
            if (userBufferRef.current.trim()) {
              const prevU = userBufferRef.current.trim();
              userBufferRef.current = "";
              setLiveUserTranscript("");
              callbacksRef.current.onUserTranscriptCommit(prevU);
            }
            jarvisBufferRef.current += msg.text;
            setLiveJarvisTranscript(jarvisBufferRef.current);
          } else if (msg.type === "action" && msg.action) {
            pendingActionsRef.current.push(msg.action);
            await callbacksRef.current.onActionReceived(msg.action);
          } else if (msg.type === "interrupted") {
            clearAudioQueue();
            setSpeakerState("listening");
          } else if (msg.type === "turn_complete") {
            if (userBufferRef.current.trim()) {
              const u = userBufferRef.current.trim();
              userBufferRef.current = "";
              setLiveUserTranscript("");
              callbacksRef.current.onUserTranscriptCommit(u);
            }
            if (jarvisBufferRef.current.trim() || pendingActionsRef.current.length > 0) {
              const j = jarvisBufferRef.current.trim() || "Done.";
              const acts = [...pendingActionsRef.current];
              jarvisBufferRef.current = "";
              pendingActionsRef.current = [];
              setLiveJarvisTranscript("");
              callbacksRef.current.onJarvisTranscriptCommit(j, acts);
            }
          } else if (msg.type === "error") {
            setCallError(msg.message || "Live voice session error.");
            setCallState("error");
            teardownMedia();
          } else if (msg.type === "closed") {
            flushTranscripts();
            teardownMedia();
            setCallState((prev) => (prev === "error" ? prev : "idle"));
          }
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onerror = () => {
        setCallError("Could not connect to live voice server.");
        setCallState("error");
        teardownMedia();
      };

      ws.onclose = () => {
        wsRef.current = null;
        teardownMedia();
        setCallState((prev) => (prev === "error" ? prev : "idle"));
      };
    } catch (err) {
      teardownMedia();
      setCallError(
        err instanceof Error
          ? err.message
          : "Microphone access is required for a live voice call."
      );
      setCallState("error");
    }
  }, [
    callState,
    languageMode,
    voicePersona,
    playOutputChunk,
    clearAudioQueue,
    teardownMedia,
    flushTranscripts,
  ]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const sendTextDuringCall = useCallback((text: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN && text.trim()) {
      wsRef.current.send(JSON.stringify({ type: "text", text: text.trim() }));
      callbacksRef.current.onUserTranscriptCommit(text.trim());
    }
  }, []);

  return {
    callState,
    speakerState,
    isMuted,
    elapsedSeconds,
    liveUserTranscript,
    liveJarvisTranscript,
    callError,
    inputLevelRef,
    outputLevelRef,
    startCall,
    endCall,
    toggleMute,
    sendTextDuringCall,
  };
}
