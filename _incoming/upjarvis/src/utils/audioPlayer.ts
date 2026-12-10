import { AudioTrack } from "../types/jarvis";

export const BUILTIN_TRACKS: AudioTrack[] = [
  {
    id: "synth-aurora",
    title: "Orbital Horizon",
    artist: "Jarvis Synth Engine",
    durationSeconds: 180,
    kind: "synth",
    frequencies: [110, 164.81, 220, 277.18],
  },
  {
    id: "synth-focus",
    title: "Deep Focus Harmonics",
    artist: "Jarvis Synth Engine",
    durationSeconds: 240,
    kind: "synth",
    frequencies: [130.81, 196.0, 246.94, 329.63],
  },
  {
    id: "synth-nocturne",
    title: "Midnight Telemetry",
    artist: "Jarvis Synth Engine",
    durationSeconds: 210,
    kind: "synth",
    frequencies: [98.0, 146.83, 196.0, 293.66],
  },
];

class JarvisAudioEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private htmlAudio: HTMLAudioElement | null = null;
  private volume = 0.45;
  private playing = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.volume * 0.14, this.ctx.currentTime, 0.08);
    }
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.volume;
    }
  }

  public stop(): void {
    this.playing = false;
    if (this.oscillators.length > 0) {
      for (const osc of this.oscillators) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // Ignore already-stopped oscillator
        }
      }
      this.oscillators = [];
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.gainNode = null;
    }
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.currentTime = 0;
    }
  }

  public async playTrack(track: AudioTrack, onEnded?: () => void): Promise<void> {
    this.stop();
    this.playing = true;

    if (track.kind === "local" && track.url) {
      const audio = new Audio(track.url);
      audio.volume = this.volume;
      audio.onended = () => {
        this.playing = false;
        onEnded?.();
      };
      this.htmlAudio = audio;
      await audio.play();
      return;
    }

    const ctx = this.ensureContext();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, this.volume * 0.14),
      ctx.currentTime + 0.6
    );

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(720, ctx.currentTime);

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);
    this.gainNode = masterGain;

    const freqs = track.frequencies ?? [110, 164.81, 220];
    this.oscillators = freqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.detune.setValueAtTime((idx - 1) * 4, ctx.currentTime);
      osc.connect(filter);
      osc.start();
      return osc;
    });
  }

  public isPlaying(): boolean {
    return this.playing;
  }
}

export const jarvisAudioEngine = new JarvisAudioEngine();
